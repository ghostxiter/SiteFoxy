// Identifica cada peça da skin (cabelo, parte de cima, chupeta…) e monta o closet.
//
//  V1: cada look troca tudo de uma vez (tudo no componente 4 / lowr)
//  V2: roupa -> jbib; cabelo -> berd; acima da cabeça -> task; boca -> decl; rosto -> teef;
//      mochila/asas -> lowr; objeto na mão -> hand; qualquer outra coisa -> feet
//  V3: parte de cima (vestido, jaqueta, blusa, biquíni) -> jbib; parte de baixo (calça, saia, shorts) -> lowr;
//      meia -> junto da calça (ou do vestido/Body) do mesmo .obj; sapatos -> feet; cabelo -> berd;
//      acima da cabeça -> task; boca -> decl; rosto -> teef; mochila/asas -> accs; objeto na mão -> hand;
//      qualquer outra coisa -> uppr
//  Acessórios + Cabelos (acc): só cabelo e acessórios, no mesmo lugar do V2; roupa e corpo ficam de fora.
//  V2/V3/acc: anéis (Ring…) -> hand e pulseiras (Bracelet…) -> decl, separados. No V1 ficam no look.
//  Nos closets de roupa: a cabeça (Head, Face, Facepaint, MouthCrease, maquiagem) é UMA só para todas as roupas, separada:
//  accs no V1/V2, uppr no V3 — com uma textura por look (a, b, c…). Joias (brinco, colar, unhas), mãos e
//  corpo vão JUNTO da peça de cima do mesmo look.

const path = require('node:path');
const { frenteDoPed } = require('./esqueleto');

/** Tipos de peça. */
const TIPOS = {
  look: { nome: 'Look completo/vestido' },
  cima: { nome: 'Parte de cima' },
  baixo: { nome: 'Parte de baixo' },
  sapato: { nome: 'Sapato' },
  meia: { nome: 'Meia (junto da calça/vestido)' },
  cabelo: { nome: 'Cabelo' },
  topo_cabeca: { nome: 'Acima da cabeça' },
  boca: { nome: 'Boca' },
  rosto: { nome: 'Rosto' },
  costas: { nome: 'Mochila/asas' },
  mao: { nome: 'Objeto na mão' },
  outro: { nome: 'Outro item' },
  anel: { nome: 'Anel' },
  pulseira: { nome: 'Pulseira' },
  cabeca: { nome: 'Cabeça (uma só para todas as roupas)' },
  // Vão sempre junto da peça de cima (nunca sozinhos):
  joia: { nome: 'Joia (junto da peça de cima)', junto: true },
  maos: { nome: 'Mãos do corpo (junto da peça de cima)', junto: true },
  corpo: { nome: 'Corpo (junto da peça de cima)', junto: true },
};

const ROUPA = ['look', 'cima', 'baixo', 'sapato', 'meia'];

/** Componente de cada tipo, por closet (joia/mãos/corpo não entram aqui: vão junto da peça de cima). */
const COMPONENTE = {
  v2: { look: 11, cima: 11, baixo: 11, sapato: 11, meia: 11, cabelo: 1, topo_cabeca: 9, boca: 10, rosto: 7, costas: 4, mao: 5, outro: 6 },
  v3: { look: 11, cima: 11, baixo: 4, sapato: 6, cabelo: 1, topo_cabeca: 9, boca: 10, rosto: 7, costas: 8, mao: 5, outro: 3 },
  // Só acessórios e cabelo (sem peça de cima, as joias ficam com os outros itens).
  acc: { cabelo: 1, topo_cabeca: 9, boca: 10, rosto: 7, costas: 4, mao: 5, outro: 6, joia: 6, anel: 5, pulseira: 10 },
};
/** V2/V3: anéis separados no hand e pulseiras separadas no decl (no V1 ficam no look). */
const COMP_SEPARADO = { anel: 5, pulseira: 10 };
/** A cabeça única do ped: accs no V1/V2, uppr no V3. */
const COMP_CABECA = { v1: 8, v1s: 8, v2: 8, v3: 3 };

const NOMES_COMP = ['head', 'berd', 'hair', 'uppr', 'lowr', 'hand', 'feet', 'teef', 'accs', 'task', 'decl', 'jbib'];

