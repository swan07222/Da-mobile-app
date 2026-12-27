const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const service = require('./service.cjs');
const { site } = require('./helpers/api.cjs');

// expo-file-system's File and Directory over a real temporary folder
function fakeFs(root) {
  const uriOf = p => `file://${p.split(path.sep).join('/')}`;
  const pathOf = parts => path.join(...parts.map(x => (typeof x === 'string' ? x.replace(/^file:\/\//, '') : x.path)));
  class Directory {
    constructor(...parts) {
      this.path = pathOf(parts);
    }
    get uri() {
      return `${uriOf(this.path)}/`;
    }
    get name() {
      return path.basename(this.path);
    }
    get exists() {
      return fs.existsSync(this.path) && fs.statSync(this.path).isDirectory();
    }
    create() {
      fs.mkdirSync(this.path, { recursive: true });
    }
    delete() {
      fs.rmSync(this.path, { recursive: true });
    }
    list() {
      return fs
        .readdirSync(this.path, { withFileTypes: true })
        .map(e => (e.isDirectory() ? new Directory(this.path, e.name) : new File(this.path, e.name)));
    }
  }
  class File {
    constructor(...parts) {
      this.path = pathOf(parts);
    }
    get uri() {
      return uriOf(this.path);
    }
    get exists() {
      return fs.existsSync(this.path);
    }
    get parentDirectory() {
      return new Directory(path.dirname(this.path));
    }
    write(text) {
      fs.writeFileSync(this.path, text);
    }
    delete() {
      fs.rmSync(this.path);
    }
  }
  const Paths = { document: new Directory(root, 'documents'), cache: new Directory(root, 'cache') };
  return { File, Directory, Paths };
}

function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'm3d-files-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  let account = 'a1';
  const expoFs = fakeFs(root);
  const files = service('files', {
    'expo-file-system': expoFs,
    'expo-sharing': {},
    'expo-crypto': {},
    './api': { accountId: () => account },
    './config': { currentSite: () => 'https://example.test' },
  });
  const put = (folder, name, keep) => {
    const f = files.localFile(folder, name, keep);
    f.write('zip');
    return f;
  };
  return {
    root,
    files,
    expoFs,
    put,
    setAccount: v => {
      account = v;
    },
  };
}

test('upload cleanup removes only Expo cache copies, preserving originals, staged ZIPs and updates', t => {
  const {
    files,
    expoFs: { File, Directory, Paths },
    put,
  } = setup(t);
  function make(parent, folder, name) {
    const dir = new Directory(parent, folder);
    dir.create();
    const file = new File(dir, name);
    file.write('fixture');
    return file;
  }
  const retained = [
    put(['transfers'], 'pending.zip', true),
    make(Paths.document, 'DocumentPicker', 'original.zip'),
    make(Paths.cache, 'AudioOther', 'other.m4a'),
    make(Paths.cache, 'Audio/nested', 'other.m4a'),
    make(Paths.cache, '', 'pending-update.apk'),
  ];
  const copies = ['Audio', 'ExpoAudio', 'ImagePicker', 'DocumentPicker'].map(folder =>
    make(Paths.cache, folder, 'upload'),
  );
  files.discardUpload(copies[0].uri);
  assert.equal(copies[0].exists, false);
  assert.ok(copies.slice(1).every(file => file.exists));
  files.discardUpload('content://picker/original');
  for (const file of retained) files.discardUpload(file.uri);
  files.clearUploadCache();
  files.clearUploadCache();
  assert.ok(copies.every(file => !file.exists));
  assert.ok(retained.every(file => file.exists));
});

test('a long name keeps its extension and fits the 255 bytes a phone allows', t => {
  const { files } = setup(t);
  const nameOf = name => path.basename(files.localFile(['chat', 'c', '1'], name).uri);
  const chinese = nameOf(`12-${'镜头素材最终版'.repeat(20)}.zip`);
  assert.ok(Buffer.byteLength(chinese) <= 255, String(Buffer.byteLength(chinese)));
  assert.match(chinese, /^12-镜头.*\.zip$/);
  const emoji = nameOf(`${'🎬'.repeat(120)}.mp4`);
  assert.ok(Buffer.byteLength(emoji) <= 255);
  assert.match(emoji, /^(?:🎬)+\.mp4$/u);
  assert.equal(nameOf('short 名.pdf'), 'short 名.pdf');
  assert.equal(nameOf('..'), '_');
});

test('a task keeps only the directory of its current ZIP, including a download running into it', t => {
  const { files, put } = setup(t);
  const old = put(['tasks', 'g', 's1', 'todo', '1', 'aa'], 'old.zip', true);
  const oldState = put(['tasks', 'g', 's1', 'fix', '2', 'bb'], 'fix.zip', true);
  const current = put(['tasks', 'g', 's1', 'fix', '3', 'cc'], 'new.zip', true);
  const partial = put(['tasks', 'g', 's1', 'fix', '3', 'cc'], 'x.part', true);
  const other = put(['tasks', 'g', 's2', 'todo', '1', 'aa'], 'other.zip', true);
  const deliverable = put(['tasks', 'g', 's1', 'final'], 'final.zip', false);
  files.pruneKept(['tasks', 'g', 's1'], current);
  assert.deepEqual(
    [old, oldState].map(f => f.exists),
    [false, false],
  );
  assert.deepEqual(
    [current, partial, other, deliverable].map(f => f.exists),
    [true, true, true, true],
  );
  assert.equal(old.parentDirectory.exists, false);
});

test('a task that is gone leaves no kept ZIPs behind', t => {
  const { files, put } = setup(t);
  const zip = put(['tasks', 'g', 's1', 'todo', '1', 'aa'], 'a.zip', true);
  files.pruneKept(['tasks', 'g', 's1'], null);
  assert.equal(zip.exists, false);
  files.pruneKept(['tasks', 'g', 'never-downloaded'], null);
});

test('an explicit sign-out removes only that account’s downloads and staged uploads', t => {
  const { files, put, setAccount } = setup(t);
  const mine = [
    put(['tasks', 'g', 's1'], 'a.zip', true),
    put(['transfers'], 'u.zip', true),
    put(['chat', 'c'], 'v.audio', false),
  ];
  setAccount('a2');
  const theirs = put(['tasks', 'g', 's1'], 'a.zip', true);
  setAccount('a1');
  files.forgetAccountFiles();
  assert.deepEqual(
    mine.map(f => f.exists),
    [false, false, false],
  );
  assert.equal(theirs.exists, true);
  files.forgetAccountFiles();
});

test('what was looked at goes with an explicit sign-out: pictures and pages of the site', t => {
  const { files, root } = setup(t);
  const put = (...parts) => {
    const file = path.join(root, 'cache', ...parts);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, 'x');
    return () => fs.existsSync(file);
  };
  const picture = put('image_cache', 'v2', '1', 'a.cnt');
  const page = put('WebView', 'Default', 'HTTP Cache', 'b');
  const iPhone = put('cn.model3d.mobile', 'Cache.db');
  const font = put('ExponentAsset-1.ttf');
  const update = put('updates', 'app.apk');
  files.forgetAccountFiles();
  assert.deepEqual([picture(), page(), iPhone(), font(), update()], [false, false, true, true, true]);
  files.forgetSeen(true);
  assert.deepEqual([iPhone(), font(), update()], [false, true, true], 'its database is closed when the app starts');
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

test('a refused download says so with the status, and the words tell an expired file from a lost connection', async () => {
  class ApiError extends Error {
    constructor(status, code) {
      super(code);
      this.status = status;
    }
  }
  let said = '';
  // what the site answers when the app asks for the reason
  let reason = '';
  const { download } = service('files', {
    './api': {
      ApiError,
      sessionId: () => 1,
      checkSession() {},
      freshToken: async () => 'a',
      authHeaders: () => ({}),
      refusal: async (path, status) => {
        assert.equal(path, '/f');
        return Object.assign(new ApiError(status, reason || `http-${status}`), { code: `http-${status}` });
      },
    },
    './config': site,
    'expo-sharing': {},
    'expo-crypto': { randomUUID: () => 'temporary' },
    'expo-file-system': {
      File: class {
        exists = false;
        static async downloadFileAsync() {
          throw new Error(said);
        }
      },
    },
  });
  let online = true;
  const { fileErrorText } = service('fileErrors', {
    './api': { ApiError },
    './i18n': { t: { fileGone: 'gone', error: 'wrong', network: 'offline', fileFailed: 'again' }, w: key => key },
    './online': { connected: () => online },
  });
  const words = async message => {
    said = message;
    return fileErrorText(await download('/f', { parentDirectory: {} }).catch(e => e));
  };
  assert.equal(await words('Unable to download a file: response has status: 410'), 'chat.Messages.fileExpired');
  assert.equal(await words('Unable to download a file: response has status 404'), 'gone');
  assert.equal(await words('Unable to download a file: response has status: 500'), 'wrong');
  assert.equal(await words('timeout'), 'again');
  assert.equal(await words('Invalid download'), 'wrong');
  reason = 'Read the project guide first';
  assert.equal(await words('response has status: 403'), 'Read the project guide first', "the site's own reason");
  online = false;
  assert.equal(await words('Unable to resolve host'), 'offline');
});

test('the file of a deleted message goes, those of the other messages stay', t => {
  const { files, put } = setup(t);
  const [one, two, other] = [
    put(['chat', 'c1', '1'], 'a.pdf'),
    put(['chat', 'c1', '2'], 'b.pdf'),
    put(['chat', 'c2', '1'], 'c.pdf'),
  ];
  files.forgetDownloads(['chat', 'c1'], ['1', '7']);
  files.forgetDownloads(['chat', 'never opened'], ['1']);
  assert.deepEqual([one.exists, two.exists, other.exists], [false, true, true]);
  files.forgetDownloads(['chat', 'c1']);
  assert.deepEqual([two.exists, other.exists], [false, true]);
});
