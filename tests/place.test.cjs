// Where the person was when Android or the app itself starts the screens again (services/place.ts), and the app's language
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

const store = () => {
  const values = new Map();
  return {
    getItemSync: k => values.get(k) ?? null,
    setItemSync: (k, v) => values.set(k, v),
    removeItemSync: k => values.delete(k),
  };
};

test('the screens come back after a restart of the activity, and only for the same sign-in', () => {
  let session = 1;
  const p = service('place', { 'expo-sqlite/kv-store': store(), './api': { sessionId: () => session } });
  assert.equal(p.keptTab(), undefined);
  p.keepTab('me');
  p.keepScreens({ index: 1 });
  assert.equal(p.keptTab(), 'me');
  assert.deepEqual(p.keptScreens(), { index: 1 });
  session++;
  assert.equal(p.keptTab(), undefined);
  assert.equal(p.keptScreens(), undefined);
});

test('after the app started itself again it opens on the same tab, once and only right away', () => {
  const storage = store();
  let now = 1_000_000;
  const start = () =>
    service(
      'place',
      { 'expo-sqlite/kv-store': storage, './api': { sessionId: () => 0 } },
      { Date: { now: () => now } },
    );
  const restart = () => {
    const p = start();
    p.keepTab('tasks');
    p.keepForRestart();
  };
  restart();
  assert.equal(start().keptTab(), 'tasks');
  assert.equal(start().keptTab(), undefined, 'the next start begins with the chats');
  restart();
  now += 3600_000;
  assert.equal(start().keptTab(), undefined);
});

test('started again from Settings, it opens Settings over the same tab', () => {
  const storage = store();
  const start = () => service('place', { 'expo-sqlite/kv-store': storage, './api': { sessionId: () => 0 } });
  const restartFrom = (...screens) => {
    const p = start();
    p.keepTab('me');
    p.keepScreens({ index: screens.length - 1, routes: screens.map(name => ({ name })) });
    p.keepForRestart();
  };
  restartFrom('Home', 'Settings');
  const next = start();
  assert.equal(
    JSON.stringify(next.keptScreens()),
    JSON.stringify({ index: 1, routes: [{ name: 'Home' }, { name: 'Settings' }] }),
  );
  assert.equal(next.keptTab(), 'me');
  restartFrom('Home');
  const tabs = start();
  assert.equal(tabs.keptScreens(), undefined);
  assert.equal(tabs.keptTab(), 'me');
});

test('the language chosen in the app wins over the phone’s, until it follows the phone again', () => {
  const storage = store();
  let phone = 'en';
  const start = () =>
    service('i18n', {
      'expo-localization': { getLocales: () => [{ languageCode: phone }] },
      'expo-sqlite/kv-store': storage,
      './site-words': { siteEn: {}, siteZh: {} },
    });
  const app = start();
  assert.equal(app.lang, 'en');
  let told = 0;
  app.onLangChosen(() => told++);
  app.chooseLang('zh');
  assert.equal(told, 1);
  assert.equal(app.wantedLang(), 'zh', 'to start again in');
  assert.equal(app.lang, 'en', 'its words stay until then');
  assert.equal(start().lang, 'zh');
  start().chooseLang('');
  assert.equal(start().lang, 'en');
  phone = 'zh';
  assert.equal(app.wantedLang(), 'zh', 'the phone changed while the app ran');
});
