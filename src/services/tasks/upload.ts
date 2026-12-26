// Result upload for a shot, the way the website's workbench sends it (website frontend/app/src/core/upload.ts and
// areas/workbench/QuickUpload.tsx): resumable, in pieces, so a dropped connection carries on from the last piece.
//   POST {org}/work/tasks/:id/uploads  form { packName, packSize, packModified, packHead }  → { id, received, chunk }
//        packHead: SHA-256 (hex) of the file's first MB: the upload stays bound to this file
//   PUT  …/uploads/:uid/pack?offset=N  the raw bytes of one piece, X-Piece-SHA256 → { received }; 409 { received }: go on from there
//   POST …/uploads/:uid/finish                                         → { state, ok, text }
//   GET  …/uploads/:uid                                                 → { state, ok, text } while the server checks it
import * as Crypto from 'expo-crypto';
import { File } from 'expo-file-system';
import { ApiError, api, checkSession, readJson, request, sessionId, uploadResponse } from '../api';
import { encodeForm, FORM_TYPE } from '../form';
import { finalStatus, MAX_TRIES, sleep, WAITS } from './retry';

const MIB = 1024 * 1024;
const HEAD_BYTES = MIB;

export class Stopped extends Error {}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes: Uint8Array<ArrayBuffer>) =>
  hex(await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes));

export type Pick = { uri: string; name: string; size: number; modified: number };
type Progress = { received: number; total: number; retryIn?: number; resumedFrom?: number };
type Result = { state: string; ok?: boolean; text?: string };

/** Sends the picked ZIP as the shot's result, see sendInPieces */
export const uploadResult = (
  org: string,
  taskId: string,
  pick: Pick,
  signal: AbortSignal,
  onProgress: (p: Progress) => void,
  beforeFinish?: (id: string) => void,
) =>
  sendInPieces(
    `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(taskId)}/uploads`,
    pick,
    signal,
    onProgress,
    beforeFinish,
  );

/**
 * Sends a file to an address with this protocol (a shot's result; a brief's sample, website briefs/routes/sample-uploads.js). Resolves with the server's answer at finish ('queued' / 'checking': the check
 * runs on the server; 'done' with ok). Throws Stopped (signal aborted) or ApiError (refused, with the server's reason).
 */
export async function sendInPieces(
  base: string,
  pick: Pick,
  signal: AbortSignal,
  onProgress: (p: Progress) => void,
  beforeFinish?: (id: string) => void,
  /** Fields sent with the finish */
  finish?: Record<string, string>,
): Promise<Result & { id: string }> {
  const session = sessionId();
  const active = () => {
    if (signal.aborted) throw new Stopped();
    checkSession(session);
  };
  active();
  const file = new File(pick.uri);
  const size = pick.size || file.size;
  if (!Number.isSafeInteger(size) || size < 1 || (file.size !== undefined && file.size !== size))
    throw new ApiError(409, 'invalid-file');
  const handle = file.open();
  const read = async (length: number) => {
    const bytes = await handle.readBytes(length);
    if (bytes.length !== length) throw new ApiError(409, 'incomplete-file');
    return bytes;
  };
  try {
    handle.offset = 0;
    const head = await sha256(await read(Math.min(HEAD_BYTES, size)));
    const form = {
      packName: pick.name,
      packSize: String(size),
      packModified: String(pick.modified || 0),
      packHead: head,
    };
    active();
    const start = await api<{ id: string; received: number; chunk: number }>(base, {
      method: 'POST',
      signal,
      body: encodeForm(form),
      headers: FORM_TYPE,
    });
    active();
    let done = start.received;
    if (
      typeof start.id !== 'string' ||
      !/^[a-zA-Z0-9_-]+$/.test(start.id) ||
      !Number.isSafeInteger(done) ||
      done < 0 ||
      done > size
    )
      throw new ApiError(409, 'invalid-upload');
    const chunk = Math.max(256 * 1024, Math.min(Math.floor(Number(start.chunk) || 8 * MIB), 32 * MIB));
    onProgress({ received: done, total: size, resumedFrom: done || undefined });
    let tries = 0;
    let highest = done;
    let stalled = 0;
    let lost = false;
    while (done < size) {
      active();
      const from = done;
      handle.offset = from;
      const piece = await read(Math.min(chunk, size - from));
      const sum = await sha256(piece);
      active();
      let status = 0;
      let received: number | undefined;
      let said = '';
      try {
        // Writes are held back while the app believes it is offline, and only an answer to a read ends that: ask for a
        // little before sending a whole piece again.
        if (lost) await request('/api/v1/auth/me', { signal });
        const r = await request(`${base}/${start.id}/pack?offset=${from}`, {
          method: 'PUT',
          signal,
          body: piece,
          timeoutMs: 5 * 60e3,
          headers: { 'Content-Type': 'application/octet-stream', 'X-Piece-SHA256': sum },
        });
        status = r.status;
        const b = (await readJson(r)) ?? {};
        received = typeof b?.received === 'number' ? b.received : undefined;
        if (typeof b?.error === 'string') said = b.error;
      } catch (e) {
        // No answer, or not all of it: the piece may have arrived all the same, and then the next answer says from where to
        // go on. Being signed out or refused is final.
        active();
        if (e instanceof ApiError && finalStatus(e.status)) throw e;
        status = 0;
      }
      active();
      lost = status === 0;
      if (status === 200 || status === 409) {
        if (
          received === undefined ||
          !Number.isSafeInteger(received) ||
          received < 0 ||
          received > size ||
          (status === 200 && received !== from + piece.length)
        )
          throw new ApiError(409, 'invalid-offset');
        stalled = received > highest ? 0 : stalled + 1;
        if (stalled > 3) throw new ApiError(409, 'piece', said || undefined);
        highest = Math.max(highest, received);
        done = received;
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
    active();
    beforeFinish?.(start.id);
    active();
    const end = await uploadResponse<Result>(`${base}/${start.id}/finish`, {
      method: 'POST',
      signal,
      ...(finish && { body: encodeForm(finish), headers: FORM_TYPE, timeoutMs: 5 * 60e3 }),
    });
    return { ...end, id: start.id };
  } catch (error) {
    if (signal.aborted) throw new Stopped();
    throw error;
  } finally {
    try {
      handle.close();
    } catch {
      /* closed */
    }
  }
}

/** Where a finished upload's check stands (polled while the screen is open) */
const uploadState = (org: string, taskId: string, id: string, signal?: AbortSignal) =>
  uploadResponse<Result>(
    `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(taskId)}/uploads/${encodeURIComponent(id)}`,
    { signal },
  );

const POLL_INTERVAL_MS = 5000;
const MAX_POLLS = 120;

// A lost finish response leaves the journal intact. Polling never resubmits the upload.
export async function pollReceipt(org: string, task: string, id: string, signal: AbortSignal, initial?: Result) {
  const session = sessionId();
  const read = () => {
    if (signal.aborted) throw new Stopped();
    checkSession(session);
    return uploadState(org, task, id, signal);
  };
  let result = initial ?? (await read());
  for (let i = 0; i < MAX_POLLS && (result.state === 'checking' || result.state === 'queued'); i++) {
    await sleep(POLL_INTERVAL_MS, signal);
    result = await read();
  }
  return result;
}
