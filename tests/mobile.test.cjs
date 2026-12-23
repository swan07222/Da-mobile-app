const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const service = require('./service.cjs');
const response = (body, status = 200, url = '') => ({ status, ok: status < 400, url, json: async () => body });
const tokens = id => ({ accessToken: 'access-' + id, refreshToken: 'refresh-' + id, account: { id } });
const site = { currentSite: () => 'https://example.test' };
function client(fetch, storage = {}, config = site, multipartFetch, markers) {
  const store = new Map([['m3d.refresh', 'old']]);
  const api = service(
    'api',
    {
      'whatwg-fetch': { fetch: multipartFetch },
      ...(markers && { 'expo-sqlite/kv-store': markers }),
      './online': service('online', { '@tanstack/react-query': require('@tanstack/react-query') }),
      'expo-secure-store': {
        getItemAsync: k => store.get(k),
        setItemAsync: (k, v) => store.set(k, v),
        deleteItemAsync: k => store.delete(k),
        ...storage,
      },
      'expo-application': {},
      'expo-device': {},
      './i18n': {},
      './config': config,
      'react-native': { Platform: { OS: 'android' } },
    },
    { fetch },
  );
  return { api, store };
}

test('voice upload uses native multipart with the same recording after a token refresh', async t => {
  // RN keeps local file descriptors intact. Node's FormData would stringify them.
  class NativeForm extends FormData {
    append(key, value) {
      if (key === 'file') this.recording = value;
      else super.append(key, value);
    }
  }
  const form = new NativeForm();
  const { appendFile } = service('files', {
    'expo-file-system': {},
    'expo-sharing': {},
    'expo-crypto': {},
    './api': {},
    './config': site,
  });
  const recording = { uri: 'file:///cache/voice.m4a', name: 'voice.m4a', type: 'audio/mp4' };
  appendFile(form, 'file', recording);
  form.append('voice', '2100');
  form.append('cid', 'voice-retry-1');
  const uploads = [];
  const original = global.XMLHttpRequest;
  t.after(() => {
    if (original === undefined) delete global.XMLHttpRequest;
    else global.XMLHttpRequest = original;
  });
  global.XMLHttpRequest = class {
    headers = {};
    open(method, url) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    }
    getAllResponseHeaders() {
      return 'Content-Type: application/json';
    }
    send(body) {
      this.body = body;
      uploads.push(this);
      this.status = uploads.length === 1 ? 401 : 201;
      this.responseText = JSON.stringify({ message: { seq: 9 } });
      this.onload();
    }
  };
  const { api } = client(
    async url => {
      if (url.endsWith('/login')) return response(tokens('first'));
      if (url.endsWith('/refresh')) return response({ ...tokens('first'), accessToken: 'access-next' });
      throw Error('Expo fetch cannot send URI parts');
    },
    {},
    site,
    require('whatwg-fetch').fetch,
  );
  await api.signIn('test', 'test');
  const path = '/chat/api/c/example/messages';
  const sent = await api.api(path, { method: 'POST', body: form });
  assert.equal(sent.message.seq, 9);
  assert.deepEqual(
    uploads.map(r => r.headers.authorization),
    ['Bearer access-first', 'Bearer access-next'],
  );
  for (const xhr of uploads) {
    assert.equal(xhr.url, site.currentSite() + path);
    assert.equal(xhr.method, 'POST');
    assert.equal(xhr.body.recording, recording);
    assert.equal(xhr.body.get('voice'), '2100');
    assert.equal(xhr.body.get('cid'), 'voice-retry-1');
    assert.equal(xhr.headers['content-type'], undefined);
    assert.equal(xhr.withCredentials, false);
  }
});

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
  assert.equal(secure.size, 0);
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

