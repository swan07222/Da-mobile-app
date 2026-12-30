const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const service = require('./service.cjs');

test('bundled public root matches the trusted ISRG Root X1', () => {
  const { X509Certificate } = require('node:crypto');
  const cert = new X509Certificate(fs.readFileSync('assets/certs/isrg-root-x1.pem'));
  assert.match(cert.subject, /CN=ISRG Root X1/);
  assert.ok(
    require('node:tls').rootCertificates.some(pem => new X509Certificate(pem).fingerprint256 === cert.fingerprint256),
  );
});

test('deadline reminders select only the nearest upcoming clock across workgroups', () => {
  const { nextReminder } = service('tasks/deadlines', {});
  const now = 100000;
  const groups = { a: { halfPayAt: now - 1, releaseAt: now + 60000 }, b: { fixAt: now + 1000 }, c: null };
  assert.deepEqual(nextReminder(groups, now), { org: 'b', kind: 'fixAt', at: now + 1000 });
  assert.equal(nextReminder(groups, now + 61000), null);
  assert.equal(nextReminder({ a: { releaseAt: now + 31 * 60000 } }, now), null);
});

test('English and Chinese beta labels and deadline messages resolve', () => {
  const words = service('site-words', {});
  for (const languageCode of ['zh', 'en']) {
    const { t, w } = service('i18n', {
      'expo-localization': { getLocales: () => [{ languageCode }] },
      './site-words': words,
    });
    assert.equal(t.transfers, languageCode === 'zh' ? '待处理的传输' : 'Pending transfers');
    for (const key of [
      'showPassword',
      'hidePassword',
      'requiredFields',
      'accountName',
      'createAccount',
      'noTeamText',
      'briefHelp',
      'preferences',
      'reporting',
      'pushAsk',
      'agree',
      'uploadUnfinished',
      'searchTasks',
    ]) {
      assert.match(t[key], languageCode === 'zh' ? /[\u3400-\u9fff]/ : /[A-Za-z]/, key);
    }
    for (const key of ['myShotsFixes', 'myShotsReleaseAt', 'myShotsFullPayAt']) {
      const text = w('page.org-work.' + key, { n: 2, time: '15:00', left: '15m' });
      assert.doesNotMatch(text, /page\.org-work|\{[a-z]/);
      assert.match(text, /15:00/);
    }
  }
});

test('mobile text stays legible on primary, secondary, warning and error surfaces', () => {
  const fonts = Object.fromEntries(fs.readdirSync('assets/fonts').map(file => ['../../assets/fonts/' + file, file]));
  const palette = scheme =>
    service('theme', {
      ...fonts,
      '../services/i18n': { lang: 'en' },
      'react-native': { Appearance: { getColorScheme: () => scheme } },
    }).c;
  const day = palette('light');
  const night = palette('dark');
  assert.notEqual(day.bg, night.bg);
  // one's own message and the badges have the website's colours, day and night (its base.css and chat.css)
  const own = ({ ink, onInk, onInkMeta, onInkAct, red }) => [ink, onInk, onInkMeta, onInkAct, red];
  assert.deepEqual(own(day), ['#111827', '#ffffff', '#a9a9a5', '#8ab4f8', '#c8202b']);
  assert.deepEqual(own(night), ['#edf1f6', '#111827', '#a9a9a5', '#175ec4', '#ff6b73']);
  assert.deepEqual(palette(null), day);
  const luminance = hex =>
    hex
      .slice(1)
      .match(/../g)
      .reduce((sum, pair, i) => {
        const v = parseInt(pair, 16) / 255;
        const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        return sum + linear * [0.2126, 0.7152, 0.0722][i];
      }, 0);
  for (const [fg, bg] of [
    ['text', 'surface'],
    ['muted', 'bg'],
    ['faint', 'subtle'],
    ['actInk', 'act'],
    ['onInk', 'ink'],
    ['onInkMuted', 'ink'],
    ['muted', 'hover'],
    ['actInk', 'actHover'],
    ['warn', 'warnSoft'],
    ['bad', 'badSoft'],
    ['onInk', 'red'],
    ['bad', 'surface'],
    ['warn', 'surface'],
    ['text', 'fresh'],
    ['onInkAct', 'ink'],
    ['onInkBad', 'ink'],
    ['onInk', 'act'],
    ['testText', 'testBg'],
    ['actInk', 'review'],
    ['faint', 'fresh'],
    ['text', 'select'],
    ['muted', 'fresh'],
    ['text', 'workLine'],
    ['onInkMuted', 'inkSoft'],
    ['sampleText', 'sampleBg'],
  ]) {
    for (const c of [day, night]) {
      const [low, high] = [luminance(c[fg]), luminance(c[bg])].sort((a, b) => a - b);
      assert.ok((high + 0.05) / (low + 0.05) >= 4.5, `${fg} on ${bg}${c === night ? ' at night' : ''}`);
    }
  }
  // marks and bars: 3:1 on what they stand on
  for (const [mark, on] of [
    ['act', 'surface'],
    ['review', 'surface'],
    ['blue', 'surface'],
    ['blue', 'hover'],
    ['blue', 'fresh'],
    ['actInk', 'act'],
    ['ink', 'onInkAct'],
    ['onInkAct', 'inkSoft'],
    ['ink', 'line'],
    ['ink', 'lineStrong'],
  ])
    for (const c of [day, night]) {
      const [low, high] = [luminance(c[mark]), luminance(c[on])].sort((a, b) => a - b);
      assert.ok((high + 0.05) / (low + 0.05) >= 3, `${mark} on ${on}${c === night ? ' at night' : ''}`);
    }
  for (const c of [day, night]) {
    // done, in review and being worked on are told apart; so are read and unread, and an unread notice from its list
    assert.equal(new Set([c.ink, c.review, c.work, c.surface]).size, 4);
    assert.notEqual(c.onInkAct, c.onInkMuted);
    assert.notEqual(c.fresh, c.surface);
    // black, grey and a little blue: no yellow but the orange of a warning
    for (const [name, hex] of Object.entries(c)) {
      const [r, g, b] = hex
        .slice(1)
        .match(/../g)
        .map(x => parseInt(x, 16));
      const strong = Math.max(r, g, b) - Math.min(r, g, b) > 12;
      if (strong && !name.startsWith('warn'))
        assert.ok(!(r >= g && g > b && (g - b) / (r - b) > 0.55), `${name} is yellow`);
    }
  }
});

// diagnostics.ts of one phone: what it sent, the person's switches and the marks that outlive a restart
function reports({ exits = [], fail = () => false, agreed = { reports: true } } = {}) {
  const sent = [];
  const switches = new Map();
  const marks = new Map();
  const diagnostics = service('diagnostics', {
    'expo-sqlite/kv-store': {
      getItemSync: k => marks.get(k) ?? null,
      setItemSync: (k, v) => marks.set(k, v),
      removeItemSync: k => marks.delete(k),
    },
    'react-native': {
      Platform: { OS: 'android' },
      NativeModules: { Model3DUpdates: { exits: async since => exits.filter(x => x.at > since) } },
    },
    './api': {
      appBuild: '5',
      ApiError: class extends Error {},
      sessionId: () => 1,
      post: async (_, body) => {
        if (fail()) throw new Error('network');
        sent.push(body);
      },
    },
    './database': { preference: k => switches.get(k) },
    './privacy': { consent: () => agreed },
  });
  return { ...diagnostics, sent, switches, marks };
}

test('error reports hold a category only, stop with the switch and ignore previous sessions', () => {
  const { reportFailure, sent, switches } = reports();
  const sensitive = new TypeError('private path /task/abc.zip');
  switches.set('diagnostics', '0');
  reportFailure('render', sensitive);
  switches.delete('diagnostics');
  reportFailure('render', sensitive);
  switches.set('transferDiagnostics', '0');
  reportFailure('upload', sensitive);
  switches.set('transferDiagnostics', '1');
  reportFailure('download', sensitive, 0);
  reportFailure('receipt', sensitive);
  assert.deepEqual(sent, [
    { kind: 'render', message: 'TypeError', where: '5' },
    { kind: 'receipt', message: 'Error', where: '5' },
  ]);
});

test('no error report goes out before a yes to them, and a switch turned on since is one', () => {
  for (const agreed of [null, { reports: false }]) {
    const { reportFailure, reportsOn, sent, switches } = reports({ agreed });
    reportFailure('render', new TypeError('x'));
    assert.equal(reportsOn('diagnostics'), false);
    switches.set('diagnostics', '1');
    reportFailure('upload', new TypeError('x'));
    reportFailure('render', new TypeError('x'));
    assert.deepEqual(
      sent.map(x => x.kind),
      ['render'],
      'transfers have their own switch',
    );
  }
});

test('an error outside the screens is reported, one that ends the app at the next start, each once', async () => {
  let offline = true;
  const exits = [
    { at: 300, kind: 'Crash' },
    { at: 200, kind: 'NotResponding' },
  ];
  const phone = reports({ exits, fail: () => offline });
  const passed = [];
  let handler = (e, fatal) => passed.push([e.message, fatal]);
  phone.watchErrors({
    getGlobalHandler: () => handler,
    setGlobalHandler: f => {
      handler = f;
    },
  });
  handler(new RangeError('secret'), true);
  assert.deepEqual(passed, [['secret', true]], 'React Native still handles it');
  assert.deepEqual([...phone.marks.values()], ['RangeError']);
  await phone.reportCrashes();
  assert.deepEqual(phone.sent, []);
  offline = false;
  await phone.reportCrashes();
  assert.deepEqual(
    phone.sent.map(x => [x.kind, x.message]),
    [
      ['js', 'RangeError'],
      ['native', 'NotResponding'],
    ],
    'the crash is the same event as the error',
  );
  await phone.reportCrashes();
  assert.equal(phone.sent.length, 2);
  handler(new TypeError('secret'), false);
  assert.deepEqual(phone.sent.at(-1), { kind: 'js', message: 'TypeError', where: '5' });
});
