// No external targets. This always starts the local test server with test-only accounts.
const test = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('ws');
const { once } = require('node:events');
const { setTimeout: pause } = require('node:timers/promises');
const localSite = require('./localSite.cjs');
const { parsePage } = require('./service.cjs')('chat/sync', { zod: require('zod') });

const count = 50;
function percentiles(times) {
  const sorted = [...times].sort((a, b) => a - b);
  const ms = p => Math.round(sorted[Math.ceil(sorted.length * p) - 1]);
  return { p50: ms(0.5), p95: ms(0.95), p99: ms(0.99) };
}

async function phase(t, name, users, act) {
  const result = await Promise.allSettled(users.map(act));
  const errors = result.filter(r => r.status === 'rejected');
  if (errors.length) {
    t.diagnostic(name + ' failed for ' + errors.length + ' of ' + users.length);
    throw errors[0].reason;
  }
  t.diagnostic(name + ' passed for ' + users.length);
}

test('50 mobile sessions with simultaneous foreground, background and reconnect activity', {
  timeout: 300000,
}, async t => {
  const times = [],
    statuses = {};
  const byOperation = new Map();
  const { phone, base, password } = await localSite(t, {
    load: true,
    report(status, ms, operation) {
      times.push(ms);
      let samples = byOperation.get(operation);
      if (!samples) {
        samples = [];
        byOperation.set(operation, samples);
      }
      samples.push(ms);
      statuses[status] = (statuses[status] || 0) + 1;
    },
  });
  const users = Array.from({ length: count }, (_, i) => ({
    id: 'scale-w' + (i + 1),
    api: phone(),
    events: [],
    device: 'device_mobile_' + i,
  }));
  async function connect(u) {
    const socket = new WebSocket(base.replace(/^http/, 'ws') + '/live/ws', {
      headers: u.api.authHeaders(),
      handshakeTimeout: 15000,
    });
    u.socket = socket;
    socket.on('message', raw => {
      const event = JSON.parse(String(raw));
      if (event.event === 'chat') u.events.push(event.data.id);
    });
    socket.on('error', () => {
      u.socketError = true;
    });
    await once(socket, 'open');
  }
  async function close(u) {
    const end = once(u.socket, 'close', { signal: AbortSignal.timeout(10000) });
    u.socket.close();
    await end;
  }
  const pairs = users.filter((_, i) => i % 2 === 0);
  const receivers = users.filter((_, i) => i % 2);
  try {
    // Stagger password hashing. All 50 signed-in sessions remain open during the read/write phases.
    for (let i = 0; i < count; i += 10) {
      await phase(t, 'Sign in', users.slice(i, i + 10), async u => {
        const { account } = await u.api.signIn(u.id + '@x.test', password);
        assert.equal(account.id, u.id);
      });
    }
    await phase(t, 'Live connections and device ownership', users, async u => {
      await connect(u);
      await u.api.post('/api/v1/app/devices', {
        id: u.device,
        platform: 'android',
        muted: true,
        pushService: '',
        pushId: '',
        lang: 'en',
      });
      const devices = (await u.api.api('/api/v1/app/devices')).devices;
      assert.deepEqual(
        devices.map(d => d.id),
        [u.device],
      );
    });
    await phase(t, 'Concurrent workbench, unread count, profile and clocks', users, async u => {
      const [page, unread, person, clocks] = await Promise.all([
        u.api.page('/scale-g1/work'),
        u.api.api('/chat/api/unread'),
        u.api.me(),
        u.api.api('/scale-g1/work/api/v1/deadlines'),
      ]);
      assert.ok(Array.isArray(page.props.rows));
      assert.equal(typeof unread.total, 'number');
      assert.equal(person.id, u.id);
      assert.equal(typeof clocks.mine.open, 'number');
    });
    await phase(t, 'Create private conversations', pairs, async (u, i) => {
      const chat = await u.api.post('/chat/api/direct', { with: receivers[i].id });
      u.chat = receivers[i].chat = chat.id;
      u.path = receivers[i].path = '/chat/api/c/' + chat.id;
    });
    assert.equal(new Set(pairs.map(u => u.chat)).size, pairs.length);
    await phase(t, 'Duplicate send, live delivery and bounded read', pairs, async (u, i) => {
      const cid = require('node:crypto').randomUUID();
      const send = () => u.api.post(u.path + '/messages', { text: 'First', cid });
      const [a, b] = await Promise.all([send(), send()]);
      assert.equal(a.message.seq, b.message.seq);
      const peer = receivers[i];
      for (let j = 0; j < 100 && !peer.events.includes(u.chat); j++) await pause(50);
      assert.ok(peer.events.includes(u.chat));
      const page = parsePage(await peer.api.api(peer.path + '/messages'));
      assert.equal(page.messages.filter(m => m.text === 'First').length, 1);
      peer.last = a.message.seq;
      await peer.api.post(peer.path + '/read', { readThroughSeq: peer.last });
    });
    await phase(t, 'Background socket suspension', receivers, close);
    await phase(t, 'Message sent while recipient away', pairs, async (u, i) => {
      await u.api.post(u.path + '/messages', { text: 'Missed ' + i, cid: require('node:crypto').randomUUID() });
    });
    await phase(t, 'Reconnect, missed message and unread counts', receivers, async (u, i) => {
      await connect(u);
      const page = parsePage(await u.api.api(u.path + '/messages?after=' + u.last), u.last);
      assert.deepEqual(
        page.messages.map(m => m.text),
        ['Missed ' + i],
      );
      const unread = async () =>
        (await u.api.api('/chat/api/conversations')).conversations.find(c => c.id === u.chat).unread;
      await u.api.post(u.path + '/read', { readThroughSeq: u.last });
      assert.equal(await unread(), 1);
      await u.api.post(u.path + '/read', { readThroughSeq: page.messages[0].seq });
      assert.equal(await unread(), 0);
    });
    // Both participants send concurrently in every conversation. Confirm no gaps, duplicates
    // or lost receipts after each round, including a delayed receipt from an earlier screen.
    for (let round = 0; round < 5; round++) {
      await phase(t, 'Concurrent messages ' + (round + 1), users, async u => {
        await u.api.post(u.path + '/messages', {
          text: 'Round ' + round + ' ' + u.id,
          cid: require('node:crypto').randomUUID(),
        });
      });
      await phase(t, 'Conversation catch-up and receipts ' + (round + 1), users, async u => {
        const after = 2 + 2 * round;
        const page = parsePage(await u.api.api(u.path + '/messages?after=' + after), after);
        assert.deepEqual(
          page.messages.map(m => m.seq),
          [after + 1, after + 2],
        );
        assert.equal(new Set(page.messages.map(m => m.from)).size, 2);
        await u.api.post(u.path + '/read', { readThroughSeq: after + 2 });
        await u.api.post(u.path + '/read', { readThroughSeq: after });
        const [chats, deadlines] = await Promise.all([
          u.api.api('/chat/api/conversations'),
          u.api.api('/scale-g1/work/api/v1/deadlines'),
        ]);
        assert.equal(chats.conversations.find(c => c.id === u.chat).unread, 0);
        assert.equal(typeof deadlines.mine.open, 'number');
      });
    }
    await phase(t, 'Cross-account privacy', users, async (u, i) => {
      const other = users[(i + 2) % count];
      const res = await u.api.request(other.path + '/messages');
      assert.ok([403, 404].includes(res.status));
      await res.arrayBuffer();
      assert.ok(u.events.every(id => id === u.chat));
      assert.ok(!u.socketError);
    });
    await phase(t, 'Close, rotate session, restore profile and log out', users, async u => {
      await close(u);
      assert.equal((await u.api.resume()).id, u.id);
      await u.api.signOut();
      await u.api.serverLogout();
      assert.equal(await u.api.resume(), null);
    });
    assert.equal(times.length, 2325, 'unexpected request count for the 50-session workload');
    assert.equal((statuses[403] || 0) + (statuses[404] || 0), count);
    assert.ok(Object.keys(statuses).every(s => [200, 201, 204, 403, 404].includes(+s)));
  } finally {
    for (const u of users) u.socket?.terminate();
    for (const [operation, samples] of byOperation) {
      t.diagnostic(JSON.stringify({ operation, samples: samples.length, headerLatencyMs: percentiles(samples) }));
    }
    t.diagnostic(JSON.stringify({ requests: times.length, statuses, headerLatencyMs: percentiles(times) }));
  }
});
