// One request to the site and reading its answer. Nothing here signs in or refreshes.
import { currentSite } from '../config';
import { setConnected } from '../online';
import { sitePath } from '../sitePath';
import { clientHeaders } from './client';
import { ApiError } from './errors';
import { sessionId } from './state';

export type Options = RequestInit & { timeoutMs?: number };
// A connection can die between the headers and the end of the body: reading it has a limit of its own.
const BODY_MS = 30000;
const aborts = new WeakMap<Response, () => void>();
/** The JSON body of an answer, undefined when it is not JSON; rejects with a network error when it stops arriving */
export async function readJson(r: Response) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new ApiError(0, 'network'));
      aborts.get(r)?.();
    }, BODY_MS);
  });
  try {
    return await Promise.race([r.json().catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** The reason in words of a refused answer's JSON. { error: 'some-code' } is for the app, not for the person */
function wordsOf(body: { message?: unknown; error?: unknown } | undefined): string | undefined {
  if (typeof body?.message === 'string') return body.message;
  return typeof body?.error === 'string' && !/^[a-z0-9_.-]+$/i.test(body.error) ? body.error : undefined;
}

const WORDS_MAX = 400;
/** What the site says in a refused answer: JSON with the reason in words, or plain text; undefined when it says nothing */
export async function reason(r: Response): Promise<string | undefined> {
  if (/^text\/plain/i.test(r.headers?.get('content-type') || '')) {
    const text = (await r.text().catch(() => '')).trim();
    return text && text.length <= WORDS_MAX ? text : undefined;
  }
  return wordsOf(await readJson(r).catch(() => undefined));
}

export async function raw(path: string, init: Options = {}, site = currentSite(), bearer = ''): Promise<Response> {
  // (a path of the site's own: the sign-in token goes to no other host)
  if (!sitePath(path)) throw new ApiError(404, 'invalid-path');
  const session = sessionId();
  const ctrl = new AbortController();
  const abort = () => ctrl.abort();
  if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
  init.signal?.addEventListener('abort', abort);
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 20000);
  try {
    // Expo 58 fetch rejects RN's { uri, name, type } parts. Use RN's XHR-backed
    // fetch for forms so native networking streams local files, including retries.
    const send: typeof fetch = init.body instanceof FormData ? require('whatwg-fetch').fetch : fetch;
    const response = await send(site + path, {
      ...init,
      signal: ctrl.signal,
      credentials: 'omit',
      headers: {
        ...clientHeaders,
        Accept: 'application/json',
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        ...(init.headers as Record<string, string>),
      },
    });
    if (session === sessionId() && site === currentSite() && response.status < 500) setConnected(true);
    aborts.set(response, abort);
    return response;
  } catch {
    if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
    if (session === sessionId() && site === currentSite()) setConnected(false);
    throw new ApiError(0, 'network');
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', abort);
  }
}

export async function json<T>(r: Response, uploadStatus = false): Promise<T> {
  const read = await readJson(r);
  if (read === undefined && r.ok && r.status !== 204) throw new ApiError(502, 'invalid-response');
  const body = read === undefined ? {} : read;
  // { ok:false, error, message } from the API; the workbench answers { error: '<the reason in words>' }
  if (!r.ok || (body?.ok === false && !(uploadStatus && typeof body.state === 'string'))) {
    const max = typeof body?.max === 'number' ? body.max : undefined;
    throw new ApiError(r.status, body?.error || `http-${r.status}`, wordsOf(body), max);
  }
  return body as T;
}

export function authRequest(step: string, data: unknown, site = currentSite(), timeoutMs?: number) {
  return raw(
    '/api/v1/auth/' + step,
    { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' }, timeoutMs },
    site,
  );
}
