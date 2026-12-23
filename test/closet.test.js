const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { classificar, montarCloset, tipoPeloNome } = require('../src/modelo/pecas');
const { carregarPecas } = require('../src/modelo');
const ragetool = require('../src/modelo/ragetool');

test('tipo pelo nome da peça (palavra inteira, com ou sem acento)', () => {
  const casos = {
    'looks/Cabelo_2.obj': 'cabelo', 'Saia Rosa.obj': 'baixo', 'shorts': 'baixo', 'tênis.obj': 'sapato', 'biquini': 'cima',
    'vestido': 'look', chupeta: 'boca', oculos: 'rosto', orelhas_gato: 'topo_cabeca', chapeu: 'topo_cabeca',
    mochila: 'costas', asas: 'costas', bolsa_transversal: 'costas', pelucia_panda: 'mao', maos: 'maos', cabeca: 'cabeca',
    colar: 'joia', anel: 'anel', RingThirdRight: 'anel', ring_middle_left: 'anel', Earrings: 'joia', Brincos: 'joia', unhas: 'joia', nails: 'joia', pulseira: 'pulseira', BraceletRight: 'pulseira', bracelet_left: 'pulseira',
    Fingernails: 'joia',
    // nomes do The Sims
    Face: 'cabeca', Facepaint: 'cabeca', MouthCrease: 'cabeca', lipringright: 'boca', LipRingRight: 'boca',
    Body: 'corpo', corpo: 'corpo', Body_Top: 'cima', FullBody: 'look', meia_rosa: 'meia', socks: 'meia',
    // maquiagem/rosto do The Sims é cabeça (não "blusa"): vai junto da peça de cima
    Blush: 'cabeca', Lipstick: 'cabeca', Eyeliner: 'cabeca', EyeColor: 'cabeca', Eyelashes: 'cabeca', Teeth: 'cabeca',
  };
  for (const [nome, tipo] of Object.entries(casos)) assert.strictEqual(tipoPeloNome(nome), tipo, nome);
  assert.strictEqual(tipoPeloNome('stop.obj'), null); // "top" dentro de "stop" não conta
  assert.strictEqual(tipoPeloNome('1.obj'), null);
});

// Esqueleto em pé (Z para cima, olhando para +Y), do pé (−1) até a cabeça (−0.2), com boca e olhos
const ossos = [
  ['SKEL_Pelvis', [0, 0, -0.5]], ['SKEL_L_Calf', [0.05, 0, -0.75]], ['SKEL_R_Calf', [-0.05, 0, -0.75]],
  ['SKEL_L_Foot', [0.05, 0, -0.96]], ['SKEL_R_Foot', [-0.05, 0, -0.96]], ['SKEL_L_Toe0', [0.05, 0.05, -0.98]],
  ['SKEL_R_Toe0', [-0.05, 0.05, -0.98]], ['SKEL_Spine2', [0, 0, -0.42]], ['SKEL_Spine3', [0, 0, -0.38]],
  ['SKEL_Neck_1', [0, 0, -0.27]], ['SKEL_Head', [0, 0, -0.21]], ['SKEL_L_Hand', [0.22, 0, -0.46]], ['SKEL_R_Hand', [-0.22, 0, -0.46]],
  ['FB_UpperLipRoot', [0, 0.05, -0.19]], ['FB_L_Eye', [0.02, 0.05, -0.15]], ['FB_R_Eye', [-0.02, 0.05, -0.15]],
].map(([nome, pos], indice) => ({ nome, pos, indice }));
const caixa = (min, max) => ({ min, max });
const peca = (origem, min, max, pasta = 'skin') => ({ origem, caminho: `${pasta}/${origem}`, pasta, caixa: caixa(min, max) });

