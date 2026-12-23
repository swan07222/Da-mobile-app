const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const service = require('./service.cjs');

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
