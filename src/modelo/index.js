// Cria o ped completo e STREAMADO a partir de uma skin do The Sims (.obj + texturas) e de um SKELL
// (.yft com o esqueleto + .ymt). Cada variação de cada componente vira um par de arquivos:
//   <ped>^lowr_000_u.ydd  +  <ped>^lowr_diff_000_a_uni.ytd
// e o .ymt é gerado com exatamente as peças que existem (closet V1, V2 ou V3).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { lerObj, lerMtl } = require('./obj');
const { lerEsqueleto, frenteDoPed } = require('./esqueleto');
const { prepararOssos, calcularPesos } = require('./rig');
const { transferirPesos } = require('./pesos');
const { classificar, montarCloset, NOMES_COMP, categoria, TIPOS } = require('./pecas');
const textura = require('./textura');
const xml = require('./xml');
const ragetool = require('./ragetool');
const { arquivosOdd, gerarSkel, nomesDoSkel } = require('./openformats');

class ErroModelo extends Error {}

const MAX_VERTICES_GEOMETRIA = 65000;
const EXT_IMAGEM = /\.(png|jpe?g)$/i;
const base = (c) => path.basename(c).replace(/\.[^.]+$/, '').toLowerCase();
const tres = (n) => String(n).padStart(3, '0');

/** Acha a textura de cada grupo do .obj: pelo .mtl, pelo nome do arquivo ou a única do pacote. */
function acharTextura(objCaminho, material, mtl, imagens) {
  const pasta = path.dirname(objCaminho);
  // Looks em subpastas diferentes costumam repetir "1_diffuse.png".
  const porNome = (nome) => {
    const esperado = path.resolve(pasta, nome).toLowerCase();
    const mesmoNome = imagens.filter((i) => path.basename(i.caminho).toLowerCase() === path.basename(nome).toLowerCase());
    return mesmoNome.find((i) => path.resolve(i.caminho).toLowerCase() === esperado)
      || mesmoNome.find((i) => path.dirname(i.caminho) === pasta) || mesmoNome[0];
  };
  if (mtl[material]) {
    const achada = porNome(mtl[material]);
    if (achada) return achada;
  }
  const b = base(objCaminho);
  const candidatas = [
    ...imagens.filter((i) => path.dirname(i.caminho) === pasta && base(i.caminho) === `${b}_diffuse`),
    ...imagens.filter((i) => path.dirname(i.caminho) === pasta && base(i.caminho) === b),
    ...imagens.filter((i) => base(i.caminho) === `${b}_diffuse`),
    ...imagens.filter((i) => base(i.caminho) === b),
    ...imagens.filter((i) => base(i.caminho).startsWith(`${b}_`) && /diff|color|albedo|base/i.test(i.caminho)),
    ...imagens.filter((i) => path.dirname(i.caminho) === pasta && /diff|color|albedo|base/i.test(i.caminho)),
  ];
  return candidatas[0] || (imagens.length === 1 ? imagens[0] : null);
}

function normalizar(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Normais suaves por vértice, quando o .obj não traz normais. */
function calcularNormais(posicoes, faces) {
  const acc = posicoes.map(() => [0, 0, 0]);
  for (const f of faces) {
    const [a, b, c] = f.map((v) => posicoes[v[0]]);
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const v of f) for (let i = 0; i < 3; i++) acc[v[0]][i] += n[i];
  }
  return acc.map(normalizar);
}

/**
 * Transformação Sims -> GTA. O The Sims exporta com Y para cima e o personagem olhando para +Z;
 * o GTA usa Z para cima e cada SKELL olha para um lado (deduzido pelo esqueleto).
 */
function criarTransformacao(todasPosicoes, { frente, escala, moveZ, rotacaoExtra }) {
  const ext = [0, 1, 2].map((i) => {
    let mn = Infinity, mx = -Infinity;
    for (const p of todasPosicoes) { mn = Math.min(mn, p[i]); mx = Math.max(mx, p[i]); }
    return mx - mn;
  });
  const yUp = ext[1] >= ext[2];
  // Base: Y-up (+Z frente) -> (-x, z, y) olha para +Y. Z-up (estilo Blender) já olha para -Y.
  const frenteBase = yUp ? [0, 1] : [0, -1];
  const ang = Math.atan2(frente[1], frente[0]) - Math.atan2(frenteBase[1], frenteBase[0]) + (rotacaoExtra * Math.PI) / 180;
  const c = Math.cos(ang), s = Math.sin(ang);
  const girar = (p) => {
    const [x, y, z] = yUp ? [-p[0], p[2], p[1]] : p;
    return [x * c - y * s, x * s + y * c, z];
  };
  return {
    yUp,
    posicao: (p) => {
      const g = girar(p);
      return [g[0] * escala, g[1] * escala, g[2] * escala + moveZ];
    },
    normal: (n) => normalizar(girar(n)),
  };
}

