const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { response, site } = require('./helpers/api.cjs');

test('Android checks every four hours while active, on resume and stops on unmount', async () => {
  let tick,
    listener,
    checks = 0;
  const AppState = {
    currentState: 'active',
    addEventListener(name, fn) {
      assert.equal(name, 'change');
      listener = fn;
      return {
        remove() {
          listener = null;
        },
      };
    },
  };
  const updates = os =>
    service(
      'update',
      {
        './config': site,
        './api': {},
        './device': {},
        'expo-secure-store': {},
        'react-native': { Platform: { OS: os }, AppState },
      },
      {
        setInterval(fn, delay) {
          assert.equal(delay, 14400000);
          tick = fn;
          return 17;
        },
        clearInterval(id) {
          assert.equal(id, 17);
          tick = null;
        },
      },
    );
  const check = () => checks++;
  const stop = updates('android').watchUpdates(check);
  tick();
  AppState.currentState = 'background';
  listener('background');
  tick();
  assert.equal(checks, 1);
  listener('active');
  assert.equal(checks, 2);
  stop();
  updates('ios').watchUpdates(check)();
  assert.equal(listener, null);
  assert.equal(tick, null);
  assert.equal(await updates('ios').automaticUpdates(), 'unavailable');
});

test('automatic install requests follow server eligibility and exclude manual early offers', async () => {
  let status = 'none',
    prepared = 0;
  const latest = { version: '1.0.4', percent: 10, url: '/app/download/android/next.apk' };
  const native = {
    configure: async (origin, device) => {
      assert.equal(origin, site.currentSite());
      assert.equal(device, 'abc');
      return 'ask';
    },
    setEnabled: async value => value,
    prepare: () => prepared++,
  };
  const updates = service(
    'update',
    {
      './config': site,
      './api': { appVersion: '1.0.3', appBuild: '10' },
      './device': { installId: async () => 'abc' },
      'react-native': { Platform: { OS: 'android' }, NativeModules: { Model3DUpdates: native } },
      'expo-secure-store': { getItemAsync: async () => null, setItemAsync: async () => {} },
    },
    { fetch: async () => response({ ok: true, update: status, latest }) },
  );
  assert.equal(await updates.automaticUpdates(), 'ask');
  assert.equal(await updates.setAutomaticUpdates(true), true);
  assert.equal((await updates.checkUpdate('manual')).update, 'offer');
  assert.equal(prepared, 0);
  status = 'offer';
  await updates.checkUpdate();
  status = 'required';
  await updates.checkUpdate();
  assert.equal(prepared, 2);
  latest.url = 'https://other.test/file.apk';
  await assert.rejects(updates.checkUpdate(), /invalid update/);
  assert.equal(prepared, 2);
  assert.equal(await updates.setAutomaticUpdates(false), false);
});

test('manual update can opt into a public staged APK without changing concurrent automatic checks', async () => {
  const latest = { version: '1.0.1', percent: 10, url: '/app/download/android/model3d-1.0.1-build8.apk' };
  let calls = 0;
  const updates = service(
    'update',
    {
      './config': site,
      './api': { appVersion: '1.0.0', appBuild: '1' },
      './device': { installId: async () => 'abc' },
      'react-native': { Platform: { OS: 'android' } },
      'expo-secure-store': { getItemAsync: async () => null },
    },
    {
      fetch: async () => {
        calls++;
        return response({ ok: true, update: 'none', latest: { ...latest } });
      },
    },
  );
  const [auto, manual] = await Promise.all([updates.checkUpdate(), updates.checkUpdate('manual')]);
  assert.equal(calls, 1);
  assert.equal(auto.update, 'none');
  assert.equal(manual.update, 'offer');
  latest.percent = 100;
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.percent = 10;
  latest.version = '1.0.0';
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.build = 2;
  assert.equal((await updates.checkUpdate('manual')).update, 'offer');
  latest.build = 1;
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.version = '0.9.9';
  latest.build = 3;
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.version = '1.0.2';
  latest.url = 'https://other.test/file.apk';
  await assert.rejects(updates.checkUpdate('manual'), /invalid update/);
});

test('required update survives offline restart, clears on rollback and is specific to this build', async () => {
  const store = new Map();
  let status = 'required';
  const updates = (version, build = '5') =>
    service(
      'update',
      {
        './config': site,
        './api': { appVersion: version, appBuild: build },
        './device': { installId: async () => 'abc' },
        'react-native': { Platform: { OS: 'android' } },
        'expo-secure-store': {
          getItemAsync: async k => store.get(k),
          setItemAsync: async (k, v) => store.set(k, v),
          deleteItemAsync: async k => store.delete(k),
        },
      },
      {
        fetch: async url => {
          assert.equal(new URL(url).searchParams.get('build'), build);
          if (!status) throw new Error('offline');
          return response({
            ok: true,
            update: status,
            latest: { version: '1.0.1', build: 6, url: '/app/download/android/build-6.apk' },
          });
        },
      },
    );
  await updates('1').checkUpdate();
  status = null;
  await assert.rejects(updates('1').checkUpdate());
  assert.equal(await updates('1').knownRequired(), true);
  assert.equal(await updates('2').knownRequired(), false);
  assert.equal(await updates('1', '6').knownRequired(), false);
  status = 'offer';
  await assert.rejects(updates('1', '6').checkUpdate(), /invalid update/);
  status = 'none';
  await updates('1').checkUpdate();
  assert.equal(await updates('1').knownRequired(), false);
});

test('a version already on the phone is offered for installing only when it is the one on offer', async () => {
  let waiting = 'ab12';
  let installed = 0;
  const update = Model3DUpdates =>
    service('update', {
      './config': site,
      './api': {},
      './device': {},
      'expo-secure-store': {},
      'react-native': { Platform: { OS: 'android' }, NativeModules: { Model3DUpdates } },
    });
  const app = update({ ready: async () => waiting, install: async () => void installed++ });
  assert.equal(await app.updateReady({ sha256: 'AB12' }), true);
  assert.equal(await app.updateReady({ sha256: 'cd34' }), false);
  waiting = null;
  assert.equal(await app.updateReady({ sha256: 'AB12' }), false);
  await app.installUpdate();
  assert.equal(installed, 1);
  assert.equal(await update({}).updateReady({ sha256: 'AB12' }), false, 'an older native build cannot say');
});
