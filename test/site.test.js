const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { once } = require('node:events');
const { setTimeout: esperar } = require('node:timers/promises');
const AdmZip = require('adm-zip');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'foxy-site-'));
process.env.DATA_DIR = tmp;
process.env.FOXY_USER = 'foxy';
process.env.FOXY_PASSWORD = 'foxy';
const { criarServidor } = require('../src');
const { nomeDePed } = require('../src/modelo/pacote');
const db = require('../src/db');
const orders = require('../src/orders');
const server = criarServidor();
let base;
before(async () => {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await once(server, 'close');
  db.db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function http(rota, cookie, dados, method = dados ? 'POST' : 'GET') {
  const headers = { 'X-Foxy': '1', Cookie: cookie || '' };
  const body = dados instanceof FormData ? dados : JSON.stringify(dados);
  return fetch(base + '/api/' + rota, { headers, method, body });
}
function form(campos, arquivos = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  for (const [nome, dados] of Object.entries(arquivos)) fd.append('arquivos', new Blob([dados]), nome);
  return fd;
}
async function login() {
  const r = await http('login', '', { usuario: 'foxy', senha: 'foxy' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  return r.headers.get('set-cookie').split(';')[0];
}
async function ok(res) {
  const dados = await res.json();
  assert.ok(res.ok, dados.erro);
  return dados;
}
async function converter(cred, fd) {
  let p = await ok(await http('pedidos', cred, fd));
  assert.equal(p.status, 'orcamento');
  const rota = 'pedidos/' + p.id;
  assert.equal((await http(rota + '/zip', cred)).status, 410);
  assert.equal((await http('skells/' + p.skellId, cred, undefined, 'DELETE')).status, 400);
  p = await ok(await http(rota + '/confirmar', cred, {}));
  assert.equal((await http(rota + '/confirmar', cred, {})).status, 400);
  for (let i = 0; i < 600 && ['fila', 'processando'].includes(p.status); i++) {
    await esperar(150);
    p = await ok(await http(rota, cred));
  }
  assert.equal(p.status, 'concluido', p.erro || 'Conversão não terminou.');
  assert.equal((await http(rota + '/zip')).status, 401);
  const zipRes = await http(rota + '/zip', cred);
  assert.equal(zipRes.status, 200);
  assert.match(zipRes.headers.get('content-disposition'), /attachment/);
  return { p, zip: new AdmZip(Buffer.from(await zipRes.arrayBuffer())) };
}

test('login, sessão protegida, origem e encerramento', async () => {
  const arte = await fetch(base + '/foxy-store.png');
  assert.equal(arte.status, 200);
  assert.equal(arte.headers.get('content-type'), 'image/png');
  assert.equal((await http('painel')).status, 401);
  assert.equal((await http('login', '', { usuario: 'foxy', senha: 'errada' })).status, 401);
  assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: { Origin: 'https://example.org' } })).status, 403);
  const cookie = await login();
  for (const caminho of ['/.env', '/data/bot.sqlite', '/src/config.js']) {
    assert.equal((await fetch(base + caminho, { headers: { cookie } })).status, 404);
  }
  assert.equal((await ok(await http('painel', cookie))).usuario, 'foxy');
  await ok(await http('sair', cookie, {}));
  assert.equal((await http('painel', cookie)).status, 401);
});

test('nome dos arquivos de skin recebe FOXY_STORE e nome da criança', () => {
  assert.equal(nomeDePed('luna'), 'FOXY_STORE_Luna');
  assert.equal(nomeDePed('FOXY STORE_luna'), 'FOXY_STORE_Luna');
  assert.equal(nomeDePed('Ana Clara'), 'FOXY_STORE_Ana_Clara');
});

test('SKELL manual, análise, cancelamento, confirmação, ZIP, slots e validade', async () => {
  const c = await login();
  const campos = { nome: 'Teste', base: 'mp_f', slot: 5 };
  const s = await ok(await http('skells', c, form(campos)));
  assert.equal((await http('skells', c, form(campos))).status, 400);
  assert.equal((await http('skells', c, form({ nome: 'outro', base: 'addon_f', tipo: 'pacote' }))).status, 400);
  const dados = { skellId: s.id, formato: 'roupas' };
  assert.equal((await http('pedidos', c, form(dados, { 'ruim.txt': 'teste' }))).status, 400);
  const pecas = { 'jbib_000_u.ydd': 'abc', 'jbib_diff_000_a_uni.ytd': 'def' };
  const previa = await ok(await http('pedidos', c, form(dados, pecas)));
  await ok(await http('pedidos/' + previa.id + '/cancelar', c, {}));
  assert.equal(fs.existsSync(path.join(tmp, 'uploads', previa.id)), false);
  const { p, zip } = await converter(c, form(dados, pecas));
  assert.equal(zip.readAsText('Teste/stream/mp_f_freemode_01^jbib_005_u.ydd'), 'abc');
  assert.equal(db.slotsDoSkell(db.skell(s.id)).jbib, 6);
  await ok(await http('skells/' + s.id + '/slot', c, { comp: 'jbib', proximo: 42 }));
  assert.equal(db.slotsDoSkell(db.skell(s.id)).jbib, 42);
  await ok(await http('skells/' + s.id, c, undefined, 'DELETE'));
  db.atualizarPedido(p.id, { resultado: 'Z:/origem-antiga/ignorar.zip', detalhes: null, concluido: 1 });
  orders.limpar();
  assert.equal((await http('pedidos/' + p.id + '/zip', c)).status, 200);
  db.atualizarPedido(p.id, { detalhes: '{}' });
  orders.limpar();
  assert.equal(fs.existsSync(orders.arquivo(p.id)), false);
});

