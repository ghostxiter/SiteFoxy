const path = require('node:path');
const root = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(root, '.env') });

module.exports = {
  ...require('../config.json'),
  root,
  dataDir: path.resolve(process.env.DATA_DIR || path.join(root, 'data')),
  usuario: process.env.FOXY_USER || 'foxy',
  senha: process.env.FOXY_PASSWORD || 'foxy',
  porta: Number(process.env.FOXY_PORT || 3000),
};
