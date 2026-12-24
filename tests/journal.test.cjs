const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { memoryFile } = require('./helpers/files.cjs');
const { sqliteService } = require('./helpers/database.cjs');

test('a pending ZIP survives restart and cannot be submitted again while awaiting a receipt', async () => {
  let user = 'one';
  const files = new Map([['original.zip', 'contents']]);
  const File = memoryFile(files);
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
