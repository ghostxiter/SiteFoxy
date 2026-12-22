const test = require('node:test');
const assert = require('node:assert');
const { lerObj } = require('../src/modelo/obj');
const { lerMeshOpenFormats, transferirPesos } = require('../src/modelo/pesos');
const { carregarPecas } = require('../src/modelo');

test('"_glass" fica na mesma peça do nome base (hair + hair_glass, lipringright + lipringright _glass)', () => {
  const obj = [
    'v 0 0 0', 'v 0.1 0 0', 'v 0 0.1 0', 'v 0 0 0.1',
    'o hair', 'f 1 2 3', 'o hair_glass', 'f 1 3 4',
    'o lipringright', 'f 2 3 4', 'o lipringright _glass', 'f 1 2 4',
    'o MouthCrease', 'f 1 2 3', 'o MouthCrease_glass', 'f 1 3 4',
  ].join('\n');
  const ossos = [{ nome: 'SKEL_ROOT', indice: 0, pai: -1, pos: [0, 0, 0] }];
  const { pecas } = carregarPecas([{ caminho: 'look.obj', dados: Buffer.from(obj) }], ossos, { escala: 1, moveZ: 0, rotacao: 0 });
  assert.deepStrictEqual(pecas.map((p) => [p.origem, p.grupos.length, p.tipo]), [
    ['look.obj › hair', 2, 'cabelo'],
    ['look.obj › lipringright', 2, 'boca'],
    ['look.obj › MouthCrease', 2, 'cabeca'],
  ]);
});

test('.obj com várias peças separadas (o/g) vira um grupo por peça', () => {
  const obj = lerObj([
    'v 0 0 0', 'v 1 0 0', 'v 0 1 0', 'v 0 0 1',
    'o cabelo', 'usemtl m0', 'f 1 2 3',
    'o blusa', 'usemtl m1', 'f 1 3 4', 'f 2 3 4',
    'g colar', 'f 1 2 4',
  ].join('\n'));
  assert.deepStrictEqual(obj.objetos, ['cabelo', 'blusa', 'colar']);
  assert.deepStrictEqual(obj.grupos.map((g) => [g.objeto, g.material, g.faces.length]), [['cabelo', 'm0', 1], ['blusa', 'm1', 2], ['colar', 'm1', 1]]);
});

const MESH = `Version 165 32
{
	Skinned True
	Geometries
	{
		Geometry
		{
			Indices 3
			{
				0 1 2
			}
			Vertices 3
			{
				0 0 0 / 1 0 0 0 / 5 0 0 0 / 0 0 1 / 255 255 255 255 / 255 255 255 255 / 0 0
				1 0 0 / 1 0 0 0 / 7 0 0 0 / 0 0 1 / 255 255 255 255 / 255 255 255 255 / 0 0
				0 1 0 / 0.5 0.5 0 0 / 5 7 0 0 / 0 0 1 / 255 255 255 255 / 255 255 255 255 / 0 0
			}
		}
	}
}`;

test('lê o corpo OpenFormats do SKELL com os pesos', () => {
  const [m] = lerMeshOpenFormats(MESH);
  assert.strictEqual(m.vertices.length, 3);
  assert.deepStrictEqual(m.triangulos, [0, 1, 2]);
  assert.deepStrictEqual(m.vertices[2], { pos: [0, 1, 0], pesos: [0.5, 0.5, 0, 0], indices: [5, 7, 0, 0] });
});

test('transferência de pesos: copia exato no canto e mistura no meio do triângulo', () => {
  const [m] = lerMeshOpenFormats(MESH);
  const [canto, meio, fora] = transferirPesos([[0, 0, 0], [0.5, 0, 0.01], [0, 0, 5]], m);
  // em cima do canto 0: 100% osso 5
  assert.deepStrictEqual([canto.indices[0], canto.pesos[0]], [5, 255]);
  // no meio da aresta 0-1 (um pouco acima): metade osso 5, metade osso 7
  const peso = (v, o) => v.indices.reduce((s, i, k) => s + (i === o ? v.pesos[k] : 0), 0);
  assert.ok(Math.abs(peso(meio, 5) - 128) <= 1 && Math.abs(peso(meio, 7) - 127) <= 1, JSON.stringify(meio));
  // longe do corpo: usa o ponto mais próximo (o canto 0)
  assert.strictEqual(peso(fora, 5), 255);
  for (const v of [canto, meio, fora]) assert.strictEqual(v.pesos.reduce((s, x) => s + x, 0), 255);
});
