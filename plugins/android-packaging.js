const { withGradleProperties } = require('expo/config-plugins');

// Compress all four ABIs in one APK. Android extracts the selected native libraries at install time.
module.exports = config =>
  withGradleProperties(config, mod => {
    for (const key of [
      'expo.useLegacyPackaging',
      'android.enableBundleCompression',
      'android.enableMinifyInReleaseBuilds',
      'android.enableShrinkResourcesInReleaseBuilds',
    ]) {
      const setting = mod.modResults.find(item => item.type === 'property' && item.key === key);
      if (setting) setting.value = 'true';
      else mod.modResults.push({ type: 'property', key, value: 'true' });
    }
    return mod;
  });