/** Nome da categoria (LEIA-ME e mensagens). */
function categoria(comp, closet) {
  const nomes = {
    v1: { 0: 'Base (invisível)', 4: 'Looks', 8: 'Cabeça' },
    v1s: { 0: 'Base (invisível)', 4: 'Looks (sem cabelo)', 8: 'Cabeça' },
    v2: {
      0: 'Base (invisível)', 1: 'Cabelo', 4: 'Mochilas/asas', 5: 'Mão/anéis', 6: 'Outros itens', 7: 'Rosto', 8: 'Cabeça',
      9: 'Acima da cabeça', 10: 'Boca/pulseiras', 11: 'Roupas',
    },
    acc: {
      0: 'Base (invisível)', 1: 'Cabelo', 4: 'Mochilas/asas', 5: 'Mão/anéis', 6: 'Outros itens', 7: 'Rosto', 9: 'Acima da cabeça',
      10: 'Boca/pulseiras',
    },
    v3: {
      0: 'Base (invisível)', 1: 'Cabelo', 3: 'Cabeça', 4: 'Parte de baixo', 5: 'Mão/anéis', 6: 'Sapatos', 7: 'Rosto', 8: 'Mochilas/asas',
      9: 'Acima da cabeça', 10: 'Boca/pulseiras', 11: 'Parte de cima',
    },
  };
  return `${nomes[closet]?.[comp] || 'Componente'} (${NOMES_COMP[comp]})`;
}

// Componentes que ganham a variação 000 vazia (para poder tirar a peça).
// Cabelo (berd), roupas (jbib, lowr, feet) e a cabeça começam no 000 com a peça de verdade.
const REMOVIVEIS = { v1: [], v1s: [], v2: [4, 5, 6, 7, 9, 10], v3: [3, 5, 7, 8, 9, 10], acc: [4, 5, 6, 7, 9, 10] };

// Palavras inteiras no nome da peça (sem acento, minúsculo, plural aceito). A primeira que bater vence.
const palavras = (...lista) => new RegExp(`(?:^|[^a-z])(?:${lista.join('|')})s?(?=$|[^a-z])`);
const PALAVRAS = [
  // Maquiagem e partes do rosto do The Sims (Blush, Eyeliner, Lipstick…) são da cabeça, não roupa.
  ['cabeca', palavras('blush', 'eyeliner', 'eyeshadow', 'lipstick', 'lipgloss', 'eyebrow', 'eyelash\\w*', 'lash\\w*', 'eye', 'eyecolor',
    'freckle', 'contour', 'highlighter', 'teeth', 'tongue', 'batom', 'sombra', 'delineador', 'sobrancelha', 'cilio', 'sarda', 'dente',
    'lingua', 'olho')],
  // Piercing/argola de boca (lipringright…) é item da boca, não joia.
  ['boca', palavras('lip\\w*', 'labio\\w*')],
  // Anel: qualquer nome começado em "ring" (RingThirdRight, RingMiddleLeft…) — vai separado para o hand.
  ['anel', palavras('anel', 'aneis', 'ring\\w*')],
  // Pulseira: qualquer nome com "bracelet" (BraceletRight, BraceletLeft…) — vai separada para o decl.
  ['pulseira', palavras('pulseira', 'bracelete', 'bracelet\\w*')],
  ['joia', palavras('colar', 'brinco', 'unha', 'relogio', 'piercing', 'joia', 'corrente',
    'fingernail', 'necklace', 'earring', 'nail', 'watch', 'jewelry', 'jewel', 'chain')],
  ['maos', palavras('mao', 'maos', 'hand', 'luva_pele')],
  // Cabeça do The Sims: Face, Facepaint, MouthCrease (e os _glass deles)
  ['cabeca', palavras('cabeca', 'head', 'face', 'facepaint', 'mouthcrease', 'maquiagem', 'makeup')],
  ['cabelo', palavras('cabelo', 'hair', 'peruca', 'franja', 'tranca', 'coque', 'rabo')],
  ['boca', palavras('chupeta', 'pirulito', 'boca', 'mordedor', 'pacifier', 'lollipop', 'mouth', 'teether', 'binky')],
  ['rosto', palavras('oculos', 'mascara', 'rosto', 'glasses', 'mask', 'sunglasses', 'tapa_olho')],
  ['topo_cabeca', palavras('chapeu', 'bone', 'touca', 'tiara', 'laco', 'orelha', 'capacete', 'coroa', 'chifre', 'aureola',
    'hat', 'cap', 'beanie', 'ear', 'bow', 'headband', 'crown', 'horn', 'halo', 'helmet')],
  ['costas', palavras('mochila', 'asa', 'asas', 'bolsa', 'transversal', 'pochete', 'backpack', 'wing', 'bag', 'satchel', 'purse')],
  ['mao', palavras('pelucia', 'ursinho', 'urso', 'boneca', 'brinquedo', 'mamadeira', 'toy', 'plush', 'teddy', 'doll', 'bottle')],
  // Meia vai junto da parte de baixo do mesmo look.
  ['meia', palavras('meia', 'meiao', 'sock', 'stocking')],
  ['sapato', palavras('sapato', 'tenis', 'bota', 'sandalia', 'chinelo', 'shoe', 'feet', 'foot', 'boot', 'sneaker')],
  ['look', palavras('vestido', 'macacao', 'macaquinho', 'look', 'roupa', 'full', 'outfit', 'dress', 'jumpsuit', 'conjunto')],
  ['baixo', palavras('calca', 'saia', 'short', 'bermuda', 'legging', 'calcinha', 'fralda', 'baixo', 'bottom', 'pant', 'skirt', 'lowr')],
  ['cima', palavras('camisa', 'camiseta', 'blusa', 'jaqueta', 'casaco', 'moletom', 'cropped', 'regata', 'biquini', 'sutia', 'top', 'cima',
    'shirt', 'jacket', 'hoodie', 'sweater', 'bikini', 'bra', 'uppr', 'jbib')],
  // Por último: "Body_Top" é parte de cima, não corpo; só "Body" sozinho é o corpo.
  ['corpo', palavras('corpo', 'body', 'pele', 'skin', 'torso', 'tronco')],
];

