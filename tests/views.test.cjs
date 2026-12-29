const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

const kept = new Map();
const { viewsOf, placesIn, waitingIn, viewFor, keptView, keepView } = service('views', {
  'expo-sqlite/kv-store': {
    getItemSync: key => kept.get(key) ?? null,
    setItemSync: (key, value) => kept.set(key, value),
  },
});

const account = (...roles) => ({ id: 'a', roles, orgId: 'g1' });
const page = (href, badge) => ({ href, name: href, group: 'x', ...(badge ? { badge } : {}) });
const places = (over = {}) => ({
  work: [{ org: 'g1', name: 'G', badge: 3 }],
  offline: [],
  projects: [
    { id: 'p', name: 'P', flow: 'tasks', does: true, badge: 2 },
    { id: 'q', name: 'Q', flow: 'tasks', does: false, badge: 0 },
  ],
  briefs: false,
  announcements: 1,
  plan: true,
  earnings: true,
  client: false,
  more: [
    page('/reviewer', 5),
    page('/admin/accounts', 1),
    page('/team', 0),
    page('/team/review', 4),
    page('/tutorials'),
  ],
  ...over,
});
const hrefs = p => p.more.map(x => x.href);

test('views come from the roles, in order; team leader from the team pages of the menu', () => {
  assert.deepEqual(viewsOf(account('tasker_online', 'review', 'admin'), null), ['admin', 'review', 'tasker']);
  assert.deepEqual(viewsOf(account('tasker_online', 'tasker_offline'), null), ['tasker']);
  assert.deepEqual(viewsOf(account('tasker_online'), places()), ['leader', 'tasker']);
  // a team reviewer is no leader, nor is a client
  assert.deepEqual(viewsOf(account('tasker_online'), places({ more: [page('/team/review')] })), ['tasker']);
  assert.deepEqual(viewsOf(account('client'), places()), ['client']);
  // roles that no longer exist give no view
  assert.deepEqual(viewsOf(account('dispatch', 'repair', 'deliverer'), null), []);
});

test('each view lists its own places; with one view all are listed', () => {
  const a = account('review', 'tasker_online', 'client');
  const all = places({ client: true });
  const views = viewsOf(a, all);
  assert.equal(placesIn(all, a, '', ['tasker']), all);

  const tasker = placesIn(all, a, 'tasker', views);
  assert.equal(tasker.work.length, 1);
  assert.deepEqual(
    tasker.projects.map(x => x.id),
    ['p'],
  );
  assert.deepEqual([tasker.plan, tasker.client], [true, false]);
  assert.deepEqual(hrefs(tasker), ['/admin/accounts', '/tutorials'], 'a page no view of theirs owns stays');

  const review = placesIn(all, a, 'review', views);
  assert.deepEqual([review.work, review.plan, review.projects.length], [[], false, 2]);
  assert.ok(hrefs(review).includes('/reviewer') && !hrefs(review).includes('/team'));

  const leader = placesIn(all, a, 'leader', views);
  assert.deepEqual([leader.work.length, leader.projects, leader.earnings], [1, [], false]);
  assert.ok(hrefs(leader).includes('/team/review'));

  const client = placesIn(all, a, 'client', views);
  assert.deepEqual([client.client, client.work, client.projects, client.announcements], [true, [], [], 1]);
});

test('other views say what waits there', () => {
  const a = account('admin', 'tasker_online');
  const all = places();
  const views = viewsOf(a, all);
  assert.equal(waitingIn('tasker', all, a, views), 5);
  assert.equal(waitingIn('leader', all, a, views), 4);
  assert.equal(waitingIn('admin', all, a, views), 6);
});

test('a tab of another view switches to it; the choice is kept per account', () => {
  const a = account('review', 'client', 'tasker_online');
  const all = places({ client: true, more: [] });
  const views = viewsOf(a, all);
  assert.equal(viewFor(all, a, 'review', views, { tab: 'client' }), 'client');
  assert.equal(viewFor(all, a, 'client', views, { tab: 'tasks', org: 'g1' }), 'tasker');
  assert.equal(viewFor(all, a, 'client', views, { tab: 'chats' }), undefined);
  assert.equal(viewFor(all, a, 'tasker', views, { tab: 'tasks', org: 'none' }), undefined);
  keepView('a', 'review');
  assert.equal(keptView('a'), 'review');
  assert.equal(keptView('b'), '');
  kept.set('m3d.view.b', 'dispatch');
  assert.equal(keptView('b'), '');
});
