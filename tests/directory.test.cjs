const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { conversationSections, suggestions } = service('chat/directory', { '../i18n': { w: key => key } });

const staff = { key: 'staff', kind: 'staff' };
const team = { key: 'studio', kind: 'team', lead: true };
const client = { key: 'buyer', kind: 'client' };
const people = [
  { id: 'a', groups: [staff] },
  { id: 'b', groups: [staff, team, client] },
  { id: 'c', groups: [client] },
  { id: 'd', groups: [team] },
  { id: 'e', groups: [staff] },
];
const directory = { people, ownTeam: 'studio' };
const byId = new Map(people.map(p => [p.id, p]));
const listed = people.map(p => ({ id: p.id, title: 'Chat ' + p.id, members: [{ id: 'me' }, p] }));
listed.push({ id: 'group', type: 'group', title: 'Group', members: people });

test('chat sections follow pin order, team priority, group and directory fallback rules', () => {
  const run = (data, query = '') =>
    conversationSections(listed, data, byId, 'me', ['e', 'a', 'e'], query).map(section => [
      section.key,
      section.data.map(item => item.id),
    ]);
  assert.deepEqual(run(directory), [
    ['pinned', ['e', 'a']],
    ['team', ['b', 'd']],
    ['groups', ['group']],
    ['clients', ['c']],
  ]);
  assert.deepEqual(run(null), [
    ['pinned', ['e', 'a']],
    ['groups', ['group']],
    ['direct', ['b', 'c', 'd']],
  ]);
  assert.deepEqual(run(directory, 'chat b'), [['team', ['b']]]);
  assert.deepEqual(run(directory, 'missing'), []);
});

test('suggestions take unique leads before staff, preserving directory order', () => {
  assert.deepEqual(
    suggestions(directory).map(p => p.id),
    ['b', 'd', 'a'],
  );
  assert.deepEqual(suggestions({ people: [people[2]], ownTeam: 'other' }), []);
});

test('a message can go to the other chats and to people one has no chat with yet', () => {
  const { forwardTargets, personKey } = service('chat/directory', { '../i18n': { w: key => key } });
  const cv = (id, type, title, ...members) => ({ id, type, title, members: members.map(x => ({ id: x })) });
  const list = [
    cv('c1', 'direct', 'Bob', 'me', 'bob'),
    cv('c2', 'group', 'Team', 'me', 'cat'),
    cv('c3', 'direct', 'Dan', 'me', 'dan'),
  ];
  const people = ['me', 'bob', 'cat', 'dan'].map(id => ({ id, name: id, initials: '', photo: '' }));
  const ids = x => x.map(y => y.id);
  const all = forwardTargets(list, people, { from: 'c1', me: 'me', words: '' });
  assert.deepEqual(ids(all.chats), ['c2', 'c3']);
  assert.deepEqual(ids(all.others), [personKey('cat')], 'not oneself, not the chat it comes from');
  const found = forwardTargets(list, people, { from: 'c1', me: 'me', words: 'ca' });
  assert.deepEqual([ids(found.chats), ids(found.others)], [[], [personKey('cat')]]);
});

test('nothing is forwarded into the read-only Projects channel', () => {
  const { forwardTargets } = service('chat/directory', { '../i18n': { w: key => key } });
  const list = [{ id: 'b', type: 'board', title: 'Project posts', members: [] }];
  assert.deepEqual(forwardTargets(list, [], { from: 'c', me: 'me', words: '' }).chats, []);
});
