// A message deleted for everyone: what the phone keeps of it goes, whichever way it heard of it
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

const w = key => key;
const at = '2026-01-01T10:00:00.000Z';
const said = (seq, text, more) => ({ seq, from: 'bo', at, text, file: null, ...more });
const settle = () => new Promise(resolve => setImmediate(resolve));

function phone(post = async () => ({})) {
  const kept = new Map([
    [
      'chat-c1',
      {
        title: 'Bo',
        msgs: [
          said(1, 'secret'),
          said(2, 'answer', { reply: { seq: 1, from: 'bo', fromName: 'Bo', text: 'secret', file: '' } }),
        ],
      },
    ],
    ['chats', { total: 1, conversations: [{ id: 'c1', last: { seq: 1, from: 'bo', text: 'secret', file: '' } }] }],
  ]);
  const calls = [];
  let event;
  const app = service('chat/deleted', {
    '../api': {
      post: async path => {
        calls.push(path);
        return post();
      },
    },
    '../cache': {
      keptAnswer: async name => kept.get(name) ?? null,
      keepAnswer: async (name, value) => {
        calls.push('keep ' + name);
        kept.set(name, value);
      },
    },
    '../files': { forgetDownloads: (folder, only) => calls.push(`files ${folder.join('/')}: ${only}`) },
    '../jobs': { stopJob: id => calls.push('stop ' + id), forgetJob: id => calls.push('forget ' + id) },
    '../live': {
      on: (name, f) => {
        assert.equal(name, 'chat');
        event = f;
        return () => {
          event = undefined;
        };
      },
    },
    './directory': service('chat/directory', { '../i18n': { w } }),
    './messages': service('chat/messages', { '../format': {}, '../i18n': { w } }),
    './outbox': { forgetQuotes: (id, seqs) => calls.push(`quotes ${id}: ${[...seqs]}`) },
  });
  let told = 0;
  app.watchDeleted(() => told++);
  const stop = app.watchDeletions();
  return { ...app, kept, calls, stop, told: () => told, event: d => event?.(d) };
}

test('the live event takes a message out of the kept chat, the kept list, the files and what waits to be sent', async () => {
  const x = phone();
  x.event({ id: 'c1', seq: 1, change: 'delete' });
  await settle();
  assert.deepEqual(x.calls, [
    'stop chat:c1:1',
    'forget chat:c1:1',
    'files chat/c1: 1',
    'quotes c1: 1',
    'keep chat-c1',
    'keep chats',
  ]);
  assert.doesNotMatch(JSON.stringify([...x.kept]), /secret/);
  assert.deepEqual(
    x.kept.get('chat-c1').msgs.map(m => m.seq),
    [2],
  );
  assert.equal(x.kept.get('chat-c1').title, 'Bo');
  assert.deepEqual([...x.deletedIn('c1')], [1]);
  assert.equal(x.told(), 1);
});

test('other events change nothing, and neither does one without a usable chat or number', async () => {
  const x = phone();
  for (const d of [
    {},
    { id: 'c1' },
    { id: 'c1', seq: 1, change: 'recall' },
    { id: 'c1', change: 'delete' },
    { id: 7, seq: 1, change: 'delete' },
    { id: 'c1', seq: 'x', change: 'delete' },
  ])
    x.event(d);
  x.forgetMessages('c1', undefined);
  await settle();
  assert.deepEqual([x.calls, x.told()], [[], 0]);
});

test('numbers that come again with every list are dealt with once, and a chat keeps its set until there is news', async () => {
  const x = phone();
  x.forgetMessages('c1', [1]);
  await settle();
  const [set, n] = [x.deletedIn('c1'), x.calls.length];
  x.forgetMessages('c1', [1]);
  x.forgetMessages('c2', []);
  x.forgetMessages('c2', [4]);
  await settle();
  assert.equal(x.deletedIn('c1'), set);
  assert.equal(x.calls.slice(n).filter(c => c.includes('c1')).length, 0);
  assert.deepEqual([...x.deletedMessages().keys()], ['c1', 'c2']);
  assert.equal(x.told(), 2);
});

test('deleting here needs no live event, and a refusal leaves everything as it was', async () => {
  const x = phone();
  await x.deleteMessage('c1', 1);
  await settle();
  assert.equal(x.calls[0], '/chat/api/c/c1/messages/1/delete');
  assert.doesNotMatch(JSON.stringify([...x.kept]), /secret/);
  x.event({ id: 'c1', seq: 1, change: 'delete' });
  assert.equal(x.told(), 1, 'the event that follows says nothing new');

  const y = phone(async () => {
    throw new Error('refused');
  });
  await assert.rejects(y.deleteMessage('c1', 1), /refused/);
  await settle();
  assert.match(JSON.stringify([...y.kept]), /secret/);
  assert.equal(y.told(), 0);
});
