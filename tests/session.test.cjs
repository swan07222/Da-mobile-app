const test = require('node:test');
const assert = require('node:assert/strict');
const { client, response, site, tokens } = require('./helpers/api.cjs');

test('offline logout survives failed token deletion and a restart until a new login completes', async () => {
  const values = new Map();
  const markers = {
    getItemSync: key => values.get(key) ?? null,
    setItemSync: (key, value) => values.set(key, value),
    removeItemSync: key => values.delete(key),
  };
  const secure = new Map();
  let broken = false;
  let refreshes = 0;
  const phone = () =>
    client(
      async (url, init) => {
        if (url.endsWith('/logout')) throw Error('offline');
        if (url.endsWith('/login')) return response(tokens(JSON.parse(init.body).email));
        if (url.endsWith('/refresh')) refreshes++;
        const id = secure.get('m3d.refresh') === 'refresh-first' ? 'first' : 'second';
        return response(tokens(id));
      },
      {
        getItemAsync: async key => secure.get(key),
        setItemAsync: async (key, value) => secure.set(key, value),
        deleteItemAsync: async key => {
          if (broken) throw Error('storage failure');
          secure.delete(key);
        },
      },
      site,
      undefined,
      markers,
    ).api;
  const first = phone();
  await first.signIn('first', 'test');
  broken = true;
  await assert.rejects(first.signOut(), /storage failure/);
  await first.serverLogout();
  assert.equal(secure.get('m3d.refresh'), 'refresh-first');
  assert.equal(await first.resume(), null);
  const restarted = phone();
  assert.equal(await restarted.resume(), null);
  await assert.rejects(restarted.signIn('second', 'test'), /storage failure/);
  assert.equal(await phone().resume(), null);
  assert.equal(refreshes, 0);
  broken = false;
  assert.equal(await phone().resume(), null);
  // only what the server has still to hear of: it never signs anyone in
  assert.deepEqual([...secure.keys()], ['m3d.ending']);
  assert.equal(refreshes, 0);
  await restarted.signIn('second', 'test');
  assert.equal(values.size, 0);
  assert.equal((await phone().resume()).id, 'second');
});

test('logout wins when refresh finishes late', async () => {
  const started = Promise.withResolvers(),
    late = Promise.withResolvers();
  const { api, store } = client(async url => {
    if (url.endsWith('/refresh')) {
      started.resolve();
      return late.promise;
    }
    return response({});
  });
  const refresh = api.refresh();
  await started.promise;
  await api.signOut();
  late.resolve(response(tokens('old')));
  assert.equal(await refresh, false);
  await api.serverLogout();
  assert.equal(store.size, 0);
  assert.equal(api.accessToken(), '');
});

test('logout renews an expired access token so the server can void the session', async () => {
  const calls = [];
  const { api, store } = client(async (url, init) => {
    calls.push([url.split('/').pop(), init.headers.Authorization || '', init.body || '']);
    if (url.endsWith('/refresh')) return response({ ...tokens('a'), accessToken: 'access-renewed' });
    return response({});
  });
  await api.signOut();
  await api.serverLogout();
  assert.deepEqual(calls, [
    ['refresh', '', JSON.stringify({ refreshToken: 'old' })],
    ['logout', 'Bearer access-renewed', ''],
  ]);
  assert.equal(store.size, 0);
});

test('logout uses a live access token as it is', async () => {
  const calls = [];
  const { api } = client(async (url, init) => {
    calls.push([url.split('/').pop(), init.headers.Authorization || '']);
    return response(tokens('a'));
  });
  await api.signIn('a', 'password');
  await api.signOut();
  await api.serverLogout();
  assert.deepEqual(calls, [
    ['login', ''],
    ['logout', 'Bearer access-a'],
  ]);
});

