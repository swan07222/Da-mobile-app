// Files from the platform: downloaded with the sign-in into the app's own storage, then handed to the phone's share sheet,
// where the person opens them with an app or saves them (Files, a cloud drive, a chat app…)
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { randomUUID } from 'expo-crypto';
import { accountId, authHeaders, freshToken, sessionId, checkSession } from './api';
import { currentSite } from './config';

/** A file name that is safe on the phone */
export function safeName(name: string) {
  const cleaned = String(name || 'file').replace(/[\\/:*?"<>|%#]/g, '_');
  return Array.from(cleaned, ch => ch.charCodeAt(0) < 32 ? '_' : ch).join('').slice(0, 150).replace(/^\.+$/, '_') || 'file';
}

// Encode each identifier separately, including separators and dot segments.
const segment = (value: string) => 'v-' + value.replace(/[^a-zA-Z0-9-]/g, ch => '_' + ch.charCodeAt(0).toString(16) + '_');
export function localFile(folder: string[], name: string, keep = false): File {
  const scope = [currentSite(), accountId(), ...folder].map(segment);
  const dir = new Directory(keep ? Paths.document : Paths.cache, 'downloads', ...scope);
  if (!dir.exists) dir.create({ intermediates: true });
  return new File(dir, safeName(name));
}

export function validateHeader(bytes: Uint8Array, zip: boolean) {
  const head = String.fromCharCode(...bytes).replace(/^\xef\xbb\xbf/, '');
  // ZIP entries, empty archives and spanned archives each have a distinct four-byte signature.
  const zipSignature = bytes[0] === 0x50 && bytes[1] === 0x4b &&
    ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6) || (bytes[2] === 7 && bytes[3] === 8));
  if (!bytes.length || /^\s*(<!DOCTYPE|<html|\{\s*"ok"\s*:\s*false|Forbidden|404 Not Found)/i.test(head)
      || (zip && !zipSignature)) {
    throw new Error('Invalid download');
  }
}

export type ExpectedFile = { size?: number; sha256?: string };
export async function matches(file: File, expected: ExpectedFile) {
  return (expected.size === undefined || file.size === expected.size)
    && (!expected.sha256 || await file.digest('SHA-256') === expected.sha256);
}

/**
 * Downloads a signed-in address of the platform to target (replacing an older copy). onProgress: 0..1.
 * A partial file left by a failed download is removed.
 */
export async function download(path: string, target: File, onProgress?: (p: number) => void, signal?: AbortSignal, expected: ExpectedFile = {}): Promise<File> {
  const session = sessionId();
  if (signal?.aborted) throw new Error('Cancelled');
  await freshToken();
  checkSession(session);
  if (signal?.aborted) throw new Error('Cancelled');
  const partial = new File(target.parentDirectory, randomUUID() + '.part');
  try {
    const f = await File.downloadFileAsync(currentSite() + path, partial, {
      headers: authHeaders(), idempotent: true, signal,
      onProgress: (p) => { if (onProgress && p.totalBytes > 0) onProgress(p.bytesWritten / p.totalBytes); },
    });
    const handle = f.open();
    try {
      validateHeader(await handle.readBytes(Math.min(f.size, 4096)), /\.zip$/i.test(target.name));
    } finally { handle.close(); }
    checkSession(session);
    if (!(await matches(f, expected))) throw new Error('Invalid download');
    checkSession(session);
    if (signal?.aborted) throw new Error('Cancelled');
    await f.move(target, { overwrite: true });
    checkSession(session);
    return target;
  } catch (e) {
    try { if (partial.exists) partial.delete(); } catch { /* gone already */ }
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
