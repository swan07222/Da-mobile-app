// Files from the platform: downloaded with the sign-in into the app's own storage, then handed to the phone's share sheet,
// where the person opens them with an app or saves them (Files, a cloud drive, a chat app…)
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { authHeaders, freshToken } from './api';
import { currentSite } from './config';

/** A file name that is safe on the phone */
export const safeName = (name: string) => (String(name || 'file').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150) || 'file');

/** The place a download of `folder` / `name` goes (documents: kept until the app removes it; cache: the phone may clear it) */
export function localFile(folder: string, name: string, keep = false): File {
  const dir = new Directory(keep ? Paths.document : Paths.cache, folder);
  if (!dir.exists) dir.create({ intermediates: true });
  return new File(dir, safeName(name));
}

/**
 * Downloads a signed-in address of the platform to target (replacing an older copy). onProgress: 0..1.
 * A partial file left by a failed download is removed.
 */
export async function download(path: string, target: File, onProgress?: (p: number) => void, signal?: AbortSignal): Promise<File> {
  await freshToken();
  if (target.exists) target.delete();
  try {
    const f = await File.downloadFileAsync(currentSite() + path, target, {
      headers: authHeaders(), idempotent: true, signal,
      onProgress: (p) => { if (onProgress && p.totalBytes > 0) onProgress(p.bytesWritten / p.totalBytes); },
    });
    // a signed-out or refused download is answered with a page, not the file
    const head = f.size < 4096 ? await f.text().catch(() => '') : '';
    if (/^\s*(<!DOCTYPE|<html|\{"ok":false|Forbidden|404 Not Found)/i.test(head)) {
      f.delete();
      throw new Error('refused');
    }
    return f;
  } catch (e) {
    if (target.exists) { try { target.delete(); } catch { /* gone already */ } }
    throw e;
  }
}

/** Hands a downloaded file to the share sheet (open with an app, or save it) */
export async function share(file: File, title: string) {
  await Sharing.shareAsync(file.uri, { dialogTitle: title });
}
