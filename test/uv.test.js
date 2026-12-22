const test = require('node:test');
const assert = require('node:assert');
const { texturaDaVariacao, remapearUv } = require('../src/modelo');
const { mesh } = require('../src/modelo/openformats');

// Textura 256x512 (atlas): cada pixel tem uma cor única que codifica a posição dele.
function atlas() {
  const w = 256, h = 512, data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([x, y & 255, y >> 8, 255], (y * w + x) * 4);
  return { w, h, data };
}
const pixel = (img, u, v) => {
  const x = Math.min(img.w - 1, Math.floor(u * img.w)), y = Math.min(img.h - 1, Math.floor(v * img.h));
  return [...img.data.subarray((y * img.w + x) * 4, (y * img.w + x) * 4 + 4)];
};

// Peça que só usa um cantinho do atlas (UV do .obj: V para cima)
const uvsObj = [[0.1, 0.9], [0.2, 0.9], [0.1, 0.75], [0.2, 0.75]];
const peca = (tex, uvs = uvsObj) => ({ origem: 'sapato', obj: { uvs }, grupos: [{ grupo: { faces: [[[0, 0, -1], [1, 1, -1], [2, 2, -1]], [[1, 1, -1], [3, 3, -1], [2, 2, -1]]] }, tex }] });

test('textura fica no tamanho original (sem recorte nem UV nova)', () => {
  const img = atlas();
  const tex = { caminho: 'atlas.png' };
  const r = texturaDaVariacao({ pecas: [peca(tex)] }, () => img, []);
  assert.deepStrictEqual([r.img.w, r.img.h], [256, 512]);
  for (const [u, vObj] of uvsObj) {
    assert.deepStrictEqual(remapearUv(u, 1 - vObj, r.remap.get(tex)), [u, 1 - vObj]); // UV igual à do .obj
    assert.deepStrictEqual(pixel(r.img, u * 0.999 + 0.0005, (1 - vObj) * 0.999 + 0.0005), pixel(img, u * 0.999 + 0.0005, (1 - vObj) * 0.999 + 0.0005));
  }
});

test('apaga da textura o que a peça não usa', () => {
  const img = atlas();
  const tex = { caminho: 'atlas.png' };
  // um triângulo só (metade do quadrado): a outra metade não é usada
  const p = { origem: 'x', obj: { uvs: uvsObj }, grupos: [{ grupo: { faces: [[[0, 0, -1], [1, 1, -1], [2, 2, -1]]] }, tex }] };
  const r = texturaDaVariacao({ pecas: [p] }, () => img, []);
  assert.strictEqual(pixel(r.img, 0.12, 1 - 0.88)[3], 255); // dentro do triângulo usado
  assert.strictEqual(pixel(r.img, 0.19, 1 - 0.76)[3], 0); // canto que só o outro triângulo (ausente) usaria
  assert.strictEqual(pixel(r.img, 0.7, 0.7)[3], 0); // resto do atlas
});

test('o .mesh aberto no GIMS mantém o triângulo sobre o recorte visível do .ydd', () => {
  const tex = { caminho: 'atlas.png' };
  const { img } = texturaDaVariacao({ pecas: [peca(tex)] }, atlas, []);
  const vertices = uvsObj.map(([u, v]) => ({
    pos: [u, v, 0], normal: [0, 0, 1], pesos: [255, 0, 0, 0], indices: [0, 0, 0, 0], uv: [u, 1 - v],
  }));
  const grupos = [[0, 1, 2], [1, 3, 2]].map((indices) => ({
    vertices: indices.map((i) => vertices[i]), triangulos: [0, 1, 2],
  }));
  const texto = mesh(grupos, 1, (i) => i);
  assert.strictEqual(texto.match(/\bAabb\b/g).length, 3); // caixa total e uma por geometria
  const linhas = texto.split(/\r?\n/).filter((l) => l.includes(' / '));
  assert.strictEqual(linhas.length, 6);
  for (const [j, g] of grupos.entries()) {
    const uvs = linhas.slice(3 * j, 3 * j + 3).map((l) => l.split(' / ').at(-1).split(' ').map(Number));
    const u = uvs.reduce((s, p) => s + p[0], 0) / 3;
    const vMax = -uvs.reduce((s, p) => s + p[1], 0) / 3;
    const vJogo = g.vertices.reduce((s, p) => s + p.uv[1], 0) / 3;
    assert.ok(Math.abs(1 - vMax - vJogo) < 1e-7);
    assert.strictEqual(pixel(img, u, 1 - vMax)[3], 255);
    assert.strictEqual(pixel(img, u, vMax)[3], 0); // posição espelhada
  }
});

test('duas texturas em regiões diferentes viram uma só, do mesmo tamanho e com as UVs originais', () => {
  const a = atlas(), b = atlas();
  b.data.fill(200); // cor diferente
  const ta = { caminho: 'a.png' }, tb = { caminho: 'b.png' };
  const outra = [[0.6, 0.4], [0.8, 0.4], [0.6, 0.2], [0.8, 0.2]];
  const r = texturaDaVariacao({ pecas: [peca(ta), peca(tb, outra)] }, (t) => (t === ta ? a : b), []);
  assert.deepStrictEqual([r.img.w, r.img.h], [256, 512]);
  assert.strictEqual(r.remap.size, 0);
  assert.deepStrictEqual(pixel(r.img, 0.15, 0.2), pixel(a, 0.15, 0.2)); // região da peça a
  assert.deepStrictEqual(pixel(r.img, 0.7, 0.7), [200, 200, 200, 200]); // região da peça b
});

test('duas texturas na MESMA região: atlas em grade (cada uma no seu pedaço)', () => {
  const a = atlas(), b = atlas();
  const ta = { caminho: 'a.png' }, tb = { caminho: 'b.png' };
  const r = texturaDaVariacao({ pecas: [peca(ta), peca(tb)] }, (t) => (t === ta ? a : b), []);
  const [ua] = remapearUv(0.15, 0.2, r.remap.get(ta)), [ub] = remapearUv(0.15, 0.2, r.remap.get(tb));
  assert.ok(ua < 0.5 && ub >= 0.5, `${ua} ${ub}`);
});
