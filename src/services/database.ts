// SQLite holds device preferences and unfinished transfer receipts only.
// Business data, roles, message bodies and credentials never go into these tables.
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import { z } from 'zod';
import { accountId } from './api';
import { currentSite } from './config';
import type { Transfer } from './tasks/transfers';

let connection: SQLiteDatabase | undefined;
function db() {
  if (connection) return connection;
  const sql = openDatabaseSync('model3d-device.db');
  try {
    sql.execSync('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 2500;');
    const version = sql.getFirstSync<{ user_version: number }>('PRAGMA user_version')?.user_version;
    if (version === undefined) throw new Error('Cannot read device database version');
    if (version > 1) throw new Error('Unsupported device database version');
    if (version === 0)
      sql.withTransactionSync(() =>
        sql.execSync(`
      CREATE TABLE preferences(scope TEXT NOT NULL, name TEXT NOT NULL, value TEXT NOT NULL,
        PRIMARY KEY(scope, name));
      CREATE TABLE transfers(scope TEXT NOT NULL, org TEXT NOT NULL, task TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('upload','download')), token TEXT NOT NULL,
        updated INTEGER NOT NULL, data TEXT NOT NULL,
        PRIMARY KEY(scope, org, task, kind), UNIQUE(scope, token));
      CREATE INDEX recent ON transfers(scope, updated DESC);
      PRAGMA user_version = 1;
    `),
      );
    connection = sql;
    return sql;
  } catch (error) {
    sql.closeSync();
    throw error;
  }
}
const scope = () => JSON.stringify([currentSite(), accountId()]);
export function preference(name: string) {
  return db().getFirstSync<{ value: string }>('SELECT value FROM preferences WHERE scope=? AND name=?', scope(), name)
    ?.value;
}
export function savePreference(name: string, value: string) {
  db().runSync('INSERT OR REPLACE INTO preferences(scope,name,value) VALUES(?,?,?)', scope(), name, value);
}

const schema = z.object({
  key: z.string().uuid(),
  org: z.string().min(1),
  id: z.string().min(1),
  title: z.string(),
  tab: z.enum(['todo', 'fix', 'review', 'approved', 'final']),
  kind: z.enum(['upload', 'download']),
  name: z.string(),
  size: z.number().int().nonnegative(),
  modified: z.number().finite(),
  updated: z.number().finite(),
  received: z.number().int().nonnegative(),
  checking: z.string().optional(),
});

export function putTransfer(entry: Transfer) {
  const value = schema.parse(entry);
  db().runSync(
    `INSERT INTO transfers(scope,org,task,kind,token,updated,data) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(scope,org,task,kind) DO UPDATE SET
    token=excluded.token,updated=excluded.updated,data=excluded.data`,
    scope(),
    value.org,
    value.id,
    value.kind,
    value.key,
    value.updated,
    JSON.stringify(value),
  );
}

export function migrateJournal(read: () => string | null) {
  if (preference('journal-v1')) return;
  const legacy = read();
  let entries: Transfer[] = [];
  try {
    const parsed: unknown = legacy ? JSON.parse(legacy) : [];
    entries = (Array.isArray(parsed) ? parsed : []).flatMap(item => valid(item) ?? []);
  } catch {
    /* an unreadable legacy journal has nothing to recover */
  }
  db().withTransactionSync(() => {
    for (const entry of entries.reverse()) putTransfer(entry);
    savePreference('journal-v1', 'done');
  });
  return legacy !== null;
}

function valid(data: unknown): Transfer | undefined {
  const out = schema.safeParse(data);
  return out.success ? out.data : undefined;
}
// A row that no longer reads (damaged, or written by another version) is dropped on its own, never hiding the others.
function readRow(row: { id: number; data: string }): Transfer | undefined {
  let entry: Transfer | undefined;
  try {
    entry = valid(JSON.parse(row.data));
  } catch {
    /* not JSON */
  }
  if (!entry) db().runSync('DELETE FROM transfers WHERE rowid=?', row.id);
  return entry;
}

export function listTransfers(): Transfer[] {
  return db()
    .getAllSync<{ id: number; data: string }>(
      'SELECT rowid AS id, data FROM transfers WHERE scope=? ORDER BY updated DESC',
      scope(),
    )
    .flatMap(row => readRow(row) ?? []);
}
export function getTransfer(org: string, task: string, kind: string) {
  const row = db().getFirstSync<{ id: number; data: string }>(
    'SELECT rowid AS id, data FROM transfers WHERE scope=? AND org=? AND task=? AND kind=?',
    scope(),
    org,
    task,
    kind,
  );
  return row ? readRow(row) : undefined;
}
export function clearTransfers() {
  db().runSync('DELETE FROM transfers WHERE scope=?', scope());
}
export function removeTransfer(token: string) {
  db().runSync('DELETE FROM transfers WHERE scope=? AND token=?', scope(), token);
}
