// O ped também em OpenFormats (.odd/.odr/.mesh/.skel), no mesmo formato que o OpenIV exporta (igual ao
// corpo do SKELL), para abrir direto no 3ds Max (GIMS) / ZModeler, corrigir e importar de volta no OpenIV
// sem passar pelo "Exportar para OpenFormats" do .ydd.

const { COR_VERTICE, ILUMINACAO } = require('./xml');

const n8 = (x) => (Math.abs(x) < 5e-9 ? 0 : x).toFixed(8);
const tabs = (n) => '\t'.repeat(n);

/** Ossos do <Skeleton> do CodeWalker (XML do .yft). */
function ossosDoXml(skeletonXml) {
  const v = (b, tag) => {
    const m = new RegExp(`<${tag} x="([^"]*)" y="([^"]*)" z="([^"]*)"(?: w="([^"]*)")?`).exec(b);
    return m ? m.slice(1).filter((s) => s !== undefined).map(Number) : null;
  };
  return [...skeletonXml.matchAll(/<Item>([\s\S]*?)<\/Item>/g)].map(([, b]) => ({
    nome: /<Name>([^<]*)<\/Name>/.exec(b)[1],
    tag: Number(/<Tag value="(\d+)"/.exec(b)[1]),
    indice: Number(/<Index value="(\d+)"/.exec(b)[1]),
    pai: Number(/<ParentIndex value="(-?\d+)"/.exec(b)[1]),
    flags: /<Flags>([^<]*)<\/Flags>/.exec(b)?.[1] || '',
    pos: v(b, 'Translation') || [0, 0, 0],
    rot: v(b, 'Rotation') || [0, 0, 0, 1],
    escala: v(b, 'Scale') || [1, 1, 1],
  }));
}

/** .skel a partir do esqueleto do .yft (quando o SKELL não trouxe o .skel original). */
function gerarSkel(skeletonXml) {
  const ossos = ossosDoXml(skeletonXml).sort((a, b) => a.indice - b.indice);
  const filhos = new Map();
  for (const o of ossos) filhos.set(o.pai, [...(filhos.get(o.pai) || []), o]);
  const FLAGS = [['RotX', 'ROT_X'], ['RotY', 'ROT_Y'], ['RotZ', 'ROT_Z'], ['TransX', 'TRANS_X'], ['TransY', 'TRANS_Y'],
    ['TransZ', 'TRANS_Z'], ['ScaleX', 'SCALE_X'], ['ScaleY', 'SCALE_Y'], ['ScaleZ', 'SCALE_Z']];
  const linhas = [];
  const osso = (o, n) => {
    const lista = o.flags.split(/,\s*/);
    const fl = FLAGS.filter(([cw]) => lista.includes(cw)).map(([, of]) => of).join(' ');
    linhas.push(`${tabs(n)}Bone ${o.nome} ${o.tag}`, `${tabs(n)}{`,
      `${tabs(n + 1)}MirrorBoneId ${o.tag}`,
      `${tabs(n + 1)}Flags ${fl || '-'}`,
      `${tabs(n + 1)}RotationQuaternion ${o.rot.map(n8).join(' ')}`,
      `${tabs(n + 1)}LocalOffset ${o.pos.map(n8).join(' ')}`,
      `${tabs(n + 1)}Scale ${o.escala.map(n8).join(' ')}`);
    const fs = filhos.get(o.indice) || [];
    if (fs.length) {
      linhas.push(`${tabs(n + 1)}Children ${fs.length}`, `${tabs(n + 1)}{`);
      for (const f of fs) osso(f, n + 2);
      linhas.push(`${tabs(n + 1)}}`);
    }
    linhas.push(`${tabs(n)}}`);
  };
  for (const raiz of filhos.get(-1) || []) osso(raiz, 1);
  return ['Version 165 30', '{', '\tDataCRC 0', `\tNumBones ${ossos.length}`, ...linhas, '}', ''].join('\r\n');
}

/** Nomes dos ossos na ordem do .skel (é a ordem dos índices nos .mesh). */
const nomesDoSkel = (texto) => [...texto.matchAll(/^\s*Bone\s+(\S+)\s+\d+/gm)].map((m) => m[1]);

