// Rig automático: liga cada vértice aos ossos do esqueleto do SKELL.
//
// - Braços, pernas e dedos: pelos ossos mais próximos (distância até o segmento do osso).
// - Coluna (pélvis -> coluna -> pescoço -> cabeça): em "fatias" ao longo do eixo do corpo,
//   com transição suave nas juntas. Só a distância erra em personagens cabeçudos
//   (bebês, chibis do The Sims), em que o pescoço fica mais perto do rosto que a cabeça.

const MAX_INFLUENCIAS = 4;

// Só ossos de deformação do corpo (SKEL_*). IK/PH/MH/EO são auxiliares e FB_ é rosto.
const ehOssoDeCorpo = (nome) => /^SKEL_/i.test(nome) && !/^SKEL_ROOT$/i.test(nome);

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const comp = (a) => Math.sqrt(dot(a, a));

function distanciaSegmento(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a);
  const len2 = dot(ab, ab);
  const t = len2 > 1e-12 ? Math.max(0, Math.min(1, dot(ap, ab) / len2)) : 0;
  return comp([ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t]);
}

function prepararOssos(ossos) {
  const corpo = ossos.filter((o) => ehOssoDeCorpo(o.nome));
  if (!corpo.length) throw new Error('O esqueleto não tem ossos SKEL_* para fazer o rig.');
  const porIndice = new Map(ossos.map((o) => [o.indice, o]));
  // Sobe na hierarquia até achar um ancestral de corpo (pula ossos auxiliares no meio).
  const paiDeCorpo = (o) => {
    let p = porIndice.get(o.pai);
    while (p && !ehOssoDeCorpo(p.nome)) p = porIndice.get(p.pai);
    return p;
  };
  const filhos = new Map(corpo.map((o) => [o.indice, []]));
  for (const o of corpo) {
    const p = paiDeCorpo(o);
    if (p) filhos.get(p.indice).push(o);
  }

  const lista = corpo.map((o) => {
    const fs = filhos.get(o.indice).filter((f) => comp(sub(f.pos, o.pos)) > 1e-4);
    if (fs.length) return { indice: o.indice, nome: o.nome, pos: o.pos, segmentos: fs.map((f) => [o.pos, f.pos]) };
    // Osso de ponta (dedão, ponta dos dedos): estende na direção em que ele cresce.
    const p = paiDeCorpo(o);
    if (!p) return { indice: o.indice, nome: o.nome, pos: o.pos, segmentos: [[o.pos, o.pos]] };
    const dir = sub(o.pos, p.pos);
    const len = comp(dir) || 1;
    const ext = Math.max(len, 0.02);
    return { indice: o.indice, nome: o.nome, pos: o.pos, segmentos: [[o.pos, o.pos.map((v, i) => v + (dir[i] / len) * ext)]] };
  });

  // Coluna: da cabeça descendo pelos pais (no GTA a coluna sai do SKEL_ROOT por SKEL_Spine_Root,
  // não da pélvis), e a pélvis entra como base.
  const cabeca = corpo.find((o) => /^skel_head$/i.test(o.nome));
  const pelvis = corpo.find((o) => /^skel_pelvis$/i.test(o.nome));
  const cadeia = [];
  for (let o = cabeca; o; o = paiDeCorpo(o)) cadeia.unshift(o);
  if (pelvis && !cadeia.includes(pelvis)) cadeia.unshift(pelvis);
  let eixo = null;
  if (cabeca && cadeia.length >= 3) {
    const d = sub(cabeca.pos, cadeia[0].pos);
    eixo = d.map((v) => v / (comp(d) || 1));
  }
  // Ordena ao longo do eixo e descarta ossos colados (ex.: Spine_Root na mesma altura da pélvis).
  const fatias = [];
  if (eixo) {
    for (const o of [...cadeia].sort((a, b) => dot(a.pos, eixo) - dot(b.pos, eixo))) {
      const s = dot(o.pos, eixo);
      if (!fatias.length || s - fatias.at(-1).s > 0.005) fatias.push({ indice: o.indice, s });
    }
    // A cabeça começa abaixo da junta dela (queixo/bochechas): a divisa pescoço/cabeça fica
    // a 35% do caminho. Em bebês e chibis o "pescoço" fica quase todo dentro da cabeça.
    const n = fatias.length;
    if (n >= 2) fatias[n - 1].s = fatias[n - 2].s + 0.35 * (fatias[n - 1].s - fatias[n - 2].s);
  }
  return { lista, cadeia: fatias, eixo: fatias.length >= 3 ? eixo : null };
}

