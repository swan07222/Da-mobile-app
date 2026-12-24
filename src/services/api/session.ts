// The platform's API for the app. Signs in like the website's own API, as an app (X-M3D-Client header, no session cookie): the
// refresh token is kept in the phone's secure storage (Android Keystore / iOS Keychain), the short access token in memory.
// A request answered 401 refreshes once (one refresh at a time for all requests) and is sent again.
import * as SecureStore from 'expo-secure-store';
import storage from 'expo-sqlite/kv-store';
import { currentSite } from '../config';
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
  shareRefresh,
  signedOut,
} from './state';

const REFRESH_KEY = 'm3d.refresh';
const REFRESH_SITE_KEY = 'm3d.refreshSite';
// This contains no credentials. It must survive a failed SecureStore deletion.
const SIGNED_OUT = 'm3d.signedOut';
const ACCOUNT_KEY = 'm3d.account'; // legacy profile removed on sign-out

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
  setAccess(t.account.id, t.accessToken, Date.now() + Math.max(60, Number(t.expiresIn) || 900) * 1000 - 60000);
  return t.account;
}

/** Swap the kept refresh token for new tokens; false when the sign-in is over */
export function refresh(): Promise<boolean> {
  return shareRefresh(async id => {
    await pendingWrites();
    checkSession(id);
    if (isRestoreBlocked() || storage.getItemSync(SIGNED_OUT) !== null) {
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
 */
export const siteImage = (path: string) =>
  accessValid() ? { uri: currentSite() + path, headers: authHeaders() } : undefined;
/** The same, with the access token renewed first when it has run out */
export async function freshImage(path: string) {
  await freshToken();
  return siteImage(path);
}

async function clearCredentials() {
  await SecureStore.deleteItemAsync(REFRESH_KEY);
  await SecureStore.deleteItemAsync(REFRESH_SITE_KEY);
  await SecureStore.deleteItemAsync(ACCOUNT_KEY);
}

function forget(revoke?: (token: string | null) => void) {
  invalidate();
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
      revoke(token);
    }
    await clearCredentials();
  });
}

// The server voids a session only through a live access token (website auth.clearAccountSession). After a while in the
// background the kept one has run out, so renew it once with the stored refresh token just for the logout call.
async function logoutBearer(bearer: string, until: number, token: string | null, site: string): Promise<string> {
  if (bearer && Date.now() < until) return bearer;
  if (!token) return '';
  const r = await authRequest('refresh', { refreshToken: token }, site, 8000);
  const body = await readJson(r);
  return r.ok && typeof body?.accessToken === 'string' ? body.accessToken : '';
}

export async function signOut() {
  // Block restoration before waiting for any pending credential writes.
  const site = currentSite();
  const [bearer, until] = [accessToken(), accessExpiry()];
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
