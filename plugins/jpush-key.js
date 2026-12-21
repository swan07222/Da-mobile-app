// Expo and Gradle autolinking run in separate Node processes.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');

module.exports = function jpushKey() {
  const file = path.join(__dirname, '..', '.env.local');
  const local = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
  if (local.MODEL3D_JPUSH_MASTER_SECRET || process.env.MODEL3D_JPUSH_MASTER_SECRET) {
    throw new Error('Remove the JPush Master Secret from the mobile environment. It belongs on the server only.');
  }
  const key = (process.env.MODEL3D_JPUSH_APP_KEY ?? local.MODEL3D_JPUSH_APP_KEY ?? '').trim();
  if (key && !/^[a-z0-9]{24}$/i.test(key))
    throw new Error('Check the 24-character JPush AppKey for cn.model3d.mobile.');
  return key;
};
