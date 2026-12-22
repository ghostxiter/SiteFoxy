const crypto = require('node:crypto');

const novoCodigo = () => crypto.randomBytes(6).toString('hex');

/** Nome seguro para arquivo/pasta de resource (mantém maiúsculas e _). */
const nomeArquivo = (s) => String(s).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'skin';

module.exports = { novoCodigo, nomeArquivo };
