// Pesos de movimentação EXATOS do SKELL: lê o corpo que vem no SKELL (OpenFormats .mesh ou .ydd)
// com os pesos originais e transfere para a skin — cada vértice da skin copia os pesos do ponto
// mais próximo do corpo do SKELL (o mesmo método do "transferir pesos" do Blender/3ds Max).

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ragetool = require('./ragetool');

const MIN_VERTICES = 30; // ignora malhas-tampão (ex.: head_000_r minúsculo do SKELL)

/** Nomes dos ossos na ordem do .skel (índices usados nos .mesh). */
const lerNomesSkel = (texto) => [...texto.matchAll(/^\s*Bone\s+(\S+)\s+\d+/gm)].map((m) => m[1]);

/**
 * Malhas com pesos de um .mesh OpenFormats (uma por Geometry). Índices dos ossos = posição no .skel.
 * @returns {{ vertices: {pos, pesos, indices}[], triangulos: number[] }[]}
 */
function lerMeshOpenFormats(texto) {
  if (!/Skinned\s+True/i.test(texto)) return [];
  const out = [];
  for (const geo of texto.split(/\bGeometry\b/).slice(1)) {
    const vbloco = /Vertices\s+\d+\s*\{([\s\S]*?)\}/.exec(geo);
    const ibloco = /Indices\s+\d+\s*\{([\s\S]*?)\}/.exec(geo);
    if (!vbloco) continue;
    const vertices = [];
    for (const linha of vbloco[1].split(/\r?\n/)) {
      const partes = linha.trim().split('/').map((s) => s.trim().split(/\s+/).map(Number));
      if (partes.length < 3 || partes[0].length !== 3 || partes[1].length !== 4 || partes[2].length !== 4) continue;
      vertices.push({ pos: partes[0], pesos: partes[1], indices: partes[2] });
    }
    const triangulos = ibloco ? ibloco[1].trim().split(/\s+/).map(Number).filter((i) => i < vertices.length) : [];
    out.push({ vertices, triangulos: triangulos.slice(0, triangulos.length - (triangulos.length % 3)) });
  }
  return out;
}

/** Malhas com pesos de um .ydd (via XML do CodeWalker). Índices = BoneIDs da geometria. */
function lerYddXml(texto) {
  const out = [];
  for (const g of texto.split('<ShaderIndex').slice(1)) {
    const vertices = [];
    const layout = /<Layout[^>]*>([\s\S]*?)<\/Layout>/.exec(g)?.[1] || '';
    const comps = [...layout.matchAll(/<(\w+)\s*\/>/g)].map((m) => m[1]);
    const iP = comps.indexOf('Position'), iW = comps.indexOf('BlendWeights'), iI = comps.indexOf('BlendIndices');
    if (iP < 0 || iW < 0 || iI < 0) continue;
    const tamanhos = { Position: 3, BlendWeights: 4, BlendIndices: 4, Normal: 3, Colour0: 4, Colour1: 4, Tangent: 4, Binormal: 4 };
    const offset = (k) => comps.slice(0, k).reduce((s, c) => s + (tamanhos[c] || 2), 0);
    const boneIds = (/<BoneIDs>([^<]*)<\/BoneIDs>/.exec(g)?.[1] || '').split(',').map((s) => Number(s.trim())).filter((n) => !Number.isNaN(n));
    const dados = /<VertexBuffer>[\s\S]*?<Data>([\s\S]*?)<\/Data>/.exec(g)?.[1] || '';
    for (const linha of dados.trim().split(/\r?\n/)) {
      const v = linha.trim().split(/\s+/).map(Number);
      if (v.length < offset(comps.length)) continue;
      const pos = v.slice(offset(iP), offset(iP) + 3);
      const pesos = v.slice(offset(iW), offset(iW) + 4).map((x) => x / 255);
      const indices = v.slice(offset(iI), offset(iI) + 4).map((i) => (boneIds.length ? boneIds[i] ?? i : i));
      vertices.push({ pos, pesos, indices });
    }
    const idx = (/<IndexBuffer>\s*<Data>([\s\S]*?)<\/Data>/.exec(g)?.[1] || '').trim().split(/\s+/).map(Number).filter((i) => i < vertices.length);
    out.push({ vertices, triangulos: idx.slice(0, idx.length - (idx.length % 3)) });
  }
  return out;
}

