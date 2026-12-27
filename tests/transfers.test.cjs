// A task's ZIP over a connection that drops: what is sent again, what is kept, and when it is given up.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const service = require('./service.cjs');

class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}
/** setTimeout that only notes how long the wait was */
function clock() {
  const waits = [];
  return {
    waits,
    globals: {
      setTimeout: (fn, ms) => {
        waits.push(ms / 1000);
        setImmediate(fn);
      },
      clearTimeout() {},
    },
  };
}
const json = (body, status = 200) => ({ status, ok: status < 400, json: async () => body });
const lost = () => {
  throw new ApiError(0, 'network');
};

const PIECE = 256 * 1024;
/** Sends a ZIP of `pieces` pieces; pack(offset, call) answers each piece, online(call) each question whether the site is back */
function upload(pieces, pack, online = () => json({ ok: true })) {
  const { waits, globals } = clock();
  const seen = { offsets: [], reads: 0, finishes: 0, waits, progress: [] };
  const svc = service(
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
      '../api': {
        ApiError,
        sessionId: () => 1,
        checkSession() {},
        api: async () => ({ id: 'u', received: 0, chunk: PIECE }),
        request: async (url, init) => {
          if (init.method !== 'PUT') return online(++seen.reads);
          const offset = Number(url.split('offset=')[1]);
          seen.offsets.push(offset / PIECE);
          return pack(offset, seen.offsets.length);
        },
        readJson: r => r.json(),
        uploadResponse: async () => {
          seen.finishes++;
          return { state: 'queued' };
        },
      },
    },
    globals,
  );
  const ctrl = new AbortController();
  const done = svc.uploadResult('g', 't', { name: 'a.zip', size: pieces * PIECE }, ctrl.signal, p =>
    seen.progress.push(p.retryIn || p.received / PIECE),
  );
  return { done, seen, ctrl, svc };
}
const taken = offset => json({ received: offset + PIECE });

test('a piece lost to the network waits and goes on as after a server error', async () => {
  const { done, seen } = upload(3, (offset, call) =>
    call === 2 ? lost() : call === 3 ? json({}, 503) : taken(offset),
  );
  assert.equal((await done).id, 'u');
  assert.deepEqual(seen.offsets, [0, 1, 1, 1, 2]);
  assert.deepEqual(seen.waits, [3, 5]);
  assert.deepEqual(seen.progress, [0, 1, 3, 5, 2, 3]);
  assert.equal(seen.reads, 1, 'asked once, after the lost connection, whether the site is back');
  assert.equal(seen.finishes, 1);
});

test('a piece that arrived although its answer was lost is not sent again', async () => {
  const { done, seen } = upload(2, (offset, call) =>
    call === 1 ? lost() : call === 2 ? json({ received: PIECE }, 409) : taken(offset),
  );
  await done;
  assert.deepEqual(seen.offsets, [0, 0, 1]);
});

test('no connection at all ends after the longest wait, without sending a piece for nothing', async () => {
  const { done, seen } = upload(2, lost, lost);
  await assert.rejects(done, { status: 0, code: 'network' });
  assert.deepEqual(seen.waits, [3, 5, 10, 20, 30, 60]);
  assert.deepEqual(seen.offsets, [0]);
  assert.equal(seen.finishes, 0);
});

test('a connection that drops at every piece but moves on finishes', async () => {
  let again = false;
  const { done, seen } = upload(12, offset => {
    again = !again;
    return again ? lost() : taken(offset);
  });
  await done;
  assert.equal(seen.waits.length, 12);
  assert.ok(seen.waits.every(s => s === 3));
});

test('being signed out, a refusal and stopping are not waited for', async () => {
  const signedOut = upload(1, () => {
    throw new ApiError(401, 'signed-out');
  });
  await assert.rejects(signedOut.done, { status: 401 });
  assert.deepEqual(signedOut.seen.waits, []);
  const stopped = upload(1, () => {
    stopped.ctrl.abort();
    throw new ApiError(0, 'cancelled');
  });
  await assert.rejects(stopped.done, stopped.svc.Stopped);
  assert.deepEqual(stopped.seen.waits, []);
});

// ---- downloads: a real server and real files; only Expo's native downloader is imitated (it writes as bytes arrive)

const zipOf = (seed, size = 400_000) => {
  const b = Buffer.alloc(size, seed);
  b.set([0x50, 0x4b, 3, 4]);
  for (let i = 8; i + 4 < size; i += 1000) b.writeUInt32BE(i, i);
  return b;
};
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

