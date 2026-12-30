const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

const { ApiError } = service('api/errors', {});
/** The services with a site that answers from views: { key: { n, menu } } (or fails), and the addresses asked for */
function phone(answer, lang = 'en') {
  const asked = [];
  const kept = new Map();
  const api = path => {
    asked.push(path);
    return answer(new URL(path, 'http://site').searchParams.get('view'));
  };
  const places = service('places', { './api': {} });
  const views = service('views', {
    'expo-sqlite/kv-store': {
      getItemSync: key => kept.get(key) ?? null,
      setItemSync: (key, value) => kept.set(key, value),
    },
    './api': { api: async path => api(path), ApiError },
    './i18n': { lang, t: { tasks: 'Tasks' } },
    './places': places,
  });
  return { ...views, ...places, asked, kept };
}

const named = name => ({ zh: `${name}中`, en: name });
const item = (key, href, badge) => ({ key, href, ...named(key), ...(badge ? { badge } : {}) });
const group = (key, items, projects) => ({ key, ...named(key), items, ...(projects ? { projects } : {}) });
const project = (id, flow, does, href, badge = 0) => ({ id, flow, does, href, badge, ...named(id) });

const MENUS = {
  admin: [
    group('admin', [item('accounts', '/admin/accounts', 1)]),
    group(
      'pr:film',
      [item('film:overview', '/dispatch/productions/film')],
      [
        project('film', 'shots', false, '/dispatch/productions/film'),
        project('labels', 'tasks', false, '/work/project?production=labels'),
      ],
    ),
  ],
  leader: [
    group('org:g1', [item('o-g1', '/g1/work', 3)]),
    group('org:g2', [item('o-g2', '/g2/work', 4)]),
    group('me', [item('briefs', '/briefs'), item('team', '/team', 2), item('notices', '/notices', 1)]),
  ],
  // the open project is a general one: the workbench is only where the picker leads
  tasker: [
    group(
      'tp:labels',
      [item('labels:w-mine', '/work?production=labels', 2)],
      [
        project('labels', 'tasks', true, '/work?production=labels', 2),
        project('film', 'shots', true, '/g1/work?production=film', 3),
      ],
    ),
    group('me', [item('plan', '/plan'), item('earnings', '/earnings'), item('tutorials', '/tutorials')]),
  ],
};
const COUNTS = { admin: 1, leader: 2, tasker: 5 };
/** As website.js answers it: the view shown counts nothing for itself */
const site = view => {
  const shown = view ?? 'admin';
  return {
    ok: true,
    view: shown,
    views: Object.keys(MENUS).map(key => ({
      key,
      ...named(key),
      on: key === shown,
      n: key === shown ? 0 : COUNTS[key],
    })),
    menu: MENUS[shown],
  };
};
const whole = {
  work: [
    { org: 'g1', name: 'Harbour', badge: 3 },
    { org: 'g2', name: 'Coast', badge: 4 },
  ],
  offline: [],
  projects: [],
  more: [],
  me: { id: 'a' },
};
const hrefs = p => p.more.map(x => x.href);
const pages = p => p.pages.map(x => x.href);

test('the site says which views there are, what each lists and what waits there', async () => {
  const app = phone(site);
  const menus = await app.loadViews();
  assert.deepEqual(app.asked, ['/api/v1/views', '/api/v1/views?view=leader', '/api/v1/views?view=tasker']);
  assert.deepEqual(
    menus.map(m => [m.view, m.en, m.zh, m.waiting]),
    [
      ['admin', 'admin', 'admin中', 1],
      ['leader', 'leader', 'leader中', 2],
      ['tasker', 'tasker', 'tasker中', 5],
    ],
  );
  const [admin, leader, tasker] = menus.map(m => app.placesIn(m, whole, 'g1'));
  assert.deepEqual(
    [admin.work, admin.plan, hrefs(admin)],
    [[], false, ['/admin/accounts', '/dispatch/productions/film']],
  );
  // an admin works in no project, a tasker in both: the site says so, whatever roles the account has besides
  assert.deepEqual(
    [admin, tasker].map(p => p.projects.map(x => [x.id, x.flow, x.does, x.badge])),
    [
      [
        ['film', 'shots', false, 0],
        ['labels', 'tasks', false, 0],
      ],
      [
        ['labels', 'tasks', true, 2],
        ['film', 'shots', true, 3],
      ],
    ],
  );
  assert.deepEqual(
    leader.work.map(x => x.name),
    ['Harbour', 'Coast'],
  );
  assert.deepEqual(
    [leader.briefs, leader.announcements, leader.earnings, pages(leader), hrefs(leader)],
    [true, 1, false, ['/team'], []],
  );
  assert.deepEqual(tasker.work, [whole.work[0]], 'found from the picker');
  assert.deepEqual([tasker.plan, tasker.earnings, tasker.briefs, hrefs(tasker)], [true, true, false, ['/tutorials']]);
  assert.equal(tasker.me, whole.me);
});