test('cada look usa a textura do próprio .mtl quando há arquivos com o mesmo nome', () => {
  const arquivos = ['rosa', 'azul'].flatMap((pasta) => [
    { caminho: `${pasta}/1.obj`, dados: Buffer.from('mtllib 1.mtl\nv 0 0 0\nv 0 1 0\nv 1 0 0\nusemtl skin\nf 1 2 3\n') },
    { caminho: `${pasta}/1.mtl`, dados: Buffer.from('newmtl skin\nmap_Kd 1_diffuse.png\n') },
    { caminho: `${pasta}/1_diffuse.png`, dados: Buffer.from(pasta) },
  ]);
  const { pecas } = carregarPecas(arquivos, ossos, { escala: 1, moveZ: 0, rotacao: 0 });
  assert.strictEqual(pecas.length, 2);
  for (const p of pecas) assert.strictEqual(p.grupos[0].tex.dados.toString(), p.pasta);
});

test('tipo pela posição no corpo', () => {
  const pecas = classificar([
    peca('corpo', [-0.3, -0.1, -0.99], [0.3, 0.1, -0.07]),
    peca('cabelo', [-0.1, -0.1, -0.27], [0.1, 0.1, -0.07]),
    peca('cima', [-0.2, -0.1, -0.52], [0.2, 0.1, -0.27]),
    peca('baixo', [-0.2, -0.1, -0.85], [0.2, 0.1, -0.5]),
    peca('sapatos', [-0.1, -0.1, -0.99], [0.1, 0.1, -0.86]),
    peca('laco', [-0.02, -0.02, -0.08], [0.02, 0.02, -0.03]), // acima da cabeça
    peca('chupeta', [-0.015, 0.05, -0.2], [0.015, 0.07, -0.18]), // boca
    peca('oculos', [-0.04, 0.05, -0.16], [0.04, 0.07, -0.14]), // rosto
    peca('mochila', [-0.1, -0.15, -0.45], [0.1, -0.06, -0.3]), // costas
    peca('pelucia', [-0.25, -0.03, -0.49], [-0.19, 0.03, -0.43]), // na mão
    peca('bolsa_mao', [-0.4, -0.06, -0.62], [-0.2, 0.06, -0.44]), // objeto grande segurado, para fora do corpo
    peca('vestido_tq', [-0.2, -0.1, -0.8], [0.2, 0.1, -0.36]), // vestido tomara que caia (não chega no pescoço)
    peca('colar', [-0.008, 0.014, -0.30], [0.008, 0.03, -0.28]),
    peca('unhas', [-0.24, -0.004, -0.474], [-0.231, 0.004, -0.466]),
    peca('brinco', [0.056, -0.004, -0.204], [0.064, 0.004, -0.196]),
  ].map((p) => ({ ...p, nomeTipo: 'x' })), ossos); // nome genérico: só a posição decide
  assert.deepStrictEqual(Object.fromEntries(pecas.map((p) => [p.origem, p.tipo])), {
    corpo: 'look', cabelo: 'cabelo', cima: 'cima', baixo: 'baixo', sapatos: 'sapato', laco: 'topo_cabeca', chupeta: 'boca',
    oculos: 'rosto', mochila: 'costas', pelucia: 'mao', bolsa_mao: 'mao', vestido_tq: 'look',
    colar: 'joia', unhas: 'joia', brinco: 'joia',
  });
});

test('o formato da peça manda mais que o nome: roupa de corpo inteiro vai para jbib mesmo com nome de sapato', () => {
  const [p] = classificar([{ ...peca('x', [-0.3, -0.1, -0.99], [0.3, 0.1, -0.3]), nomesTipo: ['shoes_outfit'] }], ossos);
  assert.strictEqual(p.tipo, 'look');
});

// Como o bot faz: arquivo solto = conjunto próprio; peças de uma mesma pasta/arquivo = mesmo conjunto.
const tipos = (lista) => lista.map(([origem, tipo, pasta]) => ({ origem, tipo, pasta: pasta || 'skin', conjunto: pasta || origem, caminho: origem }));
const resumo = (mapa) => Object.fromEntries([...mapa].map(([c, e]) => [c, e.map((x) => (x.vazio ? '-' : x.pecas.map((p) => p.origem).join('+')))]));