const suave = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** Pesos da coluna pela posição ao longo do eixo do corpo (fatias com transição nas juntas). */
function pesosDaCadeia(p, cadeia, eixo) {
  const s = dot(p, eixo);
  const n = cadeia.length;
  if (s <= cadeia[0].s) return [[cadeia[0].indice, 1]];
  if (s >= cadeia[n - 1].s) {
    // Logo acima da junta da cabeça ainda mistura um pouco com o pescoço.
    const h = 0.25 * (cadeia[n - 1].s - cadeia[n - 2].s);
    const t = suave((s - cadeia[n - 1].s + h) / (2 * h));
    return t >= 1 ? [[cadeia[n - 1].indice, 1]] : [[cadeia[n - 1].indice, t], [cadeia[n - 2].indice, 1 - t]];
  }
  let k = 0;
  while (k + 1 < n && s >= cadeia[k + 1].s) k++;
  // fatia do osso k: [s_k, s_k+1). Mistura com o vizinho perto de cada junta.
  const out = new Map([[cadeia[k].indice, 1]]);
  const misturar = (junta, abaixo, acima, comprimento) => {
    const h = Math.max(0.01, 0.25 * comprimento);
    const t = suave((s - junta + h) / (2 * h)); // 0 = osso de baixo, 1 = osso de cima
    if (t > 0 && t < 1) {
      out.clear();
      out.set(abaixo, 1 - t);
      out.set(acima, t);
    }
  };
  const len = cadeia[k + 1].s - cadeia[k].s;
  if (k + 1 < n) misturar(cadeia[k + 1].s, cadeia[k].indice, cadeia[k + 1].indice, len);
  if (k > 0 && out.size === 1) misturar(cadeia[k].s, cadeia[k - 1].indice, cadeia[k].indice, cadeia[k].s - cadeia[k - 1].s);
  return [...out];
}

/**
 * @param {number[][]} posicoes vértices já no espaço do ped
 * @param {ReturnType<typeof prepararOssos>} rig
 * @returns {{ indices: number[], pesos: number[] }[]} pesos em bytes somando 255
 */
function calcularPesos(posicoes, rig) {
  const { lista, cadeia, eixo } = rig;
  const naCadeia = new Set(cadeia.map((c) => c.indice));
  const out = new Array(posicoes.length);
  const dist = new Float64Array(lista.length);
  for (let v = 0; v < posicoes.length; v++) {
    const p = posicoes[v];
    for (let b = 0; b < lista.length; b++) {
      let d = Infinity;
      for (const [a, c] of lista[b].segmentos) d = Math.min(d, distanciaSegmento(p, a, c));
      dist[b] = d;
    }
    const ordem = [...dist.keys()].sort((a, b) => dist[a] - dist[b]).slice(0, MAX_INFLUENCIAS);
    // Peso cai rápido com a distância; o osso mais perto sempre domina.
    const base = Math.max(dist[ordem[0]], 0.005);
    const brutos = ordem.map((b) => Math.pow(base / Math.max(dist[b], 1e-6), 4));
    const soma = brutos.reduce((s, x) => s + x, 0);
    let pesos = new Map(ordem.map((b, i) => [lista[b].indice, brutos[i] / soma]));

    // A parte que caiu na coluna é redistribuída pelas fatias do eixo do corpo.
    if (eixo) {
      let fracaoCadeia = 0;
      for (const [i, w] of pesos) if (naCadeia.has(i)) fracaoCadeia += w;
      if (fracaoCadeia > 0) {
        const novo = new Map([...pesos].filter(([i]) => !naCadeia.has(i)));
        for (const [i, w] of pesosDaCadeia(p, cadeia, eixo)) novo.set(i, (novo.get(i) || 0) + w * fracaoCadeia);
        pesos = novo;
      }
    }

    const top = [...pesos].sort((a, b) => b[1] - a[1]).slice(0, MAX_INFLUENCIAS);
    const somaTop = top.reduce((s, [, w]) => s + w, 0);
    const bytes = top.map(([, w]) => Math.round((w / somaTop) * 255));
    bytes[0] += 255 - bytes.reduce((s, x) => s + x, 0); // soma exata 255
    while (top.length < MAX_INFLUENCIAS) { top.push([top[0][0], 0]); bytes.push(0); }
    out[v] = { indices: top.map(([i]) => i), pesos: bytes };
  }
  return out;
}

module.exports = { prepararOssos, calcularPesos };
