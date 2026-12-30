// Finding people and teams above the chats, and asking somebody into one's team from their chat
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { clock, hooks } = require('./helpers/hooks.cjs');

const { ApiError } = service('api/errors', {});
const { foundPeople } = service('chat/directory', { '../i18n': { w: key => key } });
const team = (key, name, lead) => ({ key, kind: 'team', name, lead });
const person = (id, name, ...groups) => ({ id, name, initials: '', photo: '', roles: '', group: '', groups });
const harbour = lead => team('t1', 'Harbour', lead);
const coast = lead => team('t2', 'Coast', lead);
const PEOPLE = [
  person('ann', 'Ann', harbour()),
  person('bob', 'Bob', harbour(true), coast()),
  person('cy', 'Cy Harbourfield', coast()),
  person('boss', 'Boss', { key: 'staff', kind: 'staff', name: '' }),
];
const found = (query, shown = [], byAccount = '', people = PEOPLE) =>
  foundPeople({ people, ownTeam: 't2' }, query, new Set(shown), byAccount).map(s => [
    s.title,
    s.data.map(x => x.p.id + (x.lead ? '*' : '')),
  ]);

test('people are found by name and by team, whatever their role or team, each once and leaders first', () => {
  assert.deepEqual(found(' ANN '), [['Harbour', ['ann']]], 'case and spaces do not count');
  assert.deepEqual(found('harbour'), [
    ['Harbour', ['bob*', 'ann']],
    ['Coast', ['cy']],
  ]);
  assert.deepEqual(found('bob'), [['Coast', ['bob']]], 'under the own team, not twice');
  assert.deepEqual(found('boss'), [['chat.dialogs.staff', ['boss']]], 'people without a team too');
  assert.deepEqual(found('nobody'), []);
  assert.deepEqual(found(' '), []);
});

test('whoever has a chat in the list above is not listed again; a member of a team found is, when it is not', () => {
  assert.deepEqual(found('ann', ['ann']), []);
  assert.deepEqual(found('harbour', ['bob']), [
    ['Harbour', ['ann']],
    ['Coast', ['cy']],
  ]);
});

test('an account name typed exactly finds its person, also one who is not in the list yet', () => {
  assert.deepEqual(found('ann@x.test', [], 'ann'), [['Harbour', ['ann']]]);
  assert.deepEqual(found('ann@x.test', ['ann'], 'ann'), []);
  const [{ title, data }] = foundPeople({ people: PEOPLE, ownTeam: '' }, 'new@x.test', new Set(), 'new');
  assert.deepEqual([title, data[0].p.id, data[0].p.name], ['chat.ChatList.people', 'new', 'new@x.test']);
});

test('no list is cut: everyone of a large team is found', () => {
  const many = Array.from({ length: 1500 }, (_, i) => person(`p${i}`, `Person ${i}`, harbour()));
  assert.equal(found('harbour', [], '', many)[0][1].length, 1500);
  assert.equal(found('person', [], '', many)[0][1].length, 1500);
});

test('somebody who joined after the list was read is found once it is read again; a read that fails says so', async () => {
  const ui = hooks();
  let site = PEOPLE.slice(0, 1);
  const { loadPeople, useLoad } = service('screens/chat/conversationData', {
    react: ui.react,
    'expo-secure-store': {},
    '../../../services/api': {
      api: async path => {
        assert.equal(path, '/chat/api/people');
        if (!site) throw new ApiError(0, 'network');
        return { people: site, ownTeam: '' };
      },
      errorText: () => 'No network',
      sessionId: () => 1,
    },
    '../../../services/cache': { keepAnswer: async () => {}, keptAnswer: async () => null },
    '../../../services/chat/directory': {},
    '../../../services/chat/fileLimit': {},
    '../../../services/chat/icons': {},
    '../../../services/chat/outbox': {},
    '../../../services/database': {},
    '../../../services/i18n': { t: {}, w: key => key },
    '../../components': {},
    '../../hooks/useFocusRefresh': { useFocusRefresh: refresh => ui.react.useEffect(() => void refresh(), [refresh]) },
  });
  const people = ui.mount(() => useLoad(loadPeople, undefined, 'people'));
  await new Promise(resolve => setImmediate(resolve));
  const now = () => foundPeople(people.now().data, 'cy', new Set()).flatMap(s => s.data.map(x => x.p.id));
  assert.deepEqual(now(), []);
  site = PEOPLE;
  // the field was pressed
  await people.now().refresh(false);
  assert.deepEqual(now(), ['cy']);
  site = null;
  await people.now().refresh(false);
  assert.deepEqual([now(), people.now().failed], [['cy'], 'No network']);
});