test('closet V1: cada look troca tudo (pasta = um look)', () => {
  const r = montarCloset(tipos([['cabelo.obj', 'cabelo', 'look1'], ['vestido.obj', 'look', 'look1'], ['saia.obj', 'baixo', 'look2']]), 'v1');
  assert.deepStrictEqual(resumo(r), { 0: ['-'], 4: ['cabelo.obj+vestido.obj', 'saia.obj'] });
});

// Um look com uma peça de cada tipo (mesmo conjunto)
const lookCompleto = tipos([
  ['blusa', 'cima', 'L'], ['saia', 'baixo', 'L'], ['tenis', 'sapato', 'L'], ['cabelo', 'cabelo', 'L'], ['laco', 'topo_cabeca', 'L'],
  ['chupeta', 'boca', 'L'], ['oculos', 'rosto', 'L'], ['mochila', 'costas', 'L'], ['urso', 'mao', 'L'], ['estrela', 'outro', 'L'],
  ['cabeca', 'cabeca', 'L'], ['maos', 'maos', 'L'], ['corpo', 'corpo', 'L'], ['colar', 'joia', 'L'], ['unhas', 'joia', 'L'],
  ['anel', 'anel', 'L'], ['pulseira', 'pulseira', 'L'],
]);

test('closet V1: acessórios (anel, pulseira…) junto da roupa; só a cabeça única fica separada no accs', () => {
  assert.deepStrictEqual(resumo(montarCloset(lookCompleto, 'v1')), {
    0: ['-'],
    4: ['blusa+saia+tenis+cabelo+laco+chupeta+oculos+mochila+urso+estrela+anel+pulseira+maos+corpo+colar+unhas'], // o look
    8: ['cabeca'], // accs: a cabeça (sem "sem peça")
  });
});

test('closet V2: roupa no jbib, cabelo no berd, acessórios em task/decl/teef/lowr/hand/feet, cabeça no accs', () => {
  assert.deepStrictEqual(resumo(montarCloset(lookCompleto, 'v2')), {
    0: ['-'],
    1: ['cabelo'], // berd: cabelo começa no 000
    4: ['-', 'mochila'], // lowr: mochila/asas
    5: ['-', 'urso', 'anel'], // hand: objeto na mão e anéis
    6: ['-', 'estrela'], // feet: qualquer outro item
    7: ['-', 'oculos'], // teef: rosto
    8: ['cabeca'], // accs: a cabeça única
    9: ['-', 'laco'], // task: acima da cabeça
    10: ['-', 'chupeta', 'pulseira'], // decl: boca e pulseiras
    11: ['blusa+saia+tenis+maos+corpo+colar+unhas'], // jbib: a roupa, com mãos, corpo e joias
  });
});

test('closet V3: parte de cima no jbib, de baixo no lowr, mochila no accs, cabeça e outros no uppr', () => {
  assert.deepStrictEqual(resumo(montarCloset(lookCompleto, 'v3')), {
    0: ['-'],
    1: ['cabelo'], // berd: cabelo começa no 000
    3: ['cabeca', 'estrela+cabeca'], // uppr: a cabeça no 000; outros itens levam a cabeça junto
    4: ['saia'], // lowr: parte de baixo (roupa começa no 000)
    5: ['-', 'urso', 'anel'], // hand: objeto na mão e anéis
    6: ['tenis'], // feet: sapatos
    7: ['-', 'oculos'], // teef
    8: ['-', 'mochila'], // accs: mochila/asas
    9: ['-', 'laco'], // task
    10: ['-', 'chupeta', 'pulseira'], // decl: boca e pulseiras
    11: ['blusa+maos+corpo+colar+unhas'], // jbib: parte de cima + mãos, corpo e joias
  });
});