test('a tasker keeps their own workbench when no menu lists it, and only their own', () => {
  const app = phone(site);
  const menu = [group('me', [item('plan', '/plan')])];
  assert.deepEqual(app.placesIn({ view: 'tasker', menu }, whole, 'g1').work, [whole.work[0]]);
  assert.deepEqual(app.placesIn({ view: 'review', menu }, whole, 'g1').work, []);
  const offline = { ...whole, work: [], offline: [{ org: 'g1', name: '', badge: 2 }] };
  assert.deepEqual(app.placesIn({ view: 'tasker', menu }, offline, 'g1').offline, offline.offline);
});

test('an account with no role yet is a newcomer, not a client', () => {
  const { clientOnly } = phone(site);
  assert.deepEqual(
    [[], ['client'], ['client', 'review']].map(roles => clientOnly({ roles })),
    [false, true, false],
  );
});

test('names follow the language', () => {
  const app = phone(site, 'zh');
  assert.equal(app.placesIn({ view: 'tasker', menu: MENUS.tasker }, whole, 'g1').projects[0].name, 'labels中');
});

test('no switcher with fewer than two views or on a site from before them; a lost connection is no answer', async () => {
  const one = phone(() => ({ ok: true, view: '', views: [], menu: MENUS.tasker }));
  assert.deepEqual(await one.loadViews(), []);
  assert.equal(one.asked.length, 1);
  const failing = status =>
    phone(() => {
      throw new ApiError(status, 'x', 'x');
    });
  assert.deepEqual(await failing(404).loadViews(), []);
  await assert.rejects(failing(0).loadViews());
  await assert.rejects(
    phone(() => ({ ok: true, view: '', views: [], menu: [] })).loadViews(),
    'one the site could not make',
  );
});

test('a view that could not be read stays as it was, and only one never read before fails the whole', async () => {
  let down = '';
  const app = phone(view => {
    if (view === down) throw new ApiError(502, 'x', 'x');
    return site(view);
  });
  const before = await app.loadViews();
  down = 'leader';
  assert.deepEqual(await app.loadViews(before), before);
  await assert.rejects(app.loadViews());
});

test('each role has its own places: briefs for admins and leaders, a workbench for who works in the group', async () => {
  const app = phone(site);
  const { work, offline } = { work: whole.work, offline: [{ org: 'g3', name: 'Away', badge: 0 }] };
  const all = { ...whole, work, offline, briefs: false, pages: [], announcements: 1 };
  for (const view of ['', 'leader', 'tasker']) assert.equal(app.shownIn(view, all), all, view);
  for (const view of ['admin', 'review', 'client']) {
    const p = app.shownIn(view, all);
    assert.deepEqual([p.work, p.offline, p.briefs], [[], [], view === 'admin'], view);
    assert.deepEqual(
      p.more.map(x => [x.href, x.name, x.badge ?? 0]),
      [
        ['/g1/work', 'Harbour', 3],
        ['/g2/work', 'Coast', 4],
        ['/g3/offline', 'Away', 0],
      ],
    );
  }
  assert.deepEqual(
    [['superadmin', 'admin'], ['tasker_offline', 'tasker_online'], ['client'], ['review', 'admin'], []].map(roles =>
      app.onlyView({ roles }),
    ),
    ['admin', 'tasker', 'client', '', ''],
  );
});

test('behind Me waits what the other roles have, and what is listed there', () => {
  const app = phone(site);
  const p = {
    ...whole,
    pages: [{ href: '/reviewer', badge: 4 }],
    more: [{ href: '/x', badge: 1 }, { href: '/y' }],
    announcements: 2,
  };
  assert.equal(app.waitingInMe([{ waiting: 0 }, { waiting: 5 }], p, 3), 15);
  assert.equal(app.waitingInMe([], null, 0), 0);
  assert.equal(app.waitingInMe([], { ...p, pages: [], more: [], announcements: null }, 0), 0);
});

