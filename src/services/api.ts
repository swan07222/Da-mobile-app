// The platform's API for the app. Signs in like the website's own API, as an app (X-M3D-Client header, no cookies): the
// refresh token is kept in the phone's secure storage (Android Keystore / iOS Keychain), the short access token in memory.
// A request answered 401 refreshes once (one refresh at a time for all requests) and is sent again.
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import storage from 'expo-sqlite/kv-store';
import { Platform } from 'react-native';
import { currentSite } from './config';
import { changed, clearQueries, connected, onlineRead, setConnected } from './online';
import { lang } from './i18n';

const REFRESH_KEY = 'm3d.refresh';
const REFRESH_SITE_KEY = 'm3d.refreshSite';
// This contains no credentials. It must survive a failed SecureStore deletion.
const SIGNED_OUT = 'm3d.signedOut';
let restoreBlocked = false;
const ACCOUNT_KEY = 'm3d.account'; // legacy profile removed on sign-out
// No native version (a test or an unusual host): never claim a real release, so update checks offer the latest.
export const appVersion = Application.nativeApplicationVersion || '0.0.0';
export const appBuild = Platform.OS === 'android' ? Application.nativeBuildVersion || '' : '';
export const installedVersion = appBuild ? `${appVersion} (${appBuild})` : appVersion;
const os =
  Platform.OS === 'android'
    ? `Android ${Device.osVersion || ''}`
    : `${Device.osName || 'iOS'} ${Device.osVersion || ''}`;
export const clientHeaders: Record<string, string> = {
  'X-M3D-Client': `mobile/${appVersion}`,
  'User-Agent': `Model3D-Mobile/${appVersion} (${os.trim()}; ${Device.modelName || 'phone'})`,
  'Accept-Language': lang === 'zh' ? 'zh-CN' : 'en',
};

export type Account = {
  id: string;
  name: string;
  email: string;
  status?: string;
  roles: string[];
  orgId: string;
  teamId?: string;
  mustSetPassword: boolean;
};
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message || code);
  }
}

let generation = 0;
let owner = '';
export const sessionId = () => generation;
export function checkSession(id: number) {
  if (id !== generation) throw new ApiError(401, 'signed-out');
}
export function accountId() {
  if (!owner) throw new ApiError(401, 'signed-out');
  return owner;
}

// Logout must clear even writes already running in native storage.
let writes = Promise.resolve();
function persist(job: () => Promise<void>) {
  const result = writes.then(job);
  writes = result.catch(() => {});
  return result;
}
let access = '';
let accessUntil = 0; // ms: the access token is renewed a little before this (the site's pages send a signed-out request to /login)
let refreshing: Promise<boolean> | null = null;
let onSignedOut: () => void = () => {};
/** No answer, or the server's own failure (5xx): not a refused sign-in */
export const unreachable = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status >= 500);
let onPasswordRequired: () => void = () => {};
export const setPasswordHandler = (fn: () => void) => {
  onPasswordRequired = fn;
};
export const setSignedOutHandler = (fn: () => void) => {
  onSignedOut = fn;
};
export const accessToken = () => access;

type Options = RequestInit & { timeoutMs?: number };
async function raw(path: string, init: Options = {}, site = currentSite(), bearer = ''): Promise<Response> {
  const session = generation;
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
    if (session === generation && site === currentSite() && response.status < 500) setConnected(true);
    return response;
  } catch {
    if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
    if (session === generation && site === currentSite()) setConnected(false);
    throw new ApiError(0, 'network');
  } finally {
    clearTimeout(timer);
    init.signal?.removeEventListener('abort', abort);
  }
}

