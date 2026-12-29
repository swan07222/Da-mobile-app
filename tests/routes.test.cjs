const test = require('node:test');
const assert = require('node:assert/strict');
const { CommonActions, StackActions, StackRouter } = require('@react-navigation/routers');
const service = require('./service.cjs');

/** opened: what was asked for; stack: which screens are then open, by the router the app itself uses */
function routes() {
  const opened = [];
  let ready = false;
  const names = [
    'Home',
    'Chat',
    'Task',
    'Brief',
    'Item',
    'Guide',
    'Package',
    'Delivery',
    'Pay',
    'Plan',
    'More',
    'Site',
  ];
  const options = { routeNames: names, routeParamList: {}, routeGetIdList: {} };
  const stackRouter = StackRouter({});
  let state = stackRouter.getInitialState(options);
  const dispatch = action => {
    state = stackRouter.getStateForAction(state, typeof action === 'function' ? action(state) : action, options);
  };
  const navigation = {
    isReady: () => ready,
    getRootState: () => state,
    dispatch,
    navigate: (name, params, how) => {
      opened.push([name, params]);
      dispatch(CommonActions.navigate(name, params, how));
    },
  };
  const router = service('notify', {
    '@react-navigation/native': { CommonActions, StackActions, createNavigationContainerRef: () => navigation },
    'react-native': { Alert: { alert() {} } },
    './i18n': {
      t: {
        tasks: 'Tasks',
        chats: 'Chats',
        clientTab: 'Projects',
        guide: 'Guide',
        briefsTab: 'Briefs',
        callTitle: 'Call',
      },
    },
  });
  return {
    ...router,
    opened,
    stack: () =>
      state.routes.map(x => [x.name, x.params?.id ?? x.params?.tab ?? x.params?.path].filter(Boolean).join(' ')),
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
  assert.deepEqual(r.screenFor('/studio/work/fix?production=p&find=a%20b&open=a%20b').params, {
    id: 'a b',
    org: 'studio',
    tab: 'fix',
    title: 'Tasks',
  });
  assert.equal(r.screenFor('/studio/work/fix?reopen=x').name, 'Home');
  assert.equal(r.screenFor('/briefs/abc%20def').params.id, 'abc def');
  // what review notices and chat cards link to: the shot itself, its work group still to be asked for
  assert.deepEqual(r.screenFor('/work/shot/p-1-S%201'), {
    name: 'Task',
    params: { org: '', id: 'p-1-S 1', tab: 'todo', title: 'Tasks' },
  });
  assert.equal(r.screenFor('/work/shot/..'), null);
});

test('every page the app has a screen for opens there, the others as the page itself', () => {
  const { screenFor, routeOf, routeFor } = routes();
  const home = (path, params) => ({ name: 'Home', params: { ...params, path } });
  for (const [path, route] of [
    ['/work/items/A%201', { name: 'Item', params: { id: 'A 1', title: 'Tasks' } }],
    ['/client/projects/p-1', { name: 'Package', params: { id: 'p-1', title: 'Projects' } }],
    ['/client/work?production=pr', { name: 'Delivery', params: { id: 'pr', title: 'Projects' } }],
    ['/documents?production=pr', { name: 'Guide', params: { id: 'pr', title: 'Guide' } }],
    ['/earnings', { name: 'Pay' }],
    ['/plan/', { name: 'Plan' }],
    ['/work?production=pr&view=mine', home('/work?production=pr&view=mine', { tab: 'tasks', project: 'pr' })],
    ['/g1/work/final', home('/g1/work/final', { tab: 'tasks', work: 'final', org: 'g1' })],
    ['/client', home('/client', { tab: 'client' })],
    ['/briefs', home('/briefs', { tab: 'briefs' })],
    ['/notices', home('/notices', { tab: 'notices' })],
    ['/chat/room', home('/chat/room', { tab: 'chats' })],
  ])
    assert.deepEqual(screenFor(path), route, path);
  for (const path of ['/dispatch', '/client/work', '/documents', '/work', '/review/queue?x=1#y']) {
    assert.equal(screenFor(path), null, path);
    assert.deepEqual(routeOf(path), { name: 'Site', params: { path, title: '' } });
  }
  for (const path of ['//host/x', 'https://other.test/', '', undefined]) assert.equal(routeOf(path), null);
  // a notice opens what it is about; one of an older site only the list
  assert.equal(routeFor({ kind: 'notice', path: '/work/items/A1' }).name, 'Item');
  assert.deepEqual(routeFor({ kind: 'notice' }), { name: 'Home', params: { tab: 'notices' } });
  assert.equal(routeFor({ kind: 'web', path: '//host' }), null);
});

