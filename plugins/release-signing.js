// Release APKs are signed with the app's own key, never Android's shared test key: an APK signed with another key cannot
// update the installed app (people would have to uninstall it and lose their sign-in). The key and its passwords live only
// in the private folder beside this project (../private/mobile-signing/signing.properties, never in git); another place can
// be given in MODEL3D_ANDROID_SIGNING (CI points it at a throwaway key). Without it a release build stops with an error
// instead of falling back to the test key.
const { withAppBuildGradle } = require('expo/config-plugins');

const MARK = '// model3d release signing';
const FIND = `${MARK}
def m3dSigningFile = System.getenv('MODEL3D_ANDROID_SIGNING') ? file(System.getenv('MODEL3D_ANDROID_SIGNING')) : rootProject.file('../../private/mobile-signing/signing.properties')
def m3dSigning = new Properties()
if (m3dSigningFile.exists()) m3dSigningFile.withInputStream { m3dSigning.load(it) }
gradle.taskGraph.whenReady { graph ->
    if (!m3dSigningFile.exists() && graph.allTasks.any { it.name.toLowerCase().contains('release') }) {
        throw new GradleException("Release signing key not found: \${m3dSigningFile} (see plugins/release-signing.js)")
    }
}
`;
const CONFIG = `
        release {
            if (m3dSigningFile.exists()) {
                storeFile file(m3dSigning.getProperty('storeFile'))
                storePassword m3dSigning.getProperty('storePassword')
                keyAlias m3dSigning.getProperty('keyAlias')
                keyPassword m3dSigning.getProperty('keyPassword')
            }
        }`;

module.exports = config =>
  withAppBuildGradle(config, c => {
    let s = c.modResults.contents;
    if (s.includes(MARK)) return c;
    const debugCfg = /signingConfigs \{\n(\s*)debug \{[\s\S]*?\n\1\}/;
    const releaseUse = /(buildTypes \{[\s\S]*?\n(\s*)release \{[^}]*?)signingConfig signingConfigs\.debug/;
    if (!debugCfg.test(s) || !releaseUse.test(s))
      throw new Error('release-signing: android/app/build.gradle has changed shape');
    s = s.replace(/^android \{/m, `${FIND}\nandroid {`);
    s = s.replace(debugCfg, m => m + CONFIG);
    s = s.replace(releaseUse, '$1signingConfig signingConfigs.release');
    c.modResults.contents = s;
    return c;
  });
