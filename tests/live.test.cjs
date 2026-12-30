const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { site } = require('./helpers/api.cjs');

test('background suspends sockets and stale close callbacks cannot disconnect the new socket', () => {
  const listeners = new Set();
  const change = state =>
    listeners.forEach(fn => {
      fn(state);
    });
  const sockets = [],
    timers = new Set();
  const live = service(
    'live',
    {
      './online': { changed() {} },
      'react-native': {
        AppState: {
          currentState: 'active',
          addEventListener: (_, cb) => {
            listeners.add(cb);
            return { remove: () => listeners.delete(cb) };
          },
        },
      },
      './config': site,
      './api': { accessToken: () => 'abc', accessValid: () => true, refresh: async () => true },
    },
    {
      WebSocket: class {
        constructor() {
          sockets.push(this);
        }
        close() {}
        send() {}
      },
      setTimeout: cb => {
        timers.add(cb);
        return cb;
      },
      clearTimeout: cb => timers.delete(cb),
    },
  );
  live.start();
  sockets[0].onopen();
  let syncs = 0;
  const stopResync = live.onResync(() => syncs++);
  change('background');
  sockets[0].onclose();
  assert.equal(timers.size, 0);
  assert.equal(live.isOnline(), false);
  change('active');
  assert.equal(timers.size, 1);
  sockets[1].onopen();
  assert.equal(syncs, 1);
  assert.equal(timers.size, 0);
  // the badges follow what changes about shots and what is done here, not every piece of somebody's upload
  const heard = [];
  live.onShots(() => heard.push('shots'));
  live.on('step', () => heard.push('step'));
  const hint = data => sockets[1].onmessage({ data: JSON.stringify({ event: 'work', data }) });
  hint({ org: 'g1', shots: ['T1'], uploads: true });
  assert.deepEqual(heard, []);
  hint({ org: 'g1', shots: ['T1'] });
  live.stepped();
  assert.deepEqual(heard, ['shots', 'step']);
  sockets[0].onclose();
  assert.equal(live.isOnline(), true);
  sockets[1].onclose();
  assert.equal(timers.size, 1);
  change('background');
  assert.equal(timers.size, 0);
  change('active');
  for (const fn of timers) fn();
  assert.equal(syncs, 2);
  stopResync();
  live.stop();
  assert.equal(timers.size, 0);
});

test('a dropped connection keeps its token; a refused one renews it once, and a token that ran out is renewed first', async () => {
  const sockets = [];
  const timers = [];
  let renewals = 0;
  let valid = true;
  const live = service(
    'live',
    {
      './online': { changed() {} },
      'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
      './config': site,
      './api': {
        accessToken: () => 'abc',
        accessValid: () => valid,
        refresh: async () => {
          renewals++;
          valid = true;
          return true;
        },
      },
    },
    {
      WebSocket: class {
        constructor() {
          sockets.push(this);
        }
        close() {}
        send() {}
      },
      setTimeout: cb => timers.push(cb),
      clearTimeout() {},
    },
  );
  const again = async () => {
    timers.pop()();
    await new Promise(setImmediate);
  };
  live.start();
  sockets[0].onopen();
  sockets[0].onclose();
  await again();
  assert.equal(renewals, 0, 'it had worked: nothing to renew');
  sockets[1].onclose();
  await again();
  assert.equal(renewals, 1, 'refused before it opened');
  sockets[2].onclose();
  await again();
  assert.equal(renewals, 1, 'not with every try while the site is away');
  sockets[3].onopen();
  valid = false;
  sockets[3].onclose();
  await again();
  assert.equal(renewals, 2);
  assert.equal(sockets.length, 5);
});

