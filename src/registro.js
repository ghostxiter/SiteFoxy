const fs = require('node:fs');
const path = require('node:path');
const util = require('node:util');

function iniciarRegistro(dataDir) {
  const pasta = path.join(dataDir, 'logs');
  fs.mkdirSync(pasta, { recursive: true });
  const arquivo = () => path.join(pasta, `site-${new Date().toISOString().slice(0, 10)}.log`);
  const gravar = (nivel, args) => {
    try {
      fs.appendFileSync(arquivo(), `[${new Date().toLocaleString('pt-BR')}] ${nivel} ${util.format(...args)}\n`);
    } catch { /* disco cheio/sem permissão: só não grava */ }
  };
  for (const [metodo, nivel] of [['log', 'INFO'], ['warn', 'AVISO'], ['error', 'ERRO']]) {
    const original = console[metodo].bind(console);
    console[metodo] = (...args) => { original(...args); gravar(nivel, args); };
  }
  process.on('exit', (codigo) => gravar('SAIU', [`processo terminou (código ${codigo}) • memória ${Math.round(process.memoryUsage().rss / 1048576)} MB`]));

  // Apaga logs com mais de 14 dias.
  for (const f of fs.readdirSync(pasta)) {
    if (!/^site-\d{4}-\d{2}-\d{2}\.log$/.test(f)) continue;
    const caminho = path.join(pasta, f);
    if (Date.now() - fs.statSync(caminho).mtimeMs > 14 * 86_400_000) fs.rmSync(caminho, { force: true });
  }
}

module.exports = { iniciarRegistro };

