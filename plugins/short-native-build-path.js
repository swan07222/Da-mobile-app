// Windows: the React Native native build nests files deeper than Windows' 260-character path limit. This stages it in a
// short folder (C:/b) when building on Windows. Build from a short project folder too (README: Build the APK).
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = config =>
  withAppBuildGradle(config, c => {
    const line =
      "    externalNativeBuild { cmake { if (System.getProperty('os.name').toLowerCase().contains('windows')) buildStagingDirectory = file(System.getenv('MODEL3D_CMAKE_DIR') ?: 'C:/b') } }\n";
    if (!c.modResults.contents.includes('buildStagingDirectory'))
      c.modResults.contents = c.modResults.contents.replace(/android \{\n/, `android {\n${line}`);
    // Keep Ninja's generated object paths below the Windows path limit.
    if (!c.modResults.contents.includes('CMAKE_OBJECT_PATH_MAX')) {
      c.modResults.contents = c.modResults.contents.replace(
        /defaultConfig \{\n/,
        "defaultConfig {\n        if (System.getProperty('os.name').toLowerCase().contains('windows')) { externalNativeBuild { cmake { arguments '-DCMAKE_OBJECT_PATH_MAX=180' } } }\n",
      );
    }
    return c;
  });
