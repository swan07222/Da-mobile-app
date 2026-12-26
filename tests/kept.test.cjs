// What the phone keeps for its person: answers of the site (cache.ts), typed words (drafts.ts), and what a sign-out would lose
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const service = require('./service.cjs');
const { memoryFile } = require('./helpers/files.cjs');

// expo-crypto's AES-GCM over node's
const sealed = {
  AESEncryptionKey: class Key {
    constructor(bytes) {
      this.bytes = bytes;
    }
    static async generate() {
      return new Key(crypto.randomBytes(32));
    }
    static async import(text) {
      return new Key(Buffer.from(text, 'base64'));
    }
    async encoded() {
      return this.bytes.toString('base64');
    }
  },
  AESSealedData: { fromCombined: bytes => bytes },
  async aesEncryptAsync(bytes, key) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key.bytes, iv);
    const out = Buffer.concat([iv, cipher.update(bytes), cipher.final(), cipher.getAuthTag()]);
    return { combined: async () => out };
  },
  async aesDecryptAsync(all, key) {
    const open = crypto.createDecipheriv('aes-256-gcm', key.bytes, all.subarray(0, 12));
    open.setAuthTag(all.subarray(-16));
    return Buffer.concat([open.update(all.subarray(12, -16)), open.final()]);
  },
};

function phone() {
  const disk = new Map();
  const secure = new Map();
  const state = { user: 'ann', session: 1, full: false };
  const File = memoryFile(disk, () => {
    if (state.full) throw new Error('disk full');
  });
  File.prototype.bytesSync = File.prototype.textSync;
  const boot = () =>
    service('cache', {
      'expo-crypto': sealed,
      'expo-secure-store': {
        getItemAsync: async k => secure.get(k) ?? null,
        setItemAsync: async (k, v) => void secure.set(k, v),
      },
      './api': {
        CACHE_KEY: 'key',
        sessionId: () => state.session,
        checkSession: id => {
          if (id !== state.session) throw new Error('signed-out');
        },
      },
      './files': { localFile: (folder, name) => new File([state.user, ...folder, name].join('/')) },
    });
  return { disk, secure, state, boot };
}

test('kept answers survive a restart, unreadable on the disk and without the key', async () => {
  const { disk, secure, state, boot } = phone();
  const app = boot();
  assert.equal(await app.keptAnswer('chats'), null);
  await app.keepAnswer('chats', { title: '项目群 secret' });
  assert.deepEqual([...disk.keys()], ['ann/answers/chats']);
  assert.ok(!disk.get('ann/answers/chats').includes('secret'));
  assert.deepEqual(await boot().keptAnswer('chats'), { title: '项目群 secret' });

  // the site ended the sign-in: the key is gone, and with a new one nothing old opens
  secure.clear();
  state.session = 2;
  assert.equal(await app.keptAnswer('chats'), null);
  await app.keepAnswer('chats', 'new');
  assert.equal(await app.keptAnswer('chats'), 'new');
  app.dropAnswer('chats');
  assert.equal(disk.size, 0);
});

test('a full or damaged disk, or a sign-out meanwhile, only means there is no answer', async () => {
  const { disk, state, boot } = phone();
  const app = boot();
  await app.keepAnswer('work', [1]);
  state.full = true;
  await app.keepAnswer('work', [2]);
  state.full = false;
  assert.deepEqual(await app.keptAnswer('work'), [1]);
  disk.set('ann/answers/work', crypto.randomBytes(60));
  assert.equal(await app.keptAnswer('work'), null);
  disk.clear();
  const late = app.keepAnswer('work', [3]);
  state.session = 2;
  state.user = 'bo';
  await late;
  assert.equal(disk.size, 0);
});

test('typed words are kept by place until sent, and a sign-out names what it would lose', () => {
  const disk = new Map();
  const File = memoryFile(disk);
  const files = { localFile: (folder, name) => new File([...folder, name].join('/')) };
  const boot = () => service('drafts', { './files': files });
  const drafts = boot();
  drafts.keepDraft('comment:1', 'too short a deadline');
  drafts.keepDraft('sample:1', 'v1');
  drafts.keepDraft('sample:1', '  ');
  assert.equal(boot().draftAt('comment:1'), 'too short a deadline');
  assert.equal(boot().draftAt('sample:1'), '');
  const { unsaved } = service('unsaved', {
    './chat/outbox': { unsentCount: () => ({ messages: 2, drafts: 1 }) },
    './drafts': boot(),
    './tasks/transfers': { pending: () => [{ kind: 'upload' }, { kind: 'download' }] },
  });
  assert.deepEqual(unsaved(), { uploads: 1, messages: 2, drafts: 2 });
  disk.set('drafts/typed.json', '{"a":');
  assert.equal(boot().draftCount(), 0);
});
