// Requests as the signed-in person: JSON, the site's pages as data, its forms and uploads.
import { currentSite } from '../config';
import { encodeForm, FORM_TYPE } from '../form';
import { changed, connected, onlineRead } from '../online';
import { ApiError } from './errors';
import { json, type Options, raw, reason } from './http';
import { freshToken, refresh } from './session';
import { accessToken, checkSession, passwordRequired, sessionId, signedOut } from './state';

// A signed-out request to one of the site's pages is sent on to the sign-in page instead of a 401
const atSignIn = (r: Response) => /^https?:\/\/[^/]+\/login(?:[/?#]|$)/.test(r.url || '');

/** A signed-in request; refreshes the access token before it runs out and once more on 401 (or the sign-in page) */
export async function request(path: string, init: Options = {}): Promise<Response> {
  const id = sessionId();
  const writing = !!init.method && init.method !== 'GET' && init.method !== 'HEAD';
  if (writing && !connected()) throw new ApiError(0, 'network');
  if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
  await freshToken();
  checkSession(id);
  const sent = accessToken();
  let r = await raw(path, init, currentSite(), sent);
  checkSession(id);
  if (r.status === 401 || atSignIn(r)) {
    if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
    // A sibling request may already have rotated the rejected bearer.
    if (sent === accessToken() && !(await refresh())) {
      checkSession(id);
      signedOut();
      throw new ApiError(401, 'signed-out');
    }
    checkSession(id);
    r = await raw(path, init, currentSite(), accessToken());
    checkSession(id);
    if (atSignIn(r)) throw new ApiError(401, 'signed-out');
  }
  if (writing && r.ok) changed();
  // Older accounts without a password may have mustSetPassword=false.
  if (path !== '/account/password' && /^https?:\/\/[^/]+\/account\/password(?:[?#]|$)/.test(r.url || '')) {
    passwordRequired();
    throw new ApiError(403, 'password-required');
  }
  return r;
}

/**
 * Why the site refuses a file. The phone's own downloader only passes on the number, so the first byte is asked for again to
 * hear the reason in words.
 */
export async function refusal(path: string, status: number, signal?: AbortSignal): Promise<ApiError> {
  const plain = new ApiError(status, `http-${status}`);
  try {
    const r = await request(path, { signal, headers: { Range: 'bytes=0-0' } });
    if (!r.ok) return new ApiError(r.status, `http-${r.status}`, await reason(r));
    r.body?.cancel().catch(() => {});
    return plain;
  } catch (e) {
    return e instanceof ApiError && e.status ? e : plain;
  }
}

/** A signed-in request: JSON in and out (or FormData) */
export async function api<T = unknown>(path: string, init: Options = {}): Promise<T> {
  const body = init.body;
  const headers =
    body && typeof body === 'string'
      ? { 'Content-Type': 'application/json', ...(init.headers as object) }
      : init.headers;
  const id = sessionId();
  const read = async () => {
    checkSession(id);
    const result = await json<T>(await request(path, { ...init, headers }));
    checkSession(id);
    return result;
  };
  if (init.method || init.signal || init.body || init.timeoutMs) return read();
  return onlineRead(id, path, !!(headers as Record<string, string>)?.['X-M3D-Page'], read);
}

// Upload checks use ok:false for completed rejections with displayable reasons.
export async function uploadResponse<T>(path: string, init?: RequestInit) {
  const id = sessionId();
  const result = await json<T>(await request(path, init), true);
  checkSession(id);
  return result;
}

/** One of the site's pages as data (X-M3D-Page: 1 answers { page, title, props }): the same page the website shows */
export async function page<P = unknown>(
  path: string,
): Promise<{ page: string; title: string; props: P; shared?: unknown }> {
  const out = await api<{ page: string; title: string; props: P; shared?: unknown }>(path, {
    headers: { 'X-M3D-Page': '1' },
  });
  if (out.page === 'auth') throw new ApiError(401, 'signed-out');
  if (out.page === 'no-access') throw new ApiError(403, 'no-access');
  // A reply that is not a page (an older server, a proxy's page) is a failed load the screen can retry, not data.
  if (!out.props || typeof out.props !== 'object') throw new ApiError(502, 'bad-page');
  return out;
}

/**
 * A form the site's pages post (urlencoded fields or FormData with a file). The site answers with a redirect back to its page,
 * which carries the result in the address: ?ok= / ?msg= (done, with what it said) or ?err= (refused, the reason in words). A form
 * that also serves the offline page answers the app in JSON instead (withdrawing an upload): message is what that said.
 */
export async function postForm(
  path: string,
  fields: Record<string, string> | FormData,
  timeoutMs = 30000,
): Promise<{ ok: string; message: string }> {
  const multipart = fields instanceof FormData;
  const body = multipart ? fields : encodeForm(fields);
  const headers = multipart ? undefined : FORM_TYPE;
  const r = await request(path, { method: 'POST', body, headers, timeoutMs });
  const q = (r.url || '').split('#')[0].split('?')[1] || '';
  const params: Record<string, string> = {};
  for (const part of q.split('&')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try {
        params[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' '));
      } catch {
        /* not ours */
      }
    }
  }
  if (params.err) throw new ApiError(r.status === 200 ? 400 : r.status, 'refused', params.err);
  if (!r.ok) throw new ApiError(r.status, `http-${r.status}`, await reason(r));
  const ok = params.ok || params.msg || '';
  const answer = ok ? null : await r.json().catch(() => null);
  return { ok, message: typeof answer?.message === 'string' ? answer.message : '' };
}

export const post = <T = unknown>(path: string, data?: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(data ?? {}) });
