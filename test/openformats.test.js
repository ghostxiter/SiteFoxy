const test = require('node:test');
const assert = require('node:assert');
const { gerarSkel, arquivosOdd, nomesDoSkel, mesh } = require('../src/modelo/openformats');
const { lerMeshOpenFormats } = require('../src/modelo/pesos');
const { gerarDds, solida } = require('../src/modelo/textura');

const item = (nome, tag, i, pai, flags = 'RotX, RotY, RotZ, Unk0') => `<Item>
 <Name>${nome}</Name>
 <Tag value="${tag}" />
 <Index value="${i}" />
 <ParentIndex value="${pai}" />
 <SiblingIndex value="-1" />
 <Flags>${flags}</Flags>
 <Translation x="0.1" y="0" z="${-i / 10}" />
 <Rotation x="0" y="0.7071069" z="0" w="0.70710665" />
 <Scale x="1" y="1" z="1" />
</Item>`;
const skeletonXml = `<Skeleton><Bones>
${item('SKEL_ROOT', 0, 0, -1, 'RotX, RotY, RotZ, TransX, TransY, TransZ, Unk0')}
${item('SKEL_Pelvis', 11816, 1, 0)}
${item('SKEL_L_Thigh', 58271, 2, 1)}
${item('SKEL_Spine0', 23553, 3, 0, 'RotX, RotY, RotZ, ScaleX, ScaleY, ScaleZ')}
</Bones></Skeleton>`;

