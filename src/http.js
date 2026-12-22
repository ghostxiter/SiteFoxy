const { randomBytes, createHash, timingSafeEqual } = require('node:crypto');
const config = require('./config');

const MB = 1024 ** 2;
const max = config.conversao.tamanhoMaximoUploadMB * MB;
const sessoes = new Map();
const falhas = [];
const hash = (s) => createHash('sha256').update(s).digest();

class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function json(res, dados, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(dados));
}

function verificarOrigem(req) {
  const hosts = new Set(['127.0.0.1', 'localhost'].map((h) => `${h}:${req.socket.localPort}`));
  if (config.hostPublico) hosts.add(config.hostPublico);
  const { host, origin } = req.headers;
  let origemHost = '';
  try { origemHost = origin ? new URL(origin).host : ''; } catch { /* origem inválida abaixo */ }
  if (!hosts.has(host) || (origin && origemHost !== host) ||
      (req.method !== 'GET' && req.headers['x-foxy'] !== '1')) {
    throw new ErroHttp(403, 'Origem inválida.');
  }
}

async function lerCorpo(req, limite) {
  const tamanho = Number(req.headers['content-length']);
  if (!Number.isSafeInteger(tamanho) || tamanho < 0) throw new ErroHttp(411, 'Tamanho não informado.');
  if (tamanho > limite) throw new ErroHttp(413, `O envio ultrapassa o limite de ${max / MB} MB.`);
  const bytes = Buffer.allocUnsafe(tamanho);
  let pos = 0;
  for await (const bloco of req) {
    if (pos + bloco.length > tamanho) throw new ErroHttp(400, 'Tamanho de envio inválido.');
    bloco.copy(bytes, pos);
    pos += bloco.length;
  }
  if (pos !== tamanho) throw new ErroHttp(400, 'Envio incompleto.');
  return bytes;
}

async function lerJson(req) {
  const dados = await lerCorpo(req, 4096);
  try {
    const obj = JSON.parse(dados);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch { /* resposta comum para JSON incompleto */ }
  throw new ErroHttp(400, 'Dados inválidos.');
}

async function lerEnvio(req) {
  const tipo = req.headers['content-type'] || '';
  if (!/^multipart\/form-data;/i.test(tipo)) throw new ErroHttp(415, 'Use o formulário de envio.');
  const dados = await lerCorpo(req, max + MB);
  let form;
  try {
    form = await new Response(dados, { headers: { 'Content-Type': tipo } }).formData();
  } catch {
    throw new ErroHttp(400, 'Não foi possível ler o envio.');
  }
  const campos = Object.create(null);
  const arquivos = [];
  let total = 0;
  for (const [chave, item] of form) {
    if (typeof item === 'string') {
      if (item.length > 160) throw new ErroHttp(400, 'Campo muito longo.');
      campos[chave] = item;
    } else if (chave === 'arquivos' && item.name) {
      const nome = item.name;
      if (nome.length > 160 || /[<>:"/\\|?*\x00-\x1f]/.test(nome) || /[. ]$/.test(nome)) {
        throw new ErroHttp(400, 'Renomeie o arquivo e tente novamente.');
      }
      if (!item.size) throw new ErroHttp(400, `O arquivo ${nome} está vazio.`);
      total += item.size;
      if (total > max || arquivos.length >= 150) throw new ErroHttp(413, `Limite de 150 arquivos e ${max / MB} MB por envio.`);
      arquivos.push({ nome, dados: Buffer.from(await item.arrayBuffer()) });
    }
  }
  return { campos, arquivos };
}

function sessao(req) {
  const token = /(?:^|;\s*)foxy_sid=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  return sessoes.get(token) > Date.now() ? token : null;
}

async function entrar(req, res) {
  const { usuario, senha, lembrar } = await lerJson(req);
  const agora = Date.now();
  while (falhas.length && falhas[0] < agora - 60_000) falhas.shift();
  if (falhas.length >= 8) throw new ErroHttp(429, 'Muitas tentativas. Aguarde um minuto.');
  const ok = typeof senha === 'string' && timingSafeEqual(hash(senha), hash(config.senha));
  if (!ok || usuario !== config.usuario) {
    falhas.push(agora);
    throw new ErroHttp(401, 'Usuário ou senha incorretos.');
  }
  falhas.length = 0;
  sessoes.delete(sessao(req));
  for (const [id, fim] of sessoes) if (fim <= agora) sessoes.delete(id);
  const token = randomBytes(32).toString('hex');
  const duracao = lembrar === true ? 7 * 86400 : 12 * 3600;
  sessoes.set(token, agora + duracao * 1000);
  res.setHeader('Set-Cookie', `foxy_sid=${token}; Path=/; HttpOnly; SameSite=Strict${lembrar === true ? '; Max-Age=' + duracao : ''}`);
  json(res, { ok: true });
}

function sair(req, res) {
  sessoes.delete(sessao(req));
  res.setHeader('Set-Cookie', 'foxy_sid=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict');
  json(res, { ok: true });
}

module.exports = { ErroHttp, json, verificarOrigem, lerJson, lerEnvio, sessao, entrar, sair };