async function phone(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm3d-transfers-'));
  const web = {
    body: zipOf(1),
    version: '1',
    headers: {},
    cut: () => undefined,
    status: 200,
    ranges: true,
    asked: [],
    sent: 0,
  };
  const server = http.createServer((req, res) => {
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    web.asked.push(req.headers.range || 'all');
    if (web.status !== 200) {
      res.writeHead(web.status, { 'content-type': 'application/json' });
      return res.end('{"ok":false,"error":"This shot is gone"}');
    }
    const headers = {
      'last-modified': `Tue, 0${web.version} Dec 2026 10:00:00 GMT`,
      etag: `W/"${web.version}"`,
      'x-m3d-version': web.version,
      ...web.headers,
    };
    const same = !req.headers['if-range'] || req.headers['if-range'] === headers['last-modified'];
    const part = web.ranges && range && same;
    const from = part ? Number(range[1]) : 0;
    const to = part && range[2] ? Number(range[2]) + 1 : web.body.length;
    if (part) headers['content-range'] = `bytes ${from}-${to - 1}/${web.body.length}`;
    if (web.ranges) headers['content-length'] = to - from;
    res.writeHead(part ? 206 : 200, web.ranges ? headers : {});
    const cut = to - from > 1 ? web.cut(from) : undefined;
    const bytes = web.body.subarray(from, cut === undefined ? to : Math.min(to, from + cut));
    if (to - from > 1) web.sent += bytes.length;
    if (cut === undefined) return res.end(bytes);
    res.write(bytes, () => setTimeout(() => res.destroy(), 20));
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.closeAllConnections();
    server.close();
    fs.rmSync(root, { recursive: true, force: true });
  });

  const plain = x => (typeof x === 'string' ? x : x.path);
  class File {
    constructor(...parts) {
      this.path = path.join(...parts.map(plain));
    }
    get uri() {
      return this.path;
    }
    get name() {
      return path.basename(this.path);
    }
    get exists() {
      return fs.existsSync(this.path);
    }
    get size() {
      return this.exists ? fs.statSync(this.path).size : 0;
    }
    get parentDirectory() {
      return { path: path.dirname(this.path) };
    }
    write(text) {
      fs.writeFileSync(this.path, text);
    }
    textSync() {
      return fs.readFileSync(this.path, 'utf8');
    }
    delete() {
      fs.rmSync(this.path);
    }
    open() {
      return { readBytes: async n => fs.readFileSync(this.path).subarray(0, n), close() {} };
    }
    async digest() {
      return sha(fs.readFileSync(this.path));
    }
    async move(to) {
      fs.renameSync(this.path, to.path);
    }
    static downloadFileAsync = (url, to, o) => native(url, to.path, 0, o);
  }
  async function native(url, file, from, { headers, signal, onProgress }) {
    const r = await fetch(url, { headers: from ? { ...headers, Range: `bytes=${from}-` } : headers, signal });
    if (!r.ok) throw new Error(`response has status: ${r.status}`);
    const append = from > 0 && r.status === 206;
    if (append) fs.truncateSync(file, from);
    const out = fs.openSync(file, append ? 'a' : 'w');
    let have = append ? from : 0;
    try {
      for await (const chunk of r.body) {
        fs.writeSync(out, chunk);
        have += chunk.length;
        onProgress?.({ bytesWritten: have, totalBytes: web.body.length });
      }
    } finally {
      fs.closeSync(out);
    }
    return new File(file);
  }
  class DownloadTask {
    state = 'paused';
    stop = new AbortController();
    static fromSavable(state, options) {
      return Object.assign(new DownloadTask(), { saved: state, options });
    }
    pause() {
      this.stop.abort();
    }
    async resumeAsync() {
      this.state = 'active';
      const { url, fileUri, headers, resumeData } = this.saved;
      try {
        return await native(url, fileUri, Number(resumeData), { ...this.options, headers, signal: this.stop.signal });
      } catch (e) {
        if (this.stop.signal.aborted) return null;
        throw e;
      }
    }
  }
  const expo = { File, DownloadTask, Directory: class {}, Paths: {} };
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = {
    ApiError,
    sessionId: () => 1,
    checkSession() {},
    freshToken: async () => 'token',
    authHeaders: () => ({ Authorization: 'Bearer token' }),
    readJson: r => r.json().catch(() => undefined),
    request: (url, init) => fetch(base + url, init).catch(lost),
    reason: async r => (await r.json().catch(() => ({}))).error,
    // the phone's own downloader passes on only the number: the reason is asked for once more
    refusal: async (url, status) => {
      const r = await fetch(base + url);
      return new ApiError(status, 'http-' + status, (await r.json()).error);
    },
  };
  const config = { currentSite: () => base };
  const files = service('files', {
    'expo-file-system': expo,
    'expo-sharing': {},
    'expo-crypto': {},
    './api': api,
    './config': config,
  });
  const { waits, globals } = clock();
  const { downloadZip } = service(
    'tasks/download',
    { 'expo-file-system': expo, '../api': api, '../config': config, '../files': files },
    globals,
  );
  const target = new File(root, 'shot.zip');
  const get = (o = {}) => {
    const ctrl = new AbortController();
    const options = { signal: ctrl.signal, expected: {}, stored: true, onProgress() {}, onRetry() {}, ...o };
    return Object.assign(downloadZip('/zip', target, options), { ctrl });
  };
  const right = () => assert.ok(fs.readFileSync(target.path).equals(web.body), 'the whole file, byte for byte');
  return { web, get, waits, target, right, left: () => fs.readdirSync(root).sort() };
}

