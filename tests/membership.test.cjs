const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./service.cjs');

function fixture(post = async () => ({})) {
  const calls = [];
  const heard = [];
  let event;
  const membership = load('chat/membership', {
    '../api': {
      post: (path, body) => {
        calls.push(path);
        return post(path, body);
      },
    },
    '../cache': { dropAnswer: name => calls.push('answer ' + name) },
    '../files': { forgetDownloads: folder => calls.push('files ' + folder.join('/')) },
    '../live': {
      on: (name, f) => {
        assert.equal(name, 'chat');
        event = f;
        return () => {
          event = undefined;
        };
      },
    },
    '../online': { changed: () => calls.push('reads') },
    './outbox': { forgetChat: id => calls.push('outbox ' + id) },
  });
  const stop = membership.watchMembership();
  membership.watchGone((id, own) => heard.push([id, own]));
  return { ...membership, calls, heard, stop, event: d => event?.(d) };
}

test('the event that says a person is out of a group clears it and tells the screens', () => {
  const x = fixture();
  x.event({ id: 'g1', gone: true });
  assert.deepEqual(x.calls, ['reads', 'outbox g1', 'files chat/g1', 'answer chat-g1']);
  assert.deepEqual(x.heard, [['g1', false]]);
});

test('other chat events, and ones without a usable id, clear nothing', () => {
  const x = fixture();
  for (const d of [
    {},
    { id: 'g1' },
    { gone: true },
    { id: '', gone: true },
    { id: 7, gone: true },
    { id: 'g1', gone: 1 },
  ])
    x.event(d);
  assert.deepEqual([x.calls, x.heard], [[], []]);
});

test("leaving here is the person's own act whether the event or the answer comes first", async () => {
  let answer;
  const x = fixture(() => new Promise(resolve => (answer = resolve)));
  const left = x.leaveGroup('g1');
  x.event({ id: 'g1', gone: true });
  x.event({ id: 'g2', gone: true });
  answer({});
  await left;
  assert.deepEqual(x.heard, [
    ['g1', true],
    ['g2', false],
    ['g1', true],
  ]);
  // added back, then taken out by the owner: this one is news
  x.event({ id: 'g1', gone: true });
  assert.deepEqual(x.heard.at(-1), ['g1', false]);
});

test('a refused leave keeps the group', async () => {
  const x = fixture(async () => {
    throw new Error('network');
  });
  await assert.rejects(x.leaveGroup('g1'), /network/);
  assert.deepEqual(x.calls, ['/chat/api/c/g1/leave']);
  assert.deepEqual(x.heard, []);
});

test('a group taken off the list takes its unread messages with it, an unknown one changes nothing', () => {
  const { withoutChat } = load('chat/directory', { '../i18n': {} });
  const list = {
    conversations: [
      { id: 'g1', unread: 3 },
      { id: 'g2', unread: 1 },
    ],
    total: 4,
  };
  assert.deepEqual(withoutChat(list, 'g1'), { conversations: [{ id: 'g2', unread: 1 }], total: 1 });
  assert.equal(withoutChat(list, 'g9'), list);
});
