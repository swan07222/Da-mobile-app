// The menu of the site as the app keeps it: read again and again, never taken away by a request that failed (app/usePlaces.ts),
// and shown one role at a time (app/useView.ts)
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { clock, hooks } = require('./helpers/hooks.cjs');

const { ApiError } = service('api/errors', {});
const named = name => ({ zh: name, en: name });
const item = (key, href, badge) => ({ key, href, ...named(key), name: key, ...(badge ? { badge } : {}) });
const group = (key, items) => ({ key, ...named(key), name: key, items });

/** A phone whose site has these menus (by view), and what fails now: 'places', a view, or 'empty' for a menu it could not make */
function phone({ roles, menus, whole }) {
  const time = clock();
  const ui = hooks();
  const heard = new Map();
  const failing = new Set();
  const asked = [];
  const kept = new Map();
  const say = event => {
    for (const run of heard.get(event) ?? []) run();
  };
  const api = {
    sessionId: () => 1,
    ApiError,
    page: async path => {
      asked.push(path);
      if (failing.has('places')) throw new ApiError(0, 'network');
      return {
        page: 'chat',
        props: {},
        shared: { nav: failing.has('empty') ? [] : whole, me: { id: 'a', roles: [] } },
      };
    },
    api: async path => {
      asked.push(path);
      const keys = Object.keys(menus);
      const view = new URL(path, 'http://site').searchParams.get('view') ?? keys[0];
      if (failing.has(view)) throw new ApiError(502, 'bad');
      const views = keys.map(key => ({ key, ...named(key), n: key === view ? 0 : 1 }));
      return {
        view: keys.length > 1 ? view : '',
        views: keys.length > 1 ? views : [],
        menu: failing.has('empty') ? [] : menus[view],
      };
    },
  };
  const places = service('places', { './api': api });
  const views = service('views', {
    'expo-sqlite/kv-store': { getItemSync: k => kept.get(k) ?? null, setItemSync: (k, v) => kept.set(k, v) },
    './api': api,
    './i18n': { lang: 'en', t: { tasks: 'Tasks' } },
    './places': places,
  });
  const nothing = () => () => {};
  const { usePlaces } = service(
    'app/usePlaces',
    {
      react: ui.react,
      'react-native': { AppState: { addEventListener: () => ({ remove() {} }) } },
      '../../services/api': api,
      '../../services/cache': { keepAnswer: async () => {}, keptAnswer: async () => null },
      '../../services/chat/deleted': { watchDeletions: nothing },
      '../../services/chat/membership': { watchMembership: nothing },
      '../../services/chat/resend': { watchResend: nothing },
      '../../services/device': { watchDevice: nothing },
      '../../services/diagnostics': { reportCrashes() {} },
      '../../services/live': {
        on(event, run) {
          heard.set(event, [...(heard.get(event) ?? []), run]);
          return () => {};
        },
        onShots: nothing,
        start() {},
        stop() {},
      },
      '../../services/places': places,
      '../../services/reader': service('reader', {}, time.globals),
      '../../services/tasks/zips': { tidyZips: async () => {} },
      '../../services/views': views,
    },
    time.globals,
  );
  const { useView } = service('app/useView', {
    react: ui.react,
    '../../services/i18n': { lang: 'en' },
    '../../services/views': views,
  });
  const account = { id: 'a', orgId: 'g1', roles };
  const shown = ui.mount(() => {
    const menu = usePlaces(account, true);
    return useView(account, menu.places, menu.views);
  });
  return { ...time, failing, asked, say, now: shown.now };
}

const TEAM = [item('team-review', '/team/review', 2), item('team', '/team', 1), item('briefs', '/briefs')];
const MENUS = {
  admin: [group('admin', [item('accounts', '/admin/accounts'), item('d-team', '/dispatch/team')])],
  leader: [group('org:g1', [item('o-g1', '/g1/work')]), group('me', TEAM)],
  tasker: [group('org:g1', [item('o-g1', '/g1/work')]), group('me', [item('plan', '/plan')])],
};
const WHOLE = Object.values(MENUS).flat();
const lead = () => phone({ roles: ['admin', 'tasker_online'], menus: MENUS, whole: WHOLE });
/** The buttons of a role: its tabs beside Chats and Me, and the pages under Me */
const buttons = ({ places: p }) =>
  [p.work.length > 0 && 'tasks', p.briefs && 'briefs', p.client && 'projects', ...p.pages.map(x => x.href)].filter(
    Boolean,
  );