/**
 * Monta a referência de pesos a partir dos arquivos do pacote do SKELL.
 * @param {{caminho: string, dados: Buffer}[]} arquivos
 * @param {{nome: string, indice: number}[]} ossos esqueleto do .yft (para mapear os ossos pelo nome)
 * @returns {Promise<{ referencia: {pos:number[], indices:number[], pesos:number[]}[] | null, origem: string[] }>}
 */
async function extrairReferencia(arquivos, ossos) {
  const porNome = new Map(ossos.map((o) => [o.nome.toLowerCase(), o.indice]));
  const skel = arquivos.find((a) => /\.skel$/i.test(a.caminho));
  const nomesSkel = skel ? lerNomesSkel(skel.dados.toString('utf8')) : null;
  const mapear = (i) => {
    if (!nomesSkel) return i;
    const nome = nomesSkel[i];
    return nome !== undefined && porNome.has(nome.toLowerCase()) ? porNome.get(nome.toLowerCase()) : i;
  };

  let meshes = arquivos.filter((a) => /\.mesh$/i.test(a.caminho) && !/_(med|low|vlow)\.mesh$/i.test(a.caminho));
  // O SKELL costuma vir com o mesmo corpo em MaterialPed e MaterialCutout: fica só uma cópia.
  if (meshes.some((m) => /materialped/i.test(m.caminho))) meshes = meshes.filter((m) => !/materialcutout/i.test(m.caminho));

  // Referência = vértices + triângulos de todas as malhas do corpo, num só conjunto.
  const vertices = [];
  const triangulos = [];
  const origem = [];
  const juntar = (malhas, nome) => {
    let n = 0;
    for (const m of malhas) {
      if (m.vertices.length < MIN_VERTICES) continue;
      const base = vertices.length;
      vertices.push(...m.vertices);
      for (const i of m.triangulos) triangulos.push(base + i);
      n += m.vertices.length;
    }
    if (n) origem.push(`${path.basename(nome)} (${n} vértices)`);
  };

  for (const m of meshes) {
    const malhas = lerMeshOpenFormats(m.dados.toString('utf8'))
      .map((g) => ({ ...g, vertices: g.vertices.map((v) => ({ ...v, indices: v.indices.map(mapear) })) }));
    juntar(malhas, m.caminho);
  }

  // Corpo já compilado (.ydd) dentro do SKELL
  const ydds = arquivos.filter((a) => /\.ydd$/i.test(a.caminho));
  if (ydds.length && ragetool.disponivel()) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pesos-'));
    try {
      for (const [k, y] of ydds.entries()) {
        const arq = path.join(tmp, `ref${k}.ydd`);
        fs.writeFileSync(arq, y.dados);
        try {
          juntar(lerYddXml(fs.readFileSync(await ragetool.paraXml(arq, path.join(tmp, `x${k}`)), 'utf8')), y.caminho);
        } catch { /* .ydd que não abre: ignora */ }
      }
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  // Pesos para ossos que não existem no .yft são descartados (e o resto renormalizado).
  const validos = new Set(ossos.map((o) => o.indice));
  for (const v of vertices) {
    v.pesos = v.pesos.map((w, k) => (validos.has(v.indices[k]) ? w : 0));
    const s = v.pesos.reduce((a, b) => a + b, 0);
    if (s > 0) v.pesos = v.pesos.map((w) => w / s);
  }
  if (vertices.length < MIN_VERTICES) return { referencia: null, origem };
  return { referencia: { vertices, triangulos }, origem };
}

/**
 * Ponto do triângulo (a, b, c — índices em P) mais perto de (px, py, pz), em coordenadas baricêntricas
 * (Ericson, Real-Time Collision Detection). Escreve as baricêntricas em `bc` e devolve a distância².
 * Sem criar arrays: roda milhões de vezes numa skin pesada.
 */
function distTriangulo(px, py, pz, P, a, b, c, bc) {
  const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2];
  const bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2];
  const cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2];
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  let u, v, w;
  const d1 = abx * (px - ax) + aby * (py - ay) + abz * (pz - az);
  const d2 = acx * (px - ax) + acy * (py - ay) + acz * (pz - az);
  const d3 = abx * (px - bx) + aby * (py - by) + abz * (pz - bz);
  const d4 = acx * (px - bx) + acy * (py - by) + acz * (pz - bz);
  const d5 = abx * (px - cx) + aby * (py - cy) + abz * (pz - cz);
  const d6 = acx * (px - cx) + acy * (py - cy) + acz * (pz - cz);
  const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
  if (d1 <= 0 && d2 <= 0) { u = 1; v = 0; w = 0; }
  else if (d3 >= 0 && d4 <= d3) { u = 0; v = 1; w = 0; }
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) { v = d1 / (d1 - d3); u = 1 - v; w = 0; }
  else if (d6 >= 0 && d5 <= d6) { u = 0; v = 0; w = 1; }
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); u = 1 - w; v = 0; }
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); u = 0; v = 1 - w; }
  else { const den = 1 / (va + vb + vc); v = vb * den; w = vc * den; u = 1 - v - w; }
  bc[0] = u; bc[1] = v; bc[2] = w;
  const qx = u * ax + v * bx + w * cx - px, qy = u * ay + v * by + w * cy - py, qz = u * az + v * bz + w * cz - pz;
  return qx * qx + qy * qy + qz * qz;
}

