const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

function online() {
  return service('online', { '@tanstack/react-query': require('@tanstack/react-query') });
}

test('only contacts and quick replies reuse completed reads, within one session and revision', async t => {
  const cache = online();
  t.after(cache.clearQueries);
  let calls = 0;
  const read = (path, session = 1, page = false) => cache.onlineRead(session, path, page, async () => ++calls);
  for (const path of ['/chat/api/people', '/chat/api/quick-replies']) {
    const first = await read(path);
    assert.equal(await read(path), first);
    assert.notEqual(await read(path, 2), first);
    assert.notEqual(await read(path, 1, true), first);
    cache.changed();
    assert.notEqual(await read(path), first);
  }
  for (const path of [
    '/chat/api/conversations',
    '/api/v1/auth/me',
    '/org/work',
    '/api/v1/views',
    '/chat/api/c/1/messages',
  ]) {
    const [a, b] = await Promise.all([read(path), read(path)]);
    assert.equal(a, b);
    assert.notEqual(await read(path), a);
  }
  const people = '/chat/api/people';
  const old = await read(people);
  cache.setConnected(false);
  assert.notEqual(await read(people), old);
  cache.setConnected(true);
  const fresh = await read(people);
  cache.clearQueries();
  assert.notEqual(await read(people), fresh);
});

test('uncached reads isolate sessions, pages and revisions even when older reads finish late', async t => {
  const cache = online();
  t.after(cache.clearQueries);
  const read = (fetcher, session = 1, page = false) => cache.onlineRead(session, '/org/work', page, fetcher);
  const old = Promise.withResolvers();
  let started = false;
  const first = read(() => {
    started = true;
    return old.promise;
  });
  assert.equal(started, true, 'start fetch in the same turn as other concurrent reads');
  assert.equal(await read(async () => 'other account', 2), 'other account');
  assert.equal(await read(async () => 'page', 1, true), 'page');
  cache.changed();
  const fresh = Promise.withResolvers();
  const second = read(() => fresh.promise);
  old.resolve('old');
  assert.equal(await first, 'old');
  const shared = read(async () => 'duplicate');
  cache.clearQueries();
  assert.equal(await read(async () => 'after reset'), 'after reset');
  fresh.resolve('fresh');
  assert.deepEqual(await Promise.all([second, shared]), ['fresh', 'fresh']);
});

test('a failed shared read can be retried immediately', async () => {
  const cache = online();
  let calls = 0;
  const read = () =>
    cache.onlineRead(1, '/chat/api/unread', false, async () => {
      if (++calls === 1) throw new Error('unavailable');
      return 5;
    });
  await Promise.all([assert.rejects(read(), /unavailable/), assert.rejects(read(), /unavailable/)]);
  assert.equal(calls, 1);
  assert.equal(await read(), 5);
});

test('a badge says 99+ above 99', () => {
  const { badgeText } = service('badges', { react: {}, 'react-native': {}, './live': {}, './api': {} });
  assert.deepEqual([1, 99, 100, 2500].map(badgeText), ['1', '99', '99+', '99+']);
});

test('typing causes zero badge/list reads, mixed events still refresh, and inactive badges stay idle', async () => {
  const timers = new Set(),
    listeners = new Set(),
    cleanups = [],
    calls = [],
    updates = [];
  const AppState = {
    currentState: 'active',
    addEventListener(_, fn) {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    },
  };
  const flush = async () => {
    for (const run of [...timers]) {
      timers.delete(run);
      await run();
    }
  };
  const clock = {
    setTimeout(fn) {
      timers.add(fn);
      return fn;
    },
    clearTimeout(fn) {
      timers.delete(fn);
    },
  };
  let socket,
    expired = 0;
  const live = service(
    'live',
    {
      'react-native': { AppState },
      './api': { accessToken: () => 'abc', accessValid: () => true },
      './config': { currentSite: () => 'https://example.test' },
      './online': { changed: () => expired++ },
    },
    {
      ...clock,
      WebSocket: class {
        constructor() {
          socket = this;
        }
        close() {}
        send() {}
      },
    },
  );
  const { useChatBadge } = service(
    'badges',
    {
      react: {
        useEffect: fn => {
          const cleanup = fn();
          if (cleanup) cleanups.push(cleanup);
        },
      },
      'react-native': { AppState },
      './live': live,
      './api': {
        api: async path => {
          calls.push(path);
          return { total: 4 };
        },
      },
    },
    clock,
  );
  const emit = (event, data) => socket.onmessage({ data: JSON.stringify({ event, data }) });
  live.start();
  socket.onopen();
  let listEvents = 0;
  const offList = live.on('chat', () => listEvents++);
  useChatBadge(false, () => assert.fail('visible list supplies the count'));
  await flush();
  assert.deepEqual(calls, []);
  for (let i = 0; i < 10; i++) {
    emit('chat', { id: 'room', typing: i % 2 === 0 });
    await flush();
  }
  assert.equal(listEvents, 0);
  assert.equal(expired, 0, 'typing changes nothing that was read');
  emit('chat', { id: 'room', typing: false, change: 'edit', seq: 5 });
  await flush();
  assert.equal(listEvents, 1);
  assert.deepEqual(calls, []);
  offList();
  useChatBadge(true, n => updates.push(n));
  for (let i = 0; i < 20; i++) emit('chat', { id: 'room' });
  await flush();
  assert.deepEqual(calls.splice(0), ['/chat/api/unread']);
  // a notice of the site is not a message
  emit('notice', { read: true });
  await flush();
  assert.deepEqual([calls, updates], [[], [4]]);
  emit('chat', { id: 'room' });
  for (const fn of listeners) fn('background');
  await flush();
  assert.equal(expired, 24, 'every other hint, and going offline, ends the sharing of reads begun before');
  assert.deepEqual(calls, []);
  for (const cleanup of cleanups) cleanup();
  live.stop();
});

test('ordered message merges preserve edits, old history and out-of-order local sends', () => {
  const { mergeMessages } = service('chat/sync', { zod: require('zod') });
  const old = [3, 5, 8].map(seq => ({ seq, text: 'old' }));
  assert.equal(mergeMessages(old, []), old);
  for (const seqs of [[1, 2], [9, 10], [3], [2, 3, 4, 5, 7, 8, 10], [6]]) {
    const updates = seqs.map(seq => ({ seq, text: 'new' }));
    const expected = new Map([...old, ...updates].map(m => [m.seq, m]));
    assert.deepEqual(
      mergeMessages(old, updates),
      [...expected.values()].sort((a, b) => a.seq - b.seq),
    );
  }
  assert.deepEqual(
    old.map(m => m.text),
    ['old', 'old', 'old'],
  );
});

test('a send or edit reply without a message leaves the conversation unchanged', () => {
  const { mergeMessages } = service('chat/sync', { zod: require('zod') });
  const old = [3, 5].map(seq => ({ seq, text: 'old' }));
  for (const bad of [[undefined], [null], [{ text: 'no seq' }], [{ seq: '4' }]])
    assert.equal(mergeMessages(old, bad), old);
  assert.deepEqual(
    mergeMessages(old, [undefined, { seq: 4, text: 'new' }]).map(m => m.seq),
    [3, 4, 5],
  );
});