test('another role shows its own buttons at once, and stays until the person chooses again', async () => {
  const app = lead();
  await app.pass(600);
  assert.equal(app.now().view, 'admin');
  assert.deepEqual(buttons(app.now()), ['briefs', '/dispatch/team']);
  app.now().choose('tasker');
  assert.deepEqual([app.now().view, buttons(app.now())], ['tasker', ['tasks']]);
  app.now().choose('leader');
  assert.deepEqual(buttons(app.now()), ['tasks', 'briefs', '/team/review', '/team']);
  assert.deepEqual(
    app.now().choices.map(x => [x.name, x.on, x.waiting]),
    [
      ['admin', false, 1],
      ['leader', true, 0],
      ['tasker', false, 1],
    ],
  );
  // the menu is read again: with every answer, with one that failed, and with one the site could not make
  for (const fails of [[], ['leader'], ['admin'], ['places'], ['empty']]) {
    for (const x of fails) app.failing.add(x);
    app.say('notice');
    await app.pass(2000);
    app.failing.clear();
    assert.deepEqual(
      [app.now().view, buttons(app.now())],
      ['leader', ['tasks', 'briefs', '/team/review', '/team']],
      `${fails}`,
    );
  }
});

test('briefs stay when every request for the menu fails, and the menu is asked for again by itself', async () => {
  const app = lead();
  await app.pass(600);
  const read = app.asked.splice(0).length;
  for (const x of ['places', 'admin']) app.failing.add(x);
  app.say('step');
  await app.pass(2000);
  assert.equal(app.now().places.briefs, true);
  app.asked.length = 0;
  app.failing.clear();
  await app.pass(15_000);
  assert.equal(app.asked.length, read);
});

test('a busy work group does not keep the menu from being read, nor is it read all the time', async () => {
  const app = lead();
  const reads = () => app.asked.filter(x => x === '/chat').length;
  for (let i = 0; i < 40; i++) {
    app.say('notice');
    await app.pass(100);
  }
  assert.ok(app.now().places, 'shown while events keep coming');
  assert.ok(reads() >= 2 && reads() <= 3, `${reads()} reads in four seconds`);
});

test('an account with one role has that role’s buttons, without a list of roles', async () => {
  const one = async (role, whole) => {
    const app = phone({ roles: [role], menus: { only: whole }, whole });
    await app.pass(600);
    assert.deepEqual(app.now().choices, []);
    return [app.now().view, buttons(app.now())];
  };
  const work = group('org:g1', [item('o-g1', '/g1/work')]);
  assert.deepEqual(await one('tasker_online', [work]), ['tasker', ['tasks']]);
  assert.deepEqual(await one('review', [group('review', [item('r-queue', '/reviewer', 3)])]), [
    'review',
    ['/reviewer'],
  ]);
  assert.deepEqual(await one('client', [group('client', [item('client', '/client')])]), ['client', ['projects']]);
  // an admin looks after the group without a workbench tab, and still finds it among the other pages
  const app = phone({ roles: ['superadmin', 'admin'], menus: { only: [work] }, whole: [work] });
  await app.pass(600);
  assert.deepEqual([app.now().view, buttons(app.now())], ['admin', ['briefs']]);
  assert.deepEqual(
    app.now().places.more.map(x => x.href),
    ['/g1/work'],
  );
});

test('an open brief stays when it is read again and that fails or another page comes', async () => {
  const ui = hooks();
  const answers = [{ page: 'brief', props: { brief: { id: 'b' } } }];
  const answer = async () => {
    const next = answers.at(-1);
    if (next instanceof Error) throw next;
    return next;
  };
  const cache = [];
  const api = {
    ApiError,
    page: answer,
    serverFailed: e => e.status >= 500,
    errorText: (e, network, other) => (e.status === 0 ? network : other),
  };
  const { usePageData } = service('hooks/usePageData', {
    react: ui.react,
    '../../services/api': api,
    '../../services/failure': service('failure', {
      './api': api,
      './i18n': { t: { network: 'network', serverError: 'server', error: 'error' } },
    }),
    './useAlive': { useAlive: () => ({ current: true }) },
    './useFocusRefresh': { useFocusRefresh: refresh => ui.react.useEffect(() => void refresh(), [refresh]) },
  });
  let steps = 0;
  const { useSitePage } = service('hooks/useSitePage', {
    react: ui.react,
    '../../services/api': api,
    '../../services/cache': {
      dropAnswer: () => cache.push('dropped'),
      keepAnswer: async (_, x) => cache.push(x.name),
      keptAnswer: async () => ({ name: 'start', props: {} }),
    },
    '../../services/live': { stepped: () => steps++ },
    './usePageData': { usePageData },
  });
  const brief = ui.mount(() => useSitePage('/briefs/b', 'brief-b', '', 'brief'));
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await settle();
  assert.equal(brief.now().d.brief.id, 'b');
  for (const [bad, said] of [
    [new ApiError(0, 'network'), 'network'],
    [new ApiError(502, 'bad'), 'server'],
    [{ page: 'start', props: {} }, 'error'],
  ]) {
    answers.push(bad);
    await brief.now().reload();
    assert.deepEqual([brief.now().d?.brief.id, brief.now().error], ['b', said]);
  }
  // a button of the page: the answer after it is read again too
  await brief.now().act('comment', async () => 'Sent');
  assert.deepEqual([brief.now().d?.brief.id, brief.now().said.text, steps], ['b', 'Sent', 1]);
  answers.push(answers[0]);
  await brief.now().reload();
  assert.equal(brief.now().error, '');
  assert.deepEqual(cache, ['brief', 'brief']);
});