/** Distância² de um ponto a uma caixa (0 se estiver dentro). */
function distCaixa2(px, py, pz, x0, y0, z0, x1, y1, z1) {
  const dx = px < x0 ? x0 - px : px > x1 ? px - x1 : 0;
  const dy = py < y0 ? y0 - py : py > y1 ? py - y1 : 0;
  const dz = pz < z0 ? z0 - pz : pz > z1 ? pz - z1 : 0;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Prepara a referência uma vez só por conversão (a mesma referência serve todas as peças):
 * posições em array numérico, caixa de cada triângulo e grade espacial compacta (célula -> triângulos).
 */
const preparadas = new WeakMap();
function preparar(referencia) {
  if (preparadas.has(referencia)) return preparadas.get(referencia);
  const { vertices } = referencia;
  // Sem triângulos: cada vértice vira um "triângulo" degenerado (vizinho mais próximo).
  const todos = referencia.triangulos.length ? referencia.triangulos : vertices.flatMap((_, i) => [i, i, i]);
  // Triângulo sem nenhum peso válido (ossos que não existem no .yft) não pode ser escolhido.
  const temPeso = (i) => vertices[i].pesos.some((w) => w > 0);
  // Pontos soltos muito fora do corpo (lixo do arquivo, ex.: bytes de cor lidos como posição, a ~1000 m)
  // nunca são o mais perto de nada, mas esticariam a grade e deixariam a busca lentíssima: ficam de fora.
  const faixaValida = [0, 1, 2].map((i) => {
    const vals = vertices.map((v) => v.pos[i]).sort((a, b) => a - b);
    const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
    const folga = Math.max(hi - lo, 0.5);
    return [lo - folga, hi + folga];
  });
  const noCorpo = (i) => vertices[i].pos.every((x, k) => x >= faixaValida[k][0] && x <= faixaValida[k][1]);
  const tri = Int32Array.from(todos.filter((_, k) => k % 3 === 0).flatMap((_, t) => {
    const vs = [todos[t * 3], todos[t * 3 + 1], todos[t * 3 + 2]];
    return vs.some(temPeso) && vs.every(noCorpo) ? vs : [];
  }));
  const nTri = tri.length / 3;
  const P = new Float64Array(vertices.length * 3);
  vertices.forEach((v, i) => P.set(v.pos, i * 3));

  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const iv of tri) {
    for (let k = 0; k < 3; k++) { const x = P[iv * 3 + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x; }
  }
  // Células pequenas (~1/128 do corpo): poucos triângulos por célula.
  const celula = Math.max(Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 128, 1e-3);
  const n = [0, 1, 2].map((i) => Math.floor((max[i] - min[i]) / celula) + 1);
  const celDe = (v, i) => Math.min(n[i] - 1, Math.max(0, Math.floor((v - min[i]) / celula)));

  // Caixa de cada triângulo + em quais células ele entra (todas as que a caixa toca).
  const caixa = new Float64Array(nTri * 6);
  const faixa = new Int32Array(nTri * 6);
  const contagem = new Int32Array(n[0] * n[1] * n[2] + 1);
  for (let t = 0; t < nTri; t++) {
    for (let i = 0; i < 3; i++) {
      const a = P[tri[t * 3] * 3 + i], b = P[tri[t * 3 + 1] * 3 + i], c = P[tri[t * 3 + 2] * 3 + i];
      caixa[t * 6 + i] = Math.min(a, b, c);
      caixa[t * 6 + 3 + i] = Math.max(a, b, c);
      faixa[t * 6 + i] = celDe(caixa[t * 6 + i], i);
      faixa[t * 6 + 3 + i] = celDe(caixa[t * 6 + 3 + i], i);
    }
    for (let x = faixa[t * 6]; x <= faixa[t * 6 + 3]; x++) for (let y = faixa[t * 6 + 1]; y <= faixa[t * 6 + 4]; y++) {
      for (let z = faixa[t * 6 + 2]; z <= faixa[t * 6 + 5]; z++) contagem[x + n[0] * (y + n[1] * z) + 1]++;
    }
  }
  for (let i = 1; i < contagem.length; i++) contagem[i] += contagem[i - 1];
  const inicio = contagem; // triângulos da célula k: lista[inicio[k] .. inicio[k+1])
  const lista = new Int32Array(inicio[inicio.length - 1]);
  const pos = inicio.slice(0, -1);
  for (let t = 0; t < nTri; t++) {
    for (let x = faixa[t * 6]; x <= faixa[t * 6 + 3]; x++) for (let y = faixa[t * 6 + 1]; y <= faixa[t * 6 + 4]; y++) {
      for (let z = faixa[t * 6 + 2]; z <= faixa[t * 6 + 5]; z++) lista[pos[x + n[0] * (y + n[1] * z)]++] = t;
    }
  }
  // Distância (em células, Chebyshev) de cada célula até a célula com triângulo mais próxima: a busca
  // de um ponto longe do corpo (cabelo, chapéu) pula direto os anéis vazios.
  const total = n[0] * n[1] * n[2];
  const vazio = new Int32Array(total).fill(-1);
  let fila = [];
  for (let k = 0; k < total; k++) if (inicio[k + 1] > inicio[k]) { vazio[k] = 0; fila.push(k); }
  for (let d = 1; fila.length; d++) {
    const proxima = [];
    for (const k of fila) {
      const x = k % n[0], y = Math.floor(k / n[0]) % n[1], z = Math.floor(k / (n[0] * n[1]));
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const X = x + dx, Y = y + dy, Z = z + dz;
        if (X < 0 || Y < 0 || Z < 0 || X >= n[0] || Y >= n[1] || Z >= n[2]) continue;
        const kk = X + n[0] * (Y + n[1] * Z);
        if (vazio[kk] < 0) { vazio[kk] = d; proxima.push(kk); }
      }
    }
    fila = proxima;
  }

  const prep = {
    vertices, tri, nTri, P, min, max, celula, n, celDe, caixa, inicio, lista, vazio,
    visto: new Int32Array(nTri).fill(-1), consulta: 0,
    cache: new WeakMap(), // a mesma posição (costura de UV, peça repetida) só é calculada uma vez
  };
  preparadas.set(referencia, prep);
  return prep;
}

