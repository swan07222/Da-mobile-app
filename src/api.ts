// The platform's API for the app. Signs in like the website's own API, as an app (X-M3D-Client header, no cookies): the
// refresh token is kept in the phone's secure storage (Android Keystore / iOS Keychain), the short access token in memory.
// A request answered 401 refreshes once (one refresh at a time for all requests) and is sent again.
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { currentSite } from './config';
import { lang } from './i18n';

const REFRESH_KEY = 'm3d.refresh';
const ACCOUNT_KEY = 'm3d.account'; // who signed in, for opening without network
export const appVersion = Application.nativeApplicationVersion || '1.0.0';
const os = Platform.OS === 'android' ? `Android ${Device.osVersion || ''}` : `${Device.osName || 'iOS'} ${Device.osVersion || ''}`;
export const clientHeaders: Record<string, string> = {
  'X-M3D-Client': `mobile/${appVersion}`,
  'User-Agent': `Model3D-Mobile/${appVersion} (${os.trim()}; ${Device.modelName || 'phone'})`,
  'Accept-Language': lang === 'zh' ? 'zh-CN' : 'en',
};

export type Account = { id: string; name: string; email: string; status?: string; roles: string[]; orgId: string; teamId?: string; mustSetPassword: boolean };
export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message || code); }
}

let access = '';
let accessUntil = 0; // ms: the access token is renewed a little before this (the site's pages send a signed-out request to /login)
let refreshing: Promise<boolean> | null = null;
let onSignedOut: () => void = () => {};
/** No answer, or the server's own failure (5xx): not a refused sign-in */
export const unreachable = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status >= 500);
export const setSignedOutHandler = (fn: () => void) => { onSignedOut = fn; };
export const accessToken = () => access;

async function raw(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 20000);
  try {
    return await fetch(currentSite() + path, {
      ...init, signal: ctrl.signal, credentials: 'omit',
      headers: { ...clientHeaders, Accept: 'application/json', ...(access ? { Authorization: `Bearer ${access}` } : {}), ...(init.headers as Record<string, string>) },
    });
  } catch {
    throw new ApiError(0, 'network');
  } finally {
    clearTimeout(timer);
  }
}