/** Lê o esqueleto do SKELL (via rage-tool). */
async function lerEsqueletoDoYft(yft, tmp) {
  fs.writeFileSync(path.join(tmp, 'skell.yft'), yft);
  const yftXml = fs.readFileSync(await ragetool.paraXml(path.join(tmp, 'skell.yft'), path.join(tmp, 'skell')), 'utf8');
  const esq = lerEsqueleto(yftXml);
  if (esq.ossos.length > 255) throw new ErroModelo('O esqueleto do SKELL tem mais de 255 ossos.');
  return esq;
}

/** Ossos do .yft (com pasta temporária própria). */
async function ossosDoYft(yft) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ped-'));
  try {
    return (await lerEsqueletoDoYft(yft, tmp)).ossos;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * Lê os .obj, já posicionados no espaço do ped, e identifica cada peça.
 * @returns {{ pecas: object[], avisos: string[], transf: object }}
 */
function carregarPecas(arquivos, ossos, { escala, moveZ, rotacao }) {
  const avisos = [];
  const objs = arquivos.filter((a) => /\.obj$/i.test(a.caminho))
    .sort((a, b) => a.caminho.localeCompare(b.caminho, 'pt-BR', { numeric: true, sensitivity: 'base' }));
  if (!objs.length) throw new ErroModelo('Não encontrei nenhum arquivo .obj na skin.');
  if (objs.length > 150) throw new ErroModelo('Mais de 150 peças (.obj) num envio só. Divida em mais pedidos.');
  const imagens = arquivos.filter((a) => EXT_IMAGEM.test(a.caminho));
  const mtls = arquivos.filter((a) => /\.mtl$/i.test(a.caminho)).map((a) => ({ caminho: a.caminho, mapa: lerMtl(a.dados.toString('utf8')) }));
  const mtlGeral = Object.assign({}, ...mtls.map((m) => m.mapa));
  // Cada .obj usa o .mtl dele (pelo "mtllib" ou pelo mesmo nome): o The Sims repete nomes de material entre arquivos.
  const mtlDo = (objArquivo, obj) => {
    const nomes = new Set([...obj.mtllibs.map((n) => path.basename(n).toLowerCase()), `${base(objArquivo.caminho)}.mtl`]);
    const proprios = mtls.filter((m) => nomes.has(path.basename(m.caminho).toLowerCase())
      && path.dirname(m.caminho) === path.dirname(objArquivo.caminho));
    return proprios.length ? Object.assign({}, ...proprios.map((m) => m.mapa)) : mtlGeral;
  };

  const lidos = [];
  for (const o of objs) {
    const obj = lerObj(o.dados.toString('utf8'));
    if (!obj.posicoes.length || !obj.grupos.length) { avisos.push(`${path.basename(o.caminho)} está vazio.`); continue; }
    lidos.push({ arquivo: o, obj });
  }
  if (!lidos.length) throw new ErroModelo('Os arquivos .obj não têm faces.');

  // Orientação calculada com todas as peças juntas, para ficarem alinhadas entre si.
  const transf = criarTransformacao(lidos.flatMap((l) => l.obj.posicoes), {
    frente: frenteDoPed(ossos), escala, moveZ, rotacaoExtra: rotacao,
  });
  if (!transf.yUp) avisos.push('A skin veio com Z para cima (não é o padrão do The Sims) — orientação ajustada.');

  // Cada objeto ("o"/"g") dentro do .obj é uma peça — o exportador do The Sims já separa assim.
  const pecas = [];
  const temPastas = new Set(lidos.map((l) => path.dirname(l.arquivo.caminho))).size > 1;
  for (const { arquivo, obj } of lidos) {
    const posicoes = obj.posicoes.map(transf.posicao);
    const mtl = mtlDo(arquivo, obj);
    // "hair_glass" / "lipringright _glass" fazem parte da peça "hair" / "lipringright".
    const baseDe = (nome) => nome.replace(/\s*_glass$/i, '').trim();
    const objetos = obj.objetos.length ? [...new Set(obj.objetos.map(baseDe))] : [''];
    const variosObjetos = objetos.length > 1;
    for (const nomeObj of objetos) {
      const grupos = obj.grupos.filter((g) => baseDe(g.objeto) === nomeObj);
      const usados = new Set(grupos.flatMap((g) => g.faces.flatMap((f) => f.map((v) => v[0]))));
      if (!usados.size) continue;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const i of usados) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], posicoes[i][k]); max[k] = Math.max(max[k], posicoes[i][k]); }
      const arq = path.basename(arquivo.caminho);
      pecas.push({
        obj,
        posicoes,
        caixa: { min, max },
        caminho: variosObjetos || nomeObj ? `${arquivo.caminho}/${nomeObj}` : arquivo.caminho,
        // Nomes que dizem o TIPO da peça: o do objeto (o arquivo/pasta descreve o look, não a peça);
        // num .obj de uma peça só, o nome do arquivo também vale.
        nomesTipo: variosObjetos ? [nomeObj] : [nomeObj, arq].filter(Boolean),
        origem: variosObjetos || nomeObj ? `${arq} › ${nomeObj}` : arq,
        pasta: path.dirname(arquivo.caminho),
        arquivoUnico: !variosObjetos, // .obj com uma peça só (pode se juntar a peças da mesma pasta)
        // Conjunto (look): o arquivo, se ele tem várias peças; senão a pasta (quando há pastas); senão o arquivo.
        conjunto: variosObjetos || !temPastas ? arquivo.caminho : path.dirname(arquivo.caminho),
        grupos: grupos.map((g) => ({ grupo: g, tex: acharTextura(arquivo.caminho, g.material, mtl, imagens) })),
      });
    }
  }
  if (pecas.length > 300) throw new ErroModelo('Mais de 300 peças num envio só. Divida em mais pedidos.');
  classificar(pecas, ossos);
  return { pecas, avisos, transf };
}

