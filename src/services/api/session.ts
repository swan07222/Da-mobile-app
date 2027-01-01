// The platform's API for the app. Signs in like the website's own API, as an app (X-M3D-Client header, no session cookie): the
// refresh token is kept in the phone's secure storage (Android Keystore / iOS Keychain), the short access token in memory.
// A request answered 401 refreshes once (one refresh at a time for all requests) and is sent again.
import * as SecureStore from 'expo-secure-store';
import storage from 'expo-sqlite/kv-store';
import { currentSite } from '../config';
import { connected } from '../online';
import { sitePath } from '../sitePath';
import { clientHeaders } from './client';
import { ApiError, unreachable } from './errors';
import { authRequest, json, raw, readJson } from './http';
import {
  accessExpiry,
  accessToken,
  accessValid,
  blockRestore,
  checkSession,
  invalidate,
  isRestoreBlocked,
  ownerId,
  pendingWrites,
  persist,
  sessionId,
  setAccess,
  setOwner,
  shareRefresh,
  signedOut,
} from './state';

const REFRESH_KEY = 'm3d.refresh';
const REFRESH_SITE_KEY = 'm3d.refreshSite';
// This contains no credentials. It must survive a failed SecureStore deletion.
const SIGNED_OUT = 'm3d.signedOut';
/**
 * Sign-ins ended on this phone that the server has not heard of yet: their refresh tokens, in the same secure storage. They only
 * ever end those sessions (endSessions): nothing signs in with them.
 */
const ENDING_KEY = 'm3d.ending';
/** The last person on this phone signed out, or was signed out */
export const signedOutHere = () => isRestoreBlocked() || storage.getItemSync(SIGNED_OUT) !== null;
const ACCOUNT_KEY = 'm3d.account'; // legacy profile removed on sign-out
/** Who was signed in last and where, for opening the app without a connection */
const LAST_KEY = 'm3d.lastAccount';
/** Unlocks the answers kept on the phone (services/cache.ts). It goes with the sign-in, whoever ended it */
export const CACHE_KEY = 'm3d.cacheKey';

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

export type Tokens = { accessToken: string; expiresIn?: number; refreshToken?: string; account: Account };
export async function keep(t: Tokens, id: number, login = false) {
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
  if (!login && ownerId() && ownerId() !== t.account.id) throw new ApiError(502, 'account-changed');
  const site = currentSite();
  if (login) {
    invalidate();
    id = sessionId();
  }
  await persist(async () => {
    checkSession(id);
    if (login) {
      // Never pair the previous server's token with a new origin if a write is interrupted.
      await SecureStore.deleteItemAsync(REFRESH_KEY);
      await SecureStore.deleteItemAsync(ACCOUNT_KEY);
      await SecureStore.deleteItemAsync(CACHE_KEY);
    }
    await SecureStore.setItemAsync(REFRESH_SITE_KEY, site);
    if (t.refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, t.refreshToken);
    if (login) {
      checkSession(id);
      storage.removeItemSync(SIGNED_OUT);
      blockRestore(false);
    }
  });
  checkSession(id);
  void remember(t.account);
  setAccess(t.account.id, t.accessToken, Date.now() + Math.max(60, Number(t.expiresIn) || 900) * 1000 - 60000);
  return t.account;
}

let remembered = '';
/** Keeps the account for a start without a connection. Its own failure only costs that */
export async function remember(account: Account) {
  const id = sessionId();
  const text = JSON.stringify({ site: currentSite(), account });
  if (text === remembered) return;
  await persist(async () => {
    checkSession(id);
    await SecureStore.setItemAsync(LAST_KEY, text);
    remembered = text;
  }).catch(() => {});
}

/**
 * The account signed in last, when the site cannot be reached: its kept answers and files are shown, and every request still
 * needs the site's yes. null after a sign-out, for another site, or without a saved sign-in.
 */
export async function lastAccount(): Promise<Account | null> {
  const id = sessionId();
  try {
    if (signedOutHere()) return null;
    const [token, site, text] = await Promise.all([
      SecureStore.getItemAsync(REFRESH_KEY),
      SecureStore.getItemAsync(REFRESH_SITE_KEY),
      SecureStore.getItemAsync(LAST_KEY),
    ]);
    const kept = JSON.parse(text || 'null') as { site?: string; account?: Account } | null;
    if (!token || site !== currentSite() || kept?.site !== site) return null;
    const account = kept?.account;
    if (typeof account?.id !== 'string' || !account.id || !Array.isArray(account.roles)) return null;
    if (id !== sessionId() || (ownerId() && ownerId() !== account.id)) return null;
    setOwner(account.id);
    return account;
  } catch {
    return null;
  }
}

/** Swap the kept refresh token for new tokens; false when the sign-in is over */
export function refresh(): Promise<boolean> {
  return shareRefresh(async id => {
    await pendingWrites();
    checkSession(id);
    if (signedOutHere()) {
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
        signedOut();
        await cleared;
        return false;
      }
      await keep(await json<Tokens>(r), id);
      return true;
    } catch (e) {
      // offline, or the platform answering an error for a moment (a restart, a deploy): still signed in, tried again later
      if (id !== sessionId()) return false;
      // Only a 401 ends a sign-in. Any other refusal (429, a proxy's 403) says nothing about the saved token.
      if (e instanceof ApiError && !unreachable(e)) throw new ApiError(503, 'refresh-failed');
      throw e;
    }
  });
}

