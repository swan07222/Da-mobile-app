// One account-scoped journal for the task ZIPs that still need attention.
// File references are relative so sandbox relocation on iOS doesn't break recovery.
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import { checkSession, sessionId } from '../api';
import { clearTransfers, getTransfer, listTransfers, migrateJournal, putTransfer, removeTransfer } from '../database';
import { forgetAccountFiles, localFile } from '../files';
import type { WorkTab } from '../notify';
import type { Pick } from './upload';

export type TaskRef = { org: string; id: string; tab: WorkTab; title: string };
export type Transfer = TaskRef & {
  key: string;
  kind: 'upload' | 'download';
  name: string;
  size: number;
  modified: number;
  updated: number;
  received: number;
  checking?: string;
};

const journal = () => localFile(['transfers'], 'pending.json', true);
function staged(key: string) {
  if (!/^[0-9a-f-]{36}$/i.test(key)) throw new Error('Invalid transfer');
  return localFile(['transfers'], key + '.zip', true);
}

function migrate() {
  const imported = migrateJournal(() => {
    const file = journal();
    return file.exists ? file.textSync() : null;
  });
  if (imported) {
    try {
      journal().delete();
    } catch {
      /* committed marker prevents a second import */
    }
  }
}
export function pending(): Transfer[] {
  migrate();
  return listTransfers();
}

export function record(entry: Transfer) {
  migrate();
  putTransfer({ ...entry, updated: Date.now() });
}

export function discard(entry: Transfer) {
  migrate();
  removeTransfer(entry.key);
  if (entry.kind === 'upload') {
    const copy = staged(entry.key);
    if (copy.exists) copy.delete();
  }
}

/** An explicit sign-out: this account's unfinished transfers, staged copies and downloaded files leave the phone */
export function forgetAccount() {
  try {
    clearTransfers();
  } finally {
    forgetAccountFiles();
  }
}

export function lookup(task: { org: string; id: string }, kind: Transfer['kind']) {
  migrate();
  return getTransfer(task.org, task.id, kind);
}

export function startDownload(task: TaskRef, name: string) {
  const previous = lookup(task, 'download');
  const entry: Transfer = {
    ...task,
    key: previous?.key || randomUUID(),
    kind: 'download',
    name,
    size: 0,
    modified: 0,
    updated: Date.now(),
    received: 0,
  };
  record(entry);
  return entry;
}

export function restore(entry: Transfer): Pick | null {
  if (entry.kind !== 'upload') return null;
  const file = staged(entry.key);
  if (!file.exists || file.size !== entry.size) return null;
  return { uri: file.uri, size: file.size, modified: entry.modified, name: entry.name };
}

export async function prepare(task: TaskRef, pick: Pick) {
  const session = sessionId();
  const old = lookup(task, 'upload');
  if (old?.checking) throw new Error('Check the previous submission first');
  if (old && restore(old)?.uri === pick.uri) return old;
  const key = randomUUID();
  const copy = staged(key);
  const source = new File(pick.uri);
  if (!source.exists || !source.size) throw new Error('Missing ZIP');
  try {
    await source.copy(copy);
    checkSession(session);
    if (copy.size !== source.size) throw new Error('Incomplete ZIP');
    const entry: Transfer = {
      ...task,
      key,
      kind: 'upload',
      name: pick.name,
      size: copy.size,
      modified: pick.modified,
      updated: Date.now(),
      received: 0,
    };
    putTransfer(entry);
    if (old) {
      try {
        const previous = staged(old.key);
        if (previous.exists) previous.delete();
      } catch {
        /* best effort */
      }
    }
    return entry;
  } catch (error) {
    if (copy.exists) copy.delete();
    throw error;
  }
}