test('uma cabeça só para todas as roupas (malha do 1º look) com uma textura por look; anel/pulseira separados no V2/V3', () => {
  const obj = (nome, tipo, look) => ({ origem: `${look} › ${nome}`, tipo, conjunto: look, pasta: '.', arquivoUnico: false });
  const pecas = [
    obj('Top', 'cima', '1.obj'), obj('Head', 'cabeca', '1.obj'), obj('Face', 'cabeca', '1.obj'),
    obj('Top', 'cima', '2.obj'), obj('Head', 'cabeca', '2.obj'), obj('RingThirdRight', 'anel', '2.obj'),
    obj('BraceletRight', 'pulseira', '2.obj'), obj('Top', 'cima', '3.obj'), obj('Head', 'cabeca', '3.obj'),
  ];
  for (const [closet, comp] of [['v1', 8], ['v2', 8], ['v3', 3]]) {
    const r = montarCloset(pecas.map((p) => ({ ...p })), closet);
    const [cab] = r.get(comp);
    assert.deepStrictEqual(cab.pecas.map((p) => p.origem), ['1.obj › Head', '1.obj › Face'], closet);
    // texturas b e c = cabeça do 2.obj e do 3.obj
    assert.deepStrictEqual(cab.texturasExtras.map((ps) => ps.map((p) => p.origem)), [['2.obj › Head'], ['3.obj › Head']], closet);
    assert.match(cab.rotulo, /texturas: a = 1\.obj, b = 2\.obj, c = 3\.obj/);
    assert.deepStrictEqual(r.deixadas, [], closet);
    if (closet === 'v1') {
      assert.ok(!r.has(5) && !r.has(10), 'V1: anel e pulseira ficam no look');
      assert.match(resumo(r)[4][1], /RingThirdRight.*BraceletRight|BraceletRight.*RingThirdRight/);
    } else {
      assert.deepStrictEqual(resumo(r)[5], ['-', '2.obj › RingThirdRight'], closet);
      assert.deepStrictEqual(resumo(r)[10], ['-', '2.obj › BraceletRight'], closet);
    }
  }
});

test('"cabeça" que desce abaixo do pescoço (Blush do The Sims = tronco/braços) vira corpo, não fica na cabeça', () => {
  const [blush, head] = classificar([
    { ...peca('x', [-0.31, -0.1, -0.53], [0.31, 0.1, -0.25]), nomesTipo: ['Blush'] },
    { ...peca('y', [-0.08, -0.08, -0.269], [0.08, 0.08, -0.07]), nomesTipo: ['Head'] },
  ], ossos);
  assert.strictEqual(blush.tipo, 'corpo');
  assert.strictEqual(head.tipo, 'cabeca');
});

test('closet V3: cada parte de cima leva o corpo junto (o corpo não fica separado)', () => {
  const r = montarCloset(tipos([['blusa', 'cima', 'L'], ['jaqueta', 'cima', 'L'], ['body', 'corpo', 'L'], ['saia', 'baixo', 'L']]), 'v3');
  assert.deepStrictEqual(resumo(r)[11], ['blusa+body', 'jaqueta+body']);
  assert.deepStrictEqual(resumo(r)[4], ['saia']);
});

test('closet V3: o corpo de um look nunca vai para a parte de cima de outro look', () => {
  const r = montarCloset(tipos([
    ['A-blusa', 'cima', 'A'], ['A-body', 'corpo', 'A'], // look A traz o corpo dele
    ['B-jaqueta', 'cima', 'B'], ['B-colar', 'joia', 'B'], // look B não traz corpo
  ]), 'v3');
  assert.deepStrictEqual(resumo(r)[11], ['A-blusa+A-body', 'B-jaqueta+B-colar']);
});

