const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

// What both tests give the device service besides the parts they watch
const phone = {
  './i18n': { lang: 'en' },
  'expo-crypto': {},
  'expo-device': {},
  'expo-secure-store': { getItemAsync: async () => '0123456789abcdef' },
  'expo-constants': { expoConfig: { extra: { pushEnabled: true } } },
};

test('push waits for consent and the registration ID, ignores delivery events and late taps', async () => {
  let optIn = '0',
    changed,
    notify,
    read,
    connect,
    permission = 'denied';
  const registrations = [],
    opened = [],
    removed = [],
    calls = [];
  let configured = true,
    timeout;
  const android = {
    check: async () => false,
    PERMISSIONS: { POST_NOTIFICATIONS: 'push' },
    RESULTS: { GRANTED: 'granted' },
    request: async () => permission,
  };
  const sdk = {
    clearAllNotifications() {
      calls.push('clear');
    },
    addNotificationListener(cb) {
      notify = cb;
    },
    addConnectEventListener(cb) {
      connect = cb;
    },
    getRegistrationID(cb) {
      read = cb;
    },
    removeListener(cb) {
      removed.push(cb);
    },
    setBackgroundEnable(value) {
      calls.push(value);
    },
    init() {
      calls.push('init');
    },
    resumePush() {
      calls.push('resume');
    },
    stopPush() {
      calls.push('stop');
    },
  };
  const device = service(
    'device',
    {
      './platform/notifications': service('platform/notifications.android', {
        'react-native': { Platform: { Version: 35 }, PermissionsAndroid: android },
      }),
      './api': {
        installedVersion: '1.0.1 (5)',
        post: async (_, body) => {
          registrations.push(body);
          return { pushConfigured: configured, device: { muted: body.muted } };
        },
        sessionId: () => 1,
        checkSession() {},
      },
      './database': {
        preference: () => optIn,
        savePreference: (_, value) => {
          optIn = value;
        },
      },
      ...phone,
      './notify': { openNotification: args => opened.push(args) },
      './badges': { setAppBadge: n => calls.push('badge ' + n) },
      'react-native': {
        Platform: { OS: 'android', Version: 35 },
        PermissionsAndroid: android,
        AppState: {
          addEventListener: (_, cb) => {
            changed = cb;
            return { remove() {} };
          },
        },
      },
      'jpush-react-native': { default: sdk },
    },
    {
      setTimeout(cb) {
        timeout = cb;
        return 1;
      },
      clearTimeout() {
        timeout = undefined;
      },
    },
  );
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const stop = device.watchDevice();
  await settle();
  assert.equal(registrations[0].muted, true);
  assert.equal(await device.setPushEnabled(true), false);
  assert.equal(read, undefined);
  permission = 'granted';
  const enabling = device.setPushEnabled(true);
  await settle();
  assert.deepEqual(calls, [true, 'init', 'resume']);
  read({ registerID: '' });
  assert.equal(device.pushEnabled(), false);
  changed('background');
  assert.equal(registrations.length, 1);
  connect({ connectEnable: true });
  read({ registerID: 'id' });
  read({ registerID: 'id' });
  assert.equal(await enabling, true);
  assert.equal(device.pushEnabled(), true);
  assert.equal(timeout, undefined);
  await settle();
  assert.equal(registrations.length, 2);
  assert.equal(registrations[1].pushService, 'jpush');
  assert.equal(registrations[1].pushId, 'id');
  notify({ notificationEventType: 'notificationArrived' });
  const tap = { notificationEventType: 'notificationOpened', extras: { kind: 'notice' } };
  notify(tap);
  await device.setPushEnabled(false);
  notify(tap);
  read({ registerID: 'late' });
  stop();
  changed('active');
  await settle();
  assert.deepEqual(opened, [tap.extras]);
  assert.equal(removed.length, 2);
  assert.equal(registrations.length, 3);
  assert.equal(registrations[2].pushId, '');
  assert.deepEqual(calls.slice(-4), [false, 'stop', 'badge 0', 'clear']);
  device.clearPushNotifications();
  assert.deepEqual(calls.slice(-2), ['badge 0', 'clear'], 'signing out empties the icon count');

  const logout = device.watchDevice();
  configured = false;
  const missing = device.setPushEnabled(true);
  await settle();
  read({ registerID: 'id' });
  await assert.rejects(missing, device.PushNotConfigured);
  await settle();
  assert.equal(device.pushEnabled(), false);
  assert.equal(registrations.at(-1).muted, true);
  assert.deepEqual(calls.slice(-2), [false, 'stop']);
  configured = true;
  const waiting = device.setPushEnabled(true);
  await settle();
  timeout();
  await assert.rejects(waiting, /timed out/);
  assert.equal(device.pushEnabled(), false);

  const cancelled = device.setPushEnabled(true);
  await settle();
  logout();
  read({ registerID: 'after logout' });
  await assert.rejects(cancelled, /cancelled/);
  assert.equal(device.pushEnabled(), false);
  assert.equal(registrations.at(-1).muted, true);
});

