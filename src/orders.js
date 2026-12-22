const fs = require('node:fs');
const path = require('node:path');
const { Worker } = require('node:worker_threads');
const config = require('./config');
const db = require('./db');
const { ErroConversao } = require('./converter');
const { BASES, COMPONENTES, PROPS } = require('./converter/gta');
const skells = require('./skells');
const { nomeDePed } = require('./modelo/pacote');
const { novoCodigo, nomeArquivo } = require('./util');

const closets = { sims: 'v1', sims_v1s: 'v1s', sims_v2: 'v2', sims_acc: 'acc', sims_v3: 'v3' };
const formatosGta = ['roupas', 'replace', 'ped'];
const validade = config.conversao.manterResultadosDias * 86_400_000;
const uploads = path.join(config.dataDir, 'uploads');
const resultados = path.join(config.dataDir, 'resultados');
fs.mkdirSync(uploads, { recursive: true });
fs.mkdirSync(resultados, { recursive: true });

// Bancos copiados podem conter caminhos absolutos de outra instalação.
function codigo(id) {
  if (!/^[a-f0-9]{12}$/.test(id)) throw new ErroConversao('Código inválido.');
  return id;
}
const pasta = (id) => path.join(uploads, codigo(id));
const arquivo = (id) => path.join(resultados, `${codigo(id)}.zip`);

function lerUploads(id) {
  return fs.readdirSync(pasta(id)).sort((a, b) => parseInt(a) - parseInt(b))
    .map((f) => ({ nome: f.replace(/^\d+_/, ''), dados: fs.readFileSync(path.join(pasta(id), f)) }));
}

function converterEmWorker(dados, progresso = () => {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, 'modelo', 'worker.js'), {
      workerData: dados,
      resourceLimits: { maxOldGenerationSizeMb: 8192 },
    });
    let terminou = false;
    worker.on('message', (m) => {
      if (m.tipo === 'progresso') progresso(m.etapa, m.feitos, m.total);
      else if (m.tipo === 'fim') {
        terminou = true;
        resolve(m.r.zip ? { ...m.r, zip: Buffer.from(m.r.zip.buffer, m.r.zip.byteOffset, m.r.zip.byteLength) } : m.r);
      } else if (m.tipo === 'erro') {
        terminou = true;
        const e = m.amigavel ? new ErroConversao(m.mensagem) : new Error(m.mensagem);
        if (!m.amigavel) e.stack = m.stack;
        reject(e);
      }
    });
    worker.on('error', (e) => { if (!terminou) { terminou = true; reject(e); } });
    worker.on('exit', (codigo) => {
      if (!terminou) reject(new Error(`a conversão parou sem terminar (código ${codigo}) — a skin pode ser grande demais para a memória`));
    });
  });
}

function obterSkell(id) {
  const s = db.skell(Number(id));
  if (!s || s.user_id !== db.conta) throw new ErroConversao('Escolha um SKELL cadastrado.');
  return s;
}

function obterPedido(id) {
  const p = db.pedido(codigo(id));
  if (!p || p.user_id !== db.conta) throw new ErroConversao('Pedido não encontrado.');
  return p;
}

async function criarOrcamento({ skellId, formato, nomePed, streamado, openFormats }, arquivos) {
  const skell = obterSkell(skellId);
  const closet = Object.hasOwn(closets, formato) ? closets[formato] : null;
  if (!closet && !formatosGta.includes(formato)) throw new ErroConversao('Formato inválido.');
  if (!arquivos.length) throw new ErroConversao('Selecione os arquivos da skin.');
  if (closet && !skell.tem_arquivos) throw new ErroConversao('Para The Sims, cadastre um SKELL com .yft e .ymt.');
  if (formato === 'ped' && BASES[skell.base]?.modelo) throw new ErroConversao('Ped completo precisa de uma base addon.');

  const nome = closet ? nomeDePed(nomePed.trim() || path.parse(arquivos[0].nome).name) : null;
  if (closet && nome.length < 2) throw new ErroConversao('Informe um nome de ped com pelo menos duas letras ou números.');
  const analise = await converterEmWorker({
    tarefa: 'orcamento', uploads: arquivos, formato, skell, closet,
    skellArquivos: closet ? skells.carregar(skell.id) : null,
  });
  obterSkell(skell.id); // Pode ter sido removido em outra aba durante a análise.
  const id = novoCodigo();
  fs.mkdirSync(pasta(id));
  try {
    arquivos.forEach((u, i) => fs.writeFileSync(path.join(pasta(id), `${i}_${u.nome}`), u.dados));
    const agora = Date.now();
    return db.criarPedido({
      id, skell_id: skell.id, formato, conjuntos: analise.partes, nome_ped: nome,
      streamado: Number(streamado !== 'nao'), openformats: Number(Boolean(closet) && openFormats === 'sim'),
      criado: agora, expira: agora + config.conversao.validadeOrcamentoHoras * 3_600_000,
      detalhes: JSON.stringify({ ...analise, skell: skell.nome }),
    });
  } catch (erro) {
    descartarArquivos(id);
    throw erro;
  }
}