test('a shared in-flight read cannot deliver the old account’s data after another login', async () => {
  const started = Promise.withResolvers(),
    late = Promise.withResolvers();
  let reads = 0;
  const { api } = client(async (url, init) => {
    if (url.endsWith('/login')) return response(tokens(JSON.parse(init.body).email));
    if (url.endsWith('/logout')) return response({});
    if (++reads === 1) {
      started.resolve();
      return late.promise;
    }
    return response({ unread: 3 });
  });
  await api.signIn('first', 'password');
  const read = () => api.api('/chat/api/unread');
  const pending = [read(), read()].map(p => assert.rejects(p, { code: 'signed-out' }));
  await started.promise;
  await api.signOut();
  await api.signIn('second', 'password');
  assert.deepEqual(await read(), { unread: 3 });
  late.resolve(response({ unread: 17 }));
  await Promise.all(pending);
  assert.equal(reads, 2);
});

test('logout waits for an already-running secure storage write', async () => {
  const started = Promise.withResolvers(),
    late = Promise.withResolvers();
  const { api, store } = client(async () => response(tokens('a')), {
    async setItemAsync(k, v) {
      started.resolve();
      await late.promise;
      store.set(k, v);
    },
  });
  const refresh = api.refresh();
  await started.promise;
  const logout = api.signOut();
  late.resolve();
  await Promise.all([logout, refresh]);
  await api.serverLogout();
  assert.equal(store.size, 0);
  assert.equal(api.accessToken(), '');
});

test('stale 401 cannot sign out the next account', async () => {
  const started = Promise.withResolvers(),
    late = Promise.withResolvers();
  const { api } = client(async url => {
    if (url.endsWith('/refresh')) {
      started.resolve();
      return late.promise;
    }
    return response(tokens('new'));
  });
  let signedOut = false;
  api.setSignedOutHandler(() => {
    signedOut = true;
  });
  const refresh = api.refresh();
  await started.promise;
  await api.signIn('a', 'b');
  late.resolve(response({}, 401));
  await refresh;
  assert.equal(api.accountId(), 'new');
  assert.equal(signedOut, false);
});

test('redirect to mandatory password setup blocks normal requests', async () => {
  const { api } = client(async url =>
    url.endsWith('/login')
      ? response(tokens('a'))
      : response({}, 200, site.currentSite() + '/account/password?next=/chat'),
  );
  await api.signIn('a', 'b');
  let required = false;
  api.setPasswordHandler(() => {
    required = true;
  });
  await assert.rejects(api.api('/chat'), { code: 'password-required' });
  assert.equal(required, true);
});

test('concurrent refresh calls share a single rotation', async () => {
  let calls = 0;
  const { api } = client(async () => {
    calls++;
    return response(tokens('a'));
  });
  await Promise.all([api.refresh(), api.refresh(), api.freshToken()]);
  assert.equal(calls, 1);
  assert.equal(api.accessToken(), 'access-a');
});

test('a refresh refused for another reason than 401 keeps the saved sign-in', async () => {
  let status = 0;
  const { api, store } = client(async url => {
    if (status && url.endsWith('/refresh')) return response({ ok: false, error: 'busy' }, status);
    return response(url.endsWith('/refresh') ? { ...tokens('a'), expiresIn: 1 } : { ok: true });
  });
  let ended = 0;
  api.setSignedOutHandler(() => ended++);
  for (status of [429, 403, 408]) {
    await assert.rejects(api.api('/data'), e => api.unreachable(e));
    await assert.rejects(api.resume(), e => api.unreachable(e));
  }
  assert.equal(ended, 0);
  assert.equal(store.get('m3d.refresh'), 'old');
  status = 0;
  assert.equal((await api.api('/data')).ok, true);
  status = 401;
  await assert.rejects(
    api
      .freshToken()
      .then(() => api.refresh())
      .then(ok => assert.ok(ok)),
  );
  assert.ok(ended > 0);
  assert.equal(store.has('m3d.refresh'), false);
});