const dentro01 = (u) => (u >= 0 && u <= 1 ? u : u - Math.floor(u));

/**
 * UVs (já no padrão DirectX, V para baixo) que cada textura usa nesta variação:
 * a caixa envolvente e os triângulos (para apagar da textura o que não é usado).
 */
function caixasUv(entrada) {
  const caixas = new Map();
  for (const peca of entrada.pecas) {
    for (const { grupo, tex } of peca.grupos) {
      if (!tex) continue;
      const c = caixas.get(tex) || { min: [Infinity, Infinity], max: [-Infinity, -Infinity], triangulos: [] };
      for (const face of grupo.faces) {
        if (face.some(([, it]) => it < 0)) continue;
        const tri = face.map(([, it]) => [peca.obj.uvs[it][0], 1 - peca.obj.uvs[it][1]]);
        for (const [u, v] of tri) {
          c.min[0] = Math.min(c.min[0], u); c.min[1] = Math.min(c.min[1], v);
          c.max[0] = Math.max(c.max[0], u); c.max[1] = Math.max(c.max[1], v);
        }
        c.triangulos.push(tri);
      }
      caixas.set(tex, c);
    }
  }
  return caixas;
}

/**
 * Apaga (transparente) tudo o que os triângulos de UV não cobrem, deixando uma margem de `margem` px
 * em volta (para o filtro e os mipmaps não puxarem cor de fora). `x0`,`y0`: onde o recorte começa no original.
 */
function apagarNaoUsado(img, triangulos, larguraOrig, alturaOrig, x0, y0, margem) {
  const { w, h } = img;
  const mascara = new Uint8Array(w * h);
  for (const tri of triangulos) {
    const p = tri.map(([u, v]) => [u * larguraOrig - x0, v * alturaOrig - y0]);
    const minX = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0])));
    const maxX = Math.min(w - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
    const minY = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1])));
    const maxY = Math.min(h - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
    const area = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (Math.abs(area) < 1e-9) { mascara[y * w + x] = 2; continue; } // triângulo degenerado: marca a caixa
        const px = x + 0.5, py = y + 0.5;
        const w0 = ((p[1][0] - px) * (p[2][1] - py) - (p[2][0] - px) * (p[1][1] - py)) / area;
        const w1 = ((p[2][0] - px) * (p[0][1] - py) - (p[0][0] - px) * (p[2][1] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 >= -0.01 && w1 >= -0.01 && w2 >= -0.01) mascara[y * w + x] = 2;
      }
    }
    // os cantos sempre entram (triângulos menores que 1 px)
    for (const [x, y] of p) {
      const xi = Math.min(w - 1, Math.max(0, Math.floor(x))), yi = Math.min(h - 1, Math.max(0, Math.floor(y)));
      mascara[yi * w + xi] = 2;
    }
  }
  // margem: dilata a máscara (2 = pixel da peça, 1 = margem)
  for (let k = 0; k < margem; k++) {
    const antes = mascara.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (antes[y * w + x]) continue;
        if ((x > 0 && antes[y * w + x - 1]) || (x < w - 1 && antes[y * w + x + 1])
          || (y > 0 && antes[(y - 1) * w + x]) || (y < h - 1 && antes[(y + 1) * w + x])) mascara[y * w + x] = 1;
      }
    }
  }
  const data = Buffer.from(img.data);
  let apagados = 0;
  for (let i = 0; i < w * h; i++) {
    if (!mascara[i]) { data.fill(0, i * 4, i * 4 + 4); apagados++; }
  }
  return { img: { w, h, data }, mascara, apagados: apagados / (w * h) };
}