/** Caixa envolvente de várias geometrias. */
function caixa(geometrias) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const g of geometrias) {
    for (const v of g.vertices) for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], v.pos[i]); max[i] = Math.max(max[i], v.pos[i]); }
  }
  return { min, max };
}

/**
 * .mesh (vértices com pesos). Layout igual ao corpo do SKELL (SBED48839): posição / pesos / ossos / normal /
 * cor (255 129 0) / iluminação (0) / UV. O V já está em DirectX (1 - V do OBJ).
 * O GIMS lê -V do arquivo. Gravar V - 1 recupera o V do OBJ no Max e mantém
 * a mesma orientação do .ydd no jogo. Negar o V de DirectX espelhava o recorte.
 * @param {(i: number) => number} osso índice do .yft -> posição no .skel
 */
function mesh(geometrias, totalOssos, osso) {
  for (const g of geometrias) for (const v of g.vertices) {
    if (!Array.isArray(v.pesos) || v.pesos.length !== 4 || !Array.isArray(v.indices) || v.indices.length !== 4) {
      throw new Error('Vértice sem os quatro pesos de Skin no OpenFormats.');
    }
    if (v.pesos.some((p) => !Number.isFinite(p) || p < 0) || v.pesos.reduce((s, p) => s + p, 0) !== 255) {
      throw new Error('Vértice com pesos de Skin inválidos no OpenFormats.');
    }
    if (v.indices.some((i) => !Number.isInteger(i) || i < 0 || i >= totalOssos)) {
      throw new Error('Vértice com índice de osso inválido no OpenFormats.');
    }
  }
  const out = ['Version 165 32', '{', '\tLocked False', '\tSkinned True', `\tBoneCount ${totalOssos}`, '\tMask 255',
    '\tBounds', '\t{'];
  // Mesma ordem do GIMS e do DrawableModel do CodeWalker.
  const limites = geometrias.map((g) => caixa([g]));
  if (limites.length > 1) limites.unshift(caixa(geometrias));
  for (const { min, max } of limites) {
    out.push('\t\tAabb', '\t\t{', `\t\t\tMin ${min.map(n8).join(' ')}`, `\t\t\tMax ${max.map(n8).join(' ')}`, '\t\t}');
  }
  out.push('\t}', '\tGeometries', '\t{');
  for (const g of geometrias) {
    out.push('\t\tGeometry', '\t\t{', '\t\t\tShaderIndex 0', '\t\t\tFlags -', '\t\t\tVertexDeclaration SBED48839',
      `\t\t\tIndices ${g.triangulos.length}`, '\t\t\t{');
    for (let i = 0; i < g.triangulos.length; i += 15) out.push(`\t\t\t\t${g.triangulos.slice(i, i + 15).join(' ')}`);
    out.push('\t\t\t}', `\t\t\tVertices ${g.vertices.length}`, '\t\t\t{');
    for (const v of g.vertices) {
      out.push(`\t\t\t\t${v.pos.map(n8).join(' ')} / ${v.pesos.map((p) => n8(p / 255)).join(' ')} / ${v.indices.map(osso).join(' ')} / `
        + `${v.normal.map(n8).join(' ')} / ${COR_VERTICE} / ${ILUMINACAO} / ${n8(v.uv[0])} ${n8(v.uv[1] - 1)}`);
    }
    out.push('\t\t\t}', '\t\t}');
  }
  out.push('\t}', '}', '');
  return out.join('\r\n');
}

