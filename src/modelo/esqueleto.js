// Lê o esqueleto do ped a partir do XML do .yft (gerado pelo rage-tool) e
// calcula a posição de cada osso no espaço do modelo (bind pose).

const num = (s) => Number.parseFloat(s);

function atributos(bloco, tag) {
  const m = new RegExp(`<${tag}\\s+([^>]*?)\\/?>`).exec(bloco);
  if (!m) return null;
  const out = {};
  for (const [, k, v] of m[1].matchAll(/(\w+)="([^"]*)"/g)) out[k] = v;
  return out;
}

// Matriz 4x4 coluna-maior (mesma convenção do DirectX/GTA com vetores-coluna).
function matrizTRS(t, q, s) {
  const [x, y, z, w] = q;
  const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * s[0], (2 * (xy + wz)) * s[0], (2 * (xz - wy)) * s[0], 0,
    (2 * (xy - wz)) * s[1], (1 - 2 * (xx + zz)) * s[1], (2 * (yz + wx)) * s[1], 0,
    (2 * (xz + wy)) * s[2], (2 * (yz - wx)) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function multiplicar(a, b) {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let l = 0; l < 4; l++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + l] * b[c * 4 + k];
      r[c * 4 + l] = s;
    }
  }
  return r;
}

/**
 * @param {string} xmlYft conteúdo do .yft.xml
 * @returns {{ ossos: {nome:string, tag:number, indice:number, pai:number, pos:number[]}[], skeletonXml: string }}
 */
function lerEsqueleto(xmlYft) {
  const sk = /<Skeleton>[\s\S]*?<\/Skeleton>/.exec(xmlYft);
  if (!sk) throw new Error('O .yft não tem esqueleto (Skeleton).');
  const bonesXml = /<Bones>([\s\S]*?)<\/Bones>/.exec(sk[0])?.[1] || '';
  const itens = bonesXml.split(/<Item>/).slice(1);

  const ossos = itens.map((it) => {
    const t = atributos(it, 'Translation') || {};
    const r = atributos(it, 'Rotation') || {};
    const s = atributos(it, 'Scale') || {};
    return {
      nome: /<Name>([^<]*)<\/Name>/.exec(it)?.[1] || '',
      tag: Number(atributos(it, 'Tag')?.value ?? 0),
      indice: Number(atributos(it, 'Index')?.value ?? 0),
      pai: Number(atributos(it, 'ParentIndex')?.value ?? -1),
      local: matrizTRS(
        [num(t.x || 0), num(t.y || 0), num(t.z || 0)],
        [num(r.x || 0), num(r.y || 0), num(r.z || 0), num(r.w ?? 1)],
        [num(s.x || 1), num(s.y || 1), num(s.z || 1)],
      ),
    };
  });
  if (!ossos.length) throw new Error('O esqueleto do .yft está vazio.');

  const porIndice = new Map(ossos.map((o) => [o.indice, o]));
  const mundo = new Map();
  const calcular = (o) => {
    if (mundo.has(o.indice)) return mundo.get(o.indice);
    const pai = porIndice.get(o.pai);
    const m = pai ? multiplicar(calcular(pai), o.local) : o.local;
    mundo.set(o.indice, m);
    return m;
  };
  for (const o of ossos) {
    const m = calcular(o);
    o.pos = [m[12], m[13], m[14]];
    delete o.local;
  }
  return { ossos, skeletonXml: sk[0] };
}

/**
 * Direção para onde o ped olha (no plano XY), deduzida pelo pé -> dedão.
 * Retorna [x, y] normalizado; padrão do GTA é +Y.
 */
function frenteDoPed(ossos) {
  const achar = (n) => ossos.find((o) => o.nome.toLowerCase() === n);
  const pares = [['skel_l_foot', 'skel_l_toe0'], ['skel_r_foot', 'skel_r_toe0']];
  let fx = 0, fy = 0;
  for (const [a, b] of pares) {
    const pe = achar(a), dedo = achar(b);
    if (pe && dedo) { fx += dedo.pos[0] - pe.pos[0]; fy += dedo.pos[1] - pe.pos[1]; }
  }
  const len = Math.hypot(fx, fy);
  return len > 1e-5 ? [fx / len, fy / len] : [0, 1];
}

module.exports = { lerEsqueleto, frenteDoPed };
