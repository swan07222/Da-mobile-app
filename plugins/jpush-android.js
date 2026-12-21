const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

// The SDK resolves receivers and native callbacks by name in minified releases.
module.exports = config =>
  withDangerousMod(config, [
    'android',
    async mod => {
      const file = path.join(mod.modRequest.platformProjectRoot, 'app/proguard-rules.pro');
      const rules = fs.readFileSync(file, 'utf8');
      for (const name of ['cn.jpush.**', 'cn.jiguang.**', '* extends cn.jpush.android.service.JPushMessageReceiver']) {
        const rule = '-keep class ' + name + ' { *; }';
        if (!rules.includes(rule)) fs.appendFileSync(file, '\n' + rule + '\n');
      }
      return mod;
    },
  ]);
