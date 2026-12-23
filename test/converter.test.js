const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const AdmZip = require('adm-zip');
const { extrair, analisar, converter, ErroConversao } = require('../src/converter');

const b = (s) => Buffer.from(s);

function zipCom(arquivos) {
  const z = new AdmZip();
  for (const [nome, conteudo] of Object.entries(arquivos)) z.addFile(nome, b(conteudo));
  return z.toBuffer();
}

const nomesNoZip = (buffer) => new AdmZip(buffer).getEntries().map((e) => e.entryName).sort();

test('roupas: renumera nos slots livres e sequencia as texturas', async () => {
  const uploads = [{
    nome: 'skins.zip',
    dados: zipCom({
      'camisa/jbib_000_u.ydd': 'm1',
      'camisa/jbib_diff_000_a_uni.ytd': 't1',
      'camisa/jbib_diff_000_c_uni.ytd': 't2',
      'calca/lowr_005_r.ydd': 'm2',
      'calca/lowr_diff_005_a_whi.ytd': 't3',
      'calca/lowr_diff_005_a_bla.ytd': 't4',
      'chapeu/p_head_002.ydd': 'm3',
      'chapeu/p_head_diff_002_b.ytd': 't5',
      'leiame.txt': 'x',
    }),
  }];
  const arquivos = await extrair(uploads);
  const r = await converter(arquivos, {
    formato: 'roupas',
    skell: { nome: 'MXM_Teste', modelo: 'MeuPed', base: 'addon_m' },
    slots: { jbib: 12, lowr: 3 },
    resource: 'MXM_Teste',
  });

  assert.strictEqual(r.conjuntos, 3);
  assert.deepStrictEqual(r.proximos, { lowr: 4, jbib: 13, p_head: 1 });
  assert.deepStrictEqual(nomesNoZip(r.zip), [
    'MXM_Teste/LEIA-ME.txt',
    'MXM_Teste/fxmanifest.lua',
    'MXM_Teste/stream/meuped^jbib_012_u.ydd',
    'MXM_Teste/stream/meuped^jbib_diff_012_a_uni.ytd',
    'MXM_Teste/stream/meuped^jbib_diff_012_b_uni.ytd',
    'MXM_Teste/stream/meuped^lowr_003_r.ydd',
    'MXM_Teste/stream/meuped^lowr_diff_003_a_bla.ytd',
    'MXM_Teste/stream/meuped^lowr_diff_003_a_whi.ytd',
    'MXM_Teste/stream/meuped_p^p_head_000.ydd',
    'MXM_Teste/stream/meuped_p^p_head_diff_000_a.ytd',
  ]);
});

test('roupas: mesma numeração em pastas diferentes vira conjuntos separados', async () => {
  const arquivos = await extrair([{ nome: 'a.zip', dados: zipCom({ 'a/jbib_000_u.ydd': '1', 'b/jbib_000_u.ydd': '2' }) }]);
  assert.strictEqual(analisar(arquivos, 'roupas').conjuntos.length, 2);
  assert.strictEqual(analisar(arquivos, 'replace').conjuntos.length, 1);
});

test('aceita prefixos (FiveM ^ e de pacote) e nomes sem sufixo', async () => {
  const arquivos = await extrair([
    { nome: 'outroped^jbib_004_u.ydd', dados: b('x') },
    { nome: 'Newborn_LOWR_001.ydd', dados: b('x') },
    { nome: 'newborn_lowr_diff_001_a.ytd', dados: b('x') },
    { nome: 'loja_p_eyes_002.ydd', dados: b('x') },
  ]);
  const { conjuntos } = analisar(arquivos, 'replace');
  assert.deepStrictEqual(conjuntos.map((g) => `${g.comp}:${g.id}:${g.arquivos.length}`), ['lowr:1:2', 'jbib:4:1', 'p_eyes:2:1']);
});