test('V3: meia vai junto da parte de baixo do mesmo look (não do sapato)', () => {
  const r = montarCloset(tipos([
    ['A-saia', 'baixo', 'A'], ['A-meia', 'meia', 'A'], ['A-tenis', 'sapato', 'A'],
    ['B-calca', 'baixo', 'B'], ['B-bota', 'sapato', 'B'],
  ]), 'v3');
  assert.deepStrictEqual(resumo(r)[4], ['A-saia+A-meia', 'B-calca']);
  assert.deepStrictEqual(resumo(r)[6], ['A-tenis', 'B-bota']);
});

test('V3: look sem calça — a meia vai junto do vestido do mesmo .obj, nunca do sapato nem sozinha', () => {
  const r = montarCloset(tipos([
    ['A-vestido', 'look', 'A'], ['A-meia', 'meia', 'A'], ['A-tenis', 'sapato', 'A'],
    ['B-calca', 'baixo', 'B'], ['B-bota', 'sapato', 'B'],
  ]), 'v3');
  assert.deepStrictEqual(resumo(r)[4], ['B-calca']);
  assert.deepStrictEqual(resumo(r)[11], ['A-vestido+A-meia']);
  assert.deepStrictEqual(resumo(r)[6], ['A-tenis', 'B-bota']);
});

test('V3: corpo sem parte de cima no mesmo look fica de fora (nada de slot com corpo pelado)', () => {
  const r = montarCloset(tipos([['A-body', 'corpo', 'A'], ['B-blusa', 'cima', 'B'], ['B-saia', 'baixo', 'B']]), 'v3');
  assert.deepStrictEqual(resumo(r)[11], ['B-blusa']);
  assert.strictEqual(r.deixadas.length, 1);
  assert.match(r.deixadas[0], /A-body/);
});

test('look do The Sims sem Top/Bottom: o "Body" é a roupa de corpo inteiro e leva as joias e a meia dele', () => {
  const obj = (nome, tipo, look) => ({ origem: `${look} › ${nome}`, tipo, conjunto: look, pasta: '.', arquivoUnico: false });
  const pecas = [
    obj('Top', 'cima', '1.obj'), obj('Bottom', 'baixo', '1.obj'), obj('Earrings', 'joia', '1.obj'), obj('Head', 'cabeca', '1.obj'),
    obj('Body', 'corpo', '2.obj'), obj('Shoes', 'sapato', '2.obj'), obj('Hair', 'cabelo', '2.obj'), obj('Socks', 'meia', '2.obj'),
    obj('Earrings', 'joia', '2.obj'), obj('Head', 'cabeca', '2.obj'),
    obj('Top', 'cima', '3.obj'),
  ];
  for (const closet of ['v2', 'v3']) {
    const r = montarCloset(pecas.map((p) => ({ ...p })), closet);
    assert.deepStrictEqual(r.deixadas, [], closet); // a cabeça do 2.obj vira a textura b
    const jbib = resumo(r)[11];
    assert.ok(jbib.some((v) => v.includes('2.obj › Body') && v.includes('2.obj › Earrings') && v.includes('2.obj › Socks')), `${closet}: ${jbib}`);
    assert.ok(!jbib.some((v) => v.startsWith('1.obj') && v.includes('2.obj')), `${closet}: nada do 2.obj no look 1`);
  }
  // V3: na ordem dos looks, a meia junto do Body (que cobre as pernas) e nada no sapato
  const v3 = resumo(montarCloset(pecas.map((p) => ({ ...p })), 'v3'));
  assert.deepStrictEqual(v3[11], ['1.obj › Top+1.obj › Earrings', '2.obj › Body+2.obj › Socks+2.obj › Earrings', '3.obj › Top']);
  assert.deepStrictEqual(v3[6], ['2.obj › Shoes']);
  assert.deepStrictEqual(v3[3], ['1.obj › Head']);
});