test('a connection that died without a word is replaced; one to a site that never answers is left alone', () => {
  const sockets = [];
  const beats = new Set();
  const timers = [];
  const live = service(
    'live',
    {
      './online': { changed() {} },
      'react-native': { AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } },
      './config': site,
      './api': { accessToken: () => 'abc', accessValid: () => true, refresh: async () => true },
    },
    {
      WebSocket: class {
        asked = [];
        closed = false;
        constructor() {
          sockets.push(this);
        }
        send(text) {
          this.asked.push(JSON.parse(text));
        }
        close() {
          this.closed = true;
        }
      },
      setTimeout: cb => timers.push(cb),
      clearTimeout() {},
      setInterval: cb => {
        beats.add(cb);
        return cb;
      },
      clearInterval: cb => beats.delete(cb),
    },
  );
  const tick = () => {
    for (const cb of [...beats]) cb();
  };
  const says = (sock, event) => sock.onmessage({ data: JSON.stringify({ event, data: { ref: 1 } }) });
  let syncs = 0;
  live.on('open', () => syncs++);
  live.start();
  const [silent] = sockets;
  silent.onopen();
  assert.deepEqual(silent.asked, [{ type: 'ping', ref: 1 }]);
  tick();
  tick();
  assert.deepEqual([live.isOnline(), silent.closed, silent.asked.length], [true, false, 3], 'it never answered at all');

  says(silent, 'reply');
  tick();
  assert.equal(live.isOnline(), true);
  // anything that arrives is a sign of life
  says(silent, 'work');
  tick();
  assert.deepEqual([live.isOnline(), silent.asked.length], [true, 5]);
  tick();
  assert.deepEqual([live.isOnline(), silent.closed, beats.size, timers.length], [false, true, 0, 1]);
  silent.onclose();
  assert.equal(timers.length, 1, 'its late end starts nothing more');

  timers.pop()();
  sockets[1].onopen();
  assert.deepEqual(
    [live.isOnline(), sockets.length, syncs, beats.size],
    [true, 2, 2, 1],
    'screens catch up on opening',
  );
  live.stop();
  assert.equal(beats.size, 0);
});

test('catch-up walks all 800 messages and refuses a repeated cursor', async () => {
  const { catchUp } = service('chat/sync', { zod: require('zod') });
  const calls = [],
    seen = [];
  const page = (start, length) => ({
    conversation: { seq: 810, boundedReads: true },
    hasMore: false,
    messages: Array.from({ length }, (_, i) => ({ seq: start + i, text: '', from: 'a', at: 'now' })),
  });
  await catchUp(
    10,
    async q => {
      calls.push(q);
      return calls.length === 1 ? page(11, 500) : page(511, 300);
    },
    data => seen.push(...data.messages.map(m => m.seq)),
  );
  assert.deepEqual(calls, ['?after=10', '?after=510']);
  assert.deepEqual(
    seen,
    Array.from({ length: 800 }, (_, i) => 11 + i),
  );
  await assert.rejects(
    catchUp(
      10,
      async () => page(10, 1),
      () => {},
    ),
    /Invalid message order/,
  );
});

test('a found message is loaded with everything up to the oldest one shown, however far back it is', async () => {
  const { pageAround } = service('chat/sync', { zod: require('zod') });
  const calls = [];
  // As the site answers: the 60 before a message, or up to 500 after one. Messages 1 to 1500 exist.
  const fetchPage = async q => {
    calls.push(q);
    const [, way, n] = /^\?(before|after)=(\d+)$/.exec(q);
    const [from, to] =
      way === 'before' ? [Math.max(1, n - 60), Math.min(1500, n - 1)] : [+n + 1, Math.min(1500, +n + 500)];
    return {
      conversation: { seq: 1500 },
      hasMore: way === 'before' && from > 1,
      messages: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => ({
        seq: from + i,
        text: '',
        from: 'a',
        at: 'now',
      })),
    };
  };
  const seqs = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const far = await pageAround(700, 1441, fetchPage);
  assert.deepEqual(calls.splice(0), ['?before=730', '?after=729', '?after=1229']);
  assert.deepEqual(
    far.messages.map(m => m.seq),
    seqs(670, 1440),
  );
  assert.equal(far.hasMore, true);
  const near = await pageAround(1430, 1441, fetchPage);
  assert.deepEqual(calls.splice(0), ['?before=1460']);
  assert.deepEqual(
    near.messages.map(m => m.seq),
    seqs(1400, 1440),
  );
  assert.equal((await pageAround(5, 1441, fetchPage)).hasMore, false);
  // Nothing more comes: it ends instead of asking for ever
  const empty = async () => ({ conversation: {}, hasMore: false, messages: [] });
  assert.deepEqual((await pageAround(5, 1441, empty)).messages, []);
});