async function json<T>(r: Response): Promise<T> {
  const body = await r.json().catch(() => ({}));
  // { ok:false, error, message } from the API; the workbench answers { error: '<the reason in words>' }
  if (!r.ok || body?.ok === false) {
    const said = typeof body?.message === 'string' ? body.message : typeof body?.error === 'string' && !/^[a-z0-9_.-]+$/i.test(body.error) ? body.error : undefined;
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
async function keep(t: Tokens) {
  access = t.accessToken;
  accessUntil = Date.now() + Math.max(60, Number(t.expiresIn) || 900) * 1000 - 60000;
  if (t.refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, t.refreshToken);
  if (t.account) await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(t.account));
  return t.account;
}

/** Swap the kept refresh token for new tokens; false when the sign-in is over */
export function refresh(): Promise<boolean> {
  refreshing ||= (async () => {
    const token = await SecureStore.getItemAsync(REFRESH_KEY);
    if (!token) return false;
    try {
      const r = await raw('/api/v1/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken: token }), headers: { 'Content-Type': 'application/json' } });
      if (r.status === 401) { await forget(); onSignedOut(); return false; }
      await keep(await json<Tokens>(r));
      return true;
    } catch (e) {
      // offline, or the platform answering an error for a moment (a restart, a deploy): still signed in, tried again later
      if (unreachable(e)) throw e;
      return false;
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/** The access token, renewed first when it is about to run out (for downloads and images that send it themselves) */
export async function freshToken(): Promise<string> {
  if (!access || Date.now() >= accessUntil) {
    if (!(await refresh())) { onSignedOut(); throw new ApiError(401, 'signed-out'); }
  }
  return access;
}
export const authHeaders = () => ({ ...clientHeaders, Authorization: `Bearer ${access}` });

// A signed-out request to one of the site's pages is sent on to the sign-in page instead of a 401
const atSignIn = (r: Response) => /^https?:\/\/[^/]+\/login(?:[/?#]|$)/.test(r.url || '');

/** A signed-in request; refreshes the access token before it runs out and once more on 401 (or the sign-in page) */
export async function request(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  await freshToken();
  let r = await raw(path, init);
  if (r.status === 401 || atSignIn(r)) {
    if (await refresh()) r = await raw(path, init);
    else { onSignedOut(); throw new ApiError(401, 'signed-out'); }
    if (atSignIn(r)) throw new ApiError(401, 'signed-out');
  }
  return r;
}

/** A signed-in request: JSON in and out (or FormData) */
export async function api<T = any>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  const body = init.body;
  const headers = body && typeof body === 'string' ? { 'Content-Type': 'application/json', ...(init.headers as object) } : init.headers;
  return json<T>(await request(path, { ...init, headers }));
}

/** One of the site's pages as data (X-M3D-Page: 1 answers { page, title, props }): the same page the website shows */
export async function page<P = any>(path: string): Promise<{ page: string; title: string; props: P; shared?: unknown }> {
  const out = await api<{ page: string; title: string; props: P; shared?: unknown }>(path, { headers: { 'X-M3D-Page': '1' } });
  if (out.page === 'auth') throw new ApiError(401, 'signed-out');
  if (out.page === 'no-access') throw new ApiError(403, 'no-access');
  return out;
}

/**
 * A form the site's pages post (urlencoded fields or FormData with a file). The site answers with a redirect back to its page,
 * which carries the result in the address: ?ok= / ?msg= (done, with what it said) or ?err= (refused, the reason in words).
 */
export async function postForm(path: string, fields: Record<string, string> | FormData, timeoutMs = 30000): Promise<{ ok: string }> {
  const body = fields instanceof FormData ? fields : Object.entries(fields).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const headers = fields instanceof FormData ? undefined : { 'Content-Type': 'application/x-www-form-urlencoded' };
  const r = await request(path, { method: 'POST', body, headers, timeoutMs });
  const q = (r.url || '').split('#')[0].split('?')[1] || '';
  const params: Record<string, string> = {};
  for (const part of q.split('&')) {
    const i = part.indexOf('=');
    if (i > 0) { try { params[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1).replace(/\+/g, ' ')); } catch { /* not ours */ } }
  }
  if (params.err) throw new ApiError(r.status === 200 ? 400 : r.status, 'refused', params.err);
  if (!r.ok) {
    const said = await r.json().then((b) => (typeof b?.error === 'string' ? b.error : b?.message), () => undefined);
    throw new ApiError(r.status, `http-${r.status}`, said);
  }
  return { ok: params.ok || params.msg || '' };
}

export const post = <T = any>(path: string, data?: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(data ?? {}) });

/** Is there a Model3D platform at the current address? */
export async function probe(): Promise<boolean> {
  try {
    const r = await raw(`/api/v1/app/release?platform=${Platform.OS}`, { timeoutMs: 10000 });
    return r.ok && (await r.json()).ok === true;
  } catch {
    return false;
  }
}

export type SignInResult = { account: Account } | { pendingToken: string };
export async function signIn(email: string, password: string): Promise<SignInResult> {
  const r = await raw('/api/v1/auth/login', { method: 'POST', body: JSON.stringify({ email, password }), headers: { 'Content-Type': 'application/json' } });
  const body = await r.json().catch(() => ({}));
  if (body?.error === 'two-factor-required' && body.pendingToken) return { pendingToken: body.pendingToken };
  if (!r.ok || !body.accessToken) throw new ApiError(r.status, body?.error || 'failed', body?.message);
  return { account: await keep(body) };
}

export async function twoFactor(pendingToken: string, code: string): Promise<Account> {
  const r = await raw('/api/v1/auth/two-factor', { method: 'POST', body: JSON.stringify({ pendingToken, code }), headers: { 'Content-Type': 'application/json' } });
  return keep(await json<Tokens>(r));
}

// Sign-in by a code sent to the email address, and joining (a new account waits for an admin). Each step answers with the
// verifyToken the next one sends back; the code itself is checked by /code/verify, which signs in as /login does.
export type CodeStep = { verifyToken: string; sentTo: string };
const unsigned = async <T>(path: string, data: unknown) =>
  json<T>(await raw(path, { method: 'POST', body: JSON.stringify(data), headers: { 'Content-Type': 'application/json' } }));
export const codeStart = (email: string, verifyToken?: string) => unsigned<CodeStep>('/api/v1/auth/code', { email, verifyToken });
export const joinStart = (name: string, email: string, note: string, verifyToken?: string) => unsigned<CodeStep>('/api/v1/auth/join', { name, email, note, verifyToken });
export const codeResend = (verifyToken: string) => unsigned<CodeStep>('/api/v1/auth/code/resend', { verifyToken });
export async function codeVerify(verifyToken: string, code: string): Promise<SignInResult> {
  const r = await raw('/api/v1/auth/code/verify', { method: 'POST', body: JSON.stringify({ verifyToken, code }), headers: { 'Content-Type': 'application/json' } });
  const body = await r.json().catch(() => ({}));
  if (body?.error === 'two-factor-required' && body.pendingToken) return { pendingToken: body.pendingToken };
  if (!r.ok || !body.accessToken) throw new ApiError(r.status, body?.error || 'failed', body?.message);
  return { account: await keep(body) };
}

/** Who is signed in now (an account waiting for approval asks this until an admin decides) */
export async function me(): Promise<Account> {
  const { account } = await api<{ account: Account }>('/api/v1/auth/me');
  await SecureStore.setItemAsync(ACCOUNT_KEY, JSON.stringify(account));
  return account;
}

async function forget() {
  access = '';
  accessUntil = 0;
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync(ACCOUNT_KEY);
}

/**
 * At start: signed in still? (refresh token kept and accepted). Without network, the kept sign-in opens the app
 * (offline: true); the live connection signs in again when the network is back, and a refused sign-in signs out then.
 */
export async function resume(): Promise<{ account: Account; offline: boolean } | null> {
  try {
    if (!(await refresh())) return null;
    return { account: await me(), offline: false };
  } catch (e) {
    if (!unreachable(e)) return null;
    const kept = await SecureStore.getItemAsync(ACCOUNT_KEY);
    if (!kept || !(await SecureStore.getItemAsync(REFRESH_KEY))) return null;
    try { return { account: JSON.parse(kept) as Account, offline: true }; } catch { return null; }
  }
}

export async function signOut() {
  try { await raw('/api/v1/auth/logout', { method: 'POST', timeoutMs: 8000 }); } catch { /* signed out here anyway */ }
  await forget();
}