test('password login, two-factor, sign-out, join, approval and online-only restore use separate accounts', async () => {
  const routes = [];
  let online = true,
    status = 'pending';
  const { api, store } = client(async (url, init) => {
    if (!online) throw new Error('offline');
    const path = new URL(url).pathname.split('/auth/')[1];
    routes.push(path);
    const data = JSON.parse(init.body || '{}');
    switch (path) {
      case 'login':
        return response({ error: 'two-factor-required', pendingToken: '2fa' }, 401);
      case 'two-factor':
        return data.pendingToken === '2fa' ? response(tokens('first')) : response({}, 400);
      case 'logout':
        return response({});
      case 'join':
        return response({ verifyToken: 'join', sentTo: 'test@example.test' });
      case 'code/verify':
        return data.verifyToken === 'join'
          ? response({ ...tokens('second'), account: { id: 'second', status } })
          : response({}, 400);
      case 'me':
        return response({ account: { id: 'second', status } });
      default:
        throw new Error('unexpected call');
    }
  });
  const challenge = await api.signIn('test', 'sample');
  assert.equal(api.accessToken(), '');
  await api.twoFactor(challenge.pendingToken, '123456');
  assert.equal(api.accountId(), 'first');
  await api.signOut();
  await api.serverLogout();
  assert.equal(store.size, 0);
  const join = await api.joinStart('Test', 'test@example.test', '');
  const joined = await api.codeVerify(join.verifyToken, '123456');
  assert.equal(joined.account.status, 'pending');
  status = 'active';
  assert.equal((await api.me()).status, 'active');
  online = false;
  await assert.rejects(api.resume(), e => e.status === 0);
  await assert.rejects(api.post('/chat/test'), e => e.status === 0);
  assert.equal(api.accountId(), 'second');
  assert.deepEqual(routes, ['login', 'two-factor', 'logout', 'join', 'code/verify', 'me']);
});

test('a mismatched profile cannot open another account on startup', async () => {
  const { api } = client(async url =>
    url.endsWith('/refresh') ? response(tokens('owner')) : response({ account: { id: 'stranger' } }),
  );
  await assert.rejects(api.resume(), e => e.code === 'account-changed');
});

test('a refresh cannot replace the active account or persist a different owner', async () => {
  const { api, store } = client(async url => response(tokens(url.endsWith('/login') ? 'a' : 'b')));
  await api.signIn('a', 'sample');
  await assert.rejects(api.refresh(), { code: 'account-changed' });
  assert.equal(api.accountId(), 'a');
  assert.equal(store.get('m3d.refresh'), 'refresh-a');
});

test('a delayed 401 retries once using the rotation completed by a sibling request', async () => {
  const started = Promise.withResolvers(),
    late = Promise.withResolvers();
  let rotations = 0;
  const { api } = client(async (url, init) => {
    if (url.endsWith('/login')) return response(tokens('a'));
    if (url.endsWith('/refresh')) {
      rotations++;
      return response({ ...tokens('a'), accessToken: 'new' });
    }
    if (init.headers.Authorization === 'Bearer new') return response({ ok: true });
    if (url.endsWith('/late')) {
      started.resolve();
      return late.promise;
    }
    return response({}, 401);
  });
  await api.signIn('a', 'sample');
  const other = api.request('/late');
  await started.promise;
  await api.request('/first');
  late.resolve(response({}, 401));
  assert.equal((await other).status, 200);
  assert.equal(rotations, 1);
});

test('unsigned authentication requests omit bearer headers and a probe does not change site', async () => {
  const calls = [];
  const { api } = client(async (url, init) => {
    calls.push([url, init.headers.Authorization]);
    return response(url.endsWith('/login') ? tokens('a') : { ok: true, verifyToken: 'sample' });
  });
  await api.signIn('a', 'sample');
  assert.equal(await api.probe('https://other.test'), true);
  await api.codeStart('a@example.test');
  assert.deepEqual(calls.slice(1), [
    ['https://other.test/api/v1/app/release?platform=android', undefined],
    ['https://example.test/api/v1/auth/code', undefined],
  ]);
});

