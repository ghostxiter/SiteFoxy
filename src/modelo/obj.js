// Leitor de .obj (Wavefront) + .mtl, como os exportados do The Sims (Sims 4 Studio / Blender).

/**
 * @param {string} texto conteúdo do .obj
 * @returns {{ posicoes: number[][], uvs: number[][], normais: number[][],
 *   grupos: {objeto: string, material: string, faces: number[][][]}[], objetos: string[], mtllibs: string[] }}
 *   Cada face é uma lista de vértices [iPos, iUv, iNormal] (índices base 0, -1 = ausente).
 *   `objeto` vem das linhas "o"/"g": cada peça que o exportador já separou (cabelo, blusa, colar…).
 */
function lerObj(texto) {
  const posicoes = [];
  const uvs = [];
  const normais = [];
  const grupos = [];
  const mtllibs = [];
  let objeto = '';
  let material = '';
  let atual = null;

  const grupo = () => {
    atual = grupos.find((g) => g.objeto === objeto && g.material === material);
    if (!atual) {
      atual = { objeto, material, faces: [] };
      grupos.push(atual);
    }
  };

  const indice = (s, total) => {
    if (s === undefined || s === '') return -1;
    const n = Number.parseInt(s, 10);
    return n < 0 ? total + n : n - 1;
  };

  for (const linhaBruta of texto.split(/\r?\n/)) {
    const linha = linhaBruta.trim();
    if (!linha || linha[0] === '#') continue;
    const partes = linha.split(/\s+/);
    switch (partes[0]) {
      case 'v':
        posicoes.push([+partes[1], +partes[2], +partes[3]]);
        break;
      case 'vt':
        uvs.push([+partes[1], +(partes[2] ?? 0)]);
        break;
      case 'vn':
        normais.push([+partes[1], +partes[2], +partes[3]]);
        break;
      case 'o':
      case 'g':
        objeto = partes.slice(1).join(' ');
        atual = null;
        break;
      case 'usemtl':
        material = partes.slice(1).join(' ');
        atual = null;
        break;
      case 'mtllib':
        mtllibs.push(partes.slice(1).join(' '));
        break;
      case 'f': {
        if (!atual) grupo();
        const verts = partes.slice(1).map((p) => {
          const [a, b, c] = p.split('/');
          return [indice(a, posicoes.length), indice(b, uvs.length), indice(c, normais.length)];
        });
        // Polígonos viram triângulos em leque.
        for (let i = 1; i + 1 < verts.length; i++) atual.faces.push([verts[0], verts[i], verts[i + 1]]);
        break;
      }
      default:
        break;
    }
  }
  const comFaces = grupos.filter((g) => g.faces.length);
  return { posicoes, uvs, normais, grupos: comFaces, objetos: [...new Set(comFaces.map((g) => g.objeto))], mtllibs };
}

/** Lê um .mtl e devolve { material: arquivoDaTexturaDifusa } */
function lerMtl(texto) {
  const mapa = {};
  let atual = null;
  for (const linhaBruta of texto.split(/\r?\n/)) {
    const linha = linhaBruta.trim();
    if (linha.startsWith('newmtl ')) atual = linha.slice(7).trim();
    else if (atual && /^map_Kd\s/i.test(linha)) {
      // map_Kd pode ter opções (-s 1 1 1 arquivo.png): o arquivo é o último token com extensão
      const tokens = linha.split(/\s+/).slice(1);
      const arq = [...tokens].reverse().find((t) => /\.(png|jpe?g|tga|dds|bmp)$/i.test(t)) || tokens.at(-1);
      mapa[atual] = arq.replace(/\\/g, '/');
    }
  }
  return mapa;
}

module.exports = { lerObj, lerMtl };
