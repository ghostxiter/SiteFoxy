// Texturas: PNG/JPG -> RGBA -> redimensiona -> DXT5 com mipmaps -> arquivo .dds

const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');

/** @returns {{ w: number, h: number, data: Buffer }} RGBA 8 bits */
function decodificar(nome, buffer) {
  if (/\.png$/i.test(nome)) {
    const png = PNG.sync.read(buffer);
    return { w: png.width, h: png.height, data: png.data };
  }
  if (/\.jpe?g$/i.test(nome)) {
    const img = jpeg.decode(buffer, { useTArray: false, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
    return { w: img.width, h: img.height, data: Buffer.from(img.data) };
  }
  throw new Error(`Formato de textura não suportado: ${nome} (use .png ou .jpg)`);
}

const potenciaDe2 = (n, max) => {
  let p = 4;
  while (p * 2 <= Math.min(n, max)) p *= 2;
  // arredonda para a potência mais próxima (ex.: 1000 -> 1024)
  if (p * 2 <= max && n - p > p * 2 - n) p *= 2;
  return p;
};

/** Redimensiona com média de área (bom para reduzir) e amostragem bilinear (para ampliar). */
function redimensionar(img, w, h) {
  if (img.w === w && img.h === h) return img;
  const out = Buffer.alloc(w * h * 4);
  const sx = img.w / w, sy = img.h / h;
  for (let y = 0; y < h; y++) {
    const y0 = y * sy, y1 = Math.max(y0 + 1e-6, (y + 1) * sy);
    for (let x = 0; x < w; x++) {
      const x0 = x * sx, x1 = Math.max(x0 + 1e-6, (x + 1) * sx);
      const acc = [0, 0, 0, 0];
      let area = 0;
      for (let yy = Math.floor(y0); yy < Math.min(img.h, Math.ceil(y1)); yy++) {
        const wy = Math.min(yy + 1, y1) - Math.max(yy, y0);
        for (let xx = Math.floor(x0); xx < Math.min(img.w, Math.ceil(x1)); xx++) {
          const wx = Math.min(xx + 1, x1) - Math.max(xx, x0);
          const peso = wx * wy;
          if (peso <= 0) continue;
          const i = (yy * img.w + xx) * 4;
          for (let c = 0; c < 4; c++) acc[c] += img.data[i + c] * peso;
          area += peso;
        }
      }
      const o = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) out[o + c] = area ? Math.round(acc[c] / area) : 0;
    }
  }
  return { w, h, data: out };
}

/** Ajusta para potência de 2 (exigido pelo DXT/GTA), no máximo `max` px no maior lado. */
function prepararTamanho(img, max = 1024) {
  const escala = Math.min(1, max / Math.max(img.w, img.h));
  return redimensionar(img, potenciaDe2(Math.round(img.w * escala), max), potenciaDe2(Math.round(img.h * escala), max));
}

/** Sobrepõe várias texturas do mesmo tamanho (atlas do The Sims): a última fica por cima. */
function compor(imagens) {
  const { w, h } = imagens[0];
  const out = Buffer.alloc(w * h * 4);
  for (const img of imagens) {
    for (let i = 0; i < w * h * 4; i += 4) {
      const a = img.data[i + 3] / 255;
      if (a === 0) continue;
      const ab = out[i + 3] / 255;
      const ao = a + ab * (1 - a);
      for (let c = 0; c < 3; c++) out[i + c] = Math.round((img.data[i + c] * a + out[i + c] * ab * (1 - a)) / ao);
      out[i + 3] = Math.round(ao * 255);
    }
  }
  return { w, h, data: out };
}

/** Recorta um retângulo da imagem (em pixels). */
function recortar(img, x0, y0, w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) img.data.copy(data, y * w * 4, ((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x0 + w) * 4);
  return { w, h, data };
}

/** Fração de pixels quase transparentes (para decidir se dá para compor). */
function fracaoTransparente(img) {
  let n = 0;
  for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 16) n++;
  return n / (img.w * img.h);
}

const solida = (w, h, [r, g, b, a]) => {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < data.length; i += 4) { data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a; }
  return { w, h, data };
};

// ---------- DXT5 ----------

const rgb565 = (r, g, b) => ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
const de565 = (c) => [((c >> 11) & 31) * 255 / 31, ((c >> 5) & 63) * 255 / 63, (c & 31) * 255 / 31];