test('a page reply without props is an error the screen can retry, not an empty page', async () => {
  const { api } = client(async (url, init) => {
    if (url.endsWith('/login')) return response(tokens(JSON.parse(init.body).email));
    if (url.endsWith('/bare')) return response({ ok: true, update: 'none' });
    if (url.endsWith('/empty')) return response({ page: 'briefs', title: 't', props: null });
    return response({ page: 'briefs', title: 't', props: { rows: [] } });
  });
  await api.signIn('first', 'password');
  await assert.rejects(api.page('/bare'), { code: 'bad-page' });
  await assert.rejects(api.page('/empty'), { code: 'bad-page' });
  assert.deepEqual((await api.page('/ok')).props, { rows: [] });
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

test('caller cancellation reaches fetch', async () => {
  const ctrl = new AbortController();
  let aborted;
  const { api } = client(async (url, init) => {
    if (url.endsWith('/login')) return response(tokens('a'));
    ctrl.abort();
    aborted = init.signal.aborted;
    throw new Error('aborted');
  });
  await api.signIn('a', 'b');
  await assert.rejects(api.request('/test', { signal: ctrl.signal }), { status: 0 });
  assert.equal(aborted, true);
});

test('only upload responses preserve business rejection details', async () => {
  const result = { state: 'done', ok: false, text: 'Missing model' };
  const { api } = client(async url => (url.endsWith('/login') ? response(tokens('a')) : response(result)));
  await api.signIn('a', 'b');
  assert.deepEqual(await api.uploadResponse('/check'), result);
  await assert.rejects(api.api('/check'));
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

for (const stop of [true, false])
  test(stop ? 'stop during final chunk prevents finish' : 'successful upload finishes once', async () => {
    const ctrl = new AbortController();
    let finishes = 0;
    const upload = service('tasks/upload', {
      'expo-crypto': { CryptoDigestAlgorithm: {}, digest: async () => new ArrayBuffer(1) },
      'expo-file-system': {
        File: class {
          open() {
            return { readBytes: () => new Uint8Array(1), close() {} };
          }
        },
      },
      '../api': {
        sessionId: () => 1,
        checkSession() {},
        api: async () => ({ id: 'u', received: 0 }),
        request: async (_, init) => {
          assert.equal(init.signal, ctrl.signal);
          if (stop) ctrl.abort();
          return response({ received: 1 });
        },
        uploadResponse: async () => {
          finishes++;
          return { state: 'queued' };
        },
      },
    });
    const result = upload.uploadResult('g', 't', { size: 1, name: 'test.zip' }, ctrl.signal, () => {});
    if (stop) await assert.rejects(result, upload.Stopped);
    else assert.equal((await result).state, 'queued');
    assert.equal(finishes, stop ? 0 : 1);
  });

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
      './api': { accessToken: () => 'abc' },
    },
    {
      WebSocket: class {
        constructor() {
          sockets.push(this);
        }
        close() {}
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

test('cache paths isolate accounts, tasks and untrusted segments', () => {
  let owner = 'a';
  const files = service('files', {
    './api': { accountId: () => owner },
    './config': site,
    'expo-sharing': {},
    'expo-crypto': {},
    'expo-file-system': {
      Paths: { cache: 'cache' },
      Directory: class {
        constructor(...p) {
          this.exists = true;
          this.uri = p.join('/');
        }
      },
      File: class {
        constructor(dir, name) {
          this.uri = dir.uri + '/' + name;
        }
      },
    },
  });
  const path = task => files.localFile(['tasks', 'g', task], 'model.zip').uri;
  const a = path('first');
  assert.notEqual(a, path('second'));
  owner = 'b';
  assert.notEqual(a, path('first'));
  assert.ok(!path('../escape').includes('..'));
  assert.throws(() => files.validateHeader(Buffer.from('<html>' + 'x'.repeat(8000)), false));
  assert.throws(() => files.validateHeader(Buffer.from('not a zip'), true));
  files.validateHeader(Buffer.from([80, 75, 3, 4]), true);
});

test('bundled public root matches the trusted ISRG Root X1', () => {
  const { X509Certificate } = require('node:crypto');
  const cert = new X509Certificate(fs.readFileSync('assets/certs/isrg-root-x1.pem'));
  assert.match(cert.subject, /CN=ISRG Root X1/);
  assert.ok(
    require('node:tls').rootCertificates.some(pem => new X509Certificate(pem).fingerprint256 === cert.fingerprint256),
  );
});

test('Android checks every four hours while active, on resume and stops on unmount', async () => {
  let tick,
    listener,
    checks = 0;
  const AppState = {
    currentState: 'active',
    addEventListener(name, fn) {
      assert.equal(name, 'change');
      listener = fn;
      return {
        remove() {
          listener = null;
        },
      };
    },
  };
  const updates = os =>
    service(
      'update',
      {
        './config': site,
        './api': {},
        './device': {},
        'expo-secure-store': {},
        'react-native': { Platform: { OS: os }, AppState },
      },
      {
        setInterval(fn, delay) {
          assert.equal(delay, 14400000);
          tick = fn;
          return 17;
        },
        clearInterval(id) {
          assert.equal(id, 17);
          tick = null;
        },
      },
    );
  const check = () => checks++;
  const stop = updates('android').watchUpdates(check);
  tick();
  AppState.currentState = 'background';
  listener('background');
  tick();
  assert.equal(checks, 1);
  listener('active');
  assert.equal(checks, 2);
  stop();
  updates('ios').watchUpdates(check)();
  assert.equal(listener, null);
  assert.equal(tick, null);
  assert.equal(await updates('ios').automaticUpdates(), 'unavailable');
});

test('automatic install requests follow server eligibility and exclude manual early offers', async () => {
  let status = 'none',
    prepared = 0;
  const latest = { version: '1.0.4', percent: 10, url: '/app/download/android/next.apk' };
  const native = {
    configure: async (origin, device) => {
      assert.equal(origin, site.currentSite());
      assert.equal(device, 'abc');
      return 'ask';
    },
    setEnabled: async value => value,
    prepare: () => prepared++,
  };
  const updates = service(
    'update',
    {
      './config': site,
      './api': { appVersion: '1.0.3', appBuild: '10' },
      './device': { installId: async () => 'abc' },
      'react-native': { Platform: { OS: 'android' }, NativeModules: { Model3DUpdates: native } },
      'expo-secure-store': { getItemAsync: async () => null, setItemAsync: async () => {} },
    },
    { fetch: async () => response({ ok: true, update: status, latest }) },
  );
  assert.equal(await updates.automaticUpdates(), 'ask');
  assert.equal(await updates.setAutomaticUpdates(true), true);
  assert.equal((await updates.checkUpdate('manual')).update, 'offer');
  assert.equal(prepared, 0);
  status = 'offer';
  await updates.checkUpdate();
  status = 'required';
  await updates.checkUpdate();
  assert.equal(prepared, 2);
  latest.url = 'https://other.test/file.apk';
  await assert.rejects(updates.checkUpdate(), /invalid update/);
  assert.equal(prepared, 2);
  assert.equal(await updates.setAutomaticUpdates(false), false);
});

test('manual update can opt into a public staged APK without changing concurrent automatic checks', async () => {
  const latest = { version: '1.0.1', percent: 10, url: '/app/download/android/model3d-1.0.1-build8.apk' };
  let calls = 0;
  const updates = service(
    'update',
    {
      './config': site,
      './api': { appVersion: '1.0.0', appBuild: '1' },
      './device': { installId: async () => 'abc' },
      'react-native': { Platform: { OS: 'android' } },
      'expo-secure-store': { getItemAsync: async () => null },
    },
    {
      fetch: async () => {
        calls++;
        return response({ ok: true, update: 'none', latest: { ...latest } });
      },
    },
  );
  const [auto, manual] = await Promise.all([updates.checkUpdate(), updates.checkUpdate('manual')]);
  assert.equal(calls, 1);
  assert.equal(auto.update, 'none');
  assert.equal(manual.update, 'offer');
  latest.percent = 100;
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.percent = 10;
  latest.version = '1.0.0';
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.build = 2;
  assert.equal((await updates.checkUpdate('manual')).update, 'offer');
  latest.build = 1;
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.version = '0.9.9';
  latest.build = 3;
  assert.equal((await updates.checkUpdate('manual')).update, 'none');
  latest.version = '1.0.2';
  latest.url = 'https://other.test/file.apk';
  await assert.rejects(updates.checkUpdate('manual'), /invalid update/);
});

test('required update survives offline restart, clears on rollback and is specific to this build', async () => {
  const store = new Map();
  let status = 'required';
  const updates = (version, build = '5') =>
    service(
      'update',
      {
        './config': site,
        './api': { appVersion: version, appBuild: build },
        './device': { installId: async () => 'abc' },
        'react-native': { Platform: { OS: 'android' } },
        'expo-secure-store': {
          getItemAsync: async k => store.get(k),
          setItemAsync: async (k, v) => store.set(k, v),
          deleteItemAsync: async k => store.delete(k),
        },
      },
      {
        fetch: async url => {
          assert.equal(new URL(url).searchParams.get('build'), build);
          if (!status) throw new Error('offline');
          return response({
            ok: true,
            update: status,
            latest: { version: '1.0.1', build: 6, url: '/app/download/android/build-6.apk' },
          });
        },
      },
    );
  await updates('1').checkUpdate();
  status = null;
  await assert.rejects(updates('1').checkUpdate());
  assert.equal(await updates('1').knownRequired(), true);
  assert.equal(await updates('2').knownRequired(), false);
  assert.equal(await updates('1', '6').knownRequired(), false);
  status = 'offer';
  await assert.rejects(updates('1', '6').checkUpdate(), /invalid update/);
  status = 'none';
  await updates('1').checkUpdate();
  assert.equal(await updates('1').knownRequired(), false);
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

test('a large login page cannot replace a previously downloaded ZIP', async () => {
  const target = { name: 'model.zip', parentDirectory: {}, exists: true };
  let moved = false,
    removed = false;
  class File {
    exists = true;
    size = 50000;
    static async downloadFileAsync(_url, partial) {
      return partial;
    }
    open() {
      return { readBytes: length => Buffer.from('<html>' + 'x'.repeat(length)).subarray(0, length), close() {} };
    }
    delete() {
      removed = true;
    }
    async move() {
      moved = true;
    }
  }
  const files = service('files', {
    './api': { sessionId: () => 1, checkSession() {}, freshToken: async () => 'a', authHeaders: () => ({}) },
    './config': site,
    'expo-sharing': {},
    'expo-crypto': { randomUUID: () => 'temporary' },
    'expo-file-system': { File },
  });
  await assert.rejects(files.download('/download', target), /Invalid download/);
  assert.equal(moved, false);
  assert.equal(removed, true);
  assert.equal(target.exists, true);
});

test('a pending ZIP survives restart and cannot be submitted again while awaiting a receipt', async () => {
  let user = 'one';
  const files = new Map([['original.zip', 'contents']]);
  class File {
    constructor(uri) {
      this.uri = uri;
    }
    get exists() {
      return files.has(this.uri);
    }
    get size() {
      return files.get(this.uri)?.length || 0;
    }
    textSync() {
      return files.get(this.uri);
    }
    writeSync(value) {
      files.set(this.uri, value);
    }
    async copy(to) {
      to.writeSync(this.textSync());
    }
    moveSync(to) {
      to.writeSync(this.textSync());
      this.delete();
    }
    delete() {
      files.delete(this.uri);
    }
  }
  const database = sqliteService(() => user);
  const boot = () =>
    service('tasks/transfers', {
      '../database': database,
      'expo-file-system': { File },
      'expo-crypto': { randomUUID: require('node:crypto').randomUUID },
      '../api': { sessionId: () => 1, checkSession() {} },
      '../files': { localFile: (_, name) => new File(user + '/' + name) },
    });
  const task = { org: 'studio', id: 'shot', tab: 'todo', title: 'Shot 1' };
  const pick = { name: 'shot.zip', uri: 'original.zip', modified: 1, size: 8 };
  const first = boot();
  const entry = await first.prepare(task, pick);
  first.record({ ...entry, received: 4 });
  user = 'two';
  assert.deepEqual(boot().pending(), []);
  user = 'one';
  const second = boot();
  const paused = second.lookup(task, 'upload');
  assert.equal(paused.received, 4);
  const copy = second.restore(paused);
  assert.notEqual(copy.uri, pick.uri);
  assert.equal((await second.prepare(task, copy)).key, entry.key);
  second.record({ ...paused, checking: 'server-id' });
  const last = boot();
  assert.equal(last.lookup(task, 'upload').checking, 'server-id');
  await assert.rejects(last.prepare(task, pick), /previous submission/);
  const dl = last.startDownload(task, 'package.zip');
  assert.equal(boot().pending().length, 2);
  last.discard(entry);
  assert.equal(files.has(copy.uri), false);
  assert.equal(files.get('original.zip'), 'contents');
  last.discard(dl);
  assert.deepEqual(boot().pending(), []);
});

test('64 MiB transfer resumes at the confirmed offset and records a receipt before a lost finish response', async () => {
  const chunk = 4 * 1024 * 1024,
    size = chunk * 16;
  const offsets = [],
    events = [];
  let maxRead = 0;
  const upload = service('tasks/upload', {
    'expo-crypto': { CryptoDigestAlgorithm: {}, digest: async () => new ArrayBuffer(32) },
    'expo-file-system': {
      File: class {
        open() {
          return {
            readBytes: n => {
              maxRead = Math.max(n, maxRead);
              return new Uint8Array(n);
            },
            close() {},
          };
        }
      },
    },
    '../api': {
      sessionId: () => 1,
      checkSession() {},
      api: async () => ({ id: 'receipt', received: chunk * 10, chunk }),
      request: async (url, init) => {
        const offset = Number(url.split('offset=')[1]);
        offsets.push(offset);
        return response({ received: offset + init.body.length });
      },
      uploadResponse: async () => {
        events.push('finish');
        throw new Error('lost response');
      },
    },
  });
  await assert.rejects(
    upload.uploadResult(
      'org',
      'task',
      { name: 'large.zip', size },
      new AbortController().signal,
      () => {},
      id => events.push(id),
    ),
    /lost response/,
  );
  assert.deepEqual(events, ['receipt', 'finish']);
  assert.deepEqual(
    offsets,
    [10, 11, 12, 13, 14, 15].map(n => n * chunk),
  );
  assert.equal(maxRead, chunk);
});

test('deadline reminders select only the nearest upcoming clock across workgroups', () => {
  const { nextReminder } = service('tasks/deadlines', {});
  const now = 100000;
  const groups = { a: { halfPayAt: now - 1, releaseAt: now + 60000 }, b: { fixAt: now + 1000 }, c: null };
  assert.deepEqual(nextReminder(groups, now), { org: 'b', kind: 'fixAt', at: now + 1000 });
  assert.equal(nextReminder(groups, now + 61000), null);
  assert.equal(nextReminder({ a: { releaseAt: now + 31 * 60000 } }, now), null);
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

test('English and Chinese beta labels and deadline messages resolve', () => {
  const words = service('site-words', {});
  for (const languageCode of ['zh', 'en']) {
    const { t, w } = service('i18n', {
      'expo-localization': { getLocales: () => [{ languageCode }] },
      './site-words': words,
    });
    assert.equal(t.transfers, languageCode === 'zh' ? '待处理的传输' : 'Pending transfers');
    for (const key of [
      'showPassword',
      'hidePassword',
      'requiredFields',
      'byCode',
      'byPassword',
      'briefHelp',
      'preferences',
      'profile',
      'reporting',
      'openShot',
      'uploadShot',
      'searchTasks',
    ]) {
      assert.match(t[key], languageCode === 'zh' ? /[\u3400-\u9fff]/ : /[A-Za-z]/, key);
    }
    for (const key of ['myShotsFixes', 'myShotsReleaseAt', 'myShotsFullPayAt']) {
      const text = w('page.org-work.' + key, { n: 2, time: '15:00', left: '15m' });
      assert.doesNotMatch(text, /page\.org-work|\{[a-z]/);
      assert.match(text, /15:00/);
    }
  }
});

test('mobile text stays legible on primary, secondary, warning and error surfaces', () => {
  const fonts = Object.fromEntries(fs.readdirSync('assets/fonts').map(file => ['../../assets/fonts/' + file, file]));
  const { c } = service('theme', { ...fonts, '../services/i18n': { lang: 'en' } });
  const luminance = hex =>
    hex
      .slice(1)
      .match(/../g)
      .reduce((sum, pair, i) => {
        const v = parseInt(pair, 16) / 255;
        const linear = v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        return sum + linear * [0.2126, 0.7152, 0.0722][i];
      }, 0);
  for (const [fg, bg] of [
    ['text', 'surface'],
    ['muted', 'bg'],
    ['faint', 'subtle'],
    ['actInk', 'act'],
    ['onInk', 'ink'],
    ['onInkMuted', 'ink'],
    ['muted', 'hover'],
    ['actInk', 'actHover'],
    ['warn', 'warnSoft'],
    ['bad', 'badSoft'],
    ['onInk', 'red'],
  ]) {
    const [low, high] = [luminance(c[fg]), luminance(c[bg])].sort((a, b) => a - b);
    assert.ok((high + 0.05) / (low + 0.05) >= 4.5, fg + ' on ' + bg);
  }
});

function sqliteService(accountId, plans, holder = {}) {
  const sql = new (require('node:sqlite').DatabaseSync)(':memory:');
  holder.sql = sql;
  const adapter = {
    execSync: s => sql.exec(s),
    getFirstSync: (s, ...p) => sql.prepare(s).get(...p),
    getAllSync(s, ...p) {
      if (plans)
        plans.push(
          ...sql
            .prepare('EXPLAIN QUERY PLAN ' + s)
            .all(...p)
            .map(row => row.detail),
        );
      return sql.prepare(s).all(...p);
    },
    runSync: (s, ...p) => sql.prepare(s).run(...p),
    withTransactionSync(fn) {
      sql.exec('BEGIN');
      try {
        fn();
        sql.exec('COMMIT');
      } catch (e) {
        sql.exec('ROLLBACK');
        throw e;
      }
    },
    closeSync: () => sql.close(),
  };
  return service('database', {
    'expo-sqlite': { openDatabaseSync: () => adapter },
    zod: require('zod'),
    './api': { accountId },
    './config': site,
  });
}

test('SQLite transfer list uses the account and date index without an extra sort', () => {
  const plans = [];
  sqliteService(() => 'worker', plans).listTransfers();
  assert.match(plans.join(' '), /USING INDEX recent/);
  assert.doesNotMatch(plans.join(' '), /TEMP B-TREE/);
});

test('a damaged transfer row is dropped without hiding the others', () => {
  const holder = {};
  const db = sqliteService(() => 'worker', undefined, holder);
  const { randomUUID } = require('node:crypto');
  const row = {
    key: randomUUID(),
    org: 'g',
    id: 's',
    kind: 'upload',
    title: 'shot',
    name: 'a.zip',
    tab: 'fix',
    size: 8,
    received: 2,
    updated: 3,
    modified: 1,
  };
  db.putTransfer(row);
  db.putTransfer({ ...row, key: randomUUID(), id: 'old-shape', updated: 4 });
  db.putTransfer({ ...row, key: randomUUID(), id: 'not-json', updated: 5 });
  holder.sql.prepare("UPDATE transfers SET data='{\"key\":1}' WHERE task='old-shape'").run();
  holder.sql.prepare("UPDATE transfers SET data='{' WHERE task='not-json'").run();
  assert.equal(db.getTransfer('g', 'not-json', 'upload'), undefined);
  assert.deepEqual(db.listTransfers(), [row]);
  assert.equal(holder.sql.prepare('SELECT count(*) AS n FROM transfers').get().n, 1);
});

test('a legacy journal with one bad entry still imports the good ones', () => {
  const db = sqliteService(() => 'worker');
  const row = {
    key: require('node:crypto').randomUUID(),
    org: 'g',
    id: 's',
    kind: 'upload',
    title: 'shot',
    name: 'a.zip',
    tab: 'fix',
    size: 8,
    received: 2,
    updated: 3,
    modified: 1,
  };
  assert.equal(
    db.migrateJournal(() => JSON.stringify([{ key: 'nope' }, row])),
    true,
  );
  assert.deepEqual(db.listTransfers(), [row]);
  const other = sqliteService(() => 'worker');
  assert.equal(
    other.migrateJournal(() => '{damaged'),
    true,
  );
  assert.deepEqual(other.listTransfers(), []);
});

test('SQLite journal migration rolls back a conflict and imports once per account', () => {
  let owner = 'a';
  const db = sqliteService(() => owner);
  const row = {
    key: require('node:crypto').randomUUID(),
    org: 'g',
    id: 's',
    kind: 'upload',
    title: 'shot',
    name: 'a.zip',
    tab: 'fix',
    size: 8,
    received: 2,
    updated: 3,
    modified: 1,
  };
  assert.throws(() => db.migrateJournal(() => JSON.stringify([row, { ...row, id: 'other' }])));
  assert.deepEqual(db.listTransfers(), []);
  assert.equal(
    db.migrateJournal(() => JSON.stringify([row])),
    true,
  );
  db.migrateJournal(() => assert.fail('already migrated'));
  assert.deepEqual(db.listTransfers(), [row]);
  owner = 'b';
  assert.equal(db.preference('journal-v1'), undefined);
  assert.deepEqual(db.listTransfers(), []);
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

test('concurrent GETs share work, while subsequent reads go to the server', async () => {
  let reads = 0;
  const { api } = client(async url => (url.endsWith('/refresh') ? response(tokens('one')) : response(++reads)));
  await api.refresh();
  assert.deepEqual(await Promise.all([api.api('/list'), api.api('/list')]), [1, 1]);
  assert.equal(await api.api('/list'), 2);
});

test('download checks exact length and a server supplied digest', async () => {
  const { matches } = service('files', {
    'expo-file-system': {},
    'expo-sharing': {},
    'expo-crypto': {},
    './api': {},
    './config': site,
  });
  const file = {
    size: 5,
    digest: async algorithm => {
      assert.equal(algorithm, 'SHA-256');
      return 'a';
    },
  };
  assert.equal(await matches(file, { size: 6 }), false);
  assert.equal(await matches(file, { sha256: 'b' }), false);
  assert.equal(await matches(file, { size: 5, sha256: 'a' }), true);
});

test('offline writes never replay when an authenticated check succeeds', async () => {
  let reachable = true,
    writes = 0;
  const { api } = client(async (url, init) => {
    if (url.endsWith('/refresh')) return response(tokens('owner'));
    if (init.method === 'POST') writes++;
    if (!reachable) throw new Error('offline');
    return response({ account: { id: 'owner' } });
  });
  assert.equal((await api.resume()).id, 'owner');
  reachable = false;
  await assert.rejects(api.me(), e => e.status === 0);
  await assert.rejects(api.post('/claim'), e => e.status === 0);
  reachable = true;
  await api.me();
  assert.equal(writes, 0);
  await api.post('/claim');
  assert.equal(writes, 1);
});

test('a mismatched profile cannot open another account on startup', async () => {
  const { api } = client(async url =>
    url.endsWith('/refresh') ? response(tokens('owner')) : response({ account: { id: 'stranger' } }),
  );
  await assert.rejects(api.resume(), e => e.code === 'account-changed');
});

test('opt-in errors omit file names and ignore previous sessions', () => {
  const sent = [];
  const consent = new Set();
  const { reportFailure } = service('diagnostics', {
    './api': {
      appBuild: '5',
      ApiError: class extends Error {},
      sessionId: () => 1,
      post: async (_, body) => sent.push(body),
    },
    './database': { preference: k => (consent.has(k) ? '1' : '0') },
  });
  const sensitive = new TypeError('private path /task/abc.zip');
  reportFailure('render', sensitive);
  consent.add('diagnostics');
  reportFailure('render', sensitive);
  reportFailure('upload', sensitive);
  consent.add('transferDiagnostics');
  reportFailure('download', sensitive, 0);
  reportFailure('receipt', sensitive);
  assert.deepEqual(sent, [
    { kind: 'render', message: 'TypeError', where: '5' },
    { kind: 'receipt', message: 'Error', where: '5' },
  ]);
});

test('push waits for consent and the registration ID, ignores delivery events and late taps', async () => {
  let optIn = '0',
    changed,
    notify,
    read,
    connect,
    permission = 'denied';
  const registrations = [],
    opened = [],
    removed = [],
    calls = [];
  let configured = true,
    timeout;
  const android = {
    check: async () => false,
    PERMISSIONS: { POST_NOTIFICATIONS: 'push' },
    RESULTS: { GRANTED: 'granted' },
    request: async () => permission,
  };
  const sdk = {
    clearAllNotifications() {
      calls.push('clear');
    },
    addNotificationListener(cb) {
      notify = cb;
    },
    addConnectEventListener(cb) {
      connect = cb;
    },
    getRegistrationID(cb) {
      read = cb;
    },
    removeListener(cb) {
      removed.push(cb);
    },
    setBackgroundEnable(value) {
      calls.push(value);
    },
    init() {
      calls.push('init');
    },
    resumePush() {
      calls.push('resume');
    },
    stopPush() {
      calls.push('stop');
    },
  };
  const device = service(
    'device',
    {
      './platform/notifications': service('platform/notifications.android', {
        'react-native': { Platform: { Version: 35 }, PermissionsAndroid: android },
      }),
      './api': {
        installedVersion: '1.0.1 (5)',
        post: async (_, body) => {
          registrations.push(body);
          return { pushConfigured: configured, device: { muted: body.muted } };
        },
        sessionId: () => 1,
        checkSession() {},
      },
      './database': {
        preference: () => optIn,
        savePreference: (_, value) => {
          optIn = value;
        },
      },
      './i18n': { lang: 'en' },
      './notify': { openNotification: args => opened.push(args) },
      './badges': { setAppBadge: n => calls.push('badge ' + n) },
      'expo-crypto': {},
      'expo-device': {},
      'expo-secure-store': { getItemAsync: async () => '0123456789abcdef' },
      'expo-constants': { expoConfig: { extra: { pushEnabled: true } } },
      'react-native': {
        Platform: { OS: 'android', Version: 35 },
        PermissionsAndroid: android,
        AppState: {
          addEventListener: (_, cb) => {
            changed = cb;
            return { remove() {} };
          },
        },
      },
      'jpush-react-native': { default: sdk },
    },
    {
      setTimeout(cb) {
        timeout = cb;
        return 1;
      },
      clearTimeout() {
        timeout = undefined;
      },
    },
  );
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const stop = device.watchDevice();
  await settle();
  assert.equal(registrations[0].muted, true);
  assert.equal(await device.setPushEnabled(true), false);
  assert.equal(read, undefined);
  permission = 'granted';
  const enabling = device.setPushEnabled(true);
  await settle();
  assert.deepEqual(calls, [true, 'init', 'resume']);
  read({ registerID: '' });
  assert.equal(device.pushEnabled(), false);
  changed('background');
  assert.equal(registrations.length, 1);
  connect({ connectEnable: true });
  read({ registerID: 'id' });
  read({ registerID: 'id' });
  assert.equal(await enabling, true);
  assert.equal(device.pushEnabled(), true);
  assert.equal(timeout, undefined);
  await settle();
  assert.equal(registrations.length, 2);
  assert.equal(registrations[1].pushService, 'jpush');
  assert.equal(registrations[1].pushId, 'id');
  notify({ notificationEventType: 'notificationArrived' });
  const tap = { notificationEventType: 'notificationOpened', extras: { kind: 'notice' } };
  notify(tap);
  await device.setPushEnabled(false);
  notify(tap);
  read({ registerID: 'late' });
  stop();
  changed('active');
  await settle();
  assert.deepEqual(opened, [tap.extras]);
  assert.equal(removed.length, 2);
  assert.equal(registrations.length, 3);
  assert.equal(registrations[2].pushId, '');
  assert.deepEqual(calls.slice(-4), [false, 'stop', 'badge 0', 'clear']);
  device.clearPushNotifications();
  assert.deepEqual(calls.slice(-2), ['badge 0', 'clear'], 'signing out empties the icon count');

  const logout = device.watchDevice();
  configured = false;
  const missing = device.setPushEnabled(true);
  await settle();
  read({ registerID: 'id' });
  await assert.rejects(missing, device.PushNotConfigured);
  await settle();
  assert.equal(device.pushEnabled(), false);
  assert.equal(registrations.at(-1).muted, true);
  assert.deepEqual(calls.slice(-2), [false, 'stop']);
  configured = true;
  const waiting = device.setPushEnabled(true);
  await settle();
  timeout();
  await assert.rejects(waiting, /timed out/);
  assert.equal(device.pushEnabled(), false);

  const cancelled = device.setPushEnabled(true);
  await settle();
  logout();
  read({ registerID: 'after logout' });
  await assert.rejects(cancelled, /cancelled/);
  assert.equal(device.pushEnabled(), false);
  assert.equal(registrations.at(-1).muted, true);
});

test('push is on by default: asked once, a refusal or the switch keeps it off, a failure is tried again', async () => {
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const setup = (saved, configured = true) => {
    const state = { saved, configured, asked: 0, changes: 0, registrations: [] };
    const device = service('device', {
      './platform/notifications': {
        allowNotifications: () => {
          state.asked++;
          return new Promise(resolve => {
            state.answer = resolve;
          });
        },
      },
      './api': {
        installedVersion: '1.0.8 (15)',
        post: async (_, body) => {
          state.registrations.push(body);
          return { pushConfigured: state.configured, device: { muted: body.muted } };
        },
        sessionId: () => 1,
        checkSession() {},
      },
      './database': {
        preference: () => state.saved,
        savePreference: (_, value) => {
          state.saved = value;
        },
      },
      './i18n': { lang: 'en' },
      './notify': { openNotification() {} },
      './badges': { setAppBadge() {} },
      'expo-crypto': {},
      'expo-device': {},
      'expo-secure-store': { getItemAsync: async () => '0123456789abcdef' },
      'expo-constants': { expoConfig: { extra: { pushEnabled: true } } },
      'react-native': {
        Platform: { OS: 'android', Version: 35 },
        AppState: {
          addEventListener: (_, cb) => {
            state.changed = cb;
            return { remove() {} };
          },
        },
      },
      'jpush-react-native': {
        default: {
          clearAllNotifications() {},
          addNotificationListener() {},
          addConnectEventListener() {},
          getRegistrationID: cb => cb({ registerID: 'id' }),
          removeListener() {},
          setBackgroundEnable() {},
          init() {},
          resumePush() {},
          stopPush() {},
        },
      },
    });
    device.onPushChange(() => state.changes++);
    state.device = device;
    state.stop = device.watchDevice();
    return state;
  };

  const on = setup(undefined);
  on.changed('active'); // the system's question itself sends the app to the background and back
  assert.equal(on.asked, 1);
  assert.equal(on.device.pushEnabled(), false, 'the switch is not on before the server accepts the phone');
  on.answer(true);
  await settle();
  await settle();
  assert.equal(on.device.pushEnabled(), true);
  assert.equal(on.changes, 1);
  assert.equal(on.registrations.at(-1).pushId, 'id');
  assert.equal(on.registrations.at(-1).muted, false);
  on.stop();

  const refused = setup(undefined);
  refused.answer(false);
  await settle();
  assert.equal(refused.saved, '0');
  assert.equal(refused.registrations.at(-1).muted, true);
  refused.changed('active');
  await settle();
  assert.equal(refused.asked, 1, 'a refusal is not asked again');
  refused.stop();

  const off = setup('0');
  await settle();
  assert.equal(off.asked, 0);
  assert.equal(off.registrations.at(-1).muted, true);
  off.stop();

  const failed = setup(undefined, false);
  failed.answer(true);
  await settle();
  await settle();
  assert.equal(failed.saved, undefined);
  assert.equal(failed.registrations.at(-1).muted, true);
  failed.configured = true;
  failed.changed('active');
  failed.answer(true);
  await settle();
  await settle();
  assert.equal(failed.saved, '1');
  failed.stop();

  const left = setup(undefined);
  left.stop();
  left.answer(true);
  await settle();
  assert.equal(left.saved, undefined, 'an answer after signing out changes nothing');
  assert.equal(left.registrations.length, 0);
});

test('interrupted reads, impossible offsets and oscillating conflicts never finalize an upload', async () => {
  const chunk = 256 * 1024;
  for (const scenario of ['short file', 'missing offset', 'skip piece', 'oscillate', 'invalid ID']) {
    let calls = 0,
      finishes = 0;
    class ApiError extends Error {
      constructor(status, code) {
        super(code);
        this.status = status;
      }
    }
    const serviceApi = {
      ApiError,
      sessionId: () => 1,
      checkSession() {},
      api: async () => ({ id: scenario === 'invalid ID' ? '../task' : 's', received: 0, chunk }),
      request: async () => {
        calls++;
        if (scenario === 'missing offset') return response({ received: null });
        if (scenario === 'skip piece') return response({ received: 2 * chunk });
        if (calls > 5) throw new Error('too many retries');
        return response({ received: (calls % 2) * chunk }, 409);
      },
      uploadResponse: async () => {
        finishes++;
        return {};
      },
    };
    const svc = service('tasks/upload', {
      'expo-crypto': { CryptoDigestAlgorithm: {}, digest: async () => new ArrayBuffer(32) },
      'expo-file-system': {
        File: class {
          open() {
            return { readBytes: n => new Uint8Array(scenario === 'short file' ? n - 1 : n), close() {} };
          }
        },
      },
      '../api': serviceApi,
    });
    await assert.rejects(
      svc.uploadResult('g', 'task', { name: 'zip', size: 2 * chunk }, new AbortController().signal, () => {}),
      e => e.status === 409,
    );
    assert.ok(calls <= 5);
    assert.equal(finishes, 0);
  }
});

test('Android transfer lifetime follows the initiating job across screen locks, cancellation and logout', async () => {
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
  const first = new AbortController();
  const download = await background.beginTransfer(first, false);
  let finished = false;
  const running = startTask({ ticket: 'ticket-1' }).then(() => {
    finished = true;
  });
  await assert.rejects(background.beginTransfer(new AbortController(), true), /already running/);
  appState.currentState = 'background';
  const ready = background.waitForForeground(first.signal);
  download.progress(25.1);
  download.progress(25.9);
  assert.equal(finished, false);
  download.finish(false);
  await running;
  assert.equal(finished, true);
  assert.deepEqual(calls, [
    ['start', 'ticket-1', false, false, true],
    ['progress', 'ticket-1', 25],
    ['end', 'ticket-1', false],
  ]);
  state('active');
  assert.ok(await ready);
  const second = new AbortController();
  const upload = await background.beginTransfer(second, true);
  stop('ticket-1');
  assert.equal(second.signal.aborted, false);
  stop('ticket-2');
  assert.equal(second.signal.aborted, true);
  upload.finish(true);
  assert.deepEqual(calls.at(-1), ['end', 'ticket-2', false]);
  const interrupted = await background.beginTransfer(new AbortController(), true);
  interrupted.finish(true);
  assert.deepEqual(calls.at(-1), ['end', 'ticket-3', true]);
  const last = new AbortController();
  const lease = await background.beginTransfer(last, false);
  const waiting = background.waitForForeground(last.signal);
  background.stopTransfers();
  assert.equal(await waiting, false);
  assert.equal(state, null);
  assert.deepEqual(calls.at(-1), ['clear']);
  lease.finish();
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