test('peças em arquivos separados na mesma pasta formam o mesmo look; peças de um .obj com várias peças não saem dele', () => {
  // arquivos soltos (blusa.obj, body.obj) na mesma pasta: o corpo vai na blusa
  const soltos = tipos([['blusa.obj', 'cima'], ['body.obj', 'corpo'], ['saia.obj', 'baixo']]).map((p) => ({ ...p, pasta: 'skin' }));
  assert.deepStrictEqual(resumo(montarCloset(soltos, 'v3'))[11], ['blusa.obj+body.obj']);
  // corpo dentro de um .obj com várias peças (look2) não vai para a blusa de outro .obj (look1)
  const objs = [
    { origem: 'look1 › top', tipo: 'cima', conjunto: 'look1.obj', pasta: '.', arquivoUnico: false },
    { origem: 'look2 › body', tipo: 'corpo', conjunto: 'look2.obj', pasta: '.', arquivoUnico: false },
  ];
  assert.deepStrictEqual(resumo(montarCloset(objs, 'v3'))[11], ['look1 › top']);
});

test('Acessórios + Cabelos: só cabelo e acessórios (roupa e corpo ficam de fora)', () => {
  const r = montarCloset(lookCompleto, 'acc');
  assert.deepStrictEqual(resumo(r), {
    1: ['cabelo'], 4: ['-', 'mochila'], 5: ['-', 'urso', 'anel'], 6: ['-', 'estrela', 'colar', 'unhas'],
    7: ['-', 'oculos'], 9: ['-', 'laco'], 10: ['-', 'chupeta', 'pulseira'],
  });
  assert.ok(!r.has(0), 'acessórios não devem criar o componente head');
  assert.ok(r.deixadas.some((d) => d.startsWith('cabeca')));
  assert.ok(r.deixadas.some((d) => d.startsWith('blusa')));
});

test('closet V1 sem cabelo: o cabelo sai do look', () => {
  const pecas = tipos([['vestido', 'look', 'L'], ['hair', 'cabelo', 'L'], ['colar', 'joia', 'L']]);
  assert.deepStrictEqual(resumo(montarCloset(pecas, 'v1s')), { 0: ['-'], 4: ['vestido+colar'] });
  assert.deepStrictEqual(resumo(montarCloset(pecas, 'v1')), { 0: ['-'], 4: ['vestido+hair+colar'] });
});

test('closet V1: cada look troca tudo (pasta = um look)', () => {
  const r = montarCloset(tipos([['cabelo.obj', 'cabelo', 'look1'], ['vestido.obj', 'look', 'look1'], ['saia.obj', 'baixo', 'look2']]), 'v1');
  assert.deepStrictEqual(resumo(r), { 0: ['-'], 4: ['cabelo.obj+vestido.obj', 'saia.obj'] });
});

test('joias, cabeça e mãos vão junto da peça de cima do MESMO look', () => {
  const pecas = (look) => tipos([
    [`${look}-blusa`, 'cima', look], [`${look}-saia`, 'baixo', look], [`${look}-colar`, 'joia', look], [`${look}-maos`, 'maos', look],
  ]);
  const todas = [...pecas('a'), ...pecas('b')];
  assert.deepStrictEqual(resumo(montarCloset(todas, 'v3'))[11], ['a-blusa+a-colar+a-maos', 'b-blusa+b-colar+b-maos']);
  assert.deepStrictEqual(resumo(montarCloset(todas, 'v2'))[11], ['a-blusa+a-saia+a-colar+a-maos', 'b-blusa+b-saia+b-colar+b-maos']);
  // V3 com vestido (sem blusa): vão no vestido, que também é parte de cima (jbib)
  const vestido = tipos([['vestido', 'look', 'x'], ['brinco', 'joia', 'x']]);
  assert.deepStrictEqual(resumo(montarCloset(vestido, 'v3'))[11], ['vestido+brinco']);
});