test('a dropped ZIP goes on from the bytes on the phone', async t => {
  const { web, get, waits, right, left } = await phone(t);
  const cuts = [150_000, 100_000];
  web.cut = () => cuts.shift();
  await get({ expected: { size: web.body.length, sha256: sha(web.body) } });
  right();
  assert.deepEqual(waits, [3, 3], 'each drop brought something, so each is the first');
  assert.equal(web.sent, web.body.length, 'nothing was sent twice');
  assert.deepEqual(left(), ['shot.zip']);
});

test('a ZIP that drops more often than the limit but moves on finishes; one that brings nothing is given up and kept', async t => {
  const { web, get, waits, right, left, target } = await phone(t);
  web.cut = from => (from < 200_000 ? 20_000 : 0);
  await assert.rejects(get(), { status: 0, code: 'network' });
  assert.deepEqual(waits, [...Array(10).fill(3), 5, 10, 20, 30, 60]);
  assert.equal(target.exists, false);
  assert.deepEqual(left(), ['shot.zip.part', 'shot.zip.part.json']);
  // pressed again later, also after the app was closed
  web.cut = () => undefined;
  web.sent = 0;
  await get();
  right();
  assert.equal(web.sent, 200_000);
});

test('a ZIP that has changed meanwhile starts again, whatever part of the proof tells', async t => {
  for (const change of ['version', 'size', 'digest', 'etag']) {
    const { web, get, right } = await phone(t);
    const cuts = [150_000];
    web.cut = () => {
      const cut = cuts.shift();
      if (cut) {
        if (change === 'version') Object.assign(web, { version: '2', body: zipOf(2) });
        if (change === 'size') web.body = zipOf(2, 410_000);
        if (change === 'digest') {
          web.body = zipOf(2);
          web.headers = { 'x-content-sha256': sha(web.body) };
        }
        if (change === 'etag') {
          web.body = zipOf(2);
          web.headers = { etag: 'W/"other"' };
        }
      }
      return cut;
    };
    if (change === 'digest') web.headers = { 'x-content-sha256': sha(web.body) };
    await get();
    right();
    assert.equal(web.asked.at(-1), 'all', change);
  }
});

test('without a proof, or packed while it is sent, a ZIP starts again and is given up after the longest wait', async t => {
  const { web, get, right, left, waits } = await phone(t);
  const cuts = [150_000];
  web.cut = () => cuts.shift();
  web.ranges = false;
  await get({ stored: false });
  right();
  assert.deepEqual(web.asked, ['all', 'all']);
  waits.length = 0;
  web.cut = () => 100_000;
  await assert.rejects(get({ stored: false }), { code: 'network' });
  assert.deepEqual(waits, [3, 5, 10, 20, 30, 60]);
  assert.deepEqual(left(), ['shot.zip']);
});

test('a refused, a stopped and a wrong ZIP', async t => {
  const { web, get, waits, left } = await phone(t);
  web.status = 404;
  await assert.rejects(get(), { status: 404, message: 'This shot is gone' });
  await assert.rejects(get({ stored: false }), { status: 404, message: 'This shot is gone' });
  assert.deepEqual(waits, []);
  web.status = 200;
  web.cut = () => 100_000;
  const stopped = get({ onRetry: () => stopped.ctrl.abort() });
  await assert.rejects(stopped, /Cancelled/);
  assert.deepEqual(left(), ['shot.zip.part', 'shot.zip.part.json'], 'kept for the next time');
  web.cut = () => undefined;
  await assert.rejects(get({ expected: { sha256: '0'.repeat(64) } }), /Invalid download/);
  assert.deepEqual(left(), [], 'a wrong file is not carried on');
});
