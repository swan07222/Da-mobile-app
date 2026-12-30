const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

const { otherPlace, placesOf, samePage } = service('places', { './api': {} });
const me = { id: 'ann', name: 'Ann', roles: ['Online tasker', 'Team leader'] };
const nav = [
  {
    key: 'mine',
    name: 'Me',
    items: [
      { key: 'notices', href: '/notices', name: 'Announcements', badge: 2 },
      { key: 'plan', href: '/plan', name: 'My plan' },
      { key: 'tutorials', href: '/tutorials', name: 'Tutorials' },
    ],
  },
  {
    key: 'g1',
    name: 'Group one',
    items: [
      { key: 'o-g1', href: '/g1/work', name: 'Workbench', badge: 3 },
      { key: 'pr:my-documents', href: '/documents?production=pr', name: 'White-model guide' },
      { key: 'pr:w-mine', href: '/work?production=pr&view=mine', name: 'My tasks' },
      { key: 'tutorials', href: '/tutorials', name: 'Tutorials' },
    ],
    projects: [{ id: 'pr', name: 'Labels', href: '/work?production=pr', badge: 4 }],
  },
];

test('the site says which places have a screen in the app; its other pages are listed, each once', () => {
  const places = {
    work: [{ org: 'g1', name: 'Harbour', badge: 3 }],
    projects: [{ id: 'pr', name: 'Labels', flow: 'tasks', does: true, badge: 4 }],
    pages: ['notices', 'earnings'],
  };
  const p = placesOf({ me, nav, places });
  assert.deepEqual(p.work, places.work);
  assert.deepEqual(p.projects, places.projects);
  assert.equal(p.announcements, 2);
  assert.equal(p.earnings, true);
  assert.equal(p.plan, false, 'what the site leaves out has no screen, whatever the menu shows');
  assert.equal(p.client, false);
  assert.deepEqual(p.more, [{ href: '/tutorials', name: 'Tutorials', group: 'Me' }]);
  assert.equal(p.me.roles, 'Online tasker · Team leader');
});

test('a site from before that is read by its menu', () => {
  const p = placesOf({ me: { ...me, roles: 'Tasker' }, nav });
  assert.deepEqual(p.work, [{ org: 'g1', name: 'Group one', badge: 3 }]);
  assert.deepEqual(p.projects, [{ id: 'pr', name: 'Labels', flow: 'tasks', does: true, badge: 4 }]);
  assert.equal(p.plan, true);
  assert.equal(p.me.roles, 'Tasker');
  // someone with nothing at all still has chats and a profile
  const none = placesOf({});
  assert.deepEqual([none.work, none.projects, none.more, none.me], [[], [], [], null]);
  assert.equal(none.announcements, null);
});

test('a page is the same one after its form was saved', () => {
  for (const at of ['/plan', '/plan?ok=1', '/plan?err=late&msg=x', '/plan?ok=1#top'])
    assert.ok(samePage(at, '/plan'), at);
  assert.ok(samePage('/dispatch?production=p&ok=1', '/dispatch?production=p'));
  for (const at of ['/earnings', '/plan/x', '/plan?page=2', '/plan?book=1']) assert.ok(!samePage(at, '/plan'), at);
});

test('offline work is a place of its own, once for each group, with what waits there', () => {
  const offline = (key, href, name, badge) => ({ key, href, name, badge });
  const group = {
    key: 'g1',
    name: 'Harbour',
    items: [
      offline('o-g1-offline', '/g1/offline', 'Offline work', 3),
      offline('pr:offline', '/g1/offline?production=pr', 'Harbour film', 2),
    ],
  };
  const p = placesOf({ me, nav: [group], places: { work: [], projects: [], pages: [] } });
  assert.deepEqual(p.offline, [{ org: 'g1', name: 'Harbour', badge: 3 }]);
  assert.deepEqual(p.more, [], 'not listed under Me as well');
  assert.deepEqual(placesOf({ me, nav }).offline, []);
});

test('offline work is found while a general project is the open one', () => {
  // only the open project is listed as items; the picker leads to the others
  const film = (id, badge) => ({ id, name: id, href: `/g1/offline?production=${id}`, badge });
  const group = {
    key: 'tp:labels',
    name: 'Labels',
    items: [{ key: 'labels:w-mine', href: '/work?production=labels', name: 'Tasks', badge: 1 }],
    projects: [{ id: 'labels', name: 'Labels', href: '/work?production=labels', badge: 1 }, film('a', 2), film('b', 3)],
  };
  const p = placesOf({ me, nav: [group], places: { work: [], projects: [], pages: [] } });
  assert.deepEqual(p.offline, [{ org: 'g1', name: '', badge: 5 }]);
});

test('an empty work group shows the way to where there is work, also to a project whose free tasks the site does not count', () => {
  const group = { key: 'g:g2', n: 0 };
  const away = { key: 'o:g2', n: 0 };
  const cars = { key: 'p:cars', n: 0, free: true };
  assert.equal(otherPlace([group, away, cars], group.key), cars);
  assert.equal(otherPlace([group, cars, { key: 'g:g1', n: 2 }], group.key).key, 'g:g1', 'counted work comes first');
  assert.equal(otherPlace([group, away], group.key), undefined);
  assert.equal(otherPlace([cars], cars.key), undefined);
});

test('the pages a role is there for stand apart, in one order; join requests are counted on Teams, not on them', () => {
  const page = (key, href, badge) => ({ key, href, name: key, ...(badge ? { badge } : {}) });
  const nav = [
    { key: 'admin', name: 'Admin', items: [page('teams', '/admin/teams', 2), page('d-team', '/dispatch/team')] },
    { key: 'pr:p', name: 'Film', items: [page('p:review', '/reviewer?production=p', 4)] },
    { key: 'me', name: 'Me', items: [page('team', '/team', 2), page('team-review', '/team/review', 1)] },
  ];
  const { pages, more } = placesOf({ me, nav });
  assert.deepEqual(
    pages.map(x => [x.href, x.badge ?? 0]),
    [
      ['/reviewer?production=p', 4],
      ['/team/review', 1],
      ['/dispatch/team', 0],
      ['/team', 0],
    ],
  );
  assert.deepEqual(more, [{ href: '/admin/teams', name: 'teams', group: 'Admin' }]);
});

test('a menu the site could not make is a failed answer, not a person without places', async () => {
  const { loadPlaces } = service('places', { './api': { page: async () => ({ shared: { nav: [], me } }) } });
  await assert.rejects(loadPlaces());
});

test('the Projects page is not listed again among the other pages', () => {
  const nav = [{ key: 'me', name: 'Me', items: [{ key: 'hall', href: '/hall', name: 'Projects' }] }];
  assert.deepEqual(placesOf({ me, nav }).more, []);
});
