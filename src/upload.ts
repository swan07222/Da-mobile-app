// Result upload for a shot, the way the website's workbench sends it (website frontend/app/src/core/upload.ts and
// areas/workbench/QuickUpload.tsx): resumable, in pieces, so a dropped connection carries on from the last piece.
//   POST {org}/work/tasks/:id/uploads  form { packName, packSize, packModified, packHead }  → { id, received, chunk }
//        packHead: SHA-256 (hex) of the file's first MB: the upload stays bound to this file
//   PUT  …/uploads/:uid/pack?offset=N  the raw bytes of one piece, X-Piece-SHA256 → { received }; 409 { received }: go on from there
//   POST …/uploads/:uid/finish                                         → { state, ok, text }
//   GET  …/uploads/:uid                                                 → { state, ok, text } while the server checks it
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { api, ApiError, request } from './api';

const HEAD_BYTES = 1024 * 1024;
// Waits after a dropped piece; the last one repeats until the network comes back (or the upload is stopped)
const WAITS = [3, 5, 10, 20, 30, 60];
const MAX_TRIES = 30;

export class Stopped extends Error {}

/** Answers that sending the same piece again cannot change (as the website: core/upload.ts finalStatus) */
const finalStatus = (status: number) => status === 507 || status === 413 || (status >= 400 && status < 500 && status !== 408 && status !== 429);

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes: Uint8Array<ArrayBuffer>) => hex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes));
const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); });
});

export type Pick = { uri: string; name: string; size: number; modified: number };
export type Progress = { received: number; total: number; retryIn?: number; resumedFrom?: number };
export type Result = { state: string; ok?: boolean; text?: string };

/**
 * Sends the picked ZIP as the shot's result. Resolves with the server's answer at finish ('queued' / 'checking': the check
 * runs on the server; 'done' with ok). Throws Stopped (signal aborted) or ApiError (refused, with the server's reason).
 */
export async function uploadResult(org: string, taskId: string, pick: Pick, signal: AbortSignal, onProgress: (p: Progress) => void): Promise<Result & { id: string }> {
  const base = `/${org}/work/tasks/${encodeURIComponent(taskId)}/uploads`;
  const file = new File(pick.uri);
  const size = pick.size || file.size;
  const handle = file.open();
  try {
    handle.offset = 0;
    const head = await sha256(await handle.readBytes(Math.min(HEAD_BYTES, size)));
    const form = { packName: pick.name, packSize: String(size), packModified: String(pick.modified || 0), packHead: head };
    const body = Object.entries(form).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    const start = await api<{ id: string; received: number; chunk: number }>(base, {
      method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    let done = Number(start.received) || 0;
    const chunk = Math.max(256 * 1024, Math.min(Number(start.chunk) || 8 * 1024 * 1024, 32 * 1024 * 1024));
    onProgress({ received: done, total: size, resumedFrom: done || undefined });
    let tries = 0;
    let same = 0;
    while (done < size) {
      if (signal.aborted) throw new Stopped();
      const from = done;
      handle.offset = from;
      const piece = await handle.readBytes(Math.min(chunk, size - from));
      const sum = await sha256(piece);
      if (signal.aborted) throw new Stopped();
      let status = 0;
      let received: number | undefined;
      let said = '';
      try {
        const r = await request(`${base}/${start.id}/pack?offset=${from}`, {
          method: 'PUT', body: piece as any, timeoutMs: 5 * 60e3,
          headers: { 'Content-Type': 'application/octet-stream', 'X-Piece-SHA256': sum },
        });
        status = r.status;
        const b = await r.json().catch(() => ({}));
        received = Number(b?.received);
        if (typeof b?.error === 'string') said = b.error;
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) throw e;
        status = 0; // dropped: waited for and sent again
      }
      if ((status === 200 || status === 409) && Number.isFinite(received)) {
        same = status === 409 && received === from ? same + 1 : 0;
        if (same > 3) throw new ApiError(409, 'piece', said || undefined);
        done = received!;
        tries = 0;
        onProgress({ received: done, total: size });
        continue;
      }
      if (finalStatus(status)) throw new ApiError(status, 'refused', said || undefined);
      tries += 1;
      if (tries > MAX_TRIES) throw new ApiError(0, 'network');
      const wait = WAITS[Math.min(tries - 1, WAITS.length - 1)];
      onProgress({ received: done, total: size, retryIn: wait });
      await sleep(wait * 1000, signal);
    }
    const end = await api<Result>(`${base}/${start.id}/finish`, { method: 'POST' });
    return { ...end, id: start.id };
  } finally {
    try { handle.close(); } catch { /* closed */ }
  }
}

/** Where a finished upload's check stands (polled while the screen is open) */
export const uploadState = (org: string, taskId: string, id: string) =>
  api<Result>(`/${org}/work/tasks/${encodeURIComponent(taskId)}/uploads/${encodeURIComponent(id)}`);