const fila = [];
const progresso = new Map();
let rodando = false;

function decidir(id, confirmar) {
  const p = obterPedido(id);
  if (p.status !== 'orcamento') throw new ErroConversao('Essa prévia já foi encerrada.');
  if (p.expira <= Date.now()) {
    expirar(id);
    throw new ErroConversao('A prévia expirou. Envie a skin novamente.');
  }
  if (!confirmar) {
    db.atualizarPedido(id, { status: 'cancelado' });
    descartarArquivos(id);
    return;
  }
  obterSkell(p.skell_id);
  db.atualizarPedido(id, { status: 'fila' });
  fila.push(id);
  executarFila();
}

function retomarFila() {
  for (const p of db.pedidosPorStatus('fila', 'processando')) fila.push(p.id);
  executarFila();
}

// Serializa conversões para que cada pedido veja os slots do anterior.
async function executarFila() {
  if (rodando) return;
  rodando = true;
  try {
    while (fila.length) {
      const id = fila.shift();
      try {
        await processar(id);
      } catch (e) {
        console.error(`Falha no pedido ${id}`, e);
        db.atualizarPedido(id, {
          status: 'erro', erro: e instanceof ErroConversao ? e.message : 'Falha na conversão. Veja os detalhes em data/logs.',
        });
      } finally {
        progresso.delete(id);
        descartarArquivos(id);
      }
    }
  } finally {
    rodando = false;
  }
}

async function processar(id) {
  const p = obterPedido(id);
  const skell = obterSkell(p.skell_id);
  db.atualizarPedido(id, { status: 'processando' });
  const closet = closets[p.formato];
  const slots = db.slotsDoSkell(skell);
  const r = await converterEmWorker({
    uploads: lerUploads(id), skell, formato: p.formato, closet, nomePed: p.nome_ped,
    skellArquivos: closet ? skells.carregar(skell.id) : null,
    slots: Object.fromEntries([...Object.keys(COMPONENTES), ...Object.keys(PROPS)].map((key) => [key, slots[key]])),
    resource: nomeArquivo(skell.nome), streamado: Boolean(p.streamado),
    openFormats: Boolean(p.openformats), autor: config.marca.titulo,
  }, (etapa, feitos, total) => progresso.set(id, { etapa, feitos, total }));

  await fs.promises.writeFile(arquivo(id), r.zip);
  const detalhes = JSON.parse(p.detalhes || '{}');
  detalhes.avisos = [...new Set([...(detalhes.avisos || []), ...r.avisos])];
  if (r.mapeamento) detalhes.itens = r.mapeamento;
  db.transacao(() => {
    if (p.formato === 'roupas') db.salvarSlots(skell.id, r.proximos);
    db.atualizarPedido(id, {
      status: 'concluido', resultado: `${id}.zip`, resultado_nome: `${r.resource}.zip`,
      tamanho: r.zip.length, concluido: Date.now(), detalhes: JSON.stringify(detalhes),
    });
  });
  console.log(`Pedido ${id} concluído.`);
}

function apresentar(p) {
  const doSite = Boolean(p.do_site ?? p.detalhes);
  const ate = p.concluido && doSite ? p.concluido + validade : null;
  const disponivel = Boolean(p.resultado && p.status === 'concluido' && (!ate || ate > Date.now()) && fs.existsSync(arquivo(p.id)));
  return {
    id: p.id, nome: p.nome_ped || p.resultado_nome?.replace(/\.zip$/i, '') || db.skell(p.skell_id)?.nome || 'Skin',
    skellId: p.skell_id, formato: p.formato, conjuntos: p.conjuntos,
    status: p.status, erro: p.erro, criado: p.criado, expira: p.expira, concluido: p.concluido,
    tamanho: p.tamanho, ate, disponivel, progresso: progresso.get(p.id),
    streamado: Boolean(p.streamado), openFormats: Boolean(p.openformats),
    detalhes: p.detalhes ? JSON.parse(p.detalhes) : undefined,
  };
}

function descartarArquivos(id) {
  try {
    fs.rmSync(pasta(id), { recursive: true, force: true });
  } catch (erro) {
    console.error('Falha ao limpar o envio:', erro);
  }
}

function expirar(id) {
  db.atualizarPedido(id, { status: 'expirado' });
  descartarArquivos(id);
}

function limpar() {
  for (const p of db.pedidosPorStatus('orcamento')) if (p.expira <= Date.now()) expirar(p.id);
  for (const p of db.resultadosAntigos(Date.now() - validade)) {
    fs.rmSync(arquivo(p.id), { force: true });
    db.atualizarPedido(p.id, { resultado: null });
  }
}

module.exports = { criarOrcamento, decidir, obterPedido, obterSkell, apresentar, arquivo, retomarFila, limpar };