/** .odr de um drawable (shader ped_default_cutout, esqueleto, malha high). */
function odr({ nome, normal, spec, geometrias }, nomeSkel) {
  const { min, max } = caixa(geometrias);
  const centro = min.map((x, i) => (x + max[i]) / 2);
  const raio = Math.hypot(max[0] - centro[0], max[1] - centro[1], max[2] - centro[2]);
  return ['Version 165 32', '{', '\tShaders', '\t{', '\t\tped_default_cutout.sps', '\t\t{',
    '\t\t\tDiffuseSampler *NULL*', '\t\t\tVolumeSampler *NULL*', `\t\t\tBumpSampler ${normal}.otx`, `\t\t\tSpecSampler ${spec}.otx`,
    '\t\t\tenvEffFatThickness 25.00000000 25.00000000', '\t\t\tSpecMapIntMask 1.00000000 0.00000000 0.00000000',
    '\t\t\tSpecularIntensityMult 0.12500000', '\t\t\tSpecularFalloffMult 100.00000000', '\t\t\tSpecularFresnel 0.97000000',
    '\t\t\tBumpiness 1.00000000', '\t\t\tDetailSettings 0.10000000 0.75000000 40.00000000', '\t\t}', '\t}',
    `\tSkeleton ${nomeSkel}`, '\tLodGroup', '\t{', `\t\tCenter ${centro.map(n8).join(' ')}`, `\t\tRadius ${n8(raio)}`,
    `\t\tAABBMin ${min.map(n8).join(' ')}`, `\t\tAABBMax ${max.map(n8).join(' ')}`,
    '\t\tHigh 9998.00000000', '\t\t{', `\t\t\t${nome}\\${nome}_high.mesh 0`, '\t\t}',
    '\t\tMed 9998.00000000', '\t\tLow 9998.00000000', '\t\tVlow 9998.00000000', '\t}',
    '\tJoints null', '\tLight null', '\tBound null', '}', ''].join('\r\n');
}

// O GIMS só marca um mapa como embutido quando o sampler aponta para
// um descritor .otx existente. Um nome solto vira referência externa.
function otx(t, uso) {
  return ['Version 13 30', '{', `\tImage ${t.nome}.dds`, '\tType Regular', '\tPixelFormat DXT5',
    `\tLevels ${t.dds.readUInt32LE(28)}`, `\tUsage ${uso}`, '\tUsageFlags -', '\tExtraFlags 0', '}', ''].join('\r\n');
}

/**
 * Arquivos OpenFormats de um .ydd (um ou vários drawables), como o OpenIV exporta:
 *   <base>.odd  ->  <base>\<drawable>.odr, <base>\<drawable>\<drawable>_high.mesh, <base>\<modelo>.skel, normal/spec .dds
 * A difusa NÃO vai junto (fica só no .ytd, como no .odd que o OpenIV exporta): o material do 3ds Max não sai
 * vinculado à textura e o GIMS não embute a difusa no .ydd exportado.
 * @param {string} base nome do .ydd sem extensão (ex.: ped^jbib_000_u, ou ped no não streamado)
 * @param {{nome, normal, spec, geometrias, texturas: {nome: string, dds: Buffer}[]}[]} drawables
 * @param {{ texto: string, nome: string }} skel
 * @param {{nome: string}[]} ossosYft ossos do .yft na ordem dos índices
 * @returns {{nome: string, dados: Buffer}[]}
 */
function arquivosOdd(base, drawables, skel, ossosYft) {
  // índice do .yft -> posição no .skel (pelo nome do osso)
  const posSkel = new Map(nomesDoSkel(skel.texto).map((n, i) => [n.toLowerCase(), i]));
  const mapa = new Map(ossosYft.map((o) => [o.indice, posSkel.get(o.nome.toLowerCase())]));
  const osso = (i) => {
    const indice = mapa.get(i);
    if (indice === undefined) throw new Error(`Osso ${i} ausente no .skel.`);
    return indice;
  };
  const saida = [{ nome: `${base}.odd`, dados: Buffer.from(['Version 165 32', '{', ...drawables.map((d) => `\t${base}\\${d.nome}.odr`), '}', ''].join('\r\n')) },
    { nome: `${base}/${skel.nome}`, dados: Buffer.from(skel.texto) }];
  for (const d of drawables) {
    saida.push({ nome: `${base}/${d.nome}.odr`, dados: Buffer.from(odr(d, skel.nome)) });
    saida.push({ nome: `${base}/${d.nome}/${d.nome}_high.mesh`, dados: Buffer.from(mesh(d.geometrias, ossosYft.length, osso)) });
    for (const [nome, uso] of [[d.normal, 'NORMAL'], [d.spec, 'SPECULAR']]) {
      const t = d.texturas.find((x) => x.nome === nome);
      if (!t) throw new Error(`Faltou o mapa ${nome} no OpenFormats.`);
      saida.push({ nome: `${base}/${nome}.otx`, dados: Buffer.from(otx(t, uso)) });
      saida.push({ nome: `${base}/${nome}.dds`, dados: t.dds });
    }
  }
  return saida;
}

module.exports = { gerarSkel, arquivosOdd, nomesDoSkel, mesh, odr };