test('.skel no formato do OpenIV: hierarquia, nomes, tags e flags', () => {
  const s = gerarSkel(skeletonXml);
  assert.match(s, /^Version 165 30\r\n\{\r\n\tDataCRC \d+\r\n\tNumBones 4\r\n\tBone SKEL_ROOT 0\r\n/);
  assert.deepStrictEqual(nomesDoSkel(s), ['SKEL_ROOT', 'SKEL_Pelvis', 'SKEL_L_Thigh', 'SKEL_Spine0']);
  assert.match(s, /\tBone SKEL_ROOT 0\r\n\t\{\r\n\t\tMirrorBoneId 0\r\n\t\tFlags ROT_X ROT_Y ROT_Z TRANS_X TRANS_Y TRANS_Z\r\n/);
  assert.match(s, /\t\tChildren 2\r\n/); // ROOT -> Pelvis, Spine0
  assert.match(s, /Bone SKEL_Spine0 23553\r\n\t+\{\r\n\t+MirrorBoneId 23553\r\n\t+Flags ROT_X ROT_Y ROT_Z SCALE_X SCALE_Y SCALE_Z/);
  assert.match(s, /RotationQuaternion 0\.00000000 0\.70710690 0\.00000000 0\.70710665/);
});

test('.odd/.odr/.mesh: pesos de cada osso, BoneCount e UV no padrão do OpenFormats', () => {
  const v = (pos, uv, indices, pesos) => ({ pos, normal: [0, 0, 1], uv, indices, pesos });
  const geometrias = [{
    shader: 0, triangulos: [0, 1, 2],
    vertices: [v([0, 0, 0], [0.25, 0.75], [2, 1, 0, 0], [204, 51, 0, 0]), v([0.1, 0, 0], [0.5, 0.5], [1, 0, 0, 0], [255, 0, 0, 0]), v([0, 0, 0.1], [1, 0], [3, 0, 0, 0], [255, 0, 0, 0])],
  }];
  // .skel com os ossos em OUTRA ordem: os índices do .mesh seguem o .skel (pelo nome)
  const skel = { nome: 'ped.skel', texto: 'Bone SKEL_ROOT 0\nBone SKEL_Spine0 23553\nBone SKEL_Pelvis 11816\nBone SKEL_L_Thigh 58271\n' };
  const ossosYft = [{ nome: 'SKEL_ROOT', indice: 0 }, { nome: 'SKEL_Pelvis', indice: 1 }, { nome: 'SKEL_L_Thigh', indice: 2 }, { nome: 'SKEL_Spine0', indice: 3 }];
  const { dds } = gerarDds(solida(8, 8, [128, 128, 255, 255]));
  const arqs = arquivosOdd('ped^jbib_000_u', [{
    nome: 'jbib_000_u', difusa: 'jbib_diff_000_a_uni', normal: 'jbib_normal_000', spec: 'jbib_spec_000', geometrias,
    texturas: ['jbib_normal_000', 'jbib_spec_000', 'jbib_diff_000_a_uni'].map((nome) => ({ nome, dds })),
  }], skel, ossosYft);
  const por = Object.fromEntries(arqs.map((a) => [a.nome, a.dados.toString()]));
  assert.deepStrictEqual(Object.keys(por).sort(), ['ped^jbib_000_u.odd', 'ped^jbib_000_u/jbib_000_u.odr', 'ped^jbib_000_u/jbib_000_u/jbib_000_u_high.mesh',
    'ped^jbib_000_u/jbib_normal_000.dds', 'ped^jbib_000_u/jbib_normal_000.otx',
    'ped^jbib_000_u/jbib_spec_000.dds', 'ped^jbib_000_u/jbib_spec_000.otx', 'ped^jbib_000_u/ped.skel'].sort());
  assert.match(por['ped^jbib_000_u.odd'], /\tped\^jbib_000_u\\jbib_000_u\.odr/);
  const odr = por['ped^jbib_000_u/jbib_000_u.odr'];
  assert.match(odr, /ped_default_cutout\.sps/);
  assert.match(odr, /DiffuseSampler \*NULL\*/);
  assert.doesNotMatch(odr, /_diff_/);
  assert.match(odr, /BumpSampler jbib_normal_000\.otx/);
  assert.match(odr, /SpecSampler jbib_spec_000\.otx/);
  assert.match(por['ped^jbib_000_u/jbib_normal_000.otx'], /Image jbib_normal_000\.dds[\s\S]*Levels 2[\s\S]*Usage NORMAL/);
  assert.match(por['ped^jbib_000_u/jbib_spec_000.otx'], /Image jbib_spec_000\.dds[\s\S]*Usage SPECULAR/);
  assert.match(odr, /Skeleton ped\.skel/);
  assert.match(odr, /jbib_000_u\\jbib_000_u_high\.mesh 0/);

  const mesh = por['ped^jbib_000_u/jbib_000_u/jbib_000_u_high.mesh'];
  assert.match(mesh, /Skinned True\r\n\tBoneCount 4\r\n/);
  assert.match(mesh, /VertexDeclaration SBED48839/);
  // lido pelo mesmo leitor do corpo do SKELL
  const [g] = lerMeshOpenFormats(mesh);
  assert.deepStrictEqual(g.triangulos, [0, 1, 2]);
  assert.deepStrictEqual(g.vertices[0].indices, [3, 2, 0, 0]); // Thigh=3 e Pelvis=2 na ordem do .skel
  assert.deepStrictEqual(g.vertices[0].pesos, [0.8, 0.2, 0, 0]);
  assert.deepStrictEqual(g.vertices[2].indices, [1, 0, 0, 0]); // Spine0 = 1 no .skel
  assert.match(mesh, /0\.25000000 -0\.25000000\r\n/); // GIMS lê +0,25, equivalente a V=0,75 no DirectX
  // Edit Vertex Colors: cor 255/129/0 e iluminação 0
  assert.strictEqual(mesh.match(/ \/ 255 129 0 255 \/ 0 0 0 0 \/ /g).length, 3);
  assert.doesNotMatch(mesh, /255 255 255 255/);
});

test('.mesh recusa vértices que perderam o Skin ou os pesos', () => {
  const base = { pos: [0, 0, 0], normal: [0, 0, 1], uv: [0, 0], indices: [0, 0, 0, 0], pesos: [255, 0, 0, 0] };
  assert.throws(() => mesh([{ vertices: [{ ...base, pesos: [0, 0, 0, 0] }], triangulos: [0, 0, 0] }], 1, (i) => i), /pesos de Skin inválidos/);
  assert.throws(() => mesh([{ vertices: [{ ...base, indices: [1, 0, 0, 0] }], triangulos: [0, 0, 0] }], 1, (i) => i), /índice de osso inválido/);
});