const exemplo = path.join(__dirname, '..', 'saida-teste', 'skin_sims_teste.zip');
const pasta = path.join(__dirname, '..', 'data', 'skells', '3');
const podeTestar = require('../src/modelo/ragetool').disponivel() &&
  [exemplo, path.join(pasta, 'skell.yft'), path.join(pasta, 'skell.ymt')].every((p) => fs.existsSync(p));

test('o conversor não entrega um ped só com slots vazios ou recortes transparentes', { skip: !podeTestar }, async () => {
  const { PNG } = require('pngjs');
  const { montarPedSims } = require('../src/modelo/pacote');
  const arquivos = await require('../src/converter').extrair([{ nome: 'skin.zip', dados: fs.readFileSync(exemplo) }]);
  const dados = {
    arquivos, nomePed: nomeDePed('teste_foxy'), closet: 'acc', streamado: true, openFormats: true,
    skell: { nome: 'Fofuxo', base: 'addon_f', escala: 1, move_z: -0.994, rotacao: 0 },
    skellArquivos: { yft: fs.readFileSync(path.join(pasta, 'skell.yft')), ymt: fs.readFileSync(path.join(pasta, 'skell.ymt')) },
  };
  // O exemplo só tem o corpo. Sem acessórios, o closet acc teria apenas a base invisível.
  await assert.rejects(montarPedSims(dados), /Nenhuma peça visível/);
  const png = new PNG({ width: 64, height: 64 });
  png.data.fill(0);
  png.data[3] = 255; // Há um pixel opaco, mas fica fora da UV do triângulo.
  const mapa = { caminho: 'oculos.png', dados: PNG.sync.write(png) };
  arquivos.push(mapa, { caminho: 'oculos.mtl', dados: Buffer.from('newmtl oculos\nmap_Kd oculos.png\n') }, {
    caminho: 'oculos.obj',
    dados: Buffer.from([
      'mtllib oculos.mtl', 'v -0.02 0.88 0.10', 'v 0.02 0.88 0.10', 'v 0.02 0.90 0.10',
      'vt .1 .75', 'vt .5 .75', 'vt .5 .9', 'usemtl oculos', 'f 1/1 2/2 3/3',
    ].join('\n')),
  });
  await assert.rejects(montarPedSims(dados), /sem pixels opacos no recorte/);
  png.data.fill(255);
  mapa.dados = PNG.sync.write(png);
  const { zip } = await montarPedSims(dados);
  const resultado = new AdmZip(zip);
  assert.ok(resultado.getEntry('FOXY_STORE_Teste_Foxy/stream/FOXY_STORE_Teste_Foxy.yft'));
  assert.ok(resultado.getEntry('FOXY_STORE_Teste_Foxy/stream/FOXY_STORE_Teste_Foxy.ymt'));
  assert.ok(!resultado.getEntries().some((e) => /\^head_\d+_u\.(ydd|odd)$/i.test(e.name)));
  assert.ok(resultado.getEntry('FOXY_STORE_Teste_Foxy/stream/FOXY_STORE_Teste_Foxy^teef_001_u.ydd'));
  assert.ok(resultado.getEntry('FOXY_STORE_Teste_Foxy/stream/FOXY_STORE_Teste_Foxy^teef_diff_001_a_uni.ytd'));
  assert.ok(resultado.getEntry('FOXY_STORE_Teste_Foxy_openformats/FOXY_STORE_Teste_Foxy^teef_001_u.odd'));
});

test('SKELL com arquivos e conversão de skin The Sims com OpenFormats', { skip: !podeTestar }, async () => {
  const c = await login();
  const skell = await ok(await http('skells', c, form({ nome: 'Fofuxo', base: 'addon_f', moveZ: '-0,994' }, {
    'skell.yft': fs.readFileSync(path.join(pasta, 'skell.yft')),
    'skell.ymt': fs.readFileSync(path.join(pasta, 'skell.ymt')),
  })));
  const { p, zip } = await converter(c, form({
    skellId: skell.id, formato: 'sims_v3', nomePed: 'teste_foxy', openFormats: 'sim', streamado: 'nao',
  }, { 'skin.zip': fs.readFileSync(exemplo) }));
  assert.ok(p.detalhes.closet.length > 0);
  assert.ok(zip.getEntry('FOXY_STORE_Teste_Foxy/stream/FOXY_STORE_Teste_Foxy.ydd'));
  assert.ok(zip.getEntry('FOXY_STORE_Teste_Foxy/stream/FOXY_STORE_Teste_Foxy.ytd'));
  assert.ok(zip.getEntries().some((f) => f.entryName.endsWith('.odd')));
  const odrs = zip.getEntries().filter((e) => e.name.endsWith('.odr'));
  assert.ok(odrs.length > 0);
  for (const e of odrs) {
    const odr = zip.readAsText(e);
    assert.match(odr, /DiffuseSampler \*NULL\*/);
    assert.doesNotMatch(odr, /_diff_/);
  }
  assert.ok(!zip.getEntries().some((e) => /_diff_.*\.dds$/i.test(e.name)));
  const meshes = zip.getEntries().filter((e) => e.name.endsWith('.mesh'));
  assert.equal(meshes.length, odrs.length);
  for (const e of meshes) {
    const texto = zip.readAsText(e);
    const linhas = texto.split(/\r?\n/).filter((l) => l.includes(' / '));
    assert.ok(linhas.length > 0 && linhas.every((l) => l.includes(' / 255 129 0 255 / 0 0 0 0 / ')));
    assert.equal((texto.match(/\bGeometry\b/g) || []).length, 1);
    for (const l of linhas) {
      const pesos = l.trim().split(' / ')[1].split(/\s+/).map(Number);
      assert.ok(Math.abs(pesos.reduce((s, p) => s + p, 0) - 1) < 1e-7);
    }
  }
});
