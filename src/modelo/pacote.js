// Formato "Skin do The Sims": junta o SKELL (.yft/.ymt) com a skin (.obj + texturas)
// e entrega um resource de ped STREAMADO pronto para o FiveM, no closet escolhido (V1, V2 ou V3).

const AdmZip = require('adm-zip');
const { ErroConversao, ajustarPedsMeta, fxmanifest } = require('../converter');
const { pedsMeta } = require('../converter/templates');
const { BASES } = require('../converter/gta');
const { criarPed, preverPecas, ErroModelo } = require('./index');

const ARQ_SKIN = /\.(obj|mtl|png|jpe?g)$/i;

const CLOSETS = {
  v1: { nome: 'Closet V1', desc: 'troca tudo de uma vez' },
  v1s: { nome: 'Closet V1 sem cabelo', desc: 'troca tudo de uma vez, sem os cabelos' },
  v2: { nome: 'Closet V2', desc: 'roupa no jbib; cabelo, boca, rosto, mochila e itens separados' },
  acc: { nome: 'Acessórios + Cabelos', desc: 'só os acessórios e o cabelo, sem roupa nem corpo' },
  v3: { nome: 'Closet V3', desc: 'peça por peça: cima, baixo, cabelo, boca, rosto, mochila, itens' },
};
const NOME_LOJA = 'FOXY_STORE';

const comoErroConversao = (e) => (e instanceof ErroModelo ? new ErroConversao(e.message) : e);

/** Spawn name válido para o FiveM: FOXY_STORE_NomeDaCrianca. */
function nomeDePed(texto) {
  const nome = String(texto || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9_]+/gi, '_').replace(/^_+|_+$/g, '')
    .replace(/^FOXY_STORE_?/i, '')
    .split('_').filter(Boolean)
    .map((parte) => parte[0].toUpperCase() + parte.slice(1).toLowerCase())
    .join('_');
  return `${NOME_LOJA}_${nome || 'Skin'}`.slice(0, 40);
}

/** Texto do closet: "Calças/Looks: lowr_000_u ← 1.obj (Look completo) …" */
function textoCloset(closet, limite = 25) {
  const linhas = [];
  for (const c of closet) {
    linhas.push(`**${c.categoria}** (componente ${c.comp}):`);
    for (const v of c.variacoes.slice(0, limite)) {
      linhas.push(`• ${v.indice} — \`${v.drawable}\` ← ${v.rotulo}${v.tipos.length ? ` (${v.tipos.join(', ')})` : ''}`);
    }
    if (c.variacoes.length > limite) linhas.push(`• … e mais ${c.variacoes.length - limite}`);
  }
  return linhas.join('\n');
}

/** Orçamento: identifica as peças e mostra como o closet vai ficar. */
async function analisarSkin(arquivos, skellArquivos, skell, closet) {
  if (!arquivos.some((a) => /\.obj$/i.test(a.caminho))) {
    const temDae = arquivos.some((a) => /\.dae$/i.test(a.caminho));
    throw new ErroConversao(temDae
      ? 'A skin só tem .dae. Exporte também em .obj (o conversor usa o .obj + as texturas .png).'
      : 'Não encontrei nenhum .obj na skin. Envie o .zip com os arquivos .obj e as texturas (.png).');
  }
  try {
    const r = await preverPecas({
      arquivos: arquivos.filter((a) => ARQ_SKIN.test(a.caminho)),
      yft: skellArquivos.yft, escala: skell.escala, moveZ: skell.move_z, rotacao: skell.rotacao, closet,
    });
    const texturas = arquivos.filter((a) => /\.(png|jpe?g)$/i.test(a.caminho)).length;
    const avisos = [...r.avisos];
    if (!texturas) avisos.push('Nenhuma textura (.png/.jpg) no envio — o ped ficará cinza.');
    return { partes: r.pecas.length, closet: r.resumo, avisos };
  } catch (e) {
    throw comoErroConversao(e);
  }
}

/** Ajusta o IsStreamedGfx do peds.meta (true = peças em arquivos separados). */
function definirStreamed(xml, streamado) {
  const tag = `<IsStreamedGfx value="${streamado}" />`;
  if (/<IsStreamedGfx\s+value="[^"]*"\s*\/>/i.test(xml)) return xml.replace(/<IsStreamedGfx\s+value="[^"]*"\s*\/>/i, tag);
  return xml.replace(/(\s*)<AmbulanceShouldRespond/i, `$1${tag}$1<AmbulanceShouldRespond`);
}

/**
 * @param {object} o
 * @param {{caminho: string, dados: Buffer}[]} o.arquivos arquivos da skin
 * @param {{yft: Buffer, ymt: Buffer, pedsMeta: string|null}} o.skellArquivos
 * @param {object} o.skell registro do SKELL (escala, move_z, rotacao, base)
 * @param {string} o.nomePed spawn name do ped novo
 * @param {'v1'|'v2'|'v3'} o.closet
 * @param {(etapa: string, n: number, total: number) => any} [o.progresso]
 */
