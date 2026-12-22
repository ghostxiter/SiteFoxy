// Tabelas e padrões de nomes dos arquivos de roupa de ped do GTA V.

/** Componentes (SetPedComponentVariation). Ordem = id do componente no jogo. */
const COMPONENTES = {
  head: { id: 0, nome: 'Cabeça' },
  berd: { id: 1, nome: 'Máscara' },
  hair: { id: 2, nome: 'Cabelo' },
  uppr: { id: 3, nome: 'Braços/Torso' },
  lowr: { id: 4, nome: 'Calça' },
  hand: { id: 5, nome: 'Mochila' },
  feet: { id: 6, nome: 'Sapato' },
  teef: { id: 7, nome: 'Acessório' },
  accs: { id: 8, nome: 'Camiseta' },
  task: { id: 9, nome: 'Colete' },
  decl: { id: 10, nome: 'Decalque' },
  jbib: { id: 11, nome: 'Jaqueta/Camisa' },
};

/** Props (SetPedPropIndex). */
const PROPS = {
  p_head: { id: 0, nome: 'Chapéu' },
  p_eyes: { id: 1, nome: 'Óculos' },
  p_ears: { id: 2, nome: 'Brinco' },
  p_mouth: { id: 3, nome: 'Boca' },
  p_lhand: { id: 4, nome: 'Mão esquerda' },
  p_rhand: { id: 5, nome: 'Mão direita' },
  p_lwrist: { id: 6, nome: 'Relógio' },
  p_rwrist: { id: 7, nome: 'Pulseira' },
  p_hip: { id: 8, nome: 'Quadril' },
  p_lfoot: { id: 9, nome: 'Pé esquerdo' },
  p_rfoot: { id: 10, nome: 'Pé direito' },
};

const C = Object.keys(COMPONENTES).join('|');
const P = Object.keys(PROPS).join('|');

// Aceita prefixos de pacotes (ex.: "newborn_jbib_000_u.ydd"); o prefixo "ped^" já vem removido.
const PRE = '(?:.*[_^])?';
// jbib_000_u.ydd / lowr_003_r.ydd / jbib_000_u.yld (física de pano) / jbib_000.ydd
const RE_DRAWABLE = new RegExp(`^${PRE}(${C})_(\\d{3})(?:_([ur]))?((?:_\\d+)?)\\.(ydd|yld)$`);
// jbib_diff_000_a_uni.ytd / lowr_diff_003_b_whi.ytd / jbib_diff_000_a.ytd
const RE_TEXTURA = new RegExp(`^${PRE}(${C})_diff_(\\d{3})_([a-z])(?:_([a-z]{3}))?\\.ytd$`);
// p_head_000.ydd
const RE_PROP = new RegExp(`^${PRE}(${P})_(\\d{3})\\.ydd$`);
// p_head_diff_000_a.ytd
const RE_PROP_TEXTURA = new RegExp(`^${PRE}(${P})_diff_(\\d{3})_([a-z])(?:_[a-z]{3})?\\.ytd$`);

const pad = (n) => String(n).padStart(3, '0');

/**
 * Reconhece um arquivo de roupa pelo nome (já sem prefixo "ped^").
 * Retorna null se não for um arquivo de componente/prop.
 */
function analisarNome(nome) {
  // Props primeiro: "p_head_000.ydd" também casaria com o componente "head".
  let m = RE_PROP.exec(nome);
  if (m) return { tipo: 'modelo', comp: m[1], prop: true, id: +m[2] };
  m = RE_PROP_TEXTURA.exec(nome);
  if (m) return { tipo: 'textura', comp: m[1], prop: true, id: +m[2], letra: m[3] };
  m = RE_DRAWABLE.exec(nome);
  if (m) {
    return { tipo: m[5] === 'yld' ? 'fisica' : 'modelo', comp: m[1], prop: false, id: +m[2], tipoModelo: m[3] || 'u', extra: m[4] };
  }
  m = RE_TEXTURA.exec(nome);
  if (m) return { tipo: 'textura', comp: m[1], prop: false, id: +m[2], letra: m[3], raca: m[4] || 'uni' };
  return null;
}

/** Monta o nome do arquivo com outro número de drawable / letra de textura. */
function montarNome(info, id, letra = info.letra) {
  if (info.prop) {
    return info.tipo === 'textura' ? `${info.comp}_diff_${pad(id)}_${letra}.ytd` : `${info.comp}_${pad(id)}.ydd`;
  }
  if (info.tipo === 'textura') return `${info.comp}_diff_${pad(id)}_${letra}_${info.raca}.ytd`;
  const ext = info.tipo === 'fisica' ? 'yld' : 'ydd';
  return `${info.comp}_${pad(id)}_${info.tipoModelo}${info.extra}.${ext}`;
}

const infoComp = (comp, prop) => (prop ? PROPS[comp] : COMPONENTES[comp]);

/** Modelos base de cada tipo de SKELL. */
const BASES = {
  addon_m: { nome: 'Ped addon masculino', modelo: null, sexo: 'm' },
  addon_f: { nome: 'Ped addon feminino', modelo: null, sexo: 'f' },
  mp_m: { nome: 'Freemode masculino', modelo: 'mp_m_freemode_01', sexo: 'm' },
  mp_f: { nome: 'Freemode feminino', modelo: 'mp_f_freemode_01', sexo: 'f' },
};

module.exports = { COMPONENTES, PROPS, BASES, analisarNome, montarNome, infoComp, pad };