test('push is on by default: asked once, a refusal or the switch keeps it off, a failure is tried again', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const setup = (saved, configured = true) => {
    const state = { saved, configured, asked: 0, changes: 0, registrations: [] };
    const device = service('device', {
      './platform/notifications': {
        allowNotifications: () => {
          state.asked++;
          return new Promise(resolve => {
            state.answer = resolve;
          });
        },
      },
      './api': {
        installedVersion: '1.0.8 (15)',
        post: async (_, body) => {
          state.registrations.push(body);
          return { pushConfigured: state.configured, device: { muted: body.muted } };
        },
        sessionId: () => 1,
        checkSession() {},
      },
      './database': {
        preference: () => state.saved,
        savePreference: (_, value) => {
          state.saved = value;
        },
      },
      ...phone,
      './notify': { openNotification() {} },
      './badges': { setAppBadge() {} },
      'react-native': {
        Platform: { OS: 'android', Version: 35 },
        AppState: {
          addEventListener: (_, cb) => {
            state.changed = cb;
            return { remove() {} };
          },
        },
      },
      'jpush-react-native': {
        default: {
          clearAllNotifications() {},
          addNotificationListener() {},
          addConnectEventListener() {},
          getRegistrationID: cb => cb({ registerID: 'id' }),
          removeListener() {},
          setBackgroundEnable() {},
          init() {},
          resumePush() {},
          stopPush() {},
        },
      },
    });
    device.onPushChange(() => state.changes++);
    state.device = device;
    state.stop = device.watchDevice();
    return state;
  };

  const on = setup(undefined);
  on.changed('active'); // the system's question itself sends the app to the background and back
  assert.equal(on.asked, 1);
  assert.equal(on.device.pushEnabled(), false, 'the switch is not on before the server accepts the phone');
  on.answer(true);
  await settle();
  await settle();
  assert.equal(on.device.pushEnabled(), true);
  assert.equal(on.changes, 1);
  assert.equal(on.registrations.at(-1).pushId, 'id');
  assert.equal(on.registrations.at(-1).muted, false);
  on.stop();

  const refused = setup(undefined);
  refused.answer(false);
  await settle();
  assert.equal(refused.saved, '0');
  assert.equal(refused.registrations.at(-1).muted, true);
  refused.changed('active');
  await settle();
  assert.equal(refused.asked, 1, 'a refusal is not asked again');
  refused.stop();

  const off = setup('0');
  await settle();
  assert.equal(off.asked, 0);
  assert.equal(off.registrations.at(-1).muted, true);
  off.stop();

  const failed = setup(undefined, false);
  failed.answer(true);
  await settle();
  await settle();
  assert.equal(failed.saved, undefined);
  assert.equal(failed.registrations.at(-1).muted, true);
  failed.configured = true;
  failed.changed('active');
  failed.answer(true);
  await settle();
  await settle();
  assert.equal(failed.saved, '1');
  failed.stop();

  const left = setup(undefined);
  left.stop();
  left.answer(true);
  await settle();
  assert.equal(left.saved, undefined, 'an answer after signing out changes nothing');
  assert.equal(left.registrations.length, 0);
});
