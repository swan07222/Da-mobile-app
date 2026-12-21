// The app is drawn light only (src/ui/theme.ts, app.json userInterfaceStyle). Huawei, Honor, Xiaomi, OPPO and vivo phones can
// darken apps by force in dark mode ("dark mode for other apps"), which turns the app's own colours into unreadable ones:
// the app's theme says no to that (android:forceDarkAllowed, Android 10 and later).
const { withAndroidStyles, AndroidConfig } = require('expo/config-plugins');

module.exports = config =>
  withAndroidStyles(config, c => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: 'android:forceDarkAllowed',
      value: 'false',
      targetApi: '29',
    });
    return c;
  });