test('the tabs and a page are never open twice, and Back leads where it came from', () => {
  const r = routes();
  r.ready();
  const chat = id => r.go({ name: 'Chat', params: { id, title: '' } });
  const shot = id => r.go({ name: 'Task', params: { org: 'g1', id, tab: 'todo', title: '' } });
  chat('mia');
  r.go({ name: 'Home', params: { tab: 'tasks' } });
  assert.deepEqual(r.stack(), ['Home tasks']);
  // a chat, the shot on one of its messages, a question about it in the same chat, and the shot again
  chat('mia');
  shot('T5');
  chat('mia');
  assert.deepEqual(r.stack(), ['Home tasks', 'Task T5', 'Chat mia']);
  shot('T5');
  assert.deepEqual(r.stack(), ['Home tasks', 'Chat mia', 'Task T5']);
  // the next shot takes the place of the one before, another chat the place of the open one
  shot('T6');
  chat('mia');
  chat('bob');
  assert.deepEqual(r.stack(), ['Home tasks', 'Task T6', 'Chat bob']);
  chat('bob');
  r.go({ name: 'Pay' });
  r.go({ name: 'Site', params: { path: '/dispatch', title: '' } });
  r.go({ name: 'Pay' });
  assert.deepEqual(r.stack(), ['Home tasks', 'Task T6', 'Chat bob', 'Site /dispatch', 'Pay']);
  // "Next task" on a task that is done: Back leads to the list, whatever comes next
  r.go({ name: 'Home', params: { tab: 'tasks' } });
  r.go({ name: 'Item', params: { id: 'A1', title: '' } });
  r.go({ name: 'Item', params: { id: 'A2', title: '' } }, true);
  assert.deepEqual(r.stack(), ['Home tasks', 'Item A2']);
  r.go({ name: 'Task', params: { org: 'g1', id: 'T7', tab: 'todo', title: '' } }, true);
  assert.deepEqual(r.stack(), ['Home tasks', 'Task T7']);
});

test('bad encodings, path separators and dot segments cannot create native routes', () => {
  const r = routes();
  for (const path of ['/briefs/%', '/briefs/..', '/org/work#task-a%2Fb']) assert.equal(r.screenFor(path), null);
  for (const conversation of ['..', '../x', 'a?b', 'a#b', '%2f', {}, []]) {
    assert.equal(r.routeFor({ kind: 'chat', conversation }), null);
  }
});

test('after a sign-in that ran out the site goes on to the page that was tapped, never to another address', () => {
  const { pathAfterLogin } = routes();
  assert.equal(pathAfterLogin('/login?next=%2Freviewer%3Fproduction%3Dpr-1'), '/reviewer?production=pr-1');
  for (const at of [
    '/login',
    '/login?next=',
    '/login?next=%2F%2Fevil.test',
    '/login?next=https%3A%2F%2Fevil.test',
    '/login?next=%E0',
  ])
    assert.equal(pathAfterLogin(at), '', at);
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

test('the Projects page of the site opens as the app screen', () => {
  const r = routes();
  assert.deepEqual(r.screenFor('/hall'), { name: 'Projects' });
  assert.deepEqual(r.screenFor('/hall/new'), { name: 'ProjectEdit', params: { id: '' } });
  assert.deepEqual(r.screenFor('/hall/h_0a1b?ok=posted'), { name: 'Project', params: { id: 'h_0a1b', title: '' } });
  assert.equal(r.screenFor('/hall/other'), null);
});
