const path = require('node:path');
const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });

module.exports = {
  ...require('../config.json'),
  root,
  dataDir: path.resolve(process.env.DATA_DIR || path.join(root, 'data')),
  usuario: process.env.FOXY_USER || 'foxy',
  senha: process.env.FOXY_PASSWORD || 'foxy',
  porta: Number(process.env.PORT || process.env.FOXY_PORT || 3000),
  host: process.env.FOXY_HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1'),
  hostPublico: process.env.FOXY_PUBLIC_HOST || process.env.RENDER_EXTERNAL_HOSTNAME || '',
};
