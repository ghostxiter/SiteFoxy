// Conversor de skins/peds do GTA V (singleplayer) para resource do FiveM.
//
// Formatos:
//  - roupas : renumera cada roupa para o próximo slot livre do SKELL (não sobrescreve nada já enviado)
//  - replace: mantém a numeração original dos arquivos (substitui os slots existentes)
//  - ped    : ped addon completo (.yft/.ymt + componentes), gera peds.meta e fxmanifest

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const AdmZip = require('adm-zip');
const { createExtractorFromData } = require('node-unrar-js');
const { COMPONENTES, PROPS, BASES, analisarNome, montarNome, infoComp, pad } = require('./gta');
const { pedsMeta } = require('./templates');

const MAX_ENTRADAS = 5000;
const MAX_TOTAL = 1024 * 1024 * 1024; // 1 GB descompactado
const EXT_GTA = new Set(['.ydd', '.ytd', '.yld', '.yft', '.ymt', '.meta',
  // skins do The Sims (modelo 3D + texturas)
  '.obj', '.mtl', '.png', '.jpg', '.jpeg', '.dae',
  // corpo do SKELL em OpenFormats (pesos de movimentação)
  '.mesh', '.skel']);
const EXT_COMPACTADOS = new Set(['.zip', '.rar', '.7z']);
const ORDEM_COMP = [...Object.keys(COMPONENTES), ...Object.keys(PROPS)];

class ErroConversao extends Error {}

/** Lê um .zip na memória. Lança erro se o zip usar algo que o adm-zip não suporta. */
function lerZipNaMemoria(buffer) {
  const zip = new AdmZip(buffer);
  const entradas = zip.getEntries().filter((e) => !e.isDirectory);
  if (entradas.reduce((s, e) => s + e.header.size, 0) > MAX_TOTAL) {
    throw new ErroConversao('O conteúdo descompactado passa de 1 GB.');
  }
  return entradas.map((e) => {
    const dados = e.getData(); // lança em métodos de compressão sem suporte ou zip com senha
    if (dados.length !== e.header.size) throw new Error('tamanho não confere');
    return { caminho: e.entryName, dados };
  });
}

/**
 * Extrai com o tar do sistema (libarchive). No Windows 10/11 ele abre .zip de qualquer
 * compressão, .rar e .7z.
 */
