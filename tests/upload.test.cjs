const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { client, response, site, tokens } = require('./helpers/api.cjs');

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
        readJson: r => r.json(),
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
      readJson: r => r.json(),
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
  const from = chunk * 10;
  // (on a quick line each piece is twice the one before, up to what the site asks for)
  assert.deepEqual(
    offsets,
    [0, 1, 3, 7, 11, 15, 19, 23].map(n => from + n * 1024 * 1024),
  );
  assert.equal(maxRead, chunk);
});

test('a slow or broken line gets small pieces, a good one large ones', async () => {
  const MB = 1024 * 1024;
  /** bytes per ms the line carries, piece by piece; 0: it breaks */
  const send = async (size, line) => {
    const pieces = [];
    let clock = 0;
    let got = 0;
    const speeds = [...line];
    const upload = service(
      'tasks/upload',
      {
        'expo-crypto': { CryptoDigestAlgorithm: {}, digest: async () => new ArrayBuffer(32) },
        'expo-file-system': {
          File: class {
            open() {
              return { readBytes: n => new Uint8Array(n), close() {} };
            }
          },
        },
        './retry': { WAITS: [0], MAX_TRIES: 3, finalStatus: () => false, sleep: async () => {} },
        '../api': {
          ApiError: Error,
          sessionId: () => 1,
          checkSession() {},
          api: async () => ({ id: 'u', received: 0, chunk: 8 * MB }),
          request: async (url, init) => {
            if (init.method !== 'PUT') return response({});
            const speed = speeds.length > 1 ? speeds.shift() : speeds[0];
            pieces.push(init.body.length / MB);
            if (!speed) throw new Error('lost');
            clock += init.body.length / speed;
            got = Number(url.split('offset=')[1]) + init.body.length;
            return response({ received: got });
          },
          readJson: r => r.json(),
          uploadResponse: async () => ({ state: 'queued' }),
        },
      },
      { Date: { now: () => clock } },
    );
    await upload.uploadResult('g', 't', { size, name: 'a.zip' }, new AbortController().signal, () => {});
    assert.equal(got, size);
    return pieces;
  };
  assert.deepEqual(await send(20 * MB, [20000]), [1, 2, 4, 8, 5]);
  assert.deepEqual(await send(3 * MB, [400]), [1, 1, 1], '2.6 s each');
  assert.deepEqual(await send(2 * MB, [60]), [1, 0.5, 0.25, 0.25], 'never smaller than a quarter');
  assert.deepEqual(await send(2 * MB, [0, 0, 400]), [1, 0.5, 0.25, 0.5, 1, 0.25]);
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
      readJson: r => r.json(),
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

test('a sample goes in pieces with its note, or in one request to a site from before that', async () => {
  class ApiError extends Error {
    constructor(status) {
      super('refused');
      this.status = status;
    }
  }
  const pieces = [];
  const posts = [];
  let fail;
  const { sendSample, isSample } = service('sample', {
    './i18n': {},
    './jobs': {},
    './drafts': {},
    './failure': {},
    './tasks/jobs': {},
    './api': { ApiError, postForm: async (path, form) => posts.push([path, form.get('note'), form.get('sample')]) },
    './files': { appendFile: (form, field, file) => form.append(field, file.name) },
    './tasks/upload': {
      sendInPieces: async (path, file, _signal, onProgress, _before, finish) => {
        pieces.push([path, file.name, finish.note]);
        if (fail?.before) throw new ApiError(fail.before);
        onProgress({ received: 1, total: 2 });
        if (fail?.after) throw new ApiError(fail.after);
      },
    },
  });
  const file = { uri: 'file:///a', name: 'a.zip', size: 2, modified: 0, mime: 'application/zip' };
  const seen = [];
  const send = () => sendSample('/briefs/b', file, 'hello', new AbortController().signal, p => seen.push(p.received));
  await send();
  assert.deepEqual(pieces, [['/briefs/b/uploads', 'a.zip', 'hello']]);
  assert.deepEqual([seen, posts], [[1], []]);
  fail = { before: 404 };
  await send();
  assert.deepEqual(posts, [['/briefs/b/sample', 'hello', 'a.zip']]);
  for (fail of [{ before: 409 }, { after: 404 }]) await assert.rejects(send(), ApiError);
  assert.equal(posts.length, 1, 'only a site without the pieces gets it in one request');
  assert.ok(isSample('a.ZIP') && isSample('a.mov') && isSample('a', 'video/mp4'));
  assert.ok(!isSample('a.png', 'image/png') && !isSample('zip'));
});
