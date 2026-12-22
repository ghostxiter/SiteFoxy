// Monta os XMLs no formato do CodeWalker para .ydd (modelos) e .ytd (texturas).

const f = (n) => (Math.abs(n) < 1e-7 ? '0' : Number(n.toFixed(7)).toString());
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Shader "ped" com o parameter set "ped_default_cutout" (o alfa da textura recorta: o que foi apagado da
 * textura some no jogo). Parâmetros na ordem que o jogo espera (mesma ordem exportada pelo OpenIV).
 * RenderBucket 3 = cutout.
 */
function shaderPed({ difusa, normal, spec }) {
  return `    <Item>
     <Name>ped</Name>
     <FileName>ped_default_cutout.sps</FileName>
     <RenderBucket value="3" />
     <Parameters>
      <Item name="DiffuseSampler" type="Texture">
       <Name>${esc(difusa)}</Name>
      </Item>
      <Item name="VolumeSampler" type="Texture" />
      <Item name="BumpSampler" type="Texture">
       <Name>${esc(normal)}</Name>
      </Item>
      <Item name="SpecSampler" type="Texture">
       <Name>${esc(spec)}</Name>
      </Item>
      <Item name="envEffFatThickness" type="Vector" x="25" y="25" z="0" w="0" />
      <Item name="SpecMapIntMask" type="Vector" x="1" y="0" z="0" w="0" />
      <Item name="SpecularIntensityMult" type="Vector" x="0.125" y="0" z="0" w="0" />
      <Item name="SpecularFalloffMult" type="Vector" x="100" y="0" z="0" w="0" />
      <Item name="SpecularFresnel" type="Vector" x="0.97" y="0" z="0" w="0" />
      <Item name="Bumpiness" type="Vector" x="1" y="0" z="0" w="0" />
      <Item name="DetailSettings" type="Vector" x="0.1" y="0.75" z="40" w="0" />
     </Parameters>
    </Item>`;
}

/**
 * Cores de vértice de toda peça, como no "Edit Vertex Colors" do 3ds Max:
 * Colour0 = Color R 255 G 129 B 0 (H 22 S 255 V 255) com alfa opaco.
 * Colour1 = Illumination zerada nos quatro canais, inclusive alfa.
 */
const COR_VERTICE = '255 129 0 255';
const ILUMINACAO = '0 0 0 0';

/**
 * @param {{pos:number[], normal:number[], uv:number[], indices:number[], pesos:number[]}[]} vertices
 * @param {number[]} triangulos
 */
function geometria(shaderIndex, vertices, triangulos, totalOssos) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const linhas = vertices.map((v) => {
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], v.pos[i]); max[i] = Math.max(max[i], v.pos[i]); }
    return `${v.pos.map(f).join(' ')}   ${v.pesos.join(' ')}   ${v.indices.join(' ')}   ${v.normal.map(f).join(' ')}   ${COR_VERTICE}   ${ILUMINACAO}   ${f(v.uv[0])} ${f(v.uv[1])}`;
  });
  const idx = [];
  for (let i = 0; i < triangulos.length; i += 24) idx.push(`        ${triangulos.slice(i, i + 24).join(' ')}`);
  const xml = `        <Item>
         <ShaderIndex value="${shaderIndex}" />
         <BoundingBoxMin x="${f(min[0])}" y="${f(min[1])}" z="${f(min[2])}" w="0" />
         <BoundingBoxMax x="${f(max[0])}" y="${f(max[1])}" z="${f(max[2])}" w="0" />
         <BoneIDs>${Array.from({ length: totalOssos }, (_, i) => i).join(', ')}</BoneIDs>
         <VertexBuffer>
          <Flags value="0" />
          <Layout type="GTAV1">
           <Position />
           <BlendWeights />
           <BlendIndices />
           <Normal />
           <Colour0 />
           <Colour1 />
           <TexCoord0 />
          </Layout>
          <Data>
${linhas.map((l) => `           ${l}`).join('\n')}
          </Data>
         </VertexBuffer>
         <IndexBuffer>
          <Data>
${idx.join('\n')}
          </Data>
         </IndexBuffer>
        </Item>`;
  return { xml, min, max };
}