test('the people are asked for once a minute at most', async () => {
  const { clearQueries, onlineRead } = service('online', { '@tanstack/react-query': require('@tanstack/react-query') });
  let asked = 0;
  const read = () => onlineRead(1, '/chat/api/people', false, async () => ++asked);
  const real = Date.now;
  try {
    await read();
    await read();
    assert.equal(asked, 1);
    const later = real() + 61_000;
    Date.now = () => later;
    await read();
    assert.equal(asked, 2);
  } finally {
    Date.now = real;
    clearQueries();
  }
});

test('an account name is asked for once the typing stops, from three letters on', async () => {
  const time = clock();
  const ui = hooks();
  const asked = [];
  let typed = '';
  let limited = false;
  const { useAccountName } = service(
    'screens/chat/useAccountName',
    {
      react: ui.react,
      '../../../services/api': { ApiError },
      '../../../services/features': {
        ACCOUNT_LETTERS: 3,
        findAccount: async account => {
          asked.push(account);
          if (limited) throw new ApiError(429, 'too many tries');
          return account === 'ann@x.test' ? 'ann' : '';
        },
      },
      '../../../services/i18n': { w: key => key },
    },
    time.globals,
  );
  const name = ui.mount(() => useAccountName(typed));
  for (const next of ['a', 'an', 'ann', 'ann@x', ' ann@x.test ']) {
    typed = next;
    name.again();
    await time.pass(100);
  }
  assert.deepEqual([asked, name.now().busy], [[], true]);
  await time.pass(400);
  assert.deepEqual([asked, name.now()], [['ann@x.test'], { id: 'ann', error: '', busy: false }]);
  typed = 'an';
  name.again();
  assert.deepEqual(name.now(), { id: '', error: '', busy: false }, 'the one before is forgotten');
  limited = true;
  typed = 'bob';
  name.again();
  await time.pass(400);
  assert.deepEqual(name.now(), { id: '', error: 'chat.store.tooManySearches', busy: false });
});

/** The menu of a chat with somebody, for a person who manages these teams */
async function chatMenu({ peer, manages, answer }) {
  const ui = hooks();
  const sent = [];
  const said = [];
  const menus = [];
  const api = {
    ApiError,
    api: async () => ({ manages }),
    post: async (path, data) => {
      sent.push([path, data]);
      return answer();
    },
  };
  const { useInvite } = service('screens/chat/useInvite', {
    react: ui.react,
    '../../../services/chat/errors': { chatError: e => e.message },
    '../../../services/features': service('features/teams', { '../api': api }),
    '../../../services/i18n': { t: { cancel: 'Cancel' }, w: (key, { team }) => `${key} ${team}` },
    '../../components': { menu: (_title, _message, items) => menus.push(items), tell: text => said.push(text) },
    './conversationData': {
      loadPeople: async () => ({
        people: [...PEOPLE, person('buyer', 'Buyer', { key: 'c', kind: 'client', name: '' })],
      }),
    },
  });
  const open = ui.mount(() => useInvite(peer, 'Ann'));
  await new Promise(resolve => setImmediate(resolve));
  return {
    open: open.now(),
    sent,
    said,
    async items() {
      open.now()();
      return menus.at(-1);
    },
  };
}

test('in a chat of two whoever manages teams invites the other one, and hears what the site says', async () => {
  const manages = [
    { id: 't 1', name: 'Harbour' },
    { id: 't2', name: 'Coast' },
  ];
  let answer = () => ({ ok: true, message: 'Invited' });
  const chat = await chatMenu({ peer: 'ann', manages, answer: () => answer() });
  const items = await chat.items();
  assert.deepEqual(
    items.map(x => x.text),
    ['chat.team.inviteTo Harbour', 'chat.team.inviteTo Coast'],
  );
  await items[0].onPress();
  answer = () => {
    throw new ApiError(400, 'in-team', 'Ann is in another team');
  };
  await items[1].onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(chat.sent, [
    ['/api/v1/teams/t%201/invites', { accountId: 'ann' }],
    ['/api/v1/teams/t2/invites', { accountId: 'ann' }],
  ]);
  assert.deepEqual(chat.said, ['Invited', 'Ann is in another team']);
});

test('no invitation in a group or channel, to a client, or from who manages no team', async () => {
  const manages = [{ id: 't1', name: 'Harbour' }];
  for (const [peer, mine] of [
    ['', manages],
    ['buyer', manages],
    ['ann', []],
  ])
    assert.equal((await chatMenu({ peer, manages: mine })).open, null, peer);
});