test('a saved token is never sent to a different site after restart', async () => {
  const { api, store } = client(async () => response(tokens('owner')));
  await api.signIn('a', 'sample');
  let calls = 0;
  const other = client(
    async () => {
      calls++;
      return response(tokens('owner'));
    },
    { getItemAsync: k => store.get(k) },
    { currentSite: () => 'https://other.test' },
  );
  assert.equal(await other.api.resume(), null);
  assert.equal(calls, 0);
});

test('without a connection the account signed in last is known, and only until its sign-in ends', async () => {
  const markers = new Map();
  const secure = new Map();
  let answer;
  const kv = {
    getItemSync: k => markers.get(k) ?? null,
    setItemSync: (k, v) => markers.set(k, v),
    removeItemSync: k => markers.delete(k),
  };
  const storage = {
    getItemAsync: async k => secure.get(k) ?? null,
    setItemAsync: async (k, v) => void secure.set(k, v),
    deleteItemAsync: async k => void secure.delete(k),
  };
  const phone = (where = site) => client(async url => answer(url), storage, where, undefined, kv).api;
  const account = { id: 'ann', name: 'Ann', roles: ['tasker'], mustSetPassword: false };
  const first = phone();
  assert.equal(await first.lastAccount(), null, 'nobody yet');
  answer = async () => response({ ...tokens('ann'), account });
  await first.signIn('ann', 'sample');
  await first.refresh();
  secure.set(first.CACHE_KEY, 'key');

  answer = async () => {
    throw new Error('offline');
  };
  const offline = phone();
  await assert.rejects(offline.resume(), e => e.status === 0);
  assert.deepEqual(await offline.lastAccount(), account);
  assert.equal(offline.accountId(), 'ann');
  assert.equal(offline.accessToken(), '', 'it opens nothing at the site');
  await assert.rejects(offline.api('/work'), e => e.status === 0);
  assert.equal(await phone({ currentSite: () => 'https://other.test' }).lastAccount(), null);

  // the site answers again: another account cannot slip in, the same one goes on
  answer = async () => response(tokens('stranger'));
  await assert.rejects(offline.refresh(), e => e.code === 'account-changed');
  let ended = 0;
  offline.setSignedOutHandler(() => ended++);
  answer = async () => response({}, 401);
  assert.equal(await offline.refresh(), false);
  assert.equal(ended, 1);
  assert.equal(await phone().lastAccount(), null);
  assert.equal(secure.size, 0, 'the key to the kept answers went with the sign-in');
});

test('the server hears of a sign-out made without a connection when it can be reached, and nobody is signed in by it', async () => {
  let online = false;
  const calls = [];
  const { api, store } = client(async (url, init) => {
    if (!online) throw Error('offline');
    calls.push([url.split('/').pop(), init.headers.Authorization || '', init.body || '']);
    return response(url.endsWith('/refresh') ? { ...tokens('a'), accessToken: 'access-renewed' } : {});
  });
  await api.signOut();
  await api.serverLogout();
  assert.equal(store.get('m3d.refresh'), undefined);
  assert.equal(await api.endSessions(), false, 'still to be told');
  assert.equal(await api.resume(), null);
  online = true;
  assert.equal(await api.endSessions(), true);
  assert.deepEqual(calls, [
    ['refresh', '', JSON.stringify({ refreshToken: 'old' })],
    ['logout', 'Bearer access-renewed', ''],
  ]);
  assert.equal(store.size, 0, 'the token is gone once the session is over');
  assert.equal(api.accessToken(), '');
  assert.equal(await api.endSessions(), true);
  assert.equal(calls.length, 2, 'told once');
});

test('a sign-out the server cannot take yet is told again; one it does not know any more is done', async () => {
  let status = 503;
  const { api, store } = client(async () => response({}, status));
  await api.signOut();
  await api.serverLogout();
  assert.equal(await api.endSessions(), false);
  status = 401;
  assert.equal(await api.endSessions(), true);
  assert.equal(store.size, 0);
});