/** Itens de textura no formato do CodeWalker (usado no .ytd e nas texturas embutidas do .ydd). */
const itensTextura = (texturas, ind) => texturas.map((t) => `${ind}<Item>
${ind} <Name>${esc(t.nome)}</Name>
${ind} <Unk32 value="128" />
${ind} <Usage>DEFAULT</Usage>
${ind} <UsageFlags>UNK24</UsageFlags>
${ind} <ExtraFlags value="0" />
${ind} <Width value="${t.w}" />
${ind} <Height value="${t.h}" />
${ind} <MipLevels value="${t.niveis}" />
${ind} <Format>D3DFMT_DXT5</Format>
${ind} <FileName>${esc(t.nome)}.dds</FileName>
${ind}</Item>`).join('\n');

/**
 * Um drawable (ex.: lowr_000_u) com várias geometrias.
 * Unknown1 do modelo = nº de ossos do skin ("BoneCount" no .odd do OpenIV), igual ao corpo do SKELL (104):
 * com 0, o .odd sai com BoneCount 0 e, reimportado, a malha deforma no jogo.
 * @param {{ nome: string, shaders: object[], geometrias: {shader:number, vertices:object[], triangulos:number[]}[],
 *   skeletonXml?: string, totalOssos: number, texturasEmbutidas?: {nome:string, w:number, h:number, niveis:number}[] }} d
 */
function drawable(d) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const geoms = d.geometrias.map((g) => {
    const r = geometria(g.shader, g.vertices, g.triangulos, d.totalOssos);
    for (let i = 0; i < 3; i++) { min[i] = Math.min(min[i], r.min[i]); max[i] = Math.max(max[i], r.max[i]); }
    return r.xml;
  });
  const centro = min.map((v, i) => (v + max[i]) / 2);
  const raio = Math.hypot(max[0] - centro[0], max[1] - centro[1], max[2] - centro[2]);
  return `  <Item>
   <Name>${esc(d.nome)}</Name>
   <BoundingSphereCenter x="${f(centro[0])}" y="${f(centro[1])}" z="${f(centro[2])}" />
   <BoundingSphereRadius value="${f(raio)}" />
   <BoundingBoxMin x="${f(min[0])}" y="${f(min[1])}" z="${f(min[2])}" />
   <BoundingBoxMax x="${f(max[0])}" y="${f(max[1])}" z="${f(max[2])}" />
   <LodDistHigh value="9998" />
   <LodDistMed value="9998" />
   <LodDistLow value="9998" />
   <LodDistVlow value="9998" />
   <FlagsHigh value="1" />
   <FlagsMed value="0" />
   <FlagsLow value="0" />
   <FlagsVlow value="0" />
   <ShaderGroup>
${d.texturasEmbutidas?.length ? `    <TextureDictionary>\n${itensTextura(d.texturasEmbutidas, '     ')}\n    </TextureDictionary>\n` : ''}    <Shaders>
${d.shaders.map(shaderPed).join('\n')}
    </Shaders>
   </ShaderGroup>
${d.skeletonXml ? d.skeletonXml.replace(/^/gm, '   ') : ''}
   <DrawableModelsHigh>
    <Item>
     <RenderMask value="255" />
     <Flags value="1" />
     <HasSkin value="1" />
     <BoneIndex value="0" />
     <Unknown1 value="${Math.min(255, d.totalOssos)}" />
     <Geometries>
${geoms.join('\n')}
     </Geometries>
    </Item>
   </DrawableModelsHigh>
  </Item>`;
}

const ydd = (drawables) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<DrawableDictionary>\n${drawables.map(drawable).join('\n')}\n</DrawableDictionary>\n`;

/** @param {{nome: string, w: number, h: number, niveis: number}[]} texturas */
const ytd = (texturas) => `<?xml version="1.0" encoding="UTF-8"?>
<TextureDictionary>
${itensTextura(texturas, ' ')}
</TextureDictionary>
`;

module.exports = { ydd, ytd, COR_VERTICE, ILUMINACAO };