const semAcento = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function tipoPeloNome(caminho) {
  // "MouthCrease" -> "mouth crease" também vale: separa camelCase antes de procurar as palavras.
  const base = caminho.replace(/\.[^.]+$/, '');
  for (const texto of [semAcento(base), semAcento(base.replace(/([a-z])([A-Z])/g, '$1_$2'))]) {
    for (const [tipo, re] of PALAVRAS) if (re.test(texto)) return tipo;
  }
  return null;
}

/** Pontos de referência do corpo tirados do esqueleto do SKELL (Z para cima). */
function marcosDoCorpo(ossos) {
  const media = (re) => {
    const os = ossos.filter((o) => re.test(o.nome));
    return os.length ? [0, 1, 2].map((i) => os.reduce((s, o) => s + o.pos[i], 0) / os.length) : null;
  };
  const z = (re) => media(re)?.[2] ?? null;
  const pe = z(/^skel_[lr]_foot$/i), panturrilha = z(/^skel_[lr]_calf$/i), pelvis = z(/^skel_pelvis$/i);
  const pescoco = z(/^skel_neck_1$/i);
  const cabecaPos = media(/^skel_head$/i);
  if ([pe, panturrilha, pelvis, pescoco, cabecaPos].some((v) => v === null)) return null;
  return {
    pe, panturrilha, pelvis, pescoco,
    cabeca: cabecaPos[2],
    cabecaPos,
    // Mão e dedos: anéis e unhas ficam nas pontas dos dedos.
    maos: ossos.filter((o) => /^skel_[lr]_(hand|finger\d+)$/i.test(o.nome)).map((o) => o.pos),
    maoE: media(/^skel_l_hand$/i),
    maoD: media(/^skel_r_hand$/i),
    tronco: media(/^skel_spine[23]$/i) || cabecaPos,
    // Ossos do rosto (quando o SKELL tem): boca e olhos.
    boca: media(/^fb_(upperliproot|lowerliproot|upperlip|lowerlip)$/i),
    olhos: media(/^fb_[lr]_eye$/i),
    frente: frenteDoPed(ossos),
  };
}

const distCaixa = (p, caixa) => Math.hypot(...p.map((v, i) => Math.max(caixa.min[i] - v, 0, v - caixa.max[i])));

/** Peça que vai da perna (abaixo do joelho) até o peito: roupa de corpo inteiro. */
function ehCorpoInteiro(caixa, m) {
  const joelho = m.panturrilha + 0.25 * (m.pelvis - m.panturrilha);
  const peito = m.pelvis + 0.55 * (m.pescoco - m.pelvis);
  return caixa.min[2] <= joelho && caixa.max[2] >= peito;
}