async function json<T>(r: Response, uploadStatus = false): Promise<T> {
  const body = await r.json().catch(() => {
    if (r.ok && r.status !== 204) throw new ApiError(502, 'invalid-response');
    return {};
  });
  // { ok:false, error, message } from the API; the workbench answers { error: '<the reason in words>' }
  if (!r.ok || (body?.ok === false && !(uploadStatus && typeof body.state === 'string'))) {
    const said =
      typeof body?.message === 'string'
        ? body.message
        : typeof body?.error === 'string' && !/^[a-z0-9_.-]+$/i.test(body.error)
          ? body.error
          : undefined;
    throw new ApiError(r.status, body?.error || `http-${r.status}`, said);
  }
  return body as T;
}

/** A failed request in words for the person: the server's own message, else a network or generic one */
export function errorText(e: unknown, network: string, generic = network): string {
  if (e instanceof ApiError) {
    if (e.status === 0) return network;
    if (e.message && e.message !== e.code) return e.message;
    return generic;
  }
  return generic;
}

type Tokens = { accessToken: string; expiresIn?: number; refreshToken?: string; account: Account };
async function keep(t: Tokens, id: number, login = false) {
  checkSession(id);
  if (
    typeof t?.accessToken !== 'string' ||
    !t.accessToken ||
    typeof t.account?.id !== 'string' ||
    !t.account.id ||
    (login && !t.refreshToken) ||
    (t.refreshToken && typeof t.refreshToken !== 'string')
  ) {
    throw new ApiError(502, 'invalid-session');
  }
  if (!login && owner && owner !== t.account.id) throw new ApiError(502, 'account-changed');
  const site = currentSite();
  if (login) {
    invalidate();
    id = generation;
  }
  await persist(async () => {
    checkSession(id);
    if (login) {
      // Never pair the previous server's token with a new origin if a write is interrupted.
      await SecureStore.deleteItemAsync(REFRESH_KEY);
      await SecureStore.deleteItemAsync(ACCOUNT_KEY);
    }
    await SecureStore.setItemAsync(REFRESH_SITE_KEY, site);
    if (t.refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, t.refreshToken);
    if (login) {
      checkSession(id);
      storage.removeItemSync(SIGNED_OUT);
      restoreBlocked = false;
    }
  });
  checkSession(id);
  owner = t.account.id;
  access = t.accessToken;
  accessUntil = Date.now() + Math.max(60, Number(t.expiresIn) || 900) * 1000 - 60000;
  return t.account;
}

/** Swap the kept refresh token for new tokens; false when the sign-in is over */
export function refresh(): Promise<boolean> {
  const id = generation;
  refreshing ||= (async () => {
    await writes;
    checkSession(id);
    if (restoreBlocked || storage.getItemSync(SIGNED_OUT) !== null) {
      // Retry interrupted cleanup, but never send the leftover token to the server.
      await persist(async () => {
        checkSession(id);
        await clearCredentials();
      }).catch(() => {});
      return false;
    }
    const [token, site] = await Promise.all([
      SecureStore.getItemAsync(REFRESH_KEY),
      SecureStore.getItemAsync(REFRESH_SITE_KEY),
    ]);
    checkSession(id);
    // Older installs have no origin marker. Bind them on successful renewal.
    if (!token || (site != null && site !== currentSite())) return false;
    try {
      const r = await authRequest('refresh', { refreshToken: token });
      checkSession(id);
      if (r.status === 401) {
        const cleared = forget();
        onSignedOut();
        await cleared;
        return false;
      }
      await keep(await json<Tokens>(r), id);
      return true;
    } catch (e) {
      // offline, or the platform answering an error for a moment (a restart, a deploy): still signed in, tried again later
      if (id !== generation) return false;
      if (e instanceof ApiError && !unreachable(e)) return false;
      throw e;
    }
  })().finally(() => {
    if (generation === id) refreshing = null;
  });
  return refreshing;
}

/** The access token, renewed first when it is about to run out (for downloads and images that send it themselves) */
export async function freshToken(): Promise<string> {
  const id = generation;
  if (!access || Date.now() >= accessUntil) {
    if (!(await refresh())) {
      checkSession(id);
      onSignedOut();
      throw new ApiError(401, 'signed-out');
    }
  }
  checkSession(id);
  return access;
}
export const authHeaders = () => ({ ...clientHeaders, Authorization: `Bearer ${access}` });

