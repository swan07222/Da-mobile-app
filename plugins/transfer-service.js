const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');
const path = require('node:path');
const fs = require('node:fs');
module.exports = function withTransfers(config) {
  const pkg = config.android.package;
  config = withAndroidManifest(config, mod => {
    const app = mod.modResults.manifest.application[0];
    app.receiver ??= [];
    const receiver = pkg + '.UpdateResult';
    if (!app.receiver.some(r => r.$['android:name'] === receiver)) {
      app.receiver.push({ $: { 'android:name': receiver, 'android:exported': 'false' } });
    }
    app.service ??= [];
    const services = app.service;
    const job = pkg + '.UpdateJob';
    if (!services.some(s => s.$['android:name'] === job)) {
      services.push({
        $: {
          'android:name': job,
          'android:exported': 'true',
          'android:permission': 'android.permission.BIND_JOB_SERVICE',
        },
      });
    }
    const name = pkg + '.TransferService';
    if (!services.some(s => s.$['android:name'] === name))
      services.push({
        $: {
          'android:name': name,
          'android:exported': 'false',
          'android:foregroundServiceType': 'dataSync',
          'android:stopWithTask': 'true',
        },
      });
    return mod;
  });
  config = withAppBuildGradle(config, mod => {
    const gradle = mod.modResults;
    if (!gradle.contents.includes('androidx.work:work-runtime:')) {
      gradle.contents = gradle.contents.replace(
        /^dependencies \{/m,
        'dependencies {\n    implementation("androidx.work:work-runtime:2.10.1")',
      );
    }
    return mod;
  });
  config = withMainApplication(config, mod => {
    const app = mod.modResults;
    const hook = 'PackageList(this).packages.apply {';
    if (!app.contents.includes(hook)) throw Error('Could not register TransferPackage');
    if (!app.contents.includes('add(TransferPackage())')) {
      app.contents = app.contents.replace(hook, hook + '\n          add(TransferPackage())');
    }
    return mod;
  });
  return withDangerousMod(config, [
    'android',
    async mod => {
      const dir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/java', ...pkg.split('.'));
      fs.mkdirSync(dir, { recursive: true });
      fs.copyFileSync(path.join(__dirname, 'TransferService.kt'), path.join(dir, 'TransferService.kt'));
      const site = config.extra?.siteUrl || '';
      const origin = /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(site) ? site : '';
      const updates = fs.readFileSync(path.join(__dirname, 'UpdateWorker.kt'), 'utf8');
      fs.writeFileSync(path.join(dir, 'UpdateWorker.kt'), updates.replace('__UPDATE_ORIGIN__', origin));
      // WorkManager creates the generated Room database and the worker by reflection.
      const rules = path.join(mod.modRequest.platformProjectRoot, 'app/proguard-rules.pro');
      const keep = [
        'androidx.work.impl.WorkDatabase',
        'androidx.work.impl.WorkDatabase_Impl',
        pkg + '.RecoveryWorker',
        pkg + '.TransferModule',
        pkg + '.UpdateJob',
        pkg + '.UpdateModule',
      ].map(name => '-keep class ' + name + ' { *; }');
      const existing = fs.readFileSync(rules, 'utf8');
      const missing = keep.filter(line => !existing.includes(line));
      if (missing.length) fs.appendFileSync(rules, '\n' + missing.join('\n') + '\n');
      return mod;
    },
  ]);
};