/** Classifica pela posição da peça no corpo (caixa envolvente já no espaço do ped). */
function tipoPelaPosicao(caixa, m, alturaTotal, topo) {
  const [minZ, maxZ] = [caixa.min[2], caixa.max[2]];
  const centro = caixa.min.map((v, i) => (v + caixa.max[i]) / 2);
  const tam = caixa.max.map((v, i) => v - caixa.min[i]);
  const diag = Math.hypot(...tam);
  const H = alturaTotal;
  const joelho = m.panturrilha + 0.25 * (m.pelvis - m.panturrilha);
  const cintura = m.pelvis + 0.3 * (m.pescoco - m.pelvis);
  // quanto a peça está à frente (+) ou atrás (−) de um ponto, no plano do chão
  const frenteDe = (p, ref) => (p[0] - ref[0]) * m.frente[0] + (p[1] - ref[1]) * m.frente[1];
  const minuscula = diag < 0.08 * H;
  const pertoDaMao = m.maos.some((p) => Math.hypot(...p.map((v, i) => v - centro[i])) < 0.12 * H);
  // Objeto segurado: o centro fica perto de UMA mão, ou a peça encosta numa mão e fica para o lado de fora do corpo.
  const naMao = [m.maoE, m.maoD].filter(Boolean).some((mao) => {
    const lado = mao[0] - m.tronco[0];
    const pertoDoCentro = Math.hypot(...mao.map((v, i) => v - centro[i])) < 0.15 * H;
    const encostaParaFora = distCaixa(mao, caixa) < 0.03 * H && Math.abs(lado) > 1e-3 && (centro[0] - m.tronco[0]) / lado > 0.6;
    return pertoDoCentro || encostaParaFora;
  });

  // Look/vestido/macacão: da perna até o peito (vestido tomara que caia não chega no pescoço).
  if (ehCorpoInteiro(caixa, m)) return 'look';
  if (maxZ <= m.panturrilha + 0.35 * (m.pelvis - m.panturrilha)) return 'sapato';

  if (minZ >= m.pescoco - 0.02 * H) {
    // Região da cabeça
    if (minuscula && Math.abs(centro[0] - m.cabecaPos[0]) > 0.035 * H && maxZ < m.cabeca + 0.12 * H) return 'joia'; // brinco
    if (diag >= 0.22 * H) return 'cabelo';
    if (centro[2] >= m.cabeca + 0.55 * (topo - m.cabeca)) return 'topo_cabeca';
    if (frenteDe(centro, m.cabecaPos) > 0) {
      if (m.boca && m.olhos) {
        const dB = Math.hypot(...centro.map((v, i) => v - m.boca[i]));
        const dO = Math.hypot(...centro.map((v, i) => v - m.olhos[i]));
        return dB <= dO ? 'boca' : 'rosto';
      }
      return centro[2] < m.cabeca + 0.15 * (topo - m.cabeca) ? 'boca' : 'rosto';
    }
    return 'topo_cabeca';
  }
  if (minuscula && pertoDaMao) return 'joia'; // anel, unhas, pulseira
  if (minuscula && centro[2] > m.pelvis + 0.55 * (m.pescoco - m.pelvis)) return 'joia'; // colar
  // Cabelo comprido: peça grande que chega no alto da cabeça e desce pelas costas.
  if (maxZ >= m.cabeca + 0.3 * (topo - m.cabeca) && diag >= 0.22 * H && frenteDe(centro, m.cabecaPos) <= 0.02 * H) return 'cabelo';
  // Mochila/asas: a peça inteira fica atrás da coluna, na altura do tronco.
  const cantos = [[caixa.min[0], caixa.min[1]], [caixa.min[0], caixa.max[1]], [caixa.max[0], caixa.min[1]], [caixa.max[0], caixa.max[1]]];
  const frenteMax = Math.max(...cantos.map((c) => frenteDe(c, m.tronco)));
  if (frenteMax < 0.01 * H && maxZ > m.pelvis && minZ < m.pescoco) return 'costas';
  if (naMao && diag < 0.6 * H) return 'mao';
  if (maxZ <= cintura && minZ <= joelho) return 'baixo';
  if (minZ >= m.pelvis - 0.35 * (m.pelvis - m.panturrilha) && maxZ >= m.pelvis + 0.5 * (m.pescoco - m.pelvis)) return 'cima';
  return 'outro';
}