function blocoDxt5(px, out, o) {
  // --- alfa: interpolação de 8 níveis entre min e max ---
  let amin = 255, amax = 0;
  for (let i = 0; i < 16; i++) { const a = px[i * 4 + 3]; if (a < amin) amin = a; if (a > amax) amax = a; }
  out[o] = amax; out[o + 1] = amin;
  let bits = 0n;
  for (let i = 0; i < 16; i++) {
    const a = px[i * 4 + 3];
    let idx;
    if (amax === amin) idx = 0;
    else {
      const t = Math.round(((amax - a) / (amax - amin)) * 7); // 0 = amax, 7 = amin
      idx = t === 0 ? 0 : t === 7 ? 1 : t + 1;
    }
    bits |= BigInt(idx) << BigInt(3 * i);
  }
  for (let k = 0; k < 6; k++) out[o + 2 + k] = Number((bits >> BigInt(8 * k)) & 0xffn);

  // --- cor: extremos da caixa ao longo do eixo de maior variação ---
  let mn = [255, 255, 255], mx = [0, 0, 0];
  for (let i = 0; i < 16; i++) for (let c = 0; c < 3; c++) {
    const v = px[i * 4 + c];
    if (v < mn[c]) mn[c] = v;
    if (v > mx[c]) mx[c] = v;
  }
  // encolhe um pouco a caixa (reduz o erro médio)
  const ins = mx.map((v, c) => (v - mn[c]) / 16);
  mn = mn.map((v, c) => Math.min(255, v + ins[c]));
  mx = mx.map((v, c) => Math.max(0, v - ins[c]));
  let c0 = rgb565(mx[0], mx[1], mx[2]);
  let c1 = rgb565(mn[0], mn[1], mn[2]);
  if (c0 < c1) [c0, c1] = [c1, c0];
  const p0 = de565(c0), p1 = de565(c1);
  const pal = [p0, p1, p0.map((v, c) => (2 * v + p1[c]) / 3), p0.map((v, c) => (v + 2 * p1[c]) / 3)];
  let ind = 0;
  for (let i = 0; i < 16; i++) {
    let melhor = 0, md = Infinity;
    for (let k = 0; k < 4; k++) {
      const dr = px[i * 4] - pal[k][0], dg = px[i * 4 + 1] - pal[k][1], db = px[i * 4 + 2] - pal[k][2];
      const d = dr * dr + dg * dg + db * db;
      if (d < md) { md = d; melhor = k; }
    }
    if (c0 === c1) melhor = 0;
    ind |= melhor << (2 * i);
  }
  out.writeUInt16LE(c0, o + 8);
  out.writeUInt16LE(c1, o + 10);
  out.writeUInt32LE(ind >>> 0, o + 12);
}

function comprimirDxt5(img) {
  const bw = Math.max(1, Math.ceil(img.w / 4)), bh = Math.max(1, Math.ceil(img.h / 4));
  const out = Buffer.alloc(bw * bh * 16);
  const px = new Uint8Array(64);
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
        const sx = Math.min(img.w - 1, bx * 4 + x), sy = Math.min(img.h - 1, by * 4 + y);
        const s = (sy * img.w + sx) * 4, d = (y * 4 + x) * 4;
        px[d] = img.data[s]; px[d + 1] = img.data[s + 1]; px[d + 2] = img.data[s + 2]; px[d + 3] = img.data[s + 3];
      }
      blocoDxt5(px, out, (by * bw + bx) * 16);
    }
  }
  return out;
}

/** Gera o arquivo .dds (DXT5 com todos os mipmaps até 4x4). */
function gerarDds(img) {
  const niveis = [];
  let atual = img;
  for (;;) {
    niveis.push(comprimirDxt5(atual));
    if (atual.w <= 4 || atual.h <= 4) break;
    atual = redimensionar(atual, atual.w / 2, atual.h / 2);
  }
  const h = Buffer.alloc(128);
  h.write('DDS ', 0, 'ascii');
  h.writeUInt32LE(124, 4); // dwSize
  h.writeUInt32LE(0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000, 8); // CAPS|HEIGHT|WIDTH|PIXELFORMAT|MIPMAPCOUNT|LINEARSIZE
  h.writeUInt32LE(img.h, 12);
  h.writeUInt32LE(img.w, 16);
  h.writeUInt32LE(niveis[0].length, 20);
  h.writeUInt32LE(niveis.length, 28);
  h.writeUInt32LE(32, 76); // ddspf.dwSize
  h.writeUInt32LE(0x4, 80); // DDPF_FOURCC
  h.write('DXT5', 84, 'ascii');
  h.writeUInt32LE(0x1000 | 0x8 | 0x400000, 108); // TEXTURE|COMPLEX|MIPMAP
  return { dds: Buffer.concat([h, ...niveis]), niveis: niveis.length, w: img.w, h: img.h };
}

module.exports = { decodificar, prepararTamanho, compor, fracaoTransparente, solida, gerarDds, redimensionar, recortar };
