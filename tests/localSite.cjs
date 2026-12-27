// A real site for the optional local integration tests: the sibling website's disposable PostgreSQL fixtures. everyone: the one
// with somebody in every role (website backend/tests/helpers/everyone-site.js), whose answers are followed as a phone follows them.
// No production credentials or URL overrides. The site drops its database on stdin close.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const service = require('./service.cjs');
const { version, versionCode } = require('../plugins/version');

// Only emit known route names. Conversation IDs and query strings stay out of reports.
const loadActions = new Set([
  'login',
  'devices',
  'me',
  'notices',
  'deadlines',
  'work',
  'direct',
  'messages',
  'read',
  'conversations',
  'refresh',
  'logout',
]);

module.exports = async function localSite(t, { load = false, report, everyone = false } = {}) {
  const fixture = everyone ? ['everyone-site.js'] : ['e2e-site.js', load ? '--mobile-load' : '--mobile'];
  const site = spawn(process.execPath, ['backend/tests/helpers/' + fixture[0], ...fixture.slice(1)], {
    cwd: require('node:path').resolve(__dirname, '../../website'),
    stdio: ['pipe', 'pipe', 'inherit'],
    windowsHide: true,
  });
  const closed = once(site, 'close');
  t.after(async () => {
    site.stdin.end();
    const [code] = await closed;
    assert.equal(code, 0);
  });
  const lines = createInterface({ input: site.stdout });
  const [line] = await Promise.race([
    once(lines, 'line'),
    closed.then(() => {
      throw Error('Test site failed to start');
    }),
  ]);
  const { base, password, ids, people } = JSON.parse(line);
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const phone = () => {
    const store = new Map();
    const api = service(
      'api',
      {
        './online': service('online', { '@tanstack/react-query': require('@tanstack/react-query') }),
        'expo-secure-store': {
          getItemAsync: k => store.get(k),
          setItemAsync: (k, v) => store.set(k, v),
          deleteItemAsync: k => store.delete(k),
        },
        'expo-application': { nativeApplicationVersion: version, nativeBuildVersion: String(versionCode) },
        'expo-device': {},
        './i18n': { lang: 'en' },
        './config': { currentSite: () => base },
        'react-native': { Platform: { OS: 'android' } },
      },
      {
        fetch: async (url, init) => {
          const start = performance.now();
          const res = await fetch(url, { ...init, redirect: everyone ? 'follow' : 'manual' });
          if (report) {
            const elapsed = performance.now() - start;
            const path = new URL(url).pathname;
            const action = path === '/notices/api' ? 'notices' : path.split('/').pop();
            const label = loadActions.has(action) ? action : 'other';
            report(res.status, elapsed, `${init.method || 'GET'} ${label}`);
          } else if (!res.ok && !everyone)
            t.diagnostic([init.method || 'GET', new URL(url).pathname, res.status].join(' '));
          return res;
        },
      },
    );
    return Object.assign(api, { savedToken: () => store.get('m3d.refresh') });
  };
  return { phone, base, password, ids, people };
};