async function montarPedSims({
  arquivos, skellArquivos, skell, nomePed, closet = 'v1', streamado = true, openFormats = false, autor = 'Auto Converter', progresso = () => {},
}) {
  const ETAPAS = ['Lendo o esqueleto do SKELL', 'Lendo as malhas (.obj)', 'Convertendo as texturas',
    'Encaixando a skin no esqueleto', 'Gerando os arquivos (.ydd/.ytd/.ymt)', 'Conferindo os arquivos gerados'];
  const total = ETAPAS.length + 1;
  let r;
  try {
    r = await criarPed({
      arquivos: arquivos.filter((a) => ARQ_SKIN.test(a.caminho)),
      yft: skellArquivos.yft,
      ymt: skellArquivos.ymt,
      pesosRef: skellArquivos.pesos || null,
      skel: skellArquivos.skel || null,
      openFormats,
      modelo: nomePed,
      closet,
      streamado,
      escala: skell.escala,
      moveZ: skell.move_z,
      rotacao: skell.rotacao,
      progresso: (etapa, detalhe) =>
        progresso(detalhe ? `${etapa} (${detalhe})` : etapa, Math.max(1, ETAPAS.indexOf(etapa) + 1), total),
    });
  } catch (e) {
    throw comoErroConversao(e);
  }
  progresso('Montando o resource', total, total);

  const raiz = `${nomePed}/`;
  const zip = new AdmZip();
  for (const f of r.arquivos) zip.addFile(`${raiz}stream/${f.nome}`, f.dados);
  // OpenFormats fica FORA do resource (não vai para o servidor): é só para editar no 3ds Max/ZModeler.
  const pastaOdd = `${nomePed}_openformats/`;
  for (const f of r.openFormats || []) zip.addFile(`${pastaOdd}${f.nome}`, f.dados);
  const meta = skellArquivos.pedsMeta
    ? ajustarPedsMeta(skellArquivos.pedsMeta, nomePed, false, [])
    : pedsMeta(nomePed, BASES[skell.base]?.sexo || 'f', false);
  zip.addFile(`${raiz}peds.meta`, Buffer.from(definirStreamed(meta, streamado), 'utf8'));
  zip.addFile(`${raiz}fxmanifest.lua`, Buffer.from(fxmanifest({ formato: 'sims', skell: { nome: nomePed }, autor }), 'utf8'));
  const variacoes = r.closet.reduce((s, c) => s + c.variacoes.filter((v) => !v.vazio).length, 0);
  zip.addFile(`${raiz}LEIA-ME.txt`, Buffer.from([
    `${nomePed} — ped criado a partir de skin do The Sims (${CLOSETS[closet].nome}: ${CLOSETS[closet].desc})`,
    '='.repeat(60),
    '',
    'INSTALAÇÃO',
    `1. Copie a pasta "${nomePed}" para a pasta resources do servidor.`,
    `2. Adicione no server.cfg:  ensure ${nomePed}`,
    '3. Reinicie o servidor.',
    '',
    `Spawn do ped: ${nomePed}  (${streamado
      ? 'streamado: IsStreamedGfx = true, cada peça em <ped>^peça.ydd/.ytd'
      : 'não streamado: IsStreamedGfx = false, tudo em <ped>.ydd/.ytd'})`,
    `SKELL usado: ${skell.nome} (escala ${skell.escala}, move Z ${skell.move_z})`,
    `Pesos de movimentação: ${skellArquivos.pesos ? 'copiados do corpo do SKELL' : 'rig automático (o SKELL não trouxe o corpo com pesos)'}`,
    `Modelo: ${r.pecas} peça(s), ${variacoes} variação(ões), ${r.vertices} vértices, ${r.triangulos} triângulos`,
    '',
    'CLOSET (categoria na loja -> componente -> variações)',
    textoCloset(r.closet, 1000).replace(/\*\*/g, '').replace(/`/g, ''),
    '',
    'No jogo: SetPedComponentVariation(ped, <componente>, <variação>, 0, 0)',
    'A variação "(sem peça)" tira a peça (cabelo, acessório…).',
    '',
    ...(openFormats ? [
      'EDITAR NO 3DS MAX / ZMODELER (OpenFormats)',
      `A pasta "${pastaOdd.slice(0, -1)}" (fora do resource, não vai para o servidor) tem cada .ydd em .odd,`,
      'com os pesos, esqueleto e mapas normal e especular. Extraia em uma pasta nova e abra o .odd.',
      'A malha já sai com Skin e pesos em todos os vértices. Edite o objeto importado diretamente.',
      'O campo Diffuse Texture fica vazio no editor. Preserve os .ytd do resource e os nomes originais.',
      'Para testar no FiveM, use primeiro o resource pronto, sem passar pelo editor.',
      '',
    ] : []),
    'No 3ds Max, o Attach apaga o Skin da peça anexada. Para unir objetos, use Skin Wrap e converta o resultado',
    'para Skin antes de exportar. Se usar Attach, os vértices anexados ficam sem pesos de movimentação.',
    '',
    ...(r.avisos.length ? ['AVISOS', ...r.avisos.map((a) => `- ${a}`)] : []),
  ].join('\r\n'), 'utf8'));

  return { zip: zip.toBuffer(), resource: nomePed, ...r };
}

module.exports = { analisarSkin, montarPedSims, nomeDePed, textoCloset, CLOSETS };

