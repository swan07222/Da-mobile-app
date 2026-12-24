// A task's ZIP to the phone. A dropped connection carries on from the bytes already there, now or when the person presses
// download again, and only when the site proves that the file is still the same one (the rule of the desktop app,
// Da-desktop-app/backend/transfers/files.js): the same whole size, and the same ETag, date, version and digest where it gave
// them. Anything else starts again from nothing. The clip of a new shot is packed while it is sent and always starts again.
import { DownloadTask, File } from 'expo-file-system';
import { ApiError, authHeaders, checkSession, freshToken, readJson, request, sessionId } from '../api';
import { currentSite } from '../config';
import { accept, type ExpectedFile } from '../files';
import { finalStatus, MAX_TRIES, sleep, WAITS } from './retry';

type Proof = { total: number; etag: string; modified: string; version: string; digest: string };
const strong = (etag: string) => /^"[\x21\x23-\x7e\x80-\xff]*"$/.test(etag);
const provable = (p: Proof) => !!(strong(p.etag) || p.modified || p.version || p.digest);
const sameFile = (a: Proof | null, b: Proof) =>
  !!a &&
  provable(a) &&
  a.total === b.total &&
  (!a.etag || a.etag === b.etag) &&
  (!a.modified || a.modified === b.modified) &&
  (!a.version || a.version === b.version) &&
  (!a.digest || !b.digest || a.digest === b.digest);

/** What the site has at this address now: one byte of it, for the headers. null when it cannot send part of the file */
async function ask(path: string, signal: AbortSignal): Promise<Proof | null> {
  const r = await request(path, { signal, headers: { Range: 'bytes=0-0', 'Accept-Encoding': 'identity' } });
  if (r.status !== 206) {
    if (r.ok) {
      // the whole file is coming: not wanted here
      r.body?.cancel().catch(() => {});
      return null;
    }
    if (r.status === 416) return null;
    const b = await readJson(r);
    throw new ApiError(r.status, `http-${r.status}`, typeof b?.error === 'string' ? b.error : undefined);
  }
  await r.arrayBuffer();
  const head = (name: string) => r.headers.get(name)?.trim() || '';
  const total = Number(/^bytes 0-0\/(\d+)$/i.exec(head('content-range'))?.[1]);
  const digest = head('x-content-sha256').toLowerCase();
  const proof = {
    total,
    etag: head('etag'),
    modified: Number.isFinite(Date.parse(head('last-modified'))) ? head('last-modified') : '',
    version: head('x-m3d-version'),
    digest: /^[0-9a-f]{64}$/.test(digest) ? digest : '',
  };
  return Number.isSafeInteger(total) && total > 0 && provable(proof) ? proof : null;
}

const remove = (f: File) => {
  if (f.exists) f.delete();
};
function noteOf(note: File): Proof | null {
  try {
    const p = JSON.parse(note.textSync());
    return p && typeof p === 'object' ? p : null;
  } catch {
    return null;
  }
}
/** The native downloader names the status only in its message */
const statusOf = (e: unknown) =>
  e instanceof ApiError
    ? e.status
    : Number(/(?:status: |HTTP )(\d{3})\b/.exec(e instanceof Error ? e.message : '')?.[1]) || 0;

type Options = {
  signal: AbortSignal;
  expected: ExpectedFile;
  /** The site has this ZIP as a stored file */
  stored: boolean;
  /** 0..1 */
  onProgress: (part: number) => void;
  /** The connection was lost: trying again in so many seconds */
  onRetry: (seconds: number) => void;
};

/** Resolves with target. What has arrived of a stored ZIP stays on the phone when it is stopped or the network stays away. */
export async function downloadZip(path: string, target: File, o: Options): Promise<File> {
  const { signal, stored } = o;
  const session = sessionId();
  const part = new File(target.parentDirectory, `${target.name}.part`);
  const note = new File(target.parentDirectory, `${target.name}.part.json`);
  const active = () => {
    if (signal.aborted) throw new Error('Cancelled');
    checkSession(session);
  };
  const forget = () => {
    remove(note);
    remove(part);
  };
  const progress = (p: { bytesWritten: number; totalBytes: number }) => {
    if (p.totalBytes > 0) o.onProgress(p.bytesWritten / p.totalBytes);
  };

  /** One go: from the bytes that are there when they are of this same file, else from the start */
  async function fetchOnce(): Promise<Proof | null> {
    const now = stored ? await ask(path, signal) : null;
    await freshToken();
    active();
    const from = now && part.exists && sameFile(noteOf(note), now) && part.size <= now.total ? part.size : 0;
    const headers: Record<string, string> = { ...authHeaders(), 'Accept-Encoding': 'identity' };
    if (!from) {
      forget();
      if (now) note.write(JSON.stringify(now));
      await File.downloadFileAsync(currentSite() + path, part, {
        headers,
        idempotent: true,
        signal,
        onProgress: progress,
      });
    } else if (now && from < now.total) {
      furthest = Math.max(furthest, from);
      // changed since it was asked: the site then sends the whole new file, which takes the place of the old bytes
      const check = strong(now.etag) ? now.etag : now.modified;
      if (check) headers['If-Range'] = check;
      const task = DownloadTask.fromSavable(
        { url: currentSite() + path, fileUri: part.uri, isDirectory: false, headers, resumeData: String(from) },
        { onProgress: progress },
      );
      // Paused rather than cancelled: a cancelled native task may never answer (Expo 58).
      const stop = () => {
        if (task.state === 'active') task.pause();
      };
      signal.addEventListener('abort', stop);
      try {
        await task.resumeAsync();
      } finally {
        signal.removeEventListener('abort', stop);
      }
    }
    active();
    if (now && part.size !== now.total) throw new Error('Unexpected length');
    return now;
  }

  let furthest = 0;
  let tries = 0;
  let proof: Proof | null;
  for (;;) {
    try {
      proof = await fetchOnce();
      break;
    } catch (e) {
      active();
      const status = statusOf(e);
      if (finalStatus(status)) throw e instanceof ApiError ? e : new ApiError(status, `http-${status}`);
      if (e instanceof Error && /ENOSPC|no space left/i.test(e.message)) throw e;
    }
    // The limit is for a connection that brings nothing. One that drops often but moves on may finish.
    const have = note.exists && part.exists ? part.size : 0;
    if (have > furthest) tries = 0;
    furthest = Math.max(furthest, have);
    if (++tries > MAX_TRIES) {
      if (!stored) forget();
      throw new ApiError(0, 'network');
    }
    const wait = WAITS[tries - 1];
    o.onRetry(wait);
    await sleep(wait * 1000, signal);
    active();
  }
  try {
    const done = await accept(
      part,
      target,
      { ...o.expected, sha256: o.expected.sha256 || proof?.digest },
      session,
      signal,
    );
    remove(note);
    return done;
  } catch (e) {
    // all of it is there and it is not the right file: nothing to carry on from
    if (!signal.aborted) forget();
    throw e;
  }
}