/**
 * Decide o tipo de cada peça.
 * @param {{origem: string, caminho: string, nomeTipo?: string, caixa: {min:number[], max:number[]}}[]} pecas
 */
function classificar(pecas, ossos) {
  const m = marcosDoCorpo(ossos);
  const minZ = Math.min(...pecas.map((p) => p.caixa.min[2]));
  const maxZ = Math.max(...pecas.map((p) => p.caixa.max[2]));
  const altura = Math.max(maxZ - minZ, 0.1);
  for (const p of pecas) {
    let tipo = (p.nomesTipo ?? [p.nomeTipo ?? p.caminho]).map(tipoPeloNome).find(Boolean);
    // O formato da peça manda mais que o nome: roupa da perna até o peito é corpo inteiro (jbib),
    // mesmo que o nome diga sapato/meia/calça/blusa.
    if (tipo && m && ['sapato', 'meia', 'baixo', 'cima'].includes(tipo) && ehCorpoInteiro(p.caixa, m)) tipo = 'look';
    // "Cabeça" que desce bem abaixo do pescoço (ex.: o "Blush" do The Sims que é o tronco/braços/mãos) não é
    // cabeça: é corpo, e vai junto da peça de cima do look dele — a cabeça separada fica só com a cabeça.
    if (tipo === 'cabeca' && m && p.caixa.min[2] < m.pescoco - 0.15 * (m.pescoco - m.pelvis)) tipo = 'corpo';
    p.tipo = tipo || (m ? tipoPelaPosicao(p.caixa, m, altura, maxZ) : 'look');
  }
  return pecas;
}

/**
 * Monta as variações de cada componente conforme o closet.
 * @returns {Map<number, {pecas: object[], vazio?: boolean, rotulo: string}[]> & {deixadas: string[]}}
 *   componente -> variações (ordem = drawable); `deixadas` = peças que ficaram de fora e por quê
 */