test('one Android notice lives from the first transfer to the last, whatever screen is open', async () => {
  const calls = [];
  let startTask, stop, state;
  const appState = {
    currentState: 'active',
    addEventListener(_, callback) {
      state = callback;
      return {
        remove() {
          state = null;
        },
      };
    },
  };
  let sequence = 0;
  const background = service('background', {
    './platform/notifications': service('platform/notifications.android', {
      'react-native': {
        Platform: { Version: 35 },
        PermissionsAndroid: {
          PERMISSIONS: {},
          RESULTS: { GRANTED: 'granted' },
          check: async () => false,
          request: async () => 'denied',
        },
      },
    }),
    'expo-crypto': { randomUUID: () => 'ticket-' + ++sequence },
    './i18n': { lang: 'en' },
    'react-native': {
      Platform: { OS: 'android', Version: 35 },
      AppState: appState,
      AppRegistry: {
        registerHeadlessTask(name, factory) {
          assert.equal(name, 'Model3DTransfer');
          startTask = factory();
        },
      },
      DeviceEventEmitter: {
        addListener(name, fn) {
          assert.equal(name, 'Model3DTransferStop');
          stop = fn;
        },
      },
      NativeModules: {
        Model3DTransfer: {
          begin: async (...args) => calls.push(['start', ...args]),
          progress: (...args) => calls.push(['progress', ...args]),
          end: (...args) => calls.push(['end', ...args]),
          clear: () => calls.push(['clear']),
        },
      },
    },
  });
  const taken = () => calls.splice(0);
  const first = new AbortController();
  const download = await background.beginTransfer(first, false);
  let finished = false;
  const running = startTask({ ticket: 'ticket-1' }).then(() => {
    finished = true;
  });
  download.progress(25.1);
  download.progress(25.9);
  // a second one joins the same notice, which goes on showing the first
  const upload = await background.beginTransfer(new AbortController(), true);
  upload.progress(60);
  assert.deepEqual(taken(), [
    ['start', 'ticket-1', false, false, true],
    ['progress', 'ticket-1', 25, false],
    ['start', 'ticket-1', true, false, true],
    ['progress', 'ticket-1', 25, false],
  ]);
  appState.currentState = 'background';
  const ready = background.waitForForeground(first.signal);
  download.finish(false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished, false, 'the other one still runs');
  assert.deepEqual(taken(), [['progress', 'ticket-1', 60, true]], 'now the notice shows the other one');
  upload.finish(false);
  upload.finish(true);
  await running;
  assert.equal(finished, true);
  assert.deepEqual(taken(), [['end', 'ticket-1', false]]);
  state('active');
  assert.ok(await ready);

  // The notice's Stop ends everything under it, and nothing of an older one
  const both = [new AbortController(), new AbortController()];
  const leases = [];
  for (const ctrl of both) leases.push(await background.beginTransfer(ctrl, true));
  stop('ticket-1');
  assert.ok(both.every(x => !x.signal.aborted));
  stop('ticket-2');
  assert.ok(both.every(x => x.signal.aborted));
  for (const lease of leases) lease.finish(true);
  assert.deepEqual(taken().at(-1), ['end', 'ticket-2', false], 'stopped by the person: nothing to be reminded of');

  // Cut off: a notice says so, but only for what is offered again in the profile
  for (const [recoverable, remind] of [
    [true, true],
    [false, false],
  ]) {
    const lease = await background.beginTransfer(new AbortController(), true, recoverable);
    lease.finish(true);
    assert.equal(taken().at(-1)[2], remind);
  }

  appState.currentState = 'background';
  const last = new AbortController();
  const lease = await background.beginTransfer(last, false);
  const waiting = background.waitForForeground(last.signal);
  background.stopTransfers();
  assert.equal(await waiting, false);
  assert.equal(state, null);
  assert.deepEqual(calls.at(-1), ['clear']);
  lease.finish();
});