// .ymt mínimo (1 componente) para servir de base do SKELL
const YMT_BASE = `<?xml version="1.0" encoding="UTF-8"?>
<CPedVariationInfo>
 <bHasTexVariations value="false" />
 <bHasDrawblVariations value="false" />
 <bHasLowLODs value="false" />
 <bIsSuperLOD value="false" />
 <availComp>0 255 255 255 255 255 255 255 255 255 255 255</availComp>
 <aComponentData3 itemType="CPVComponentData">
  <Item>
   <numAvailTex value="1" />
   <aDrawblData3 itemType="CPVDrawblData">
    <Item>
     <propMask value="17" />
     <numAlternatives value="0" />
     <aTexData itemType="CPVTextureData">
      <Item><texId value="1" /><distribution value="255" /></Item>
     </aTexData>
     <clothData><ownsCloth value="false" /></clothData>
    </Item>
   </aDrawblData3>
  </Item>
 </aComponentData3>
 <aSelectionSets itemType="CPedSelectionSet" />
 <compInfos itemType="CComponentInfo">
  <Item>
   <pedXml_audioID>none</pedXml_audioID>
   <pedXml_audioID2>none</pedXml_audioID2>
   <pedXml_expressionMods>0 0 0 0 0</pedXml_expressionMods>
   <flags value="0" />
   <inclusions>0</inclusions>
   <exclusions>0</exclusions>
   <pedXml_vfxComps>PV_COMP_HEAD</pedXml_vfxComps>
   <pedXml_flags value="0" />
   <pedXml_compIdx value="0" />
   <pedXml_drawblIdx value="0" />
  </Item>
 </compInfos>
 <propInfo>
  <numAvailProps value="0" />
  <aPropMetaData itemType="CPedPropMetaData" />
  <aAnchors itemType="CAnchorProps" />
 </propInfo>
 <dlcName />
</CPedVariationInfo>
`;

test('.ymt streamado com só os componentes usados', { skip: !ragetool.disponivel() && 'rage-tool não compilado' }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ymt-teste-'));
  try {
    fs.writeFileSync(path.join(tmp, 'base.ymt.xml'), YMT_BASE);
    await ragetool.deXml(path.join(tmp, 'base.ymt.xml'), path.join(tmp, 'base.ymt'));
    await ragetool.ymtGerar(path.join(tmp, 'base.ymt'), { 0: 1, 2: 2, 11: 3 }, path.join(tmp, 'ped.ymt'));
    const x = fs.readFileSync(await ragetool.paraXml(path.join(tmp, 'ped.ymt'), path.join(tmp, 'volta')), 'utf8');
    assert.match(x, /<bHasTexVariations value="true" \/>/);
    assert.match(x, /<bHasDrawblVariations value="true" \/>/);
    assert.match(x, /<availComp>0 255 1 255 255 255 255 255 255 255 255 2<\/availComp>/);
    const infos = [...x.matchAll(/<pedXml_compIdx value="(\d+)" \/>\s*<pedXml_drawblIdx value="(\d+)"/g)].map((m) => `${m[1]}.${m[2]}`);
    assert.deepStrictEqual(infos, ['0.0', '2.0', '2.1', '11.0', '11.1', '11.2']);
    assert.deepStrictEqual([...new Set([...x.matchAll(/<propMask value="(\d+)"/g)].map((m) => m[1]))], ['1']); // "_u"
    assert.deepStrictEqual([...new Set([...x.matchAll(/<texId value="(\d+)"/g)].map((m) => m[1]))], ['0']); // "uni"

    // Não streamado: mesmas peças, flags de variação desligadas
    await ragetool.ymtGerar(path.join(tmp, 'base.ymt'), { 0: 1, 4: 2 }, path.join(tmp, 'emp.ymt'), false);
    const e = fs.readFileSync(await ragetool.paraXml(path.join(tmp, 'emp.ymt'), path.join(tmp, 'volta2')), 'utf8');
    assert.match(e, /<bHasTexVariations value="false" \/>/);
    assert.match(e, /<bHasDrawblVariations value="false" \/>/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