// A signed-out request to one of the site's pages is sent on to the sign-in page instead of a 401
const atSignIn = (r: Response) => /^https?:\/\/[^/]+\/login(?:[/?#]|$)/.test(r.url || '');

/** A signed-in request; refreshes the access token before it runs out and once more on 401 (or the sign-in page) */
export async function request(path: string, init: Options = {}): Promise<Response> {
  const id = generation;
  const writing = !!init.method && init.method !== 'GET' && init.method !== 'HEAD';
  if (writing && !connected()) throw new ApiError(0, 'network');
  if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
  await freshToken();
  checkSession(id);
  const sent = access;
  let r = await raw(path, init, currentSite(), sent);
  checkSession(id);
  if (r.status === 401 || atSignIn(r)) {
    if (init.signal?.aborted) throw new ApiError(0, 'cancelled');
    // A sibling request may already have rotated the rejected bearer.
    if (sent === access && !(await refresh())) {
      checkSession(id);
      onSignedOut();
      throw new ApiError(401, 'signed-out');
    }
    checkSession(id);
    r = await raw(path, init, currentSite(), access);
    checkSession(id);
    if (atSignIn(r)) throw new ApiError(401, 'signed-out');
  }
  if (writing && r.ok) changed();
  // Older accounts without a password may have mustSetPassword=false.
  if (path !== '/account/password' && /^https?:\/\/[^/]+\/account\/password(?:[?#]|$)/.test(r.url || '')) {
    onPasswordRequired();
    throw new ApiError(403, 'password-required');
  }
  return r;
}

/** A signed-in request: JSON in and out (or FormData) */
export async function api<T = unknown>(path: string, init: Options = {}): Promise<T> {
  const body = init.body;
  const headers =
    body && typeof body === 'string'
      ? { 'Content-Type': 'application/json', ...(init.headers as object) }
      : init.headers;
  const id = generation;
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
  const id = generation;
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
 * which carries the result in the address: ?ok= / ?msg= (done, with what it said) or ?err= (refused, the reason in words).
 */
export async function postForm(
  path: string,
  fields: Record<string, string> | FormData,
  timeoutMs = 30000,
): Promise<{ ok: string }> {
  const body =
    fields instanceof FormData
      ? fields
      : Object.entries(fields)
          .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
          .join('&');
  const headers = fields instanceof FormData ? undefined : { 'Content-Type': 'application/x-www-form-urlencoded' };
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
  if (!r.ok) {
    const said = await r.json().then(
      b => (typeof b?.error === 'string' ? b.error : b?.message),
      () => undefined,
    );
    throw new ApiError(r.status, `http-${r.status}`, said);
  }
  return { ok: params.ok || params.msg || '' };
}

export const post = <T = unknown>(path: string, data?: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(data ?? {}) });

/** Is there a Model3D platform at the current address? */
export async function probe(site = currentSite()): Promise<boolean> {
  try {
    const r = await raw(`/api/v1/app/release?platform=${Platform.OS}`, { timeoutMs: 10000 }, site);
    return r.ok && (await r.json()).ok === true;
  } catch {
    return false;
  }
}

export type SignInResult = { account: Account } | { pendingToken: string };
function authRequest(step: string, data: unknown) {
  return raw('/api/v1/auth/' + step, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json' },
  });
}

async function authenticate(step: 'login' | 'code/verify', data: unknown): Promise<SignInResult> {
  const id = generation;
  const r = await authRequest(step, data);
  const body = await r.json().catch(() => null);
  checkSession(id);
  if (body?.error === 'two-factor-required' && typeof body.pendingToken === 'string' && body.pendingToken) {
    return { pendingToken: body.pendingToken };
  }
  if (!r.ok || !body?.accessToken) throw new ApiError(r.status, body?.error || 'failed', body?.message);
  return { account: await keep(body, id, true) };
}

export const signIn = (email: string, password: string) => authenticate('login', { email, password });
export const codeVerify = (verifyToken: string, code: string) => authenticate('code/verify', { verifyToken, code });

export async function twoFactor(pendingToken: string, code: string): Promise<Account> {
  const id = generation;
  return keep(await json<Tokens>(await authRequest('two-factor', { pendingToken, code })), id, true);
}

// Sign-in by a code sent to the email address, and joining (a new account waits for an admin). Each step answers with the
// verifyToken the next one sends back; the code itself is checked by /code/verify, which signs in as /login does.
export type CodeStep = { verifyToken: string; sentTo: string };
async function codeStep(step: string, data: unknown) {
  const result = await json<CodeStep>(await authRequest(step, data));
  if (typeof result?.verifyToken !== 'string' || !result.verifyToken) throw new ApiError(502, 'invalid-response');
  return result;
}
export const codeStart = (email: string, verifyToken?: string) => codeStep('code', { email, verifyToken });
export const joinStart = (name: string, email: string, note: string, verifyToken?: string) =>
  codeStep('join', { name, email, note, verifyToken });
export const codeResend = (verifyToken: string) => codeStep('code/resend', { verifyToken });

/** Who is signed in now (an account waiting for approval asks this until an admin decides) */
export async function me(): Promise<Account> {
  const id = generation;
  const { account } = await api<{ account: Account }>('/api/v1/auth/me');
  checkSession(id);
  if (!account || account.id !== owner) throw new ApiError(401, 'account-changed');
  return account;
}

function invalidate() {
  generation++;
  clearQueries();
  refreshing = null;
  access = '';
  owner = '';
  accessUntil = 0;
}

async function clearCredentials() {
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync(REFRESH_SITE_KEY);
  await SecureStore.deleteItemAsync(ACCOUNT_KEY);
}

function forget(revoke?: (token: string | null) => void) {
  invalidate();
  restoreBlocked = true;
  try {
    storage.setItemSync(SIGNED_OUT, '1');
  } catch {
    // Still try deleting the credential if the independent marker store is unavailable.
  }
  return persist(async () => {
    if (revoke) {
      let token: string | null = null;
      try {
        token = await SecureStore.getItemAsync(REFRESH_KEY);
      } catch {
        // A live bearer still allows revocation without the saved token.
      }
      revoke(token);
    }
    await clearCredentials();
  });
}

/** Opening protected screens always requires a fresh server-confirmed account. */
export async function resume(): Promise<Account | null> {
  const id = generation;
  if (!(await refresh())) return null;
  checkSession(id);
  return me();
}

// The server voids a session only through a live access token (website auth.clearAccountSession). After a while in the
// background the kept one has run out, so renew it once with the stored refresh token just for the logout call.
async function logoutBearer(bearer: string, until: number, token: string | null, site: string): Promise<string> {
  if (bearer && Date.now() < until) return bearer;
  if (!token) return '';
  const r = await raw(
    '/api/v1/auth/refresh',
    {
      method: 'POST',
      body: JSON.stringify({ refreshToken: token }),
      headers: { 'Content-Type': 'application/json' },
      timeoutMs: 8000,
    },
    site,
  );
  const body = await r.json().catch(() => null);
  return r.ok && typeof body?.accessToken === 'string' ? body.accessToken : '';
}

export async function signOut() {
  // Block restoration before waiting for any pending credential writes.
  const site = currentSite();
  const [bearer, until] = [access, accessUntil];
  await forget(token => {
    lastLogout = logoutBearer(bearer, until, token, site)
      .then(async b => {
        if (b) await raw('/api/v1/auth/logout', { method: 'POST', timeoutMs: 8000 }, site, b);
      })
      .catch(() => {});
  });
}
let lastLogout: Promise<void> = Promise.resolve();
/** The server side of the last sign-out (tests wait for it) */
export const serverLogout = () => lastLogout;