/** The access token, renewed first when it is about to run out (for downloads and images that send it themselves) */
export async function freshToken(): Promise<string> {
  const id = sessionId();
  if (!accessValid()) {
    if (!(await refresh())) {
      checkSession(id);
      signedOut();
      throw new ApiError(401, 'signed-out');
    }
  }
  checkSession(id);
  return accessToken();
}
export const authHeaders = () => ({ ...clientHeaders, Authorization: `Bearer ${accessToken()}` });
/**
 * An <Image> source for a picture of the site that only signed-in people may see. undefined while the access token has run
 * out: the site would answer with its sign-in page, and the picture would stay blank (ui/components/SiteImage.tsx waits).
 * Never for an address that is not a path of the site: the token goes to no other host (freshImage says that it failed).
 */
export const siteImage = (path: string) =>
  accessValid() && sitePath(path) ? { uri: currentSite() + path, headers: authHeaders() } : undefined;
/** Its address alone: the phone shows the picture it kept, if it did */
const keptImage = (path: string) => ({
  uri: currentSite() + path,
  headers: { ...clientHeaders, Authorization: '' },
});
/** The same, with the access token renewed first when it has run out. Without a connection: the one the phone kept */
export async function freshImage(path: string) {
  if (!sitePath(path)) throw new ApiError(404, 'invalid-path');
  if (!accessValid() && !connected()) return keptImage(path);
  try {
    await freshToken();
  } catch (e) {
    if (unreachable(e)) return keptImage(path);
    throw e;
  }
  return siteImage(path);
}

async function clearCredentials() {
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync(REFRESH_SITE_KEY);
  await SecureStore.deleteItemAsync(ACCOUNT_KEY);
  await SecureStore.deleteItemAsync(LAST_KEY);
  await SecureStore.deleteItemAsync(CACHE_KEY);
}

type Ending = { site: string; token: string };
const ENDINGS_MAX = 5;
async function endings(): Promise<Ending[]> {
  try {
    const list: unknown = JSON.parse((await SecureStore.getItemAsync(ENDING_KEY)) || '[]');
    return Array.isArray(list) ? list.filter(x => typeof x?.site === 'string' && typeof x?.token === 'string') : [];
  } catch {
    return [];
  }
}
/** Inside persist, so two changes never overwrite each other */
async function changeEndings(change: (list: Ending[]) => Ending[]) {
  const list = change(await endings());
  if (list.length) await SecureStore.setItemAsync(ENDING_KEY, JSON.stringify(list.slice(-ENDINGS_MAX)));
  else await SecureStore.deleteItemAsync(ENDING_KEY);
}

function forget(revoke?: (token: string | null) => void) {
  invalidate();
  remembered = '';
  blockRestore(true);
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
      const ended = token && { site: currentSite(), token };
      // Written before anything is asked: without a connection, or closed right away, the app tells the server later.
      if (ended) await changeEndings(list => [...list.filter(x => x.token !== ended.token), ended]).catch(() => {});
      revoke(token);
    }
    await clearCredentials();
  });
}

// The server voids a session only through a live access token (website auth.clearAccountSession). After a while in the
// background the kept one has run out, so renew it once with the stored refresh token just for the logout call.
/** True: the session is over on the server. False or a throw: to be tried again */
async function endOnServer(token: string | null, site: string, live = ''): Promise<boolean> {
  let bearer = live;
  if (!bearer) {
    if (!token) return true;
    const r = await authRequest('refresh', { refreshToken: token }, site, 8000);
    if (r.status === 401) return true;
    const body = await readJson(r);
    if (!r.ok || typeof body?.accessToken !== 'string') return false;
    bearer = body.accessToken;
  }
  return (await raw('/api/v1/auth/logout', { method: 'POST', timeoutMs: 8000 }, site, bearer)).ok;
}
const heard = (token: string) => persist(() => changeEndings(list => list.filter(x => x.token !== token)));

/** Tells the server of sign-outs it has not heard of. True: none is left */
export function endSessions(): Promise<boolean> {
  const run = lastLogout.then(async () => {
    await pendingWrites();
    let left = false;
    for (const { token, site } of await endings()) {
      try {
        if (await endOnServer(token, site)) await heard(token);
        else left = true;
      } catch {
        left = true;
      }
    }
    return !left;
  });
  lastLogout = run.then(
    () => {},
    () => {},
  );
  return run;
}

export async function signOut() {
  // Block restoration before waiting for any pending credential writes.
  const site = currentSite();
  const [bearer, until] = [accessToken(), accessExpiry()];
  await forget(token => {
    lastLogout = endOnServer(token, site, bearer && Date.now() < until ? bearer : '')
      .then(async over => {
        if (over && token) await heard(token);
      })
      .catch(() => {});
  });
}
let lastLogout: Promise<void> = Promise.resolve();
/** The server side of the last sign-out (tests wait for it) */
export const serverLogout = () => lastLogout;