/** Pesos de um ponto: triângulo mais perto do corpo do SKELL, pesos dos 3 cantos misturados. */
function pesoDoPonto(p, prep) {
  const { tri, P, min, celula, n, celDe, caixa, inicio, lista, visto, vazio } = prep;
  const [px, py, pz] = p;
  const consulta = ++prep.consulta;
  const bc = [0, 0, 0];
  // Pontos fora do corpo começam a busca na borda da grade (e a distância até a borda conta no critério de parada).
  const cx = celDe(px, 0), cy = celDe(py, 1), cz = celDe(pz, 2);
  // Quanto o ponto está fora da grade em cada eixo.
  const fora = [0, 1, 2].map((i) => Math.max(min[i] - p[i], 0, p[i] - (min[i] + n[i] * celula)));
  const fora2 = fora[0] * fora[0] + fora[1] * fora[1] + fora[2] * fora[2];
  const menorFora = Math.min(...fora);
  const rMax = Math.max(n[0], n[1], n[2]);
  let melhor = Infinity, mt = -1;
  const mbc = [0, 0, 0];

  const celulaVisitar = (x, y, z) => {
    const k = x + n[0] * (y + n[1] * z);
    const fim = inicio[k + 1];
    if (inicio[k] === fim) return; // célula vazia
    // Célula inteira mais longe que o melhor achado: nenhum triângulo dela ganha.
    const x0 = min[0] + x * celula, y0 = min[1] + y * celula, z0 = min[2] + z * celula;
    if (distCaixa2(px, py, pz, x0, y0, z0, x0 + celula, y0 + celula, z0 + celula) >= melhor) return;
    for (let i = inicio[k]; i < fim; i++) {
      const t = lista[i];
      if (visto[t] === consulta) continue;
      visto[t] = consulta;
      const o = t * 6;
      if (distCaixa2(px, py, pz, caixa[o], caixa[o + 1], caixa[o + 2], caixa[o + 3], caixa[o + 4], caixa[o + 5]) >= melhor) continue;
      const d2 = distTriangulo(px, py, pz, P, tri[t * 3], tri[t * 3 + 1], tri[t * 3 + 2], bc);
      if (d2 < melhor) { melhor = d2; mt = t; mbc[0] = bc[0]; mbc[1] = bc[1]; mbc[2] = bc[2]; }
    }
  };

  // Anéis mais perto que a célula ocupada mais próxima estão vazios: começa nela.
  for (let r = Math.max(0, vazio[cx + n[0] * (cy + n[1] * cz)]); r <= rMax; r++) {
    // Só a "casca" do cubo de raio r (o miolo já foi visto nos raios anteriores).
    const x0 = Math.max(0, cx - r), x1 = Math.min(n[0] - 1, cx + r);
    const y0 = Math.max(0, cy - r), y1 = Math.min(n[1] - 1, cy + r);
    const z0 = Math.max(0, cz - r), z1 = Math.min(n[2] - 1, cz + r);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        if (Math.abs(x - cx) === r || Math.abs(y - cy) === r) {
          for (let z = z0; z <= z1; z++) celulaVisitar(x, y, z);
        } else {
          if (cz - r >= 0) celulaVisitar(x, y, cz - r);
          if (r > 0 && cz + r < n[2]) celulaVisitar(x, y, cz + r);
        }
      }
    }
    // Células ainda não vistas estão a mais de r células (num eixo) e, nos eixos em que o ponto está fora
    // da grade, pelo menos a distância até ela: nada lá pode ser mais perto que este limite.
    const rc = r * celula;
    if (mt >= 0 && melhor <= fora2 + rc * rc + 2 * rc * menorFora) break;
  }

  const acumulado = new Map();
  for (let k = 0; k < 3; k++) {
    const v = prep.vertices[tri[mt * 3 + k]];
    for (let j = 0; j < 4; j++) {
      if (v.pesos[j] > 0) acumulado.set(v.indices[j], (acumulado.get(v.indices[j]) || 0) + v.pesos[j] * mbc[k]);
    }
  }
  const top = [...acumulado].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const soma = top.reduce((s, [, w]) => s + w, 0) || 1;
  const bytes = top.map(([, w]) => Math.round((w / soma) * 255));
  bytes[0] += 255 - bytes.reduce((s, x) => s + x, 0);
  while (top.length < 4) { top.push([top[0][0], 0]); bytes.push(0); }
  return { indices: top.map(([i]) => i), pesos: bytes };
}

/**
 * Transfere os pesos da referência para os vértices da skin.
 * Cada vértice da skin acha o ponto mais próximo na SUPERFÍCIE do corpo do SKELL (triângulo) e
 * usa os pesos dos 3 cantos desse triângulo, misturados pela posição do ponto (baricêntrica).
 * @param {number[][]} posicoes vértices da skin, já no espaço do ped
 * @param {{vertices: {pos:number[], pesos:number[], indices:number[]}[], triangulos: number[]}} referencia
 * @returns {{ indices: number[], pesos: number[] }[]} pesos em bytes somando 255
 */
function transferirPesos(posicoes, referencia) {
  const prep = preparar(referencia);
  return posicoes.map((p) => {
    let r = prep.cache.get(p);
    if (!r) { r = pesoDoPonto(p, prep); prep.cache.set(p, r); }
    return { indices: r.indices.slice(), pesos: r.pesos.slice() };
  });
}

module.exports = { extrairReferencia, transferirPesos, lerMeshOpenFormats, lerYddXml };
