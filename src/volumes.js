// Divide um ZIP grande em partes de tamanho limitado, sem mexer nos arquivos e SEM script nenhum
// (um .bat dentro do pacote faz o Windows Defender acusar cavalo de troia).
//  - Se todo arquivo cabe no limite: vários ZIPs independentes (nome.parte1de2.zip…), extrai tudo na mesma pasta.
//  - Se algum arquivo é maior que o limite (ex.: o ped.ydd do modo não streamado): um ZIP dividido no formato
//    padrão (nome.z01, nome.z02 … nome.zip), que o WinRAR e o 7-Zip abrem direto pelo nome.zip.

const path = require('node:path');
const zlib = require('node:zlib');
const AdmZip = require('adm-zip');

const MARGEM = 64 * 1024; // cabeçalhos do zip

/**
 * @param {Buffer|string} zipOriginal
 * @param {string} nomeBase nome do zip original (ex.: morgana.zip)
 * @param {number} limite tamanho máximo de cada volume, em bytes
 * @returns {{ nome: string, dados: Buffer, dividido: boolean }[]} volumes, na ordem
 */
function dividirEmVolumes(zipOriginal, nomeBase, limite) {
  const max = limite - MARGEM;
  const entradas = new AdmZip(zipOriginal).getEntries()
    .filter((e) => !e.isDirectory)
    .map((e) => ({ nome: e.entryName, dados: e.getData() }));
  const base = path.basename(nomeBase, '.zip');
  if (entradas.some((e) => e.dados.length > max)) return zipDividido(entradas, base, max);

  // Encaixa os arquivos nos volumes (maiores primeiro, no primeiro volume onde couber).
  const volumes = [];
  for (const item of [...entradas].sort((a, b) => b.dados.length - a.dados.length)) {
    let v = volumes.find((x) => x.tamanho + item.dados.length <= max);
    if (!v) {
      v = { itens: [], tamanho: 0 };
      volumes.push(v);
    }
    v.itens.push(item);
    v.tamanho += item.dados.length;
  }
  // Os arquivos pequenos (fxmanifest, LEIA-ME) ficam no volume 1.
  const temLeiaMe = (v) => Number(v.itens.some((i) => /LEIA-ME/i.test(i.nome)));
  volumes.sort((a, b) => temLeiaMe(b) - temLeiaMe(a));

  return volumes.map((v, i) => {
    const zip = new AdmZip();
    for (const item of v.itens.sort((a, b) => a.nome.localeCompare(b.nome))) {
      zip.addFile(item.nome, item.dados);
      zip.getEntry(item.nome).header.method = 0; // sem recompressão: os arquivos do GTA já vêm comprimidos
    }
    return { nome: `${base}.parte${i + 1}de${volumes.length}.zip`, dados: zip.toBuffer(), dividido: false };
  });
}

/**
 * ZIP dividido (split/spanned, APPNOTE 8.5): os bytes de um ZIP só, cortados em segmentos nome.z01, nome.z02…
 * e o último nome.zip. Os arquivos vão sem compressão; cabeçalhos nunca ficam partidos entre dois segmentos.
 */
function zipDividido(entradas, base, limite) {
  const segmentos = [];
  let atual = [];
  let usado = 0;
  const novoSegmento = () => {
    segmentos.push(Buffer.concat(atual));
    atual = [];
    usado = 0;
  };
  // Escreve bytes; `inteiro` = não pode ser cortado (cabeçalho), então começa outro segmento se não couber.
  const escrever = (buf, inteiro = false) => {
    if (inteiro && usado + buf.length > limite) novoSegmento();
    let off = 0;
    while (off < buf.length) {
      if (usado === limite) novoSegmento();
      const n = Math.min(limite - usado, buf.length - off);
      atual.push(buf.subarray(off, off + n));
      usado += n;
      off += n;
    }
  };
  const onde = () => ({ disco: segmentos.length, offset: usado });

  const [hora, data] = dataDos();
  escrever(u32(0x08074b50), true); // assinatura de ZIP dividido

  const central = [];
  for (const e of entradas) {
    const nome = Buffer.from(e.nome, 'utf8');
    const crc = zlib.crc32(e.dados);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versão necessária
    local.writeUInt16LE(0x0800, 6); // nome em UTF-8
    local.writeUInt16LE(0, 8); // sem compressão
    local.writeUInt16LE(hora, 10);
    local.writeUInt16LE(data, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(e.dados.length, 18);
    local.writeUInt32LE(e.dados.length, 22);
    local.writeUInt16LE(nome.length, 26);
    local.writeUInt16LE(0, 28);
    const cabecalho = Buffer.concat([local, nome]);
    if (usado + cabecalho.length > limite) novoSegmento();
    const pos = onde();
    escrever(cabecalho, true);
    escrever(e.dados);
    central.push({ nome, crc, tamanho: e.dados.length, ...pos });
  }

  // Diretório central inteiro no último segmento (junto do fim do ZIP).
  const registros = central.map((c) => {
    const h = Buffer.alloc(46);
    h.writeUInt32LE(0x02014b50, 0);
    h.writeUInt16LE(20, 4); // feito por
    h.writeUInt16LE(20, 6); // versão necessária
    h.writeUInt16LE(0x0800, 8);
    h.writeUInt16LE(0, 10);
    h.writeUInt16LE(hora, 12);
    h.writeUInt16LE(data, 14);
    h.writeUInt32LE(c.crc, 16);
    h.writeUInt32LE(c.tamanho, 20);
    h.writeUInt32LE(c.tamanho, 24);
    h.writeUInt16LE(c.nome.length, 28);
    h.writeUInt16LE(0, 30); // extra
    h.writeUInt16LE(0, 32); // comentário
    h.writeUInt16LE(c.disco, 34); // segmento onde o arquivo começa
    h.writeUInt16LE(0, 36);
    h.writeUInt32LE(0, 38);
    h.writeUInt32LE(c.offset, 42); // posição dentro desse segmento
    return Buffer.concat([h, c.nome]);
  });
  const diretorio = Buffer.concat(registros);
  if (usado + diretorio.length + 22 > limite) novoSegmento();
  const inicio = onde();
  escrever(diretorio, true);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(segmentos.length, 4); // este segmento (o último)
  fim.writeUInt16LE(inicio.disco, 6); // segmento onde o diretório começa
  fim.writeUInt16LE(central.length, 8);
  fim.writeUInt16LE(central.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(inicio.offset, 16);
  fim.writeUInt16LE(0, 20);
  escrever(fim, true);
  segmentos.push(Buffer.concat(atual));

  const n = segmentos.length;
  return segmentos.map((dados, i) => ({
    nome: i === n - 1 ? `${base}.zip` : `${base}.z${String(i + 1).padStart(2, '0')}`,
    dados,
    dividido: true,
  }));
}

function u32(v) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(v >>> 0, 0);
  return b;
}

/** Hora e data no formato do ZIP (MS-DOS). */
function dataDos(d = new Date()) {
  const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [hora, data];
}

module.exports = { dividirEmVolumes };

