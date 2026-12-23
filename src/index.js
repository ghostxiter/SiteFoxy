const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { execFile } = require('node:child_process');
const config = require('./config');
const { ErroConversao } = require('./converter');
const { ErroHttp, json, verificarOrigem, lerJson, lerEnvio, sessao, entrar, sair } = require('./http');
const orders = require('./orders');
const site = require('./painel');

const publicos = new Map([
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/estilo.css', ['public/estilo.css', 'text/css; charset=utf-8']],
  ['/app.js', ['public/app.js', 'text/javascript; charset=utf-8']],
  ['/foxy.png', ['public/foxy.png', 'image/png']],
  ['/foxy-store.png', ['public/foxy-store.png', 'image/png']],
  ['/marca.svg', ['public/marca.svg', 'image/svg+xml']],
  ['/outfit.woff2', ['node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2', 'font/woff2']],
]);

async function enviarArquivo(res, caminho, tipo, nome) {
  const stat = await fs.promises.stat(caminho);
  if (nome) res.setHeader('Content-Disposition', `attachment; filename="${nome.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
  res.writeHead(200, { 'Content-Type': tipo, 'Content-Length': stat.size });
  await pipeline(fs.createReadStream(caminho), res);
}

let recebendo = false;

async function atender(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  verificarOrigem(req);
  const rota = req.url.split('?')[0];
  const get = req.method === 'GET';
  const post = req.method === 'POST';
  if (get && publicos.has(rota)) {
    const [rel, tipo] = publicos.get(rota);
    if (tipo.startsWith('image/') || tipo.startsWith('font/')) res.setHeader('Cache-Control', 'private, max-age=3600');
    return enviarArquivo(res, path.join(config.root, rel), tipo);
  }
  if (post && rota === '/api/login') return entrar(req, res);
  if (get && rota === '/api/sessao') return json(res, { ativa: Boolean(sessao(req)) });
  if (!rota.startsWith('/api/')) throw new ErroHttp(404, 'Página não encontrada.');
  if (!sessao(req)) throw new ErroHttp(401, 'Entre novamente para continuar.');
  if (post && rota === '/api/sair') return sair(req, res);
  if (get && rota === '/api/painel') return json(res, site.painel());

  if (post && ['/api/skells', '/api/pedidos'].includes(rota)) {
    if (recebendo) throw new ErroHttp(409, 'Aguarde a análise do envio anterior.');
    recebendo = true;
    try {
      const { campos, arquivos } = await lerEnvio(req);
      if (rota === '/api/skells') return json(res, await site.cadastrar(campos, arquivos), 201);
      const pedido = await orders.criarOrcamento({ nomePed: '', ...campos }, arquivos);
      return json(res, orders.apresentar(pedido), 201);
    } finally {
      recebendo = false;
    }
  }
  const skell = /^\/api\/skells\/(\d+)(\/slot)?$/.exec(rota);
  if (skell && ((req.method === 'DELETE' && !skell[2]) || (post && skell[2]))) {
    site.alterarSkell(skell[1], skell[2] ? await lerJson(req) : null);
    return json(res, { ok: true });
  }
  const pedido = /^\/api\/pedidos\/([0-9a-f]{12})(?:\/(confirmar|cancelar|zip))?$/.exec(rota);
  if (pedido) {
    const [, id, acao] = pedido;
    if (post && ['confirmar', 'cancelar'].includes(acao)) {
      orders.decidir(id, acao === 'confirmar');
      return json(res, orders.apresentar(orders.obterPedido(id)));
    }
    const p = orders.obterPedido(id);
    if (get && !acao) return json(res, orders.apresentar(p));
    if (get && acao === 'zip') {
      if (!orders.apresentar(p).disponivel) throw new ErroHttp(410, 'Este ZIP não está disponível.');
      return enviarArquivo(res, orders.arquivo(id), 'application/zip', p.resultado_nome || 'skin.zip');
    }
  }
  throw new ErroHttp(404, 'Página não encontrada.');
}

function criarServidor() {
  const server = http.createServer((req, res) => {
    atender(req, res).catch((e) => {
      if (res.headersSent || res.destroyed) return res.destroy();
      if (e instanceof ErroHttp || e instanceof ErroConversao) return json(res, { erro: e.message }, e.status || 400);
      console.error('Erro ao atender o pedido:', e);
      json(res, { erro: 'Falha interna. Veja o registro em data/logs.' }, 500);
    });
  });
  server.once('listening', () => {
    const limpar = () => {
      try { orders.limpar(); } catch (e) { console.error('Erro de limpeza:', e); }
    };
    limpar();
    orders.retomarFila();
    const timer = setInterval(limpar, 60_000);
    server.once('close', () => clearInterval(timer));
  });
  return server;
}

if (require.main === module) {
  require('./registro').iniciarRegistro(config.dataDir);
  const server = criarServidor();
  const url = `http://127.0.0.1:${config.porta}/`;
  const abrir = () => {
    if (process.platform === 'win32' && process.argv.includes('--abrir')) {
      execFile('rundll32.exe', ['url.dll,FileProtocolHandler', url], { windowsHide: true });
    }
  };
  server.on('error', async (err) => {
    if (err.code === 'EADDRINUSE') {
      const site = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(2000) })
        .then((r) => r.text()).catch(() => '');
      if (site.includes('<title>Foxy Auto Converter</title>')) return abrir();
      console.error('Porta em uso. Ajuste FOXY_PORT no .env e tente novamente.');
    } else console.error(err);
    process.exitCode = 1;
  });
  server.listen(config.porta, config.host, () => {
    console.log(`Foxy Auto Converter • http://${config.host}:${config.porta}/`);
    abrir();
  });
}

module.exports = { criarServidor };
