// Files from the platform: downloaded with the sign-in into the app's own storage, then handed to the phone's share sheet,
// where the person opens them with an app or saves them (Files, a cloud drive, a chat app…)

import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { accountId, authHeaders, checkSession, freshToken, sessionId } from './api';
import { currentSite } from './config';

/** A file name that is safe on the phone */
function safeName(name: string) {
  const cleaned = String(name || 'file').replace(/[\\/:*?"<>|%#]/g, '_');
  return (
    Array.from(cleaned, ch => (ch.charCodeAt(0) < 32 ? '_' : ch))
      .join('')
      .slice(0, 150)
      .replace(/^\.+$/, '_') || 'file'
  );
}

// Encode each identifier separately, including separators and dot segments.
const segment = (value: string) =>
  'v-' + value.replace(/[^a-zA-Z0-9-]/g, ch => '_' + ch.charCodeAt(0).toString(16) + '_');
/** This account's folder for downloads: kept ones (task ZIPs, staged uploads) in documents, the rest in the cache */
function accountFolder(keep: boolean, folder: string[] = []) {
  const scope = [currentSite(), accountId(), ...folder].map(segment);
  return new Directory(keep ? Paths.document : Paths.cache, 'downloads', ...scope);
}

export function localFile(folder: string[], name: string, keep = false): File {
  const dir = accountFolder(keep, folder);
  if (!dir.exists) dir.create({ intermediates: true });
  return new File(dir, safeName(name));
}

const bare = (uri: string) => uri.replace(/\/+$/, '');

// Expo produces disposable copies in these cache directories. Never delete a picker
// original, a staged task in Documents, or another cache entry such as the updater APK.
const uploadFolders = ['Audio', 'ExpoAudio', 'DocumentPicker', 'ImagePicker'];
export function discardUpload(uri?: string) {
  if (!uri?.startsWith('file://')) return;
  try {
    const file = new File(uri);
    const parent = bare(file.parentDirectory.uri);
    if (uploadFolders.some(name => parent === bare(new Directory(Paths.cache, name).uri)) && file.exists) file.delete();
  } catch {
    // Retry orphan cleanup on sign-out and the next cold start.
  }
}

// Sample selections live only in the mounted UI. Unsent chat files have their own copy (chat/outbox.ts).
export function clearUploadCache() {
  for (const name of uploadFolders) {
    try {
      const dir = new Directory(Paths.cache, name);
      if (dir.exists) {
        for (const item of dir.list()) if (item instanceof File) discardUpload(item.uri);
      }
    } catch {
      // One unavailable directory must not prevent cleanup of the others.
    }
  }
}

/**
 * Deletes every kept file under folder except the directory holding keep (its current copy and a download into it running
 * now). With keep null, everything under folder goes. Older versions of a task's ZIP are never shown again once replaced.
 */
export function pruneKept(folder: string[], keep: File | null) {
  const root = accountFolder(true, folder);
  if (!root.exists) return;
  const kept = keep ? bare(keep.parentDirectory.uri) : '';
  // true when dir still holds the kept directory
  const visit = (dir: Directory): boolean => {
    let holds = false;
    for (const entry of dir.list()) {
      const uri = bare(entry.uri);
      if (entry instanceof Directory && kept && (uri === kept || (kept.startsWith(`${uri}/`) && visit(entry)))) {
        holds = true;
        continue;
      }
      entry.delete();
    }
    return holds;
  };
  if (!visit(root)) root.delete();
}

/** Removes everything this account downloaded or staged on the phone (an explicit sign-out) */
export function forgetAccountFiles() {
  for (const keep of [true, false]) {
    const dir = accountFolder(keep);
    if (dir.exists) dir.delete();
  }
}

export function validateHeader(bytes: Uint8Array, zip: boolean) {
  const head = String.fromCharCode(...bytes).replace(/^\xef\xbb\xbf/, '');
  // ZIP entries, empty archives and spanned archives each have a distinct four-byte signature.
  const zipSignature =
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6) || (bytes[2] === 7 && bytes[3] === 8));
  if (
    !bytes.length ||
    /^\s*(<!DOCTYPE|<html|\{\s*"ok"\s*:\s*false|Forbidden|404 Not Found)/i.test(head) ||
    (zip && !zipSignature)
  ) {
    throw new Error('Invalid download');
  }
}

export type ExpectedFile = { size?: number; sha256?: string };
export async function matches(file: File, expected: ExpectedFile) {
  return (
    (expected.size === undefined || file.size === expected.size) &&
    (!expected.sha256 || (await file.digest('SHA-256')) === expected.sha256)
  );
}

/**
 * Downloads a signed-in address of the platform to target (replacing an older copy). onProgress: 0..1.
 * A partial file left by a failed download is removed.
 */
export async function download(
  path: string,
  target: File,
  onProgress?: (p: number) => void,
  signal?: AbortSignal,
  expected: ExpectedFile = {},
): Promise<File> {
  const session = sessionId();
  if (signal?.aborted) throw new Error('Cancelled');
  await freshToken();
  checkSession(session);
  if (signal?.aborted) throw new Error('Cancelled');
  const partial = new File(target.parentDirectory, randomUUID() + '.part');
  try {
    const f = await File.downloadFileAsync(currentSite() + path, partial, {
      headers: authHeaders(),
      idempotent: true,
      signal,
      onProgress: p => {
        if (onProgress && p.totalBytes > 0) onProgress(p.bytesWritten / p.totalBytes);
      },
    });
    const handle = f.open();
    try {
      validateHeader(await handle.readBytes(Math.min(f.size, 4096)), /\.zip$/i.test(target.name));
    } finally {
      handle.close();
    }
    checkSession(session);
    if (!(await matches(f, expected))) throw new Error('Invalid download');
    checkSession(session);
    if (signal?.aborted) throw new Error('Cancelled');
    await f.move(target, { overwrite: true });
    checkSession(session);
    return target;
  } catch (e) {
    try {
      if (partial.exists) partial.delete();
    } catch {
      /* gone already */
    }
    throw e;
  }
}

/** Hands a downloaded file to the share sheet (open with an app, or save it) */
export async function share(file: File, title: string) {
  await Sharing.shareAsync(file.uri, { dialogTitle: title });
}

/** React Native accepts a local file descriptor in addition to the DOM FormData types. */
export function appendFile(form: FormData, field: string, file: { uri: string; name: string; type: string }) {
  form.append(field, file as unknown as Blob);
}
