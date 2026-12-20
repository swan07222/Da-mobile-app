const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

function routes() {
  const opened = [];
  let ready = false;
  const navigation = { isReady: () => ready, navigate: (...args) => opened.push(args) };
  const router = service('notify', {
    '@react-navigation/native': { createNavigationContainerRef: () => navigation },
    'react-native': { Alert: { alert() {} } },
    './i18n': { t: { tasks: 'Tasks', chats: 'Chats' } },
  });
  return {
    ...router,
    opened,
    ready: () => {
      ready = true;
      router.screensReady();
    },
  };
}

test('notification paths preserve encoded IDs, work tab and deferred navigation', () => {
  const r = routes();
  for (const path of ['//host', 'https://other.test', '/a b', '/a\\b']) {
    assert.equal(r.safePath(path), '');
  }
  r.openNotification({ kind: 'web', path: '/studio/work/fix?q=x#task-a%20b' });
  assert.deepEqual(r.opened, []);
  r.ready();
  r.ready();
  assert.deepEqual(r.opened, [['Task', { id: 'a b', org: 'studio', tab: 'fix', title: 'Tasks' }]]);
  assert.equal(r.screenFor('/briefs/abc%20def').params.id, 'abc def');
});

test('bad encodings, path separators and dot segments cannot create native routes', () => {
  const r = routes();
  for (const path of ['/briefs/%', '/briefs/..', '/org/work#task-a%2Fb']) assert.equal(r.screenFor(path), null);
  for (const conversation of ['..', '../x', 'a?b', 'a#b', '%2f', {}, []]) {
    assert.equal(r.routeFor({ kind: 'chat', conversation }), null);
  }
});

test('an account switch drops taps queued before navigation mounted', () => {
  const r = routes();
  r.openNotification({ kind: 'chat', conversation: 'room' });
  r.clearWaitingNotification();
  r.ready();
  assert.deepEqual(r.opened, []);
});

test('invalid server ports and failed persistence do not change the saved site', async () => {
  const config = service('config', {
    'expo-constants': {},
    'expo-secure-store': {
      getItemAsync: async () => 'server.test',
      setItemAsync: async () => {
        throw Error('storage');
      },
    },
  });
  assert.equal(await config.loadSite(), 'https://server.test');
  assert.equal(config.cleanSite('http://localhost:18574/'), 'http://localhost:18574');
  for (const port of [0, 65536]) assert.equal(config.cleanSite('server.test:' + port), '');
  await assert.rejects(config.saveSite('other.test'), /storage/);
  assert.equal(config.currentSite(), 'https://server.test');
});
