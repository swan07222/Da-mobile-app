// Signing in, joining, and who is signed in.
import { Platform } from 'react-native';
import { currentSite } from '../config';
import { ApiError } from './errors';
import { authRequest, json, raw, readJson } from './http';
import { api } from './request';
import { type Account, keep, refresh, remember, type Tokens } from './session';
import { checkSession, ownerId, sessionId } from './state';

/** Is there a Model3D platform at the current address? */
export async function probe(site = currentSite()): Promise<boolean> {
  try {
    const r = await raw(`/api/v1/app/release?platform=${Platform.OS}`, { timeoutMs: 10000 }, site);
    return r.ok && (await readJson(r))?.ok === true;
  } catch {
    return false;
  }
}

export type SignInResult = { account: Account } | { pendingToken: string };

async function authenticate(step: 'login' | 'join', data: unknown): Promise<SignInResult> {
  const id = sessionId();
  const r = await authRequest(step, data);
  const body = await readJson(r);
  checkSession(id);
  if (body?.error === 'two-factor-required' && typeof body.pendingToken === 'string' && body.pendingToken) {
    return { pendingToken: body.pendingToken };
  }
  if (!r.ok || !body?.accessToken) throw new ApiError(r.status, body?.error || 'failed', body?.message);
  return { account: await keep(body, id, true) };
}

export const signIn = (email: string, password: string) => authenticate('login', { email, password });
// A new account signs in at once, as a login does. The login's field is still called email: it carries the account name
export const join = (account: string, name: string, password: string, note: string) =>
  authenticate('join', { account, name, password, note: note || undefined });

export async function twoFactor(pendingToken: string, code: string): Promise<Account> {
  const id = sessionId();
  return keep(await json<Tokens>(await authRequest('two-factor', { pendingToken, code })), id, true);
}

/** Who is signed in now (a waiting account asks this until an admin decides) */
export async function me(): Promise<Account> {
  const id = sessionId();
  const { account } = await api<{ account: Account }>('/api/v1/auth/me');
  checkSession(id);
  if (!account || account.id !== ownerId()) throw new ApiError(401, 'account-changed');
  void remember(account);
  return account;
}

/** The account as the site confirms it now. When the site cannot be reached this throws, and lastAccount says who it was */
export async function resume(): Promise<Account | null> {
  const id = sessionId();
  if (!(await refresh())) return null;
  checkSession(id);
  return me();
}
