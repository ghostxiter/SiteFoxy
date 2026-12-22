const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { lerObj, lerMtl } = require('../src/modelo/obj');
const { prepararOssos, calcularPesos } = require('../src/modelo/rig');
const textura = require('../src/modelo/textura');
const xml = require('../src/modelo/xml');
const ragetool = require('../src/modelo/ragetool');

test('lê .obj com quads, índices negativos e materiais', () => {
  const obj = lerObj([
    'mtllib a.mtl', 'v 0 0 0', 'v 1 0 0', 'v 1 1 0', 'v 0 1 0', 'vt 0 0', 'vt 1 1',
    'usemtl pele', 'f 1/1 2/2 3/2 4/1', 'usemtl roupa', 'f -1 -2 -3',
  ].join('\n'));
  assert.strictEqual(obj.posicoes.length, 4);
  assert.deepStrictEqual(obj.grupos.map((g) => [g.material, g.faces.length]), [['pele', 2], ['roupa', 1]]);
  assert.deepStrictEqual(obj.grupos[1].faces[0].map((v) => v[0]), [3, 2, 1]);
  assert.deepStrictEqual(lerMtl('newmtl pele\nmap_Kd -s 1 1 1 texturas\\1_diffuse.png'), { pele: 'texturas/1_diffuse.png' });
});

// Esqueleto mínimo em pé: pélvis -> coluna -> pescoço -> cabeça, e um braço.
const ossos = [
  { nome: 'SKEL_ROOT', indice: 0, pai: -1, pos: [0, 0, 0] },
  { nome: 'SKEL_Pelvis', indice: 1, pai: 0, pos: [0, 0, -0.5] },
  { nome: 'SKEL_Spine_Root', indice: 2, pai: 0, pos: [0, 0, -0.5] },
  { nome: 'SKEL_Spine0', indice: 3, pai: 2, pos: [0, 0, -0.45] },
  { nome: 'SKEL_Neck_1', indice: 4, pai: 3, pos: [0, 0, -0.27] },
  { nome: 'SKEL_Head', indice: 5, pai: 4, pos: [0, 0, -0.21] },
  { nome: 'SKEL_L_UpperArm', indice: 6, pai: 3, pos: [0.1, 0, -0.3] },
  { nome: 'SKEL_L_Hand', indice: 7, pai: 6, pos: [0.25, 0, -0.45] },
  { nome: 'FB_Jaw', indice: 8, pai: 5, pos: [0, -0.05, -0.2] },
];

test('rig: cabeça grande fica na cabeça, mão na mão, pesos somam 255', () => {
  const rig = prepararOssos(ossos);
  const [rosto, topo, mao, quadril] = calcularPesos([[0, -0.08, -0.2], [0, 0, -0.1], [0.26, 0, -0.46], [0, 0, -0.55]], rig);
  assert.strictEqual(rosto.indices[0], 5);
  assert.strictEqual(topo.indices[0], 5);
  assert.strictEqual(mao.indices[0], 7);
  assert.strictEqual(quadril.indices[0], 1);
  for (const v of [rosto, topo, mao, quadril]) {
    assert.strictEqual(v.pesos.reduce((s, x) => s + x, 0), 255);
    assert.strictEqual(v.indices.length, 4);
    assert.ok(!v.indices.includes(8) || v.pesos[v.indices.indexOf(8)] === 0, 'osso de rosto (FB_) não entra no rig');
  }
});

test('textura: DXT5 com mipmaps e cabeçalho DDS válido', () => {
  const img = textura.prepararTamanho(textura.solida(300, 600, [200, 100, 50, 255]), 1024);
  assert.deepStrictEqual([img.w, img.h], [256, 512]);
  const { dds, niveis } = textura.gerarDds(img);
  assert.strictEqual(dds.toString('ascii', 0, 4), 'DDS ');
  assert.strictEqual(dds.toString('ascii', 84, 88), 'DXT5');
  assert.strictEqual(niveis, 7); // 256x512, 128x256 … 4x8
  // 1 bloco DXT5 = 16 bytes para cada 4x4
  let esperado = 0;
  for (let w = 256, h = 512; ; w /= 2, h /= 2) { esperado += (w / 4) * (h / 4) * 16; if (w <= 4 || h <= 4) break; }
  assert.strictEqual(dds.length, 128 + esperado);
});

test('textura: junta o atlas do The Sims respeitando a transparência', () => {
  const corpo = textura.solida(4, 4, [255, 0, 0, 255]);
  const roupa = textura.solida(4, 4, [0, 0, 255, 0]);
  roupa.data.set([0, 0, 255, 255], 0); // só o 1º pixel é roupa
  const r = textura.compor([corpo, roupa]);
  assert.deepStrictEqual([...r.data.subarray(0, 8)], [0, 0, 255, 255, 255, 0, 0, 255]);
});

