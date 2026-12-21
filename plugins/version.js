// The app's version lives only in package.json: "version" (shown to people, compared by the update check) and
// "androidVersionCode" (Android's increasing build number, which the update worker also compares). Bump both there for a
// release; app.config.js gives them to Expo, scripts and tests read them from here.
const { version, androidVersionCode } = require('../package.json');

if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`package.json version must be x.y.z, not ${version}`);
if (!Number.isSafeInteger(androidVersionCode) || androidVersionCode < 1) {
  throw new Error('package.json androidVersionCode must be a positive whole number');
}

module.exports = { version, versionCode: androidVersionCode };
