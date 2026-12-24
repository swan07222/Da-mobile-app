const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./service.cjs');
const { memoryFile } = require('./helpers/files.cjs');

// One phone's disk, which outlives a restart of the app (a new service instance), with who is signed in
function phone() {
  const disk = new Map();
  const state = { user: 'ann', session: 1, full: false, discarded: [], sent: [], answer: async () => ({}) };
  const File = memoryFile(disk, () => {
    if (state.full) throw new Error('disk full');
  });
  const checkSession = id => {
    if (id !== state.session) throw new Error('signed-out');
  };
  const boot = () =>
    load('chat/outbox', {
      zod: require('zod'),
      'expo-file-system': { File },
      '../api': {
        sessionId: () => state.session,
        checkSession,
        async api(path, init) {
          const id = state.session;
          state.sent.push({ path, body: init.body, signal: init.signal });
          const result = await state.answer(init.body);
          checkSession(id);
          return result;
        },
      },
      '../files': {
        localFile: (folder, name) => new File([state.user, ...folder, name].join('/')),
        appendFile: (form, field, file) => form.append(field, file.uri),
        discardUpload: uri => {
          if (!uri?.startsWith('cache/')) return;
          state.discarded.push(uri);
          disk.delete(uri);
        },
      },
    });
  return { disk, state, boot };
}
const text = (cid, words) => ({ cid, at: '2026-01-01T10:00:00.000Z', text: words });
const offline = async () => {
  throw new Error('network');
};
const plain = x => JSON.parse(JSON.stringify(x));

test('a message that fails after its chat was left is there after a restart and is retried with the same cid', async () => {
  const { state, boot } = phone();
  state.answer = offline;
  const first = boot();
  await assert.rejects(first.outbox('c1').send(text('message-1', 'hello')), /network/);
  const app = boot();
  const [item] = app.outbox('c1').load().items;
  assert.equal(item.text, 'hello');
  assert.equal(item.failed, true);
  assert.equal(app.unsentChats().get('c1').failed, 'hello');
  assert.deepEqual(app.outbox('c2').load().items, []);
  assert.equal(state.sent.length, 1, 'nothing is sent again by itself');

  state.answer = async () => ({});
  await assert.rejects(app.outbox('c1').send(item), /Invalid reply/);
  assert.equal(app.outbox('c1').load().items.length, 1, 'a reply without the message is not a sent message');

  state.answer = async () => ({ message: { seq: 7 } });
  await app.outbox('c1').send(item);
  assert.deepEqual(
    state.sent.map(x => JSON.parse(x.body).cid),
    ['message-1', 'message-1', 'message-1'],
  );
  assert.deepEqual(boot().outbox('c1').load().items, []);
  assert.equal(app.unsentChats().size, 0);
});

test('a chat opened again during a send shows it as being sent and hears how it ended', async () => {
  const { state, boot } = phone();
  const app = boot();
  let finish;
  state.answer = () =>
    new Promise(resolve => {
      finish = resolve;
    });
  const running = app.outbox('c1').send(text('message-1', 'hello'));
  await new Promise(setImmediate);
  const again = app.outbox('c1');
  assert.equal(again.load().items[0].failed, false);
  assert.equal(app.unsentChats().get('c1').failed, undefined);
  await again.send(text('message-1', 'hello'));
  assert.equal(state.sent.length, 1, 'one send at a time for one message');
  const heard = [];
  app.watchOutbox(e => e.message && heard.push(e.message.seq));
  finish({ message: { seq: 9 } });
  await running;
  assert.deepEqual(heard, [9]);
  assert.deepEqual(again.load().items, []);
});

test('a captioned GIF keeps its bytes, reply and id when retried after a restart', async () => {
  const { disk, state, boot } = phone();
  const gif = require('../assets/gifs.json')[0];
  const upload = {
    uri: 'cache/hello.gif',
    name: 'hello.gif',
    type: 'image/gif',
    size: Buffer.from(gif.gif, 'base64').length,
  };
  disk.set(upload.uri, gif.gif);
  state.answer = offline;
  const reply = { seq: 9, from: 'sam', fromName: 'Sam', text: 'Hi', file: '' };
  await assert.rejects(
    boot()
      .outbox('c1')
      .send({ ...text('message-2', 'Hello 👋'), upload, reply }),
    /network/,
  );
  const box = boot().outbox('c1');
  const [item] = box.load().items;
  assert.equal(item.upload.type, 'image/gif');
  assert.equal(item.upload.name, 'hello.gif');
  state.answer = async form => {
    assert.equal(form.get('cid'), 'message-2');
    assert.equal(form.get('text'), 'Hello 👋');
    assert.equal(form.get('replyTo'), '9');
    assert.equal(disk.get(form.get('file')), gif.gif);
    return { message: { seq: 10 } };
  };
  await box.send(item);
  assert.deepEqual(box.load().items, []);
});

test('an unsent file keeps its own copy until it is sent or discarded', async () => {
  const { disk, state, boot } = phone();
  disk.set('cache/voice.m4a', 'sound');
  state.answer = offline;
  const upload = { uri: 'cache/voice.m4a', name: 'voice.m4a', type: 'audio/mp4', size: 0 };
  await assert.rejects(
    boot()
      .outbox('c1')
      .send({ ...text('message-1', ''), upload, voice: 900 }),
  );
  assert.equal(disk.has('cache/voice.m4a'), false);
  const box = boot().outbox('c1');
  const [item] = box.load().items;
  assert.equal(disk.get(item.upload.uri), 'sound');
  assert.equal(item.upload.name, 'voice.m4a');
  await assert.rejects(box.send(item));
  assert.equal(disk.get(item.upload.uri), 'sound', 'a retry does not lose the copy');
  assert.equal(state.sent[1].body.get('voice'), '900');
  box.discard(item);
  assert.equal(disk.has(item.upload.uri), false);
  assert.deepEqual(box.load().items, []);
});

