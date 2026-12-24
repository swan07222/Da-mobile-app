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
      'byCode',
      'byPassword',
      'briefHelp',
      'preferences',
      'profile',
      'reporting',
      'openShot',
      'uploadShot',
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
  const { c } = service('theme', { ...fonts, '../services/i18n': { lang: 'en' } });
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
  ]) {
    const [low, high] = [luminance(c[fg]), luminance(c[bg])].sort((a, b) => a - b);
    assert.ok((high + 0.05) / (low + 0.05) >= 4.5, fg + ' on ' + bg);
  }
});

test('opt-in errors omit file names and ignore previous sessions', () => {
  const sent = [];
  const consent = new Set();
  const { reportFailure } = service('diagnostics', {
    './api': {
      appBuild: '5',
      ApiError: class extends Error {},
      sessionId: () => 1,
      post: async (_, body) => sent.push(body),
    },
    './database': { preference: k => (consent.has(k) ? '1' : '0') },
  });
  const sensitive = new TypeError('private path /task/abc.zip');
  reportFailure('render', sensitive);
  consent.add('diagnostics');
  reportFailure('render', sensitive);
  reportFailure('upload', sensitive);
  consent.add('transferDiagnostics');
  reportFailure('download', sensitive, 0);
  reportFailure('receipt', sensitive);
  assert.deepEqual(sent, [
    { kind: 'render', message: 'TypeError', where: '5' },
    { kind: 'receipt', message: 'Error', where: '5' },
  ]);
});
