const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

fs.mkdirSync(config.dataDir, { recursive: true });
const db = new DatabaseSync(path.join(config.dataDir, 'bot.sqlite'));

db.exec(`
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS skells (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  modelo TEXT NOT NULL,
  base TEXT NOT NULL,
  slot_inicial INTEGER NOT NULL DEFAULT 0,
  criado INTEGER NOT NULL,
  UNIQUE (user_id, nome)
);
CREATE TABLE IF NOT EXISTS skell_slots (
  skell_id INTEGER NOT NULL,
  comp TEXT NOT NULL,
  proximo INTEGER NOT NULL,
  PRIMARY KEY (skell_id, comp)
);
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  guild_id TEXT,
  skell_id INTEGER NOT NULL,
  formato TEXT NOT NULL,
  conjuntos INTEGER NOT NULL,
  status TEXT NOT NULL,
  canal_id TEXT,
  msg_id TEXT,
  resultado TEXT,
  resultado_nome TEXT,
  tamanho INTEGER,
  erro TEXT,
  criado INTEGER NOT NULL,
  expira INTEGER NOT NULL,
  concluido INTEGER,
  canal_apagar INTEGER
);
`);

// Colunas adicionadas depois da primeira versão (bancos antigos ganham as colunas na hora).
function garantirColuna(tabela, coluna, tipo) {
  const existe = db.prepare(`PRAGMA table_info(${tabela})`).all().some((c) => c.name === coluna);
  if (!existe) db.exec(`ALTER TABLE ${tabela} ADD COLUMN ${coluna} ${tipo}`);
}
garantirColuna('skells', 'escala', 'REAL NOT NULL DEFAULT 1');
garantirColuna('skells', 'move_z', 'REAL NOT NULL DEFAULT 0');
garantirColuna('skells', 'rotacao', 'REAL NOT NULL DEFAULT 0');
garantirColuna('skells', 'tem_arquivos', 'INTEGER NOT NULL DEFAULT 0');
garantirColuna('orders', 'nome_ped', 'TEXT');
garantirColuna('orders', 'streamado', 'INTEGER NOT NULL DEFAULT 1');
garantirColuna('orders', 'openformats', 'INTEGER NOT NULL DEFAULT 0');
garantirColuna('orders', 'detalhes', 'TEXT');

const q = (sql) => db.prepare(sql);

// Uma instalação com um único proprietário mantém os cadastros e o histórico
// sem renomear registros nem misturar dados de contas diferentes.
const contas = q('SELECT user_id FROM skells UNION SELECT user_id FROM orders LIMIT 2').all();
const conta = contas.length === 1 ? contas[0].user_id : 'foxy';

function transacao(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

const set = (tabela, id, campos) => {
  const cols = Object.keys(campos);
  q(`UPDATE ${tabela} SET ${cols.map((c) => `${c} = :${c}`).join(', ')} WHERE id = :id`).run({ ...campos, id });
};

// ---------- SKELLs ----------

const skellsDoUsuario = (userId) => q('SELECT * FROM skells WHERE user_id = ? ORDER BY id').all(userId);
const skell = (id) => q('SELECT * FROM skells WHERE id = ?').get(id);

function criarSkell({ userId, nome, modelo, base, slotInicial = 0, escala = 1, moveZ = 0, rotacao = 0, temArquivos = false }) {
  const r = q(`INSERT INTO skells (user_id, nome, modelo, base, slot_inicial, escala, move_z, rotacao, tem_arquivos, criado)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(userId, nome, modelo, base, slotInicial, escala, moveZ, rotacao, temArquivos ? 1 : 0, Date.now());
  return skell(Number(r.lastInsertRowid));
}

function removerSkell(id) {
  transacao(() => {
    q('DELETE FROM skell_slots WHERE skell_id = ?').run(id);
    q('DELETE FROM skells WHERE id = ?').run(id);
  });
}

/** Próximo slot livre de cada componente. Componentes nunca usados começam no slot inicial do SKELL. */
function slotsDoSkell(s) {
  const mapa = {};
  for (const l of q('SELECT comp, proximo FROM skell_slots WHERE skell_id = ?').all(s.id)) mapa[l.comp] = l.proximo;
  return new Proxy(mapa, { get: (m, k) => (k in m ? m[k] : s.slot_inicial) });
}

const slotsUsados = (skellId) => q('SELECT comp, proximo FROM skell_slots WHERE skell_id = ? ORDER BY comp').all(skellId);

function salvarSlots(skellId, proximos) {
  const st = q(`INSERT INTO skell_slots (skell_id, comp, proximo) VALUES (?, ?, ?)
    ON CONFLICT (skell_id, comp) DO UPDATE SET proximo = excluded.proximo`);
  for (const [comp, n] of Object.entries(proximos)) st.run(skellId, comp, n);
}

// ---------- pedidos ----------

const pedido = (id) => q('SELECT * FROM orders WHERE id = ?').get(String(id).trim().toLowerCase());
const pedidosDoUsuario = () =>
  q(`SELECT id, skell_id, formato, conjuntos, status, criado, expira, concluido, erro, nome_ped,
    resultado, resultado_nome, tamanho, streamado, openformats, detalhes IS NOT NULL AS do_site
    FROM orders WHERE user_id = ? ORDER BY criado DESC`).all(conta);
const pedidosAtivosDoSkell = (skellId) =>
  q("SELECT COUNT(*) AS n FROM orders WHERE skell_id = ? AND status IN ('orcamento', 'fila', 'processando')").get(skellId).n;

function criarPedido(p) {
  q(`INSERT INTO orders (id, user_id, detalhes, skell_id, formato, conjuntos, nome_ped, streamado, openformats, status, criado, expira)
     VALUES (:id, :user_id, :detalhes, :skell_id, :formato, :conjuntos, :nome_ped, :streamado, :openformats, 'orcamento', :criado, :expira)`)
    .run({ user_id: conta, ...p });
  return pedido(p.id);
}

const atualizarPedido = (id, campos) => set('orders', id, campos);

const pedidosPorStatus = (...status) =>
  q(`SELECT * FROM orders WHERE user_id = ? AND status IN (${status.map(() => '?').join(',')}) ORDER BY criado`).all(conta, ...status);
const resultadosAntigos = (antesDe) =>
  q('SELECT id FROM orders WHERE user_id = ? AND detalhes IS NOT NULL AND resultado IS NOT NULL AND concluido < ?').all(conta, antesDe);

module.exports = {
  db, transacao, conta,
  skellsDoUsuario, skell, criarSkell, removerSkell, slotsDoSkell, slotsUsados, salvarSlots,
  pedido, pedidosDoUsuario, pedidosAtivosDoSkell, criarPedido, atualizarPedido,
  pedidosPorStatus, resultadosAntigos,
};