/**
 * Junta as texturas de uma variação numa só, do mesmo tamanho e sem mudar as UVs: no The Sims cada peça
 * usa a sua região do mesmo layout de UV (cabelo num canto, calça em outro…). Se as regiões usadas se
 * sobrepõem de verdade, devolve null (aí vira atlas em grade).
 */
function juntarNoMesmoUv(pedacos) {
  const { w, h } = pedacos[0].img;
  const dono = new Uint8Array(w * h);
  let sobreposto = 0;
  for (const p of pedacos) for (let i = 0; i < w * h; i++) if (p.mascara[i] === 2) { if (dono[i]) sobreposto++; dono[i] = 1; }
  const menor = Math.min(...pedacos.map((p) => p.mascara.reduce((s, m) => s + (m === 2), 0)));
  if (sobreposto > 0.02 * Math.max(1, menor)) return null;
  // margens primeiro, depois os pixels das peças por cima (a margem de uma não cobre a outra)
  const data = Buffer.alloc(w * h * 4);
  dono.fill(0);
  for (const nivel of [1, 2]) {
    for (const p of pedacos) {
      for (let i = 0; i < w * h; i++) {
        if (p.mascara[i] !== nivel || (nivel === 1 && dono[i])) continue;
        p.img.data.copy(data, i * 4, i * 4, i * 4 + 4);
        dono[i] = nivel;
      }
    }
  }
  return { w, h, data };
}

/**
 * Textura da variação, no tamanho ORIGINAL do The Sims (ex.: 1024x2048) e com as UVs originais: só o que
 * a UV da peça não usa é apagado (transparente). Várias texturas na variação (o ped só aceita uma) viram
 * uma só do mesmo tamanho, cada peça na sua região; só se as regiões se sobrepõem é que vira atlas em
 * grade, com as UVs remapeadas.
 * @returns {{ img: object, remap: Map<object, {u0, v0, su, sv, ox, oy, sx, sy, repete: boolean}> }}
 */
function texturaDaVariacao(entrada, decodificar, avisos, troca = null) {
  const texs = [...new Set(entrada.pecas.flatMap((p) => p.grupos.map((g) => g.tex)).filter(Boolean))].filter((t) => decodificar(t));
  if (!texs.length) {
    for (const p of entrada.pecas) avisos.push(`${p.origem}: sem textura — essa peça ficará cinza.`);
    return { img: textura.solida(8, 8, [160, 160, 160, 255]), remap: new Map() };
  }
  // Textura extra (b, c…) da mesma malha: recorte/UV da textura base, mas com a imagem de outro look
  // (no mesmo tamanho), para todas as texturas servirem na mesma malha.
  const imagemDe = (t) => {
    const base = decodificar(t);
    const outra = troca?.get(t) && decodificar(troca.get(t));
    if (!outra) return base;
    return outra.w === base.w && outra.h === base.h ? outra : textura.redimensionar(outra, base.w, base.h);
  };

  const caixas = caixasUv(entrada);
  const MARGEM = 4; // px em volta da UV, para o filtro de textura não puxar a cor vizinha
  const imagens = texs.map(imagemDe);
  // Texturas de tamanhos diferentes vão para o tamanho da maior (nunca reduz)
  const W = Math.max(...imagens.map((i) => i.w)), H = Math.max(...imagens.map((i) => i.h));
  const pedacos = texs.map((t, k) => {
    const c = caixas.get(t);
    // UV fora de 0..1 = textura repetida (tiling): fica inteira.
    const repete = !c || !c.triangulos.length || c.min[0] < -0.001 || c.min[1] < -0.001 || c.max[0] > 1.001 || c.max[1] > 1.001;
    if (repete) return { tex: t, img: imagens[k], repete: true };
    const img = texs.length > 1 ? textura.redimensionar(imagens[k], W, H) : imagens[k];
    // Apaga o que não é desta peça (outras roupas/cabelo do atlas), sem cortar nem mudar a UV.
    const { img: limpa, mascara } = apagarNaoUsado(img, c.triangulos, img.w, img.h, 0, 0, MARGEM);
    return { tex: t, img: limpa, mascara, repete: false };
  });

  const remap = new Map(); // vazio = UVs originais
  if (pedacos.length === 1) return { img: textura.prepararTamanho(pedacos[0].img, 4096), remap };
  const juntas = pedacos.every((p) => !p.repete) && juntarNoMesmoUv(pedacos);
  if (juntas) return { img: textura.prepararTamanho(juntas, 4096), remap };
  for (const p of pedacos) Object.assign(p, { u0: 0, v0: 0, su: 1, sv: 1 });
  // Regiões sobrepostas (ou textura repetida): atlas em grade com as texturas
  const cols = Math.ceil(Math.sqrt(pedacos.length));
  const linhas = Math.ceil(pedacos.length / cols);
  const celW = Math.min(Math.max(...pedacos.map((p) => p.img.w)), Math.floor(4096 / cols));
  const celH = Math.min(Math.max(...pedacos.map((p) => p.img.h)), Math.floor(4096 / linhas));
  const atlas = { w: cols * celW, h: linhas * celH, data: Buffer.alloc(cols * celW * linhas * celH * 4) };
  pedacos.forEach((p, k) => {
    const cx = k % cols, cy = Math.floor(k / cols);
    const r = textura.redimensionar(p.img, celW, celH);
    for (let y = 0; y < celH; y++) r.data.copy(atlas.data, ((cy * celH + y) * atlas.w + cx * celW) * 4, y * celW * 4, (y + 1) * celW * 4);
    remap.set(p.tex, { u0: p.u0, v0: p.v0, su: p.su, sv: p.sv, ox: cx / cols, oy: cy / linhas, sx: 1 / cols, sy: 1 / linhas, repete: p.repete });
  });
  return { img: textura.prepararTamanho(atlas, 4096), remap };
}