async function lerComTar(nome, buffer) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'conv-'));
  try {
    const arquivo = path.join(tmp, `entrada${path.extname(nome).toLowerCase()}`);
    const destino = path.join(tmp, 'saida');
    fs.mkdirSync(destino);
    fs.writeFileSync(arquivo, buffer);
    await new Promise((resolve, reject) => {
      execFile('tar', ['-xf', arquivo, '-C', destino], { timeout: 180_000, windowsHide: true }, (erro, _out, stderr) =>
        (erro ? reject(new Error(stderr || erro.message)) : resolve()));
    });
    const lista = [];
    let total = 0;
    const andar = (pasta, rel) => {
      for (const item of fs.readdirSync(pasta, { withFileTypes: true })) {
        const completo = path.join(pasta, item.name);
        const relativo = rel ? `${rel}/${item.name}` : item.name;
        if (item.isSymbolicLink()) continue;
        if (item.isDirectory()) andar(completo, relativo);
        else if (item.isFile()) {
          total += fs.statSync(completo).size;
          if (total > MAX_TOTAL) throw new ErroConversao('O conteúdo descompactado passa de 1 GB.');
          lista.push({ caminho: relativo, dados: fs.readFileSync(completo) });
        }
      }
    };
    andar(destino, '');
    return lista;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Extrai RAR na memória, inclusive RAR5, sem depender do executável do sistema. */
async function lerRarNaMemoria(buffer) {
  const extractor = await createExtractorFromData({ data: Uint8Array.from(buffer).buffer });
  const lista = [...extractor.getFileList().fileHeaders].filter((e) => !e.flags.directory);
  if (lista.length > MAX_ENTRADAS) throw new ErroConversao(`O envio tem mais de ${MAX_ENTRADAS} arquivos.`);
  const total = lista.reduce((s, e) => s + e.unpSize, 0);
  if (total > MAX_TOTAL) throw new ErroConversao('O conteúdo descompactado passa de 1 GB.');
  const extraidos = extractor.extract();
  return [...extraidos.files].filter((e) => !e.fileHeader.flags.directory).map((e) => {
    const dados = Buffer.from(e.extraction);
    if (dados.length !== e.fileHeader.unpSize) throw new Error('tamanho não confere');
    return { caminho: e.fileHeader.name, dados };
  });
}

async function abrirCompactado(nome, buffer) {
  if (path.extname(nome).toLowerCase() === '.zip') {
    try {
      return lerZipNaMemoria(buffer);
    } catch (e) {
      if (e instanceof ErroConversao) throw e;
      // cai para o tar abaixo (Deflate64, zip criado por outros programas, etc.)
    }
  }
  if (path.extname(nome).toLowerCase() === '.rar') {
    try {
      return await lerRarNaMemoria(buffer);
    } catch (e) {
      if (e instanceof ErroConversao) throw e;
      throw new ErroConversao(
        `Não consegui abrir "${path.basename(nome)}". Se ele tiver senha, remova a senha; ` +
        'se não, o arquivo pode estar corrompido ou ser um volume dividido.');
    }
  }
  try {
    return await lerComTar(nome, buffer);
  } catch (e) {
    if (e instanceof ErroConversao) throw e;
    throw new ErroConversao(
      `Não consegui abrir "${path.basename(nome)}". Se ele tiver senha, remova a senha; ` +
      'se não, extraia e compacte de novo (botão direito na pasta > Enviar para > Pasta compactada).');
  }
}

/**
 * Abre os uploads (.zip/.rar/.7z e/ou arquivos soltos) e devolve a lista plana de arquivos do GTA.
 * A lista tem também `.outros`: nomes de arquivos que não são do GTA (para mensagens de erro).
 * @param {{nome: string, dados: Buffer}[]} uploads
 */
async function extrair(uploads) {
  const arquivos = [];
  const outros = [];
  let total = 0;

  const adicionar = (caminho, dados) => {
    if (arquivos.length >= MAX_ENTRADAS) throw new ErroConversao(`O envio tem mais de ${MAX_ENTRADAS} arquivos.`);
    total += dados.length;
    if (total > MAX_TOTAL) throw new ErroConversao('O conteúdo descompactado passa de 1 GB.');
    arquivos.push({ caminho: caminho.replace(/\\/g, '/'), dados });
  };

  const processar = async (nome, dados, nivel) => {
    const ext = path.extname(nome).toLowerCase();
    if (EXT_COMPACTADOS.has(ext)) {
      // Até 2 níveis de compactado dentro de compactado.
      if (nivel > 2) return outros.push(nome);
      const base = nome.replace(/\.(zip|rar|7z)$/i, '');
      for (const e of await abrirCompactado(nome, dados)) await processar(`${base}/${e.caminho}`, e.dados, nivel + 1);
    } else if (ext === '.rpf') {
      throw new ErroConversao('Arquivos .rpf não são aceitos. Abra no OpenIV/CodeWalker, exporte os arquivos e envie em .zip.');
    } else if (EXT_GTA.has(ext)) {
      adicionar(nome, dados);
    } else {
      outros.push(nome);
    }
  };

  for (const u of uploads) await processar(u.nome, u.dados, 0);
  arquivos.outros = outros;
  return arquivos;
}

/**
 * Agrupa os arquivos em "conjuntos" (um drawable + suas texturas + física).
 * @param {ReturnType<typeof extrair>} arquivos
 * @param {'roupas'|'replace'|'ped'} formato
 */
function analisar(arquivos, formato) {
  const grupos = new Map();
  const avisos = [];
  const ignorados = [];
  const metas = [];
  const pedBase = new Map(); // nome do ped -> [{ext, dados}]

  // Arquivos .yft definem o(s) ped(s) base do pacote.
  const nomesPed = new Set(
    arquivos
      .filter((a) => a.caminho.toLowerCase().endsWith('.yft'))
      .map((a) => path.basename(a.caminho, path.extname(a.caminho)).toLowerCase()),
  );

  for (const a of arquivos) {
    const nomeOriginal = path.basename(a.caminho);
    const nome = nomeOriginal.toLowerCase().split('^').pop();
    const ext = path.extname(nome);
    const pasta = path.dirname(a.caminho).toLowerCase();

    if (ext === '.meta') {
      metas.push({ nome, dados: a.dados });
      continue;
    }

    const info = analisarNome(nome);
    if (!info) {
      const tronco = path.basename(nome, ext);
      if (nomesPed.has(tronco) && ['.yft', '.ymt', '.ytd', '.ydd'].includes(ext)) {
        if (!pedBase.has(tronco)) pedBase.set(tronco, []);
        pedBase.get(tronco).push({ ext, dados: a.dados });
      } else {
        ignorados.push(a.caminho);
      }
      continue;
    }

    // No formato roupas, a pasta diferencia skins diferentes com o mesmo número.
    const chave = `${formato === 'roupas' ? pasta : ''}|${info.prop ? 'p' : 'c'}|${info.comp}|${info.id}`;
    if (!grupos.has(chave)) {
      grupos.set(chave, { comp: info.comp, prop: info.prop, id: info.id, pasta, arquivos: [] });
    }
    const g = grupos.get(chave);
    const repetido = g.arquivos.find((x) => x.nome === nome);
    if (repetido) {
      avisos.push(`Arquivo repetido ignorado: ${a.caminho}`);
      continue;
    }
    g.arquivos.push({ nome, info, dados: a.dados });
  }

  const lista = [...grupos.values()].sort(
    (a, b) =>
      ORDEM_COMP.indexOf(a.comp) - ORDEM_COMP.indexOf(b.comp) ||
      a.pasta.localeCompare(b.pasta) ||
      a.id - b.id,
  );

  const conjuntos = [];
  for (const g of lista) {
    const temModelo = g.arquivos.some((x) => x.info.tipo === 'modelo');
    const temTextura = g.arquivos.some((x) => x.info.tipo === 'textura');
    const rotulo = `${g.comp}_${pad(g.id)}${g.pasta !== '.' && formato === 'roupas' ? ` (${g.pasta})` : ''}`;
    if (!temModelo && formato === 'roupas') {
      avisos.push(`${rotulo}: só tem textura, sem modelo .ydd — ignorado.`);
      continue;
    }
    if (temModelo && !temTextura) avisos.push(`${rotulo}: modelo sem textura .ytd (usará textura embutida, se houver).`);
    conjuntos.push(g);
  }

  if (arquivos.some((a) => /\.(obj|dae)$/i.test(a.caminho)) && conjuntos.length === 0 && pedBase.size === 0) {
    throw new ErroConversao('Essa é uma skin do The Sims (.obj). Escolha o formato "Skin do The Sims" ao enviar.');
  }

  if (formato === 'ped') {
    if (pedBase.size === 0) throw new ErroConversao('Nenhum ped encontrado (arquivo .yft). Para só roupas, use o formato "Roupas".');
    if (pedBase.size > 1) throw new ErroConversao(`O pacote tem mais de um ped (${[...pedBase.keys()].join(', ')}). Envie um ped por pedido.`);
  } else if (conjuntos.length === 0) {
    const vistos = [...ignorados, ...(arquivos.outros || [])].map((c) => path.basename(c));
    const amostra = vistos.length
      ? `\nArquivos encontrados: ${vistos.slice(0, 10).join(', ')}${vistos.length > 10 ? ` e mais ${vistos.length - 10}` : ''}`
      : '\nO envio está vazio.';
    const dica = pedBase.size ? '\nEsse pacote tem um ped (.yft) — use o formato "Ped completo".' : '';
    throw new ErroConversao(
      `Não encontrei nenhuma roupa no envio. Os arquivos precisam seguir o padrão do GTA (ex.: jbib_000_u.ydd, jbib_diff_000_a_uni.ytd).${amostra}${dica}`);
  }

  return { conjuntos, pedBase, metas, avisos, ignorados };
}

/**
 * Converte e gera o ZIP final do resource.
 * @param {ReturnType<typeof extrair>} arquivos
 * @param {object} opcoes
 * @param {'roupas'|'replace'|'ped'} opcoes.formato
 * @param {{nome: string, modelo: string, base: string}} opcoes.skell
 * @param {Record<string, number>} opcoes.slots próximo slot livre por componente (formato roupas)
 * @param {string} opcoes.resource nome da pasta do resource
 * @param {string} [opcoes.autor]
 * @param {(feitos: number, total: number) => Promise<void>|void} [onProgresso]
 */
async function converter(arquivos, opcoes, onProgresso = () => {}) {
  const { formato, skell, slots, resource, autor = 'Auto Converter' } = opcoes;
  const { conjuntos, pedBase, metas, avisos, ignorados } = analisar(arquivos, formato);
  const modelo = skell.modelo.toLowerCase();
  const zip = new AdmZip();
  const raiz = `${resource}/`;
  const mapeamento = [];
  const proximos = {};

  if (formato === 'ped' && BASES[skell.base]?.modelo) {
    throw new ErroConversao('O formato "Ped completo" precisa de um SKELL do tipo Ped addon.');
  }

  const total = conjuntos.length + (formato === 'ped' ? 1 : 0);
  let feitos = 0;

  if (formato === 'ped') {
    const [nomeOriginal, partes] = [...pedBase.entries()][0];
    for (const p of partes) zip.addFile(`${raiz}stream/${modelo}${p.ext}`, p.dados);
    if (!partes.some((p) => p.ext === '.ymt')) avisos.push(`O ped não veio com ${nomeOriginal}.ymt — as roupas podem não aparecer.`);
    if (nomeOriginal !== modelo) avisos.push(`Ped renomeado de "${nomeOriginal}" para "${modelo}".`);

    const metaOriginal = metas.find((m) => m.nome === 'peds.meta');
    let meta;
    if (metaOriginal) {
      meta = ajustarPedsMeta(metaOriginal.dados.toString('utf8'), modelo, conjuntos.some((g) => g.prop), avisos);
    } else {
      const temProps = conjuntos.some((g) => g.prop);
      meta = pedsMeta(modelo, BASES[skell.base]?.sexo || 'm', temProps);
      avisos.push('peds.meta não enviado — gerei um padrão.');
    }
    zip.addFile(`${raiz}peds.meta`, Buffer.from(meta, 'utf8'));
    await onProgresso(++feitos, total);
  }

  for (const g of conjuntos) {
    let novoId = g.id;
    if (formato === 'roupas') {
      const chave = g.comp;
      const atual = proximos[chave] ?? slots[chave] ?? 0;
      novoId = atual;
      proximos[chave] = atual + 1;
      if (novoId > 999) throw new ErroConversao(`O SKELL atingiu o limite de 1000 slots em ${chave}.`);
    }

    // No formato roupas, as texturas são renomeadas em sequência (a, b, c...) para não deixar buracos.
    const texturas = g.arquivos
      .filter((x) => x.info.tipo === 'textura')
      .sort((a, b) => a.info.letra.localeCompare(b.info.letra) || (a.info.raca || '').localeCompare(b.info.raca || ''));
    const letras = new Map();
    for (const t of texturas) {
      if (!letras.has(t.info.letra)) {
        letras.set(t.info.letra, formato === 'roupas' ? String.fromCharCode(97 + letras.size) : t.info.letra);
      }
    }
    if (letras.size > 26) throw new ErroConversao(`${g.comp}_${pad(g.id)} tem mais de 26 texturas.`);

    const prefixo = g.prop ? `${modelo}_p^` : `${modelo}^`;
    for (const f of g.arquivos) {
      const novoNome = montarNome(f.info, novoId, f.info.letra && letras.get(f.info.letra));
      zip.addFile(`${raiz}stream/${prefixo}${novoNome}`, f.dados);
    }

    const info = infoComp(g.comp, g.prop);
    mapeamento.push({
      comp: g.comp,
      prop: g.prop,
      nome: info.nome,
      idJogo: info.id,
      de: g.id,
      para: novoId,
      texturas: letras.size,
      pasta: g.pasta,
    });
    await onProgresso(++feitos, total);
    await new Promise((r) => setImmediate(r));
  }

  zip.addFile(`${raiz}fxmanifest.lua`, Buffer.from(fxmanifest({ formato, skell, autor }), 'utf8'));
  zip.addFile(`${raiz}LEIA-ME.txt`, Buffer.from(leiaMe({ formato, skell, mapeamento, avisos, ignorados, resource }), 'utf8'));

  return {
    zip: zip.toBuffer(),
    conjuntos: conjuntos.length,
    mapeamento,
    proximos,
    avisos,
    ignorados,
  };
}

/**
 * O pacote tem um ped só: o peds.meta precisa apontar para o nome final dos arquivos,
 * mesmo quando veio de outro ped (comum em pacotes reaproveitados).
 */
function ajustarPedsMeta(texto, modelo, temProps, avisos) {
  const xml = texto.replace(/^﻿/, '');
  const nomeMeta = /<Name>\s*([^<]*?)\s*<\/Name>/i.exec(xml)?.[1];
  if (nomeMeta && nomeMeta.toLowerCase() !== modelo) avisos.push(`peds.meta apontava para "${nomeMeta}" — corrigido para "${modelo}".`);
  return xml
    .replace(/<Name>[^<]*<\/Name>/i, `<Name>${modelo}</Name>`)
    .replace(/<PropsName>[^<]*<\/PropsName>/i, `<PropsName>${temProps ? `${modelo}_p` : 'null'}</PropsName>`);
}

function fxmanifest({ formato, skell, autor }) {
  const linhas = [
    "fx_version 'cerulean'",
    "game 'gta5'",
    '',
    `author '${autor.replace(/'/g, '')}'`,
    `description '${skell.nome.replace(/'/g, '')} - convertido para FiveM'`,
    "version '1.0.0'",
  ];
  if (formato === 'ped' || formato === 'sims') {
    linhas.push('', "files { 'peds.meta' }", '', "data_file 'PED_METADATA_FILE' 'peds.meta'");
  }
  linhas.push('');
  return linhas.join('\n');
}

function leiaMe({ formato, skell, mapeamento, avisos, ignorados, resource }) {
  const modelo = skell.modelo.toLowerCase();
  const l = [];
  l.push(`${skell.nome} — resource para FiveM`, '='.repeat(50), '');
  l.push('INSTALAÇÃO');
  l.push(`1. Copie a pasta "${resource}" para a pasta resources do servidor.`);
  l.push(`2. Adicione no server.cfg:  ensure ${resource}`);
  l.push('3. Reinicie o servidor (ou use "refresh" e "ensure" no console).', '');
  if (formato === 'ped') l.push(`Spawn do ped: ${modelo}`, '');
  if (formato !== 'ped' && BASES[skell.base]?.modelo) {
    l.push('ATENÇÃO: este SKELL usa o ped freemode — os slots abaixo SUBSTITUEM as roupas', 'originais do jogo nesses números.', '');
  }
  if (formato !== 'ped') {
    l.push('IMPORTANTE: os slots precisam existir no .ymt do ped. Se uma roupa não', 'aparecer, aumente a quantidade de drawables do componente no .ymt.', '');
  }
  if (mapeamento.length) {
    l.push('ROUPAS (componente / prop -> número no jogo)');
    for (const m of mapeamento) {
      const tipo = m.prop ? `Prop ${m.idJogo}` : `Componente ${m.idJogo}`;
      const origem = formato === 'roupas' ? ` (original ${m.comp}_${pad(m.de)}${m.pasta !== '.' ? ` em ${m.pasta}` : ''})` : '';
      l.push(`- ${m.nome.padEnd(15)} ${tipo.padEnd(14)} drawable ${String(m.para).padEnd(4)} texturas: ${m.texturas}${origem}`);
    }
    l.push('');
  }
  if (avisos.length) {
    l.push('AVISOS');
    for (const a of avisos) l.push(`- ${a}`);
    l.push('');
  }
  if (ignorados.length) {
    l.push('ARQUIVOS IGNORADOS (nome fora do padrão do GTA)');
    for (const a of ignorados.slice(0, 100)) l.push(`- ${a}`);
    if (ignorados.length > 100) l.push(`... e mais ${ignorados.length - 100}`);
  }
  return l.join('\r\n');
}

module.exports = { extrair, analisar, converter, ajustarPedsMeta, fxmanifest, ErroConversao };
