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
  assert.equal(state.sent.length, 1, 'opening the chat sends nothing');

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

test('a retry tapped after the message went by itself does not bring it back as not sent', async () => {
  const { state, boot } = phone();
  state.answer = offline;
  const app = boot();
  const box = app.outbox('c1');
  await assert.rejects(box.send(text('message-1', 'hello')), /network/);
  const [shown] = box.load().items;
  state.answer = async () => ({ message: { seq: 7 } });
  await box.send(shown);
  const events = [];
  app.watchOutbox(e => events.push(e));
  state.answer = offline;
  await box.send(shown);
  assert.equal(state.sent.length, 2);
  assert.deepEqual(events, []);
  assert.deepEqual(box.load().items, []);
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

test('the shot a message is about waits with the draft and goes with the message, also after a restart', async () => {
  const { state, boot } = phone();
  const box = boot().outbox('c1');
  box.saveDraft('', undefined, 's 1');
  assert.equal(boot().outbox('c1').load().shot, 's 1', 'a shot alone is worth keeping');
  state.answer = offline;
  await assert.rejects(box.send({ ...text('message-3', 'Which lamp?'), shots: ['s 1'] }), /network/);
  const again = boot().outbox('c1');
  const [item] = again.load().items;
  assert.deepEqual(item.shots, ['s 1']);
  state.answer = async () => ({ message: { seq: 11 } });
  await again.send(item);
  assert.deepEqual(JSON.parse(state.sent.at(-1).body), { text: 'Which lamp?', cid: 'message-3', shots: ['s 1'] });
  // with a file, the shots go in the form
  const upload = { uri: 'cache/a.png', name: 'a.png', type: 'image/png', size: 3 };
  await again.send({ ...text('message-4', ''), upload, shots: ['s 1', 's2'] });
  assert.equal(state.sent.at(-1).body.get('shots'), 's 1,s2');
});

test('a captioned GIF keeps its bytes, reply and id when retried after a restart', async () => {
  const { disk, state, boot } = phone();
  const bytes = 'GIF89a…';
  const upload = { uri: 'cache/hello.gif', name: 'hello.gif', type: 'image/gif', size: bytes.length };
  disk.set(upload.uri, bytes);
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
    assert.equal(disk.get(form.get('file')), bytes);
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

const refused = (status, code) => async () => {
  throw Object.assign(new Error('refused'), { status, code });
};
const NOW = Date.parse('2026-01-01T12:00:00.000Z');

test('what the connection lost is offered for another try, what the site refused or is old is not', async () => {
  const { state, boot } = phone();
  const app = boot();
  const box = app.outbox('c1');
  state.answer = offline;
  await assert.rejects(box.send(text('message-1', 'lost')));
  await assert.rejects(box.send({ ...text('message-2', 'old'), at: '2025-12-01T10:00:00.000Z' }));
  state.answer = refused(413);
  await assert.rejects(box.send(text('message-3', 'too big')));
  state.answer = refused(503);
  await assert.rejects(app.outbox('c2').send(text('message-4', 'site down')));
  const names = service => service.lostMessages(NOW - 24 * 3600e3).map(x => [x.id, x.items.map(i => i.text)]);
  assert.deepEqual(names(app), [
    ['c1', ['lost']],
    ['c2', ['site down']],
  ]);
  assert.deepEqual(names(boot()), names(app), 'also after a restart');
  assert.equal(boot().unsentCount().messages, 4);
  // a tap on the refused one is a new try, and counts again as lost when the connection fails
  state.answer = offline;
  await assert.rejects(box.send(box.load().items.find(x => x.cid === 'message-3')));
  assert.deepEqual(names(app)[0][1].sort(), ['lost', 'too big']);
});

test('several photos are kept at once and sent one after the other; one on its way cannot be taken back', async () => {
  const { state, boot } = phone();
  const box = boot().outbox('c1');
  const finish = [];
  state.answer = () => new Promise(resolve => finish.push(resolve));
  const first = box.send(text('message-1', 'one'));
  const second = box.send(text('message-2', 'two'), first);
  await settle();
  assert.equal(box.load().items.length, 2);
  assert.equal(state.sent.length, 1);
  assert.equal(box.discard(text('message-1', 'one')), false);
  finish[0]({ message: { seq: 1 } });
  await first;
  await settle();
  assert.equal(state.sent.length, 2);
  finish[1]({ message: { seq: 2 } });
  await second;
  assert.deepEqual(box.load().items, []);
});

// resend.ts over a real outbox, with a connection the test turns on and off
function resender({ state, boot }) {
  const app = boot();
  const on = { connection: new Set(), open: new Set() };
  const timers = new Map();
  let up = true;
  const add = (set, f) => {
    set.add(f);
    return () => set.delete(f);
  };
  const { watchResend } = load(
    'chat/resend',
    {
      '../api': {
        sessionId: () => state.session,
        checkSession: id => {
          if (id !== state.session) throw new Error('signed-out');
        },
      },
      '../live': { on: (_, f) => add(on.open, f) },
      '../online': { connected: () => up, observeConnection: f => add(on.connection, f) },
      './outbox': app,
    },
    {
      setTimeout: (f, ms) => {
        const id = {};
        timers.set(id, { f, ms });
        return id;
      },
      clearTimeout: id => timers.delete(id),
    },
  );
  const recent = (cid, words) => ({ cid, at: new Date().toISOString(), text: words });
  const connect = value => {
    up = value;
    for (const f of on.connection) f(value);
  };
  return { app, on, timers, watchResend, recent, connect };
}
const quiet = async () => {
  for (let i = 0; i < 10; i++) await settle();
};

test('a message the connection lost is sent again when it is back, once and with its cid', async () => {
  const p = phone();
  const { app, on, timers, watchResend, recent, connect } = resender(p);
  const stop = watchResend();
  connect(false);
  p.state.answer = offline;
  await assert.rejects(app.outbox('c1').send(recent('message-1', 'hello')));
  await quiet();
  assert.equal(p.state.sent.length, 1);
  assert.equal(timers.size, 0, 'without a connection it waits for that');
  p.state.answer = async () => ({ message: { seq: 5 } });
  connect(true);
  for (const f of on.open) f();
  await quiet();
  assert.deepEqual(
    p.state.sent.map(x => JSON.parse(x.body).cid),
    ['message-1', 'message-1'],
  );
  assert.equal(app.unsentCount().messages, 0);
  stop();
  assert.equal(on.open.size + on.connection.size, 0);
});

test('while the site itself fails the pauses grow, and a refusal ends them', async () => {
  const p = phone();
  const { app, timers, watchResend, recent } = resender(p);
  const stop = watchResend();
  p.state.answer = refused(503);
  // two at once wait for the same pause
  await assert.rejects(app.outbox('c2').send(recent('message-2', 'also')));
  await assert.rejects(app.outbox('c1').send(recent('message-1', 'hello')));
  await quiet();
  const next = async () => {
    const [[id, { f, ms }]] = timers;
    timers.delete(id);
    f();
    await quiet();
    return ms;
  };
  assert.deepEqual([await next(), await next(), await next()], [15000, 30000, 60000]);
  p.state.answer = refused(403);
  await next();
  assert.equal(timers.size, 0);
  assert.equal(app.unsentCount().messages, 2, 'they stay for a tap');
  stop();
});

test('too many messages in a minute go by themselves after a pause, in order; a used-up day of files waits for a tap', async () => {
  const p = phone();
  const { app, timers, watchResend, recent } = resender(p);
  const stop = watchResend();
  p.state.answer = refused(429, 'daily file quota');
  await assert.rejects(app.outbox('c1').send(recent('message-0', 'a file')));
  assert.equal(timers.size, 0);
  p.state.answer = refused(429, 'too many messages');
  await assert.rejects(app.outbox('c1').send(recent('message-1', 'one')));
  await assert.rejects(app.outbox('c1').send(recent('message-2', 'two')));
  const next = async () => {
    const [[id, { f }]] = timers;
    timers.delete(id);
    p.state.sent.length = 0;
    f();
    await quiet();
    return p.state.sent.map(x => JSON.parse(x.body).text);
  };
  assert.deepEqual(await next(), ['one'], 'still too many: the rest is not tried');
  p.state.answer = async () => ({ message: { seq: 5 } });
  assert.deepEqual(await next(), ['one', 'two']);
  assert.equal(timers.size, 0);
  assert.deepEqual(
    app
      .outbox('c1')
      .load()
      .items.map(x => x.text),
    ['a file'],
  );
  stop();
});

test('nothing is sent again for a person who signed out meanwhile', async () => {
  const p = phone();
  const { app, watchResend, recent, connect } = resender(p);
  watchResend();
  connect(false);
  p.state.answer = offline;
  await assert.rejects(app.outbox('c1').send(recent('message-1', 'hello')));
  p.state.session = 2;
  connect(true);
  await quiet();
  assert.equal(p.state.sent.length, 1);
});

test('a draft and an unsent message stop quoting a message that was deleted', async () => {
  const { state, boot } = phone();
  state.answer = offline;
  const app = boot();
  const quote = seq => ({ seq, from: 'bo', fromName: 'Bo', text: `secret ${seq}`, file: '' });
  const box = app.outbox('c1');
  box.saveDraft('half a thought', quote(1));
  await assert.rejects(box.send({ ...text('message-1', 'hello'), reply: quote(1) }));
  await assert.rejects(box.send({ ...text('message-2', 'again'), reply: quote(2) }));
  app.forgetQuotes('c1', new Set([1]));
  app.forgetQuotes('constructor', new Set([1]));
  const saved = boot().outbox('c1').load();
  assert.equal(saved.draft, 'half a thought');
  assert.equal(saved.reply, undefined);
  assert.deepEqual(
    saved.items.map(x => [x.text, x.reply?.seq]),
    [
      ['hello', undefined],
      ['again', 2],
    ],
  );
});

test('a file says its name in plain text beside it, on the first try and when sent again', async () => {
  for (const name of ['说明 文件.txt', '100% 文件.txt', '50%20off.pdf']) {
    const { disk, state, boot } = phone();
    disk.set('cache/a', 'bytes');
    state.answer = offline;
    const upload = { uri: 'cache/a', name, type: 'text/plain', size: 5 };
    await assert.rejects(
      boot()
        .outbox('c1')
        .send({ ...text('message-3', ''), upload }),
      /network/,
    );
    const box = boot().outbox('c1');
    state.answer = async () => ({ message: { seq: 11 } });
    await box.send(box.load().items[0]);
    assert.deepEqual(
      state.sent.map(x => x.body.get('fileName')),
      [name, name],
    );
  }
});
