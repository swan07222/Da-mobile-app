const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

const settle = () => new Promise(resolve => setImmediate(resolve));

/**
 * The device service of one phone. saved: the account's answer so far (undefined: not asked yet); permission: what the person
 * answers to the phone's own question; what happens is in the object it gives
 */
function phone({ saved, permission = 'granted', configured = true, started = false } = {}) {
  const p = {
    saved,
    permission,
    configured,
    asked: 0,
    changes: 0,
    session: 1,
    offline: false,
    /** What JPush was told, in order */
    calls: [],
    registrations: [],
    opened: [],
    marks: new Map(started ? [['m3d.pushStarted', '1']] : []),
  };
  const android = {
    check: async () => false,
    PERMISSIONS: { POST_NOTIFICATIONS: 'push' },
    RESULTS: { GRANTED: 'granted' },
    request: async () => {
      p.asked++;
      return p.permission;
    },
  };
  const tell =
    name =>
    (...args) =>
      p.calls.push(args.length ? [name, ...args] : name);
  const sdk = {
    ...Object.fromEntries(
      [
        'clearAllNotifications',
        'setBackgroundEnable',
        'setCollectControl',
        'setGeofenceEnable',
        'setSmartPushEnable',
        'setDataInsightsEnable',
        'init',
        'resumePush',
        'stopPush',
        'setBadge',
      ].map(name => [name, tell(name)]),
    ),
    addNotificationListener: f => {
      p.notify = f;
    },
    addConnectEventListener: f => {
      p.connect = f;
    },
    getRegistrationID: f => {
      p.read = f;
    },
    removeListener: tell('removeListener'),
  };
  const deps = {
    './platform/notifications': service('platform/notifications.android', {
      'react-native': { Platform: { Version: 35 }, PermissionsAndroid: android },
    }),
    './api': {
      installedVersion: '1.0.1 (5)',
      post: async (_, body) => {
        if (p.offline) throw new Error('network');
        p.registrations.push(body);
        return { pushConfigured: p.configured, device: { muted: body.muted } };
      },
      sessionId: () => p.session,
      checkSession(id) {
        if (id !== p.session) throw new Error('Session changed');
      },
    },
    './database': {
      preference: () => p.saved,
      savePreference: (_, value) => {
        p.saved = value;
      },
    },
    './i18n': { lang: 'en' },
    'expo-crypto': {},
    'expo-device': {},
    'expo-secure-store': { getItemAsync: async () => '0123456789abcdef' },
    'expo-constants': { expoConfig: { extra: { pushEnabled: true } } },
    'expo-sqlite/kv-store': { getItemSync: k => p.marks.get(k) ?? null, setItemSync: (k, v) => p.marks.set(k, v) },
    './notify': { openNotification: args => p.opened.push(args) },
    'react-native': {
      Platform: { OS: 'android', Version: 35 },
      AppState: {
        addEventListener: (_, f) => {
          p.changed = f;
          return { remove() {} };
        },
      },
    },
    'jpush-react-native': { default: sdk },
  };
  // the badge on the icon belongs to JPush too, and asks the device service whether that was started
  deps['./badges'] = service('badges', {
    react: {},
    'react-native': {},
    './api': {},
    './live': {},
    'jpush-react-native': deps['jpush-react-native'],
    './device': { pushStarted: () => p.device.pushStarted() },
  });
  p.device = service('device', deps, {
    setTimeout(f) {
      p.timeout = f;
      return 1;
    },
    clearTimeout() {
      p.timeout = undefined;
    },
  });
  p.badge = deps['./badges'].setAppBadge;
  p.device.onPushChange(() => p.changes++);
  p.stop = p.device.watchDevice();
  return p;
}
const names = calls => calls.map(x => (Array.isArray(x) ? x[0] : x));

test('JPush is not touched before the person turns notifications on, and collects nothing it does not need', async () => {
  const p = phone();
  await settle();
  p.badge(3);
  p.device.clearPushNotifications();
  p.changed('active');
  await settle();
  assert.equal(p.asked, 0, 'the phone does not ask on its own either');
  assert.deepEqual(p.calls, []);
  assert.equal(p.device.pushUndecided(), true);
  assert.ok(p.registrations.every(x => x.muted && !x.pushId && !x.pushService));

  const enabling = p.device.setPushEnabled(true);
  await settle();
  assert.equal(p.asked, 1);
  assert.deepEqual(p.calls, [
    ['setBackgroundEnable', true],
    [
      'setCollectControl',
      { imei: false, imsi: false, mac: false, wifi: false, bssid: false, ssid: false, cell: false, gps: false },
    ],
    ['setGeofenceEnable', false],
    ['setSmartPushEnable', false],
    ['setDataInsightsEnable', false],
    'init',
    'resumePush',
  ]);
  p.read({ registerID: 'id' });
  assert.equal(await enabling, true);
  assert.equal(p.device.pushEnabled(), true);
  assert.equal(p.device.pushUndecided(), false);
  assert.equal(p.changes, 1);
  p.badge(3);
  assert.deepEqual(p.calls.at(-1), ['setBadge', { badge: 3, appBadge: 3 }]);
  p.stop();
});

