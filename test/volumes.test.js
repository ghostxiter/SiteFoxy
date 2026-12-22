const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const AdmZip = require('adm-zip');
const { dividirEmVolumes } = require('../src/volumes');

test('arquivo maior que o limite: ZIP dividido padrão (.z01 … .zip), sem .bat, que remonta byte a byte', () => {
  const grande = crypto.randomBytes(300_000);
  const original = new AdmZip();
  original.addFile('ped/stream/ped.ydd', grande);
  original.addFile('ped/fxmanifest.lua', Buffer.from('fx_version "cerulean"'));
  original.addFile('ped/LEIA-ME.txt', Buffer.from('leia'));
  const limite = 64 * 1024 + 100_000;
  const vols = dividirEmVolumes(original.toBuffer(), 'ped.zip', limite);

  assert.ok(vols.length >= 3);
  assert.deepStrictEqual(vols.map((v) => v.nome), [...vols.slice(0, -1).map((_, i) => `ped.z0${i + 1}`), 'ped.zip']);
  for (const v of vols) assert.ok(v.dados.length <= limite && v.dividido);
  assert.strictEqual(vols[0].dados.readUInt32LE(0), 0x08074b50); // assinatura de ZIP dividido

  // Lê o ZIP dividido como o WinRAR/7-Zip: diretório central no fim do último segmento, cada arquivo
  // começa no segmento/offset indicado e os bytes seguem pelos segmentos seguintes.
  const segs = vols.map((v) => v.dados);
  const ultimo = segs.at(-1);
  const fim = ultimo.length - 22;
  assert.strictEqual(ultimo.readUInt32LE(fim), 0x06054b50);
  assert.strictEqual(ultimo.readUInt16LE(fim + 4), segs.length - 1);
  const total = ultimo.readUInt16LE(fim + 10);
  let cd = segs[ultimo.readUInt16LE(fim + 6)].subarray(ultimo.readUInt32LE(fim + 16));
  const arquivos = new Map();
  for (let k = 0; k < total; k++) {
    const nomeLen = cd.readUInt16LE(28), tamanho = cd.readUInt32LE(24), disco = cd.readUInt16LE(34), off = cd.readUInt32LE(42);
    const nome = cd.subarray(46, 46 + nomeLen).toString();
    const juntos = Buffer.concat(segs.slice(disco)).subarray(off);
    assert.strictEqual(juntos.readUInt32LE(0), 0x04034b50, nome);
    const inicio = 30 + juntos.readUInt16LE(26) + juntos.readUInt16LE(28);
    arquivos.set(nome, juntos.subarray(inicio, inicio + tamanho));
    cd = cd.subarray(46 + nomeLen);
  }
  assert.ok(arquivos.get('ped/stream/ped.ydd').equals(grande));
  assert.strictEqual(arquivos.get('ped/LEIA-ME.txt').toString(), 'leia');
  assert.ok(![...arquivos.keys()].some((n) => /\.(bat|cmd|ps1|vbs)$/i.test(n)), 'nenhum script no pacote');
});

test('tudo cabe no limite: ZIPs independentes, sem .bat', () => {
  const original = new AdmZip();
  for (let i = 0; i < 4; i++) original.addFile(`ped/stream/p${i}.ydd`, crypto.randomBytes(60_000));
  original.addFile('ped/LEIA-ME.txt', Buffer.from('leia'));
  const vols = dividirEmVolumes(original.toBuffer(), 'ped.zip', 64 * 1024 + 130_000);
  assert.ok(vols.length >= 2);
  const nomes = vols.flatMap((v) => new AdmZip(v.dados).getEntries().map((e) => e.entryName));
  assert.strictEqual(nomes.length, 5);
  assert.ok(!nomes.some((n) => /\.bat$/i.test(n)));
  assert.ok(vols.every((v) => !v.dividido && /\.parte\d+de\d+\.zip$/.test(v.nome)));
});
