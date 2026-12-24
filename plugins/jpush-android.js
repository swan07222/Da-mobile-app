const { withDangerousMod } = require('expo/config-plugins');
const keepClasses = require('./keep-rules');

// The SDK resolves receivers and native callbacks by name in minified releases.
module.exports = config =>
  withDangerousMod(config, [
    'android',
    async mod => {
      keepClasses(mod.modRequest.platformProjectRoot, [
        'cn.jpush.**',
        'cn.jiguang.**',
        '* extends cn.jpush.android.service.JPushMessageReceiver',
      ]);
      return mod;
    },
  ]);