test('push waits for the registration ID, ignores delivery events and late taps', async () => {
  const p = phone({ saved: '0' });
  await settle();
  assert.equal(p.registrations[0].muted, true);
  const enabling = p.device.setPushEnabled(true);
  await settle();
  p.read({ registerID: '' });
  assert.equal(p.device.pushEnabled(), false);
  p.changed('background');
  assert.equal(p.registrations.length, 1);
  p.connect({ connectEnable: true });
  p.read({ registerID: 'id' });
  p.read({ registerID: 'id' });
  assert.equal(await enabling, true);
  assert.equal(p.timeout, undefined);
  await settle();
  assert.equal(p.registrations.length, 2);
  assert.equal(p.registrations[1].pushService, 'jpush');
  assert.equal(p.registrations[1].pushId, 'id');
  p.notify({ notificationEventType: 'notificationArrived' });
  const tap = { notificationEventType: 'notificationOpened', extras: { kind: 'notice' } };
  p.notify(tap);
  p.badge(2);
  p.calls.length = 0;
  await p.device.setPushEnabled(false);
  assert.deepEqual(names(p.calls), [
    'removeListener',
    'removeListener',
    'setBackgroundEnable',
    'stopPush',
    'setBadge',
    'clearAllNotifications',
  ]);
  assert.deepEqual(p.calls[2], ['setBackgroundEnable', false]);
  assert.deepEqual(p.calls[4], ['setBadge', { badge: 0, appBadge: 0 }]);
  p.notify(tap);
  p.read({ registerID: 'late' });
  p.stop();
  p.changed('active');
  await settle();
  assert.deepEqual(p.opened, [tap.extras]);
  assert.equal(p.registrations.length, 3);
  assert.equal(p.registrations[2].pushId, '');
  p.device.clearPushNotifications();
  assert.equal(p.calls.at(-1), 'clearAllNotifications', 'signing out clears what is left');
});

test('a platform without push, a silent service and signing out meanwhile leave it off', async () => {
  const p = phone({ saved: '0', configured: false });
  await settle();
  const missing = p.device.setPushEnabled(true);
  await settle();
  p.read({ registerID: 'id' });
  await assert.rejects(missing, p.device.PushNotConfigured);
  await settle();
  assert.equal(p.device.pushEnabled(), false);
  assert.equal(p.registrations.at(-1).muted, true);
  assert.deepEqual(names(p.calls).slice(-2), ['setBackgroundEnable', 'stopPush']);
  p.configured = true;
  const waiting = p.device.setPushEnabled(true);
  await settle();
  p.timeout();
  await assert.rejects(waiting, /timed out/);
  assert.equal(p.device.pushEnabled(), false);

  const cancelled = p.device.setPushEnabled(true);
  await settle();
  p.stop();
  p.read({ registerID: 'after logout' });
  await assert.rejects(cancelled, /cancelled/);
  assert.equal(p.device.pushEnabled(), false);
  assert.equal(p.registrations.at(-1).muted, true);
});

test('each answer is remembered: yes, no, and a no to the phone; a yes that could not be told is asked again', async () => {
  const no = phone();
  await settle();
  await no.device.setPushEnabled(false);
  assert.equal(no.saved, '0');
  assert.equal(no.asked, 0);
  assert.deepEqual(no.calls, []);
  assert.equal(no.device.pushUndecided(), false);

  const away = phone();
  away.offline = true;
  await away.device.setPushEnabled(false);
  assert.equal(away.saved, '0', '"Not now" needs no connection: it was never on');

  const refused = phone({ permission: 'denied' });
  await settle();
  assert.equal(await refused.device.setPushEnabled(true), false);
  assert.equal(refused.saved, '0');
  assert.deepEqual(refused.calls, []);

  const failed = phone({ configured: false });
  await settle();
  const first = failed.device.setPushEnabled(true);
  await settle();
  failed.read({ registerID: 'id' });
  await assert.rejects(first, failed.device.PushNotConfigured);
  assert.equal(failed.device.pushUndecided(), true, 'still to be asked');

  const left = phone();
  await settle();
  const answer = left.device.setPushEnabled(true);
  left.session = 2;
  await assert.rejects(answer, /Session changed/);
  assert.equal(left.saved, undefined, 'an answer after signing out changes nothing');
});

test('an account that has it on gets it again at each start, and once more when that failed', async () => {
  const p = phone({ saved: '1', started: true });
  await settle();
  assert.equal(p.asked, 0);
  assert.ok(names(p.calls).includes('init'));
  p.timeout();
  await settle();
  assert.equal(p.device.pushEnabled(), true, 'the choice stays');
  p.calls.length = 0;
  p.changed('active');
  await settle();
  assert.ok(names(p.calls).includes('init'));
  p.read({ registerID: 'id' });
  await settle();
  await settle();
  assert.equal(p.registrations.at(-1).pushId, 'id');
  p.stop();
});