test('zip dentro de zip', async () => {
  const interno = zipCom({ 'jbib_000_u.ydd': 'x' });
  const z = new AdmZip();
  z.addFile('pacote/skin.zip', interno);
  const arquivos = await extrair([{ nome: 'externo.zip', dados: z.toBuffer() }]);
  assert.strictEqual(analisar(arquivos, 'roupas').conjuntos.length, 1);
});

test('abre RAR5 e percorre os arquivos extraídos', async () => {
  // Fixture RAR5 mínimo, com testfile.txt contendo "Testing 123".
  const rar = Buffer.from('UmFyIRoHAQAzkrXlCgEFBgAFAQGAgAAkmeyhIgICjAAGjAC2gwLQDlA6/o/BboAAAQx0ZXN0ZmlsZS50eHRUZXN0aW5nIDEyMwodd1ZRAwUEAA==', 'base64');
  const arquivos = await extrair([{ nome: 'skin.rar', dados: rar }]);
  assert.deepStrictEqual(arquivos.outros, ['skin/testfile.txt']);
});

test('abre .7z pelo tar do sistema', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'teste7z-'));
  try {
    fs.writeFileSync(path.join(tmp, 'lowr_000_u.ydd'), 'x');
    try {
      execFileSync('tar', ['--format', '7zip', '-cf', path.join(tmp, 'a.7z'), '-C', tmp, 'lowr_000_u.ydd'], { stdio: 'ignore' });
    } catch {
      return t.skip('tar sem suporte a 7z neste sistema');
    }
    const arquivos = await extrair([{ nome: 'a.7z', dados: fs.readFileSync(path.join(tmp, 'a.7z')) }]);
    assert.strictEqual(analisar(arquivos, 'roupas').conjuntos.length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ped completo: renomeia o ped, corrige peds.meta e gera data_file', async () => {
  const arquivos = await extrair([{
    nome: 'ped.zip',
    dados: zipCom({
      'stream/stream/boosterm.yft': 'y', 'stream/stream/boosterm.ymt': 'm',
      'stream/peds.meta': '<CPedModelInfo__InitDataList><InitDatas><Item><Name>OutroPed_X</Name></Item></InitDatas></CPedModelInfo__InitDataList>',
      'boosterm/uppr_000_u.ydd': 'a', 'boosterm/uppr_diff_000_a_uni.ytd': 'b',
      'boosterm_p/p_eyes_000.ydd': 'c',
      'openformats/boosterm.skel': 'ignorado',
    }),
  }]);
  const r = await converter(arquivos, {
    formato: 'ped',
    skell: { nome: 'Booster', modelo: 'mxm_booster', base: 'addon_m' },
    slots: {},
    resource: 'Booster',
  });
  const nomes = nomesNoZip(r.zip);
  assert.ok(nomes.includes('Booster/stream/mxm_booster.yft'));
  assert.ok(nomes.includes('Booster/stream/mxm_booster.ymt'));
  assert.ok(nomes.includes('Booster/stream/mxm_booster^uppr_000_u.ydd'));
  assert.ok(nomes.includes('Booster/stream/mxm_booster_p^p_eyes_000.ydd'));
  const zip = new AdmZip(r.zip);
  assert.match(zip.readAsText('Booster/peds.meta'), /<Name>mxm_booster<\/Name>/);
  assert.match(zip.readAsText('Booster/fxmanifest.lua'), /PED_METADATA_FILE/);
  assert.ok(r.avisos.some((a) => a.includes('OutroPed_X')));
});

test('erros claros para envio inválido', async () => {
  await assert.rejects(extrair([{ nome: 'x.rpf', dados: b('') }]), ErroConversao);
  await assert.rejects(extrair([{ nome: 'quebrado.zip', dados: b('isso não é zip') }]), ErroConversao);
  await assert.rejects(
    async () => analisar(await extrair([{ nome: 'a.zip', dados: zipCom({ 'foto.png': 'x' }) }]), 'roupas'),
    /foto\.png/,
  );
  await assert.rejects(async () => analisar(await extrair([{ nome: 'jbib_000_u.ydd', dados: b('x') }]), 'ped'), ErroConversao);
});