/**
 * Para a textura extra de outro look: cada textura das peças base -> a textura da peça de mesmo nome no
 * outro look (Head -> Head, Face -> Face…); sem par, a textura mais usada pelas peças do outro look.
 */
function trocaDeTexturas(base, outras) {
  const nome = (p) => p.origem.replace(/^.*› /, '').toLowerCase();
  const contagem = new Map();
  for (const p of outras) for (const g of p.grupos) if (g.tex) contagem.set(g.tex, (contagem.get(g.tex) || 0) + 1);
  const maisUsada = [...contagem].sort((a, b) => b[1] - a[1])[0]?.[0];
  const troca = new Map();
  for (const p of base) {
    const par = outras.find((o) => nome(o) === nome(p));
    p.grupos.forEach((g, i) => {
      if (!g.tex || troca.has(g.tex)) return;
      const t = par?.grupos[i]?.tex || par?.grupos.find((x) => x.tex)?.tex || maisUsada;
      if (t) troca.set(g.tex, t);
    });
  }
  return troca;
}

/** UV final de um vértice: recorte da textura + posição no atlas. */
function remapearUv(u, v, r) {
  if (!r) return [u, v];
  let uc = (u - r.u0) / r.su, vc = (v - r.v0) / r.sv;
  if (r.unica) return [uc, vc]; // textura única: repetição (tiling) continua funcionando
  if (r.repete) { uc = dentro01(uc); vc = dentro01(vc); }
  return [r.ox + uc * r.sx, r.oy + vc * r.sy];
}

/**
 * Geometria de uma variação (todas as peças dela), já com o rig.
 * @param {(posicoes: number[][]) => {indices: number[], pesos: number[]}[]} rig
 */
function geometriaDaVariacao(entrada, remap, transf, rig) {
  const geometrias = [];
  let vertices = 0, triangulos = 0;
  let atual = null;
  let mapaGrupo = new Map();
  const nova = () => {
    atual = { shader: 0, vertices: [], triangulos: [], mapa: new Map() };
    geometrias.push(atual);
    mapaGrupo = new Map();
  };
  for (const peca of entrada.pecas) {
    const { obj } = peca;
    for (const { grupo, tex } of peca.grupos) {
      const normaisObj = grupo.faces.some((face) => face.some(([, , i]) => i < 0))
        ? calcularNormais(obj.posicoes, grupo.faces) : null;
      const r = remap.get(tex);
      // Todas as peças da variação usam o mesmo shader e a mesma textura já montada.
      // Mantemos uma geometria única por drawable para que o GIMS importe um único
      // objeto com Skin. Isso evita que o usuário precise usar Attach no 3ds Max.
      mapaGrupo = new Map();
      for (const face of grupo.faces) {
        if (!atual || atual.vertices.length + 3 > MAX_VERTICES_GEOMETRIA) nova();
        for (const [ip, it, inn] of face) {
          const chave = `${ip}/${it}/${inn}`;
          let i = mapaGrupo.get(chave);
          if (i === undefined) {
            const uv = it >= 0 ? obj.uvs[it] : [0, 0];
            const n = inn >= 0 ? obj.normais[inn] : normaisObj[ip];
            // OBJ tem V invertido em relação ao DirectX
            const uvFinal = remapearUv(uv[0], 1 - uv[1], r);
            i = atual.vertices.length;
            atual.vertices.push({ pos: peca.posicoes[ip], normal: transf.normal(n || [0, 0, 1]), uv: uvFinal });
            mapaGrupo.set(chave, i);
          }
          atual.triangulos.push(i);
        }
      }
    }
  }
  for (const g of geometrias) {
    const pesos = rig(g.vertices.map((v) => v.pos));
    g.vertices.forEach((v, i) => Object.assign(v, pesos[i]));
    vertices += g.vertices.length;
    triangulos += g.triangulos.length / 3;
    delete g.mapa;
  }
  return { geometrias, vertices, triangulos };
}

