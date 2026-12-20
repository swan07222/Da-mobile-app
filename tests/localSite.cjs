// Optional local integration test using the sibling website's disposable PostgreSQL fixture.
// No production credentials or URL overrides. The site drops its database on stdin close.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const service = require('./service.cjs');
const config = require('../app.json').expo;

module.exports = async function localSite(t, { load = false, report } = {}) {
  const site = spawn(process.execPath, ['backend/tests/helpers/e2e-site.js', load ? '--mobile-load' : '--mobile'], {
    cwd: require('node:path').resolve(__dirname, '../../website'), stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true,
  });
  const closed = once(site, 'close');
  t.after(async () => {
    site.stdin.end();
    const [code] = await closed;
    assert.equal(code, 0);
  });
  const lines = createInterface({ input: site.stdout });
  const [line] = await Promise.race([once(lines, 'line'), closed.then(() => { throw Error('Test site failed to start'); })]);
  const { base, password } = JSON.parse(line);
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  const phone = () => {
    const store = new Map();
    return service('api', {
      './online': service('online', { '@tanstack/react-query': require('@tanstack/react-query') }),
      'expo-secure-store': { getItemAsync: k => store.get(k), setItemAsync: (k, v) => store.set(k, v), deleteItemAsync: k => store.delete(k) },
      'expo-application': { nativeApplicationVersion: config.version, nativeBuildVersion: String(config.android.versionCode) },
      'expo-device': {}, './i18n': { lang: 'en' }, './config': { currentSite: () => base },
      'react-native': { Platform: { OS: 'android' } },
    }, { fetch: async (url, init) => {
      const start = performance.now();
      const res = await fetch(url, { ...init, redirect: 'manual' });
      if (report) report(res.status, performance.now() - start);
      else if (!res.ok) t.diagnostic([init.method || 'GET', new URL(url).pathname, res.status].join(' '));
      return res;
    } });
  };
  return { phone, base, password };
};