test('gera .ydd/.ytd que o CodeWalker compila', { skip: !ragetool.disponivel() && 'rage-tool não compilado' }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ydd-teste-'));
  try {
    const v = (pos) => ({ pos, normal: [0, 0, 1], uv: [0, 0], indices: [5, 0, 0, 0], pesos: [255, 0, 0, 0] });
    const shaders = [{ difusa: 'p_diffuse', normal: 'p_normal', spec: 'p_spec' }];
    // Esqueleto do SKELL (formato do CodeWalker): vai inteiro dentro do .ydd, com os nomes dos ossos.
    const osso = (nome, tag, i, pai) => `  <Item>
   <Name>${nome}</Name>
   <Tag value="${tag}" />
   <Index value="${i}" />
   <ParentIndex value="${pai}" />
   <SiblingIndex value="-1" />
   <Flags>RotX, RotY, RotZ, Unk0</Flags>
   <Translation x="0" y="0" z="${i * 0.1}" />
   <Rotation x="0" y="0" z="0" w="1" />
   <Scale x="1" y="1" z="1" />
   <TransformUnk x="0" y="4" z="-3" w="0" />
  </Item>`;
    const skeletonXml = `<Skeleton>
 <Unknown1C value="16777216" />
 <Bones>
${['SKEL_ROOT', 'SKEL_Pelvis', 'SKEL_Spine0', 'SKEL_Spine1', 'SKEL_Spine2', 'SKEL_Spine3', 'SKEL_Neck_1', 'SKEL_Head', 'SKEL_R_Hand']
    .map((n, i) => osso(n, i * 100, i, i - 1)).join('\n')}
 </Bones>
</Skeleton>`;
    fs.writeFileSync(path.join(tmp, 'p.ydd.xml'), xml.ydd([{
      nome: 'lowr_000_r', shaders, totalOssos: 9, skeletonXml,
      geometrias: [{ shader: 0, vertices: [v([0, 0, 0]), v([0.1, 0, 0]), v([0, 0, 0.1])], triangulos: [0, 1, 2] }],
    }]));
    await ragetool.deXml(path.join(tmp, 'p.ydd.xml'), path.join(tmp, 'p.ydd'));
    const { dds } = textura.gerarDds(textura.solida(8, 8, [1, 2, 3, 255]));
    fs.mkdirSync(path.join(tmp, 'p'));
    fs.writeFileSync(path.join(tmp, 'p', 'p_diffuse.dds'), dds);
    fs.writeFileSync(path.join(tmp, 'p.ytd.xml'), xml.ytd([{ nome: 'p_diffuse', w: 8, h: 8, niveis: 2 }]));
    await ragetool.deXml(path.join(tmp, 'p.ytd.xml'), path.join(tmp, 'p.ytd'));

    // Reabre e confere o conteúdo
    const yddXml = fs.readFileSync(await ragetool.paraXml(path.join(tmp, 'p.ydd'), path.join(tmp, 'volta')), 'utf8');
    assert.match(yddXml, /<Name>lowr_000_r<\/Name>/);
    // Shader "ped" + parameter set "ped_default_cutout" (sem a tabela de nomes o CodeWalker mostra o hash:
    // jenkins("ped") = 34D90761, jenkins("ped_default_cutout.sps") = BD508F47)
    assert.match(yddXml, /<Name>(ped|hash_34D90761)<\/Name>/);
    assert.match(yddXml, /<FileName>(ped_default_cutout\.sps|hash_BD508F47)<\/FileName>/);
    assert.match(yddXml, /<RenderBucket value="3" \/>/);
    assert.match(yddXml, /name="bumpiness" type="Vector" x="1"/); // parâmetro reconhecido pelo nome oficial
    assert.match(yddXml, /<HasSkin value="1" \/>/);
    assert.match(yddXml, /<Unknown1 value="9" \/>/); // BoneCount = nº de ossos (o corpo do SKELL tem 104)
    assert.match(yddXml, /<Colour0 \/>[\s\S]*<Colour1 \/>[\s\S]*<Data>\s*\S+ \S+ \S+\s+255 0 0 0\s+5 0 0 0\s+\S+ \S+ \S+\s+255 129 0 255\s+0 0 0 0\s/);
    assert.match(yddXml, /name="DiffuseSampler" type="Texture">\s*<Name>p_diffuse<\/Name>/);
    // Todos os ossos com o nome de verdade (exportado para .odd não vira "fake_bone_N")
    const nomesOssos = [.../<Skeleton>[\s\S]*<\/Skeleton>/.exec(yddXml)[0].matchAll(/<Name>([^<]*)<\/Name>/g)].map((m) => m[1]);
    assert.strictEqual(nomesOssos.length, 9);
    assert.deepStrictEqual(nomesOssos.slice(0, 2), ['SKEL_ROOT', 'SKEL_Pelvis']);
    assert.ok(nomesOssos.includes('SKEL_Head'));
    const ytdXml = fs.readFileSync(await ragetool.paraXml(path.join(tmp, 'p.ytd'), path.join(tmp, 'volta')), 'utf8');
    assert.match(ytdXml, /<Name>p_diffuse<\/Name>[\s\S]*D3DFMT_DXT5/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