test('a draft and what it answers survive a restart beside unsent messages, and an empty one leaves nothing', async () => {
  const { state, boot } = phone();
  const reply = { seq: 3, from: 'bo', fromName: 'Bo', text: 'when?', file: '' };
  state.answer = offline;
  const box = boot().outbox('c1');
  box.saveDraft('tomor', reply);
  await assert.rejects(box.send(text('message-1', 'hello')));
  const saved = boot().outbox('c1').load();
  assert.equal(saved.draft, 'tomor');
  assert.deepEqual(plain(saved.reply), reply);
  assert.equal(saved.items.length, 1);
  box.discard(saved.items[0]);
  box.saveDraft('');
  assert.equal(boot().unsentChats().size, 0);
});

test('after a sign-out the old chat writes nothing, and another account sees nothing', async () => {
  const { disk, state, boot } = phone();
  const app = boot();
  const box = app.outbox('c1');
  let finish;
  state.answer = () =>
    new Promise(resolve => {
      finish = resolve;
    });
  const running = box.send(text('message-1', 'private'));
  await new Promise(setImmediate);
  state.session = 2;
  state.user = 'bo';
  finish({ message: { seq: 1 } });
  await assert.rejects(running, /signed-out/);
  box.saveDraft('late draft');
  assert.deepEqual(box.load().items, []);
  assert.deepEqual(app.outbox('c1').load().items, []);
  assert.ok([...disk.keys()].every(k => k.startsWith('ann/')));
});

test('a full disk does not stop a message, and a damaged chat does not hide the others', async () => {
  const { disk, state, boot } = phone();
  state.full = true;
  state.answer = async () => ({ message: { seq: 1 } });
  await boot().outbox('c1').send(text('message-1', 'hello'));
  assert.equal(state.sent.length, 1);
  state.full = false;
  boot().outbox('c2').saveDraft('kept');
  const key = 'ann/unsent/messages.json';
  disk.set(key, JSON.stringify({ ...JSON.parse(disk.get(key)), c1: { draft: 5 } }));
  assert.deepEqual([...boot().unsentChats().keys()], ['c2']);
  disk.set(key, '{"c2":');
  assert.equal(boot().unsentChats().size, 0);
});

const settle = () => new Promise(setImmediate);
// As fetch does: the request ends with an error when its signal is aborted
const untilAborted = state => () =>
  new Promise((_, reject) => {
    state.sent.at(-1).signal.addEventListener('abort', () => reject(new Error('cancelled')));
  });

test('no longer in a group: its upload stops, and its draft, queue and files go; the other chats stay', async () => {
  const { disk, state, boot } = phone();
  const app = boot();
  const box = app.outbox('c1');
  const file = name => ({ uri: 'cache/' + name, name, type: 'image/png', size: 5 });
  disk.set('cache/old.png', 'old');
  disk.set('cache/new.png', 'new');
  state.answer = offline;
  await assert.rejects(box.send({ ...text('message-1', 'failed'), upload: file('old.png') }));
  app.outbox('c2').saveDraft('kept');
  box.saveDraft('half a thought');
  state.answer = untilAborted(state);
  const heard = [];
  app.watchOutbox(e => heard.push(plain(e)));
  const running = box.send({ ...text('message-2', ''), upload: file('new.png') });
  await settle();
  assert.equal(box.load().items.length, 2);

  app.forgetChat('c1');
  await running;
  assert.equal(state.sent.at(-1).signal.aborted, true);
  assert.deepEqual(heard.at(-1), { id: 'c1', cid: 'message-2' }, 'the open chat drops it, not shown as failed');
  // the closing screen saves its draft and may still send
  box.saveDraft('half a thought');
  await box.send(text('message-3', 'late'));
  assert.equal(state.sent.length, 2);
  assert.deepEqual([...app.unsentChats().keys()], ['c2']);
  assert.deepEqual([...disk.keys()], ['ann/unsent/messages.json'], 'no copy of a file is left');
});

test('a group left while a file is being copied sends nothing, and leaves no copy', async () => {
  const { disk, state, boot } = phone();
  const app = boot();
  disk.set('cache/a.png', 'a');
  const running = app
    .outbox('c1')
    .send({ ...text('message-1', ''), upload: { uri: 'cache/a.png', name: 'a.png', type: 'image/png', size: 1 } });
  app.forgetChat('c1');
  await running;
  assert.equal(state.sent.length, 0);
  assert.equal(disk.size, 0);
});

test('an unknown chat is ignored, and a person added back writes again', async () => {
  const { disk, state, boot } = phone();
  const app = boot();
  app.forgetChat('never-seen');
  app.forgetChat('__proto__');
  assert.equal(disk.size, 0);
  app.outbox('c1').saveDraft('before');
  app.forgetChat('c1');
  const box = app.outbox('c1');
  assert.deepEqual(plain(box.load()), { draft: '', items: [] });
  box.saveDraft('after');
  state.answer = async () => ({ message: { seq: 4 } });
  await box.send(text('message-1', 'hello again'));
  assert.equal(state.sent.length, 1);
  assert.equal(app.unsentChats().get('c1').draft, 'after');
});