test('a tab of another view switches to it; the choice is kept per account', async () => {
  const app = phone(site);
  const views = (await app.loadViews()).map(m => ({ view: m.view, places: app.placesIn(m, whole, 'g1') }));
  assert.equal(app.viewFor(views, 'tasker', { tab: 'briefs' }), 'admin');
  assert.equal(app.viewFor(views, 'admin', { tab: 'briefs' }), undefined, 'an admin has them too');
  assert.equal(app.viewFor(views, 'admin', { tab: 'tasks', org: 'g2' }), 'leader');
  assert.equal(app.viewFor(views, 'leader', { tab: 'tasks', project: 'labels' }), 'admin');
  assert.equal(app.viewFor(views, 'leader', { tab: 'chats' }), undefined);
  assert.equal(app.viewFor(views, 'tasker', { tab: 'tasks', org: 'none' }), undefined);
  assert.equal(app.viewFor([], '', { tab: 'client' }), undefined);
  app.keepView('a', 'review');
  assert.equal(app.keptView('a'), 'review');
  assert.equal(app.keptView('b'), '');
  // a role that no longer exists
  app.kept.set('m3d.view.b', 'dispatch');
  assert.equal(app.keptView('b'), '');
});

const place = (org, badge = 0) => ({ org, name: org, badge });
const general = (id, flow, badge = 0) => ({ id, name: id, flow, does: true, badge });
const listed = over => ({ work: [], offline: [], projects: [], briefs: false, client: false, ...over });

test('while the menu loads, only a tasker sees the work of the own group', () => {
  const { taskPlaces } = phone(() => null);
  const tasker = { orgId: 'g1', roles: ['tasker_online'] };
  assert.deepEqual(taskPlaces(tasker, 'tasker', null), {
    work: [{ org: 'g1', name: 'Tasks', badge: 0 }],
    offline: [],
    projects: [],
  });
  assert.deepEqual(taskPlaces({ orgId: 'g1', roles: ['tasker_offline'] }, '', null), {
    work: [],
    offline: [{ org: 'g1', name: '', badge: 0 }],
    projects: [],
  });
  const none = { work: [], offline: [], projects: [] };
  assert.deepEqual(taskPlaces({ ...tasker, orgId: '' }, 'tasker', null), none, 'in no group');
  assert.deepEqual(taskPlaces(tasker, 'review', null), none, 'a view that does no shots');
  assert.deepEqual(taskPlaces(tasker, 'tasker', listed()), none, 'the menu, once it is there, decides');
});

test('the home screen has the tabs its view lists, with what waits in each', () => {
  const { homeTabs, taskPlaces } = phone(() => null);
  const tabs = p => homeTabs(p, taskPlaces({ orgId: '', roles: [] }, '', p), 2, 5);
  const [chats, me] = [
    { key: 'chats', badge: 2 },
    { key: 'me', badge: 5 },
  ];
  assert.deepEqual(tabs(null), [chats, me]);
  assert.deepEqual(tabs(listed({ projects: [general('film', 'shots', 9)] })), [chats, me], 'shots have a workbench');
  const all = listed({
    work: [place('g1', 3)],
    offline: [place('g2', 1)],
    projects: [general('film', 'shots', 9), general('labels', 'tasks', 4)],
    client: true,
    briefs: true,
  });
  assert.deepEqual(tabs(all), [chats, { key: 'tasks', badge: 8 }, { key: 'client' }, { key: 'briefs' }, me]);
});

test('what a notice asks for is found in its tab, its work group and its project', () => {
  const { hasAsked, homeTabs, taskPlaces } = phone(() => null);
  const p = listed({ work: [place('g1')], offline: [place('g2')], projects: [general('labels', 'tasks')] });
  const tasks = taskPlaces({ orgId: '', roles: [] }, '', p);
  const has = asked => hasAsked(homeTabs(p, tasks, 0, 0), tasks, asked);
  for (const asked of [{ tab: 'chats' }, { tab: 'tasks' }, { tab: 'tasks', org: 'g1' }, { tab: 'tasks', org: 'g2' }])
    assert.equal(has(asked), true, JSON.stringify(asked));
  assert.equal(has({ tab: 'tasks', project: 'labels' }), true);
  for (const asked of [
    undefined,
    {},
    { tab: 'briefs' },
    { tab: 'tasks', org: 'g3' },
    { tab: 'tasks', project: 'film' },
  ])
    assert.equal(has(asked), false, JSON.stringify(asked));
});
