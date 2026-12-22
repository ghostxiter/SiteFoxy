// Arquivos do SKELL (esqueleto base do ped): .yft + .ymt (+ peds.meta), guardados em data/skells/<id>/

const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { extrair, ErroConversao } = require('./converter');
const { ossosDoYft } = require('./modelo');
const { extrairReferencia } = require('./modelo/pesos');

const PASTA = path.join(config.dataDir, 'skells');


const pastaDe = (id) => path.join(PASTA, String(id));

/**
 * Lê o pacote do SKELL e separa os arquivos que importam.
 * @returns {Promise<{ modelo: string, yft: Buffer, ymt: Buffer, pedsMeta: string|null, pesos: object|null, origemPesos: string[], avisos: string[] }>}
 */
async function analisarPacote(uploads) {
  const arquivos = await extrair(uploads);
  const yfts = arquivos.filter((a) => /\.yft$/i.test(a.caminho));
  if (!yfts.length) throw new ErroConversao('O SKELL precisa ter o arquivo .yft (esqueleto do ped).');
  if (yfts.length > 1) {
    throw new ErroConversao(`O pacote tem mais de um .yft (${yfts.map((a) => path.basename(a.caminho)).join(', ')}). Envie um SKELL por vez.`);
  }
  const yft = yfts[0];
  const modelo = path.basename(yft.caminho, path.extname(yft.caminho)).toLowerCase();
  const ymts = arquivos.filter((a) => /\.ymt$/i.test(a.caminho));
  const ymt = ymts.find((a) => path.basename(a.caminho, '.ymt').toLowerCase() === modelo) || ymts[0];
  if (!ymt) throw new ErroConversao('O SKELL precisa ter o arquivo .ymt junto com o .yft.');
  const meta = arquivos.find((a) => path.basename(a.caminho).toLowerCase() === 'peds.meta');
  const avisos = [];
  if (!meta) avisos.push('O SKELL não tem peds.meta — vou gerar um padrão nas conversões.');

  // Corpo com os pesos de movimentação originais (OpenFormats .mesh/.skel ou .ydd).
  let pesos = null;
  let origemPesos = [];
  try {
    const r = await extrairReferencia(arquivos, await ossosDoYft(yft.dados));
    pesos = r.referencia;
    origemPesos = r.origem;
  } catch (e) {
    console.error('Falha ao ler os pesos do SKELL:', e);
  }
  if (!pesos) {
    avisos.push('O SKELL não traz o corpo com os pesos (.mesh/.skel ou .ydd) — as conversões vão usar o rig automático. ' +
      'Para a movimentação ficar exata, envie o SKELL com a pasta do corpo (OpenFormats).');
  }
  // .skel original (OpenFormats): vai junto no .odd das conversões
  const skels = arquivos.filter((a) => /\.skel$/i.test(a.caminho));
  const skel = skels.find((a) => /materialped/i.test(a.caminho)) || skels[0];
  return {
    modelo, yft: yft.dados, ymt: ymt.dados, pedsMeta: meta ? meta.dados.toString('utf8') : null,
    skel: skel ? skel.dados.toString('utf8') : null, pesos, origemPesos, avisos,
  };
}

function salvar(id, pacote) {
  const pasta = pastaDe(id);
  fs.mkdirSync(pasta, { recursive: true });
  fs.writeFileSync(path.join(pasta, 'skell.yft'), pacote.yft);
  fs.writeFileSync(path.join(pasta, 'skell.ymt'), pacote.ymt);
  if (pacote.pedsMeta) fs.writeFileSync(path.join(pasta, 'peds.meta'), pacote.pedsMeta);
  if (pacote.pesos) fs.writeFileSync(path.join(pasta, 'pesos.json'), JSON.stringify(pacote.pesos));
  if (pacote.skel) fs.writeFileSync(path.join(pasta, 'skell.skel'), pacote.skel);
}

function carregar(id) {
  const pasta = pastaDe(id);
  if (!fs.existsSync(path.join(pasta, 'skell.yft'))) {
    throw new ErroConversao('Os arquivos desse SKELL não estão mais disponíveis. Cadastre o SKELL de novo.');
  }
  const meta = path.join(pasta, 'peds.meta');
  const pesos = path.join(pasta, 'pesos.json');
  const skel = path.join(pasta, 'skell.skel');
  return {
    skel: fs.existsSync(skel) ? fs.readFileSync(skel, 'utf8') : null,
    yft: fs.readFileSync(path.join(pasta, 'skell.yft')),
    ymt: fs.readFileSync(path.join(pasta, 'skell.ymt')),
    pedsMeta: fs.existsSync(meta) ? fs.readFileSync(meta, 'utf8') : null,
    pesos: fs.existsSync(pesos) ? JSON.parse(fs.readFileSync(pesos, 'utf8')) : null,
  };
}

const remover = (id) => fs.rmSync(pastaDe(id), { recursive: true, force: true });

/** Aceita "-0,994", "-0.994", "nenhum", "" … */
function lerNumero(texto, padrao) {
  const t = String(texto ?? '').trim().toLowerCase().replace(',', '.');
  if (!t || ['nenhum', 'nenhuma', 'none', '-'].includes(t)) return padrao;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}

module.exports = { analisarPacote, salvar, carregar, remover, lerNumero };

