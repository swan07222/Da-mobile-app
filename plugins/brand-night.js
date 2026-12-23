// Android's adaptive icon points to @mipmap/ic_launcher_background. Give night mode
// its own background, retaining Expo's foreground, mask and monochrome icon.
const fs = require('node:fs');
const path = require('node:path');
const { withDangerousMod } = require('expo/config-plugins');

module.exports = config =>
  withDangerousMod(config, [
    'android',
    mod => {
      const icons = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/mipmap-night-nodpi');
      fs.mkdirSync(icons, { recursive: true });
      fs.copyFileSync(
        path.join(mod.modRequest.projectRoot, 'assets/android-background-dark.png'),
        path.join(icons, 'ic_launcher_background.png'),
      );
      return mod;
    },
  ]);