/** Triângulo minúsculo (invisível) preso a um osso: variação "sem peça". */
function geometriaVazia(osso) {
  const c = osso.pos, d = 0.0005;
  const vs = [[c[0], c[1], c[2]], [c[0] + d, c[1], c[2]], [c[0], c[1], c[2] + d]].map((pos) => ({
    pos, normal: [0, 0, 1], uv: [0, 0], indices: [osso.indice, 0, 0, 0], pesos: [255, 0, 0, 0],
  }));
  return [{ shader: 0, vertices: vs, triangulos: [0, 1, 2] }];
}

// Os slots de remoção e a base do SKELL não formam uma skin por si sós.
function closetComPecas(pecas, closet) {
  const mapa = montarCloset(pecas, closet);
  if (![...mapa.values()].some((grupo) => grupo.some((e) => !e.vazio && e.pecas.length))) {
    throw new ErroModelo('Nenhuma peça visível para esse formato. Confira os objetos do .obj ou escolha outro closet.');
  }
  return mapa;
}

/** Só identifica as peças (para a prévia), sem gerar nada. */
async function preverPecas({ arquivos, yft, escala = 1, moveZ = 0, rotacao = 0, closet = 'v1' }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ped-'));
  try {
    const { ossos } = await lerEsqueletoDoYft(yft, tmp);
    const { pecas, avisos } = carregarPecas(arquivos, ossos, { escala, moveZ, rotacao });
    const closetMapa = closetComPecas(pecas, closet);
    for (const d of closetMapa.deixadas) avisos.push(`Fica de fora: ${d}`);
    return { pecas, avisos, resumo: resumoCloset(closetMapa, closet) };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Lista legível: categoria -> variações. */
function resumoCloset(closetMapa, closet) {
  return [...closetMapa].map(([comp, entradas]) => ({
    comp,
    categoria: categoria(comp, closet),
    variacoes: entradas.map((e, i) => ({
      drawable: `${NOMES_COMP[comp]}_${tres(i)}_u`,
      indice: i,
      rotulo: e.rotulo,
      // No "Acessórios + Cabelos" não há peça de cima: a joia fica sozinha.
      tipos: [...new Set(e.pecas.map((p) => (closet === 'acc' ? TIPOS[p.tipo]?.nome.replace(/ \(.*/, '') : TIPOS[p.tipo]?.nome)))]
        .filter(Boolean),
      vazio: Boolean(e.vazio),
    })),
  }));
}

/**
 * @param {object} opts
 * @param {{caminho: string, dados: Buffer}[]} opts.arquivos arquivos da skin (.obj/.mtl/.png/.jpg)
 * @param {Buffer} opts.yft esqueleto do SKELL
 * @param {Buffer} opts.ymt variações do SKELL (usado como base para gerar o .ymt novo)
 * @param {string} opts.modelo spawn name do ped
 * @param {'v1'|'v1s'|'v2'|'acc'|'v3'} [opts.closet='v1']
 * @param {boolean} [opts.streamado=true] false = tudo em <ped>.ydd/<ped>.ytd (IsStreamedGfx false)
 * @param {object|null} [opts.pesosRef] corpo do SKELL com os pesos originais (ver pesos.js)
 * @param {string|null} [opts.skel] .skel original do SKELL (OpenFormats); sem ele, é gerado do .yft
 * @param {boolean} [opts.openFormats=false] também gera cada .ydd em OpenFormats (.odd/.odr/.mesh/.skel)
 * @param {number} [opts.escala=1]
 * @param {number} [opts.moveZ=0]
 * @param {number} [opts.rotacao=0] giro extra em graus (se a skin vier de costas)
 * @param {(etapa: string, detalhe?: string) => void} [opts.progresso]
 * @returns {Promise<{ arquivos: {nome: string, dados: Buffer}[], closet: object[], vertices: number, triangulos: number, avisos: string[] }>}
 */
async function criarPed(opts) {
  const {
    arquivos, yft, ymt, modelo, closet = 'v1', streamado = true, escala = 1, moveZ = 0, rotacao = 0, pesosRef = null, skel = null,
    openFormats: comOdd = false, progresso = () => {},
  } = opts;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ped-'));
  try {
    progresso('Lendo o esqueleto do SKELL');
    // skeletonXml: o esqueleto inteiro do SKELL (todos os ossos, com nome/tag/pai), copiado em cada .ydd.
    const { ossos, skeletonXml } = await lerEsqueletoDoYft(yft, tmp);
    // Pesos exatos do corpo do SKELL quando ele traz; senão, rig automático pelos ossos.
    const ossosRig = pesosRef ? null : prepararOssos(ossos);
    const rig = pesosRef ? (pos) => transferirPesos(pos, pesosRef) : (pos) => calcularPesos(pos, ossosRig);

    progresso('Lendo as malhas (.obj)');
    const { pecas, avisos, transf } = carregarPecas(arquivos, ossos, { escala, moveZ, rotacao });
    if (!pesosRef) avisos.push('Rig automático: o SKELL não tem o corpo com pesos. Recadastre o SKELL com a pasta do corpo (OpenFormats) para usar os pesos exatos.');
    const closetMapa = closetComPecas(pecas, closet);
    for (const d of closetMapa.deixadas) avisos.push(`Fica de fora: ${d}`);

    progresso('Convertendo as texturas');
    const decodificadas = new Map();
    const decodificar = (t) => {
      if (!decodificadas.has(t)) {
        try {
          decodificadas.set(t, textura.decodificar(t.caminho, t.dados));
        } catch (e) {
          avisos.push(`Textura ${path.basename(t.caminho)} ignorada: ${e.message}`);
          decodificadas.set(t, null);
        }
      }
      return decodificadas.get(t);
    };
    const normalLisa = textura.gerarDds(textura.solida(8, 8, [128, 128, 255, 255]));
    const specBaixo = textura.gerarDds(textura.solida(8, 8, [20, 20, 20, 255]));
    const cinza = textura.gerarDds(textura.solida(8, 8, [160, 160, 160, 255]));
    const cabeca = ossos.find((o) => /^skel_head$/i.test(o.nome)) || ossos[0];
    const ossoVazio = { 5: ossos.find((o) => /^skel_r_hand$/i.test(o.nome)) || cabeca };

    // Etapa mais demorada (pesos + textura de cada peça): mostra quantas peças já foram.
    const totalVariacoes = [...closetMapa.values()].reduce((s, e) => s + e.length, 0);
    let feitas = 0;
    progresso('Encaixando a skin no esqueleto', `0/${totalVariacoes} peças`);
    let vertices = 0, triangulos = 0;
    const pasta = path.join(tmp, 'saida');
    fs.mkdirSync(pasta);
    const empacotados = [];
    const texturasPed = [];
    // OpenFormats (.odd) de cada .ydd, com o .skel original do SKELL quando ele trouxe (senão, gerado do .yft)
    const openFormats = [];
    const paraOddPed = [];
    const nomes = new Set(skel ? nomesDoSkel(skel).map((n) => n.toLowerCase()) : []);
    const skelOdd = {
      nome: `${modelo}.skel`,
      texto: nomes.size === ossos.length && ossos.every((o) => nomes.has(o.nome.toLowerCase()))
        ? skel : gerarSkel(skeletonXml),
    };
    const texturasPorDrawable = new Map();
    for (const [comp, entradas] of closetMapa) {
      const nomeComp = NOMES_COMP[comp];
      for (let i = 0; i < entradas.length; i++) {
        const entrada = entradas[i];
        const n = tres(i);
        const drawable = `${nomeComp}_${n}_u`;
        const difusa = `${nomeComp}_diff_${n}_a_uni`;
        const normal = `${nomeComp}_normal_${n}`, spec = `${nomeComp}_spec_${n}`;

        let geometrias;
        // Texturas da variação: a (a da própria peça) e, na cabeça única, b, c… (a mesma malha com a textura de cada look).
        const texturas = [];
        if (entrada.vazio) {
          geometrias = geometriaVazia(ossoVazio[comp] || cabeca);
          texturas.push(cinza);
        } else {
          const tex = texturaDaVariacao(entrada, decodificar, avisos);
          const g = geometriaDaVariacao(entrada, tex.remap, transf, rig);
          geometrias = g.geometrias;
          vertices += g.vertices;
          triangulos += g.triangulos;
          const adicionarDifusa = (img) => {
            // Não preencher com opacidade artificial: cabelo e renda precisam do recorte.
            let visivel = false;
            for (let a = 3; a < img.data.length; a += 4) {
              if (img.data[a] >= 128) { visivel = true; break; }
            }
            if (!visivel) {
              throw new ErroModelo(`${drawable} (${entrada.rotulo}): textura sem pixels opacos no recorte. Confira a textura, o canal alfa e as UVs do .obj.`);
            }
            texturas.push(textura.gerarDds(img));
          };
          adicionarDifusa(tex.img);
          for (const outras of entrada.texturasExtras || []) {
            const extra = texturaDaVariacao(entrada, decodificar, avisos, trocaDeTexturas(entrada.pecas, outras));
            adicionarDifusa(extra.img);
          }
        }
        texturasPorDrawable.set(`${comp}:${i}`, texturas.length);
        const difusas = texturas.map((dds, k) => ({ nome: `${nomeComp}_diff_${n}_${String.fromCharCode(97 + k)}_uni`, dds }));

        const drawableXml = {
          nome: drawable,
          shaders: [{ difusa, normal, spec }],
          geometrias,
          // Todo .ydd leva TODOS os ossos do SKELL com os nomes: exportado para .odd (OpenIV), a malha
          // aparece com o esqueleto e os pesos de cada osso pelo nome, para corrigir a movimentação.
          skeletonXml,
          totalOssos: ossos.length,
          texturasEmbutidas: [{ nome: normal, ...normalLisa }, { nome: spec, ...specBaixo }],
        };
        const paraOdd = {
          nome: drawable, normal, spec, geometrias,
          // só as que vão embutidas no .ydd; a difusa fica no .ytd
          texturas: [{ nome: normal, dds: normalLisa.dds }, { nome: spec, dds: specBaixo.dds }],
        };
        if (streamado) {
          if (comOdd) openFormats.push(...arquivosOdd(`${modelo}^${drawable}`, [paraOdd], skelOdd, ossos));
          // <ped>^lowr_000_u.ydd (normal/spec embutidos) e <ped>^lowr_diff_000_a_uni.ytd (variação)
          const baseYdd = `${modelo}^${drawable}`;
          fs.mkdirSync(path.join(pasta, baseYdd));
          fs.writeFileSync(path.join(pasta, baseYdd, `${normal}.dds`), normalLisa.dds);
          fs.writeFileSync(path.join(pasta, baseYdd, `${spec}.dds`), specBaixo.dds);
          fs.writeFileSync(path.join(pasta, `${baseYdd}.ydd.xml`), xml.ydd([drawableXml]));
          // uma .ytd por textura: <ped>^accs_diff_000_a_uni.ytd, _b_uni.ytd…
          for (const { nome, dds } of difusas) {
            const baseYtd = `${modelo}^${nome}`;
            fs.mkdirSync(path.join(pasta, baseYtd));
            fs.writeFileSync(path.join(pasta, baseYtd, `${nome}.dds`), dds.dds);
            fs.writeFileSync(path.join(pasta, `${baseYtd}.ytd.xml`), xml.ytd([{ nome, ...dds }]));
          }
        } else {
          // Empacotado: tudo em <ped>.ydd (todas as peças) e <ped>.ytd (todas as texturas)
          const pastaPed = path.join(pasta, modelo);
          fs.mkdirSync(pastaPed, { recursive: true });
          fs.writeFileSync(path.join(pastaPed, `${normal}.dds`), normalLisa.dds);
          fs.writeFileSync(path.join(pastaPed, `${spec}.dds`), specBaixo.dds);
          for (const { nome, dds } of difusas) {
            fs.writeFileSync(path.join(pastaPed, `${nome}.dds`), dds.dds);
            texturasPed.push({ nome, ...dds });
          }
          empacotados.push(drawableXml);
          paraOddPed.push(paraOdd);
        }
        progresso('Encaixando a skin no esqueleto', `${++feitas}/${totalVariacoes} peças`);
      }
    }
    if (!streamado) {
      fs.writeFileSync(path.join(pasta, `${modelo}.ydd.xml`), xml.ydd(empacotados));
      fs.writeFileSync(path.join(pasta, `${modelo}.ytd.xml`), xml.ytd(texturasPed));
      if (comOdd) openFormats.push(...arquivosOdd(modelo, paraOddPed, skelOdd, ossos));
    }

    progresso('Gerando os arquivos (.ydd/.ytd/.ymt)');
    fs.writeFileSync(path.join(tmp, 'skell.ymt'), ymt);
    // componente -> nº de texturas de cada drawable
    const contagem = Object.fromEntries([...closetMapa].map(([c, e]) => [c, e.map((_, i) => texturasPorDrawable.get(`${c}:${i}`))]));
    await ragetool.ymtGerar(path.join(tmp, 'skell.ymt'), contagem, path.join(pasta, `${modelo}.ymt`), streamado);

    progresso('Conferindo os arquivos gerados');
    await ragetool.lote(pasta);

    const saida = [{ nome: `${modelo}.yft`, dados: yft }, { nome: `${modelo}.ymt`, dados: fs.readFileSync(path.join(pasta, `${modelo}.ymt`)) }];
    for (const f of fs.readdirSync(pasta).sort()) {
      if (/\.(ydd|ytd)$/i.test(f)) saida.push({ nome: f, dados: fs.readFileSync(path.join(pasta, f)) });
    }
    return { arquivos: saida, openFormats, closet: resumoCloset(closetMapa, closet), pecas: pecas.length, vertices, triangulos, avisos };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { criarPed, preverPecas, ossosDoYft, carregarPecas, texturaDaVariacao, remapearUv, ErroModelo };