function montarCloset(pecas, closet) {
  const porComp = new Map();
  const add = (comp, entrada) => {
    if (!porComp.has(comp)) porComp.set(comp, []);
    porComp.get(comp).push(entrada);
    return entrada;
  };
  const deixadas = [];
  const finalizar = () => {
    // Variações na ordem dos looks (1.obj, 2.obj, …), mesmo as criadas depois (ex.: Body que virou look).
    // A cabeça única é sempre a variação 000 do componente dela.
    const ordem = new Map(pecas.map((p, i) => [p, i]));
    const chave = (e) => (e.cabeca ? -1 : ordem.get(e.pecas[0]));
    for (const entradas of porComp.values()) entradas.sort((a, b) => chave(a) - chave(b));
    for (const comp of REMOVIVEIS[closet] || []) {
      // O componente da cabeça não ganha "sem peça": a cabeça não pode sumir.
      if (porComp.has(comp) && !porComp.get(comp).some((e) => e.cabeca)) {
        porComp.get(comp).unshift({ pecas: [], vazio: true, rotulo: '(sem peça)' });
      }
    }
    // A saída de acessórios não leva o componente head. Nos outros closets ele fica
    // como slot técnico vazio, enquanto a cabeça real vai para accs/uppr.
    if (closet !== 'acc' && !porComp.has(0)) porComp.set(0, [{ pecas: [], vazio: true, rotulo: '(cabeça invisível do SKELL)' }]);
    const mapa = new Map([...porComp].sort((a, b) => a[0] - b[0]));
    mapa.deixadas = deixadas;
    return mapa;
  };
  const conjuntoDe = (p) => p.conjunto ?? p.pasta;
  const pastaDe = (p) => p.pasta ?? conjuntoDe(p);

  // Acessórios + Cabelos: só cabelo e acessórios, cada um no seu componente; roupa e corpo ficam de fora.
  if (closet === 'acc') {
    for (const p of pecas) {
      const comp = COMPONENTE.acc[p.tipo];
      if (comp === undefined) deixadas.push(`${p.origem} (${TIPOS[p.tipo]?.nome || p.tipo}: não é acessório nem cabelo)`);
      else add(comp, { pecas: [p], rotulo: p.origem });
    }
    return finalizar();
  }

  // V1 sem cabelo: igual ao V1, mas o cabelo sai do .ydd (e da textura, porque deixa de fazer parte da UV).
  if (closet === 'v1s') pecas = pecas.filter((p) => p.tipo !== 'cabelo');
  const juntos = pecas.filter((p) => TIPOS[p.tipo]?.junto);
  // Separados das roupas: a cabeça única (accs/uppr) em todos; anéis (hand) e pulseiras (decl) no V2/V3 —
  // no V1 acessório e roupa é tudo junto.
  const v1 = closet === 'v1' || closet === 'v1s';
  const SEPARADOS = v1 ? ['cabeca'] : ['cabeca', ...Object.keys(COMP_SEPARADO)];
  // No V3 a meia vai junto da calça do mesmo look (no V1/V2 ela já faz parte da roupa).
  const meias = closet === 'v3' ? pecas.filter((p) => p.tipo === 'meia') : [];
  const soltas = pecas.filter((p) => !TIPOS[p.tipo]?.junto && !meias.includes(p) && !SEPARADOS.includes(p.tipo));
  const mesmoLook = (a, b) => conjuntoDe(a) === conjuntoDe(b) || (b.arquivoUnico !== false && pastaDe(a) === pastaDe(b));

  // Agrupa por conjunto (um .obj com várias peças, ou uma pasta).
  const agrupar = (lista) => {
    const grupos = new Map();
    for (const p of lista) {
      if (!grupos.has(conjuntoDe(p))) grupos.set(conjuntoDe(p), []);
      grupos.get(conjuntoDe(p)).push(p);
    }
    return [...grupos].map(([conj, ps]) => ({
      pecas: ps,
      conjunto: conj,
      rotulo: ps.length === 1 ? ps[0].origem : `${path.basename(conj) || 'raiz'} (${ps.map((x) => x.origem).join(', ')})`,
    }));
  };

  // Variações que recebem joias/cabeça/mãos, em ordem de preferência.
  let niveis;
  if (closet === 'v1' || closet === 'v1s') {
    niveis = [agrupar(soltas).map((e) => add(4, e))];
  } else if (closet === 'v2') {
    // A roupa do conjunto (blusa + calça + sapato…) vira uma variação só no jbib.
    niveis = [agrupar(soltas.filter((p) => ROUPA.includes(p.tipo))).map((e) => add(11, e))];
    for (const p of soltas.filter((x) => !ROUPA.includes(x.tipo))) add(COMPONENTE.v2[p.tipo], { pecas: [p], rotulo: p.origem });
  } else {
    // Sapatos do mesmo look viram uma variação só no feet.
    agrupar(soltas.filter((p) => p.tipo === 'sapato')).forEach((e) => add(COMPONENTE.v3.sapato, e));
    const entradas = soltas.filter((p) => p.tipo !== 'sapato')
      .map((p) => add(COMPONENTE.v3[p.tipo], { pecas: [p], conjunto: conjuntoDe(p), rotulo: p.origem }));
    const doTipo = (t) => entradas.filter((e) => e.pecas[0].tipo === t);
    niveis = [doTipo('cima'), doTipo('look'), doTipo('baixo')]; // jaqueta/blusa > vestido > calça/saia
  }

  // Look sem parte de cima/vestido/calça, mas com outras peças (sapato, cabelo, chapéu…): o "Body" dele
  // É a roupa (no The Sims, roupa de corpo inteiro vem como "Body"). Vira o look desse .obj e recebe as
  // joias dele. Corpo sozinho (sem nenhuma outra peça no look além de cabeça/anéis) continua de fora.
  const compLook = { v1: 4, v1s: 4, v2: 11, v3: 11 }[closet];
  const promovidos = [];
  for (const c of juntos.filter((p) => p.tipo === 'corpo')) {
    if (alvosDoMesmoLook(c, niveis)) continue;
    if (!pecas.some((p) => p !== c && !TIPOS[p.tipo]?.junto && !SEPARADOS.includes(p.tipo) && mesmoLook(p, c))) continue;
    c.tipo = 'look';
    const e = add(compLook, { pecas: [c], conjunto: conjuntoDe(c), rotulo: c.origem });
    niveis[0].push(e);
    promovidos.push(e);
  }

  // V3 — Meia (Socks/Socks_glass) junto da calça/saia do mesmo .obj; sem calça, junto do vestido/Body desse
  // .obj (que cobre as pernas). Nunca vai para o sapato; só fica sozinha (no lowr) se o look não tiver nenhum dos dois.
  for (const meia of meias) {
    const baixos = porComp.get(COMPONENTE.v3.baixo) || [];
    const looks = (porComp.get(COMPONENTE.v3.look) || []).filter((e) => e.pecas[0].tipo === 'look');
    const alvos = alvosDoMesmoLook(meia, [baixos, looks, promovidos]);
    if (alvos) for (const e of alvos) anexar(e, meia);
    else add(COMPONENTE.v3.baixo, { pecas: [meia], conjunto: conjuntoDe(meia), rotulo: meia.origem });
  }

  // V2/V3 — anéis (Ring…) no hand e pulseiras (Bracelet…) no decl, separados: os de um mesmo look viram uma variação.
  if (!v1) {
    for (const [tipo, comp] of Object.entries(COMP_SEPARADO)) {
      for (const e of agrupar(pecas.filter((p) => p.tipo === tipo))) add(comp, e);
    }
  }

  // Cabeça (Head, Face, Facepaint, MouthCrease, maquiagem): UMA só para todas as roupas, separada delas —
  // a malha do primeiro look que trouxer cabeça, com uma TEXTURA por look (a, b, c…) para trocar no FiveM.
  const cabecas = pecas.filter((p) => p.tipo === 'cabeca');
  if (cabecas.length) {
    const nomeLook = (p) => path.basename(conjuntoDe(p) || '') || p.origem;
    const porLook = [];
    for (const p of cabecas) {
      const grupo = porLook.find((g) => mesmoLook(p, g[0]));
      if (grupo) grupo.push(p); else porLook.push([p]);
    }
    const [escolhidas, ...outras] = porLook.slice(0, 26); // a … z
    const compCabeca = COMP_CABECA[closet];
    // No V3 o uppr também guarda os "outros itens": cada um leva a cabeça junto, para ela nunca sumir.
    for (const e of porComp.get(compCabeca) || []) for (const p of escolhidas) anexar(e, p);
    const letras = porLook.slice(0, 26).map((g, i) => `${String.fromCharCode(97 + i)} = ${nomeLook(g[0])}`);
    add(compCabeca, {
      pecas: escolhidas,
      cabeca: true,
      // Texturas b, c, d…: a mesma cabeça com a textura de cada look.
      texturasExtras: outras,
      rotulo: `${nomeLook(escolhidas[0])} (${escolhidas.map((x) => x.origem.replace(/^.*› /, '')).join(', ')})`
        + (outras.length ? ` • texturas: ${letras.join(', ')}` : ''),
    });
    if (porLook.length > 26) deixadas.push(`cabeça de ${porLook.slice(26).map((g) => nomeLook(g[0])).join(', ')} (máximo de 26 texturas)`);
  }

  // Joias, mãos, cabeça e corpo vão junto da peça de cima DO MESMO LOOK (o corpo que veio com ela) —
  // nunca são copiados para a roupa de outro look nem viram uma variação sozinhos.
  for (const j of juntos.filter((p) => TIPOS[p.tipo].junto)) {
    const alvos = alvosDoMesmoLook(j, niveis);
    if (!alvos) {
      deixadas.push(`${j.origem} (${TIPOS[j.tipo].nome.replace(/ \(.*/, '')}: não veio com parte de cima no mesmo look)`);
      continue;
    }
    for (const e of alvos) anexar(e, j);
  }
  return finalizar();

  /**
   * Variações do mesmo look (mesmo .obj/conjunto) ou, se a peça veio num arquivo só dela, da mesma pasta —
   * por nível de preferência. Peça de dentro de um .obj com várias peças nunca sai desse .obj.
   */
  function alvosDoMesmoLook(peca, listaNiveis) {
    const chaves = peca.arquivoUnico === false ? [conjuntoDe] : [conjuntoDe, pastaDe];
    for (const chave of chaves) {
      for (const nivel of listaNiveis) {
        const alvos = nivel.filter((e) => e.pecas.some((p) => chave(p) === chave(peca)));
        if (alvos.length) return alvos;
      }
    }
    return null;
  }

  function anexar(entrada, peca) {
    entrada.pecas.push(peca);
    entrada.rotulo += ` + ${peca.origem}`;
  }
}

module.exports = { TIPOS, NOMES_COMP, categoria, classificar, montarCloset, tipoPeloNome, marcosDoCorpo };
