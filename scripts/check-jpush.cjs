// Check the native project before building. Do not print credentials or file contents.
const fs = require('node:fs');
const key = require('../plugins/jpush-key')();
const { expo } = require('../app.json');
const { versionCode } = require('../plugins/version');
const main = 'android/app/src/main/';
function check(ok, message) {
  if (!ok) throw new Error(message);
}
check(key, 'Enter the JPush AppKey for cn.model3d.mobile in .env.local or MODEL3D_JPUSH_APP_KEY.');
check(expo.android.package === 'cn.model3d.mobile', 'Check the registered Android package.');
const refresh = 'Run a clean Android prebuild with the correct AppKey before building.';
function source(path) {
  check(fs.existsSync(path), refresh);
  return fs.readFileSync(path, 'utf8');
}
const gradle = source('android/app/build.gradle');
check(gradle.includes('manifestPlaceholders["JPUSH_APPKEY"] = "' + key + '"'), refresh);
check(gradle.includes('versionCode ' + versionCode), refresh);
check(
  source(main + 'java/cn/model3d/mobile/MainApplication.kt').includes('JPushModule.registerActivityLifecycle'),
  refresh,
);
check(source('android/app/proguard-rules.pro').includes('-keep class cn.jpush.**'), refresh);
check(!require('../react-native.config').dependencies['jpush-react-native'], 'JPush autolinking is disabled.');
console.log(
  'Android JPush configuration matches the local AppKey. Server credentials and delivery require a device test.',
);
