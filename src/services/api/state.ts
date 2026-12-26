// The session in memory, and everything about it that changes. Other modules read and change it only through these functions.
import { clearQueries } from '../online';
import { ApiError } from './errors';

let generation = 0;
let owner = '';
let access = '';
let accessUntil = 0; // ms: the access token is renewed a little before this (the site's pages send a signed-out request to /login)
let refreshing: Promise<boolean> | null = null;
let restoreBlocked = false;

export const sessionId = () => generation;
export function checkSession(id: number) {
  if (id !== generation) throw new ApiError(401, 'signed-out');
}
export function accountId() {
  if (!owner) throw new ApiError(401, 'signed-out');
  return owner;
}
/** The signed-in account's id, '' while there is none */
export const ownerId = () => owner;
export const accessToken = () => access;
export const accessExpiry = () => accessUntil;
export const accessValid = () => !!access && Date.now() < accessUntil;

export function setAccess(account: string, token: string, until: number) {
  owner = account;
  access = token;
  accessUntil = until;
}

/** An account remembered from the last sign-in, while the site cannot be asked: its own files can be opened, nothing else */
export function setOwner(account: string) {
  owner = account;
}

export function invalidate() {
  generation++;
  clearQueries();
  refreshing = null;
  access = '';
  owner = '';
  accessUntil = 0;
}

/** One refresh at a time: join the running one, or start this */
export function shareRefresh(start: (id: number) => Promise<boolean>): Promise<boolean> {
  const id = generation;
  refreshing ||= start(id).finally(() => {
    if (generation === id) refreshing = null;
  });
  return refreshing;
}

export const isRestoreBlocked = () => restoreBlocked;
export function blockRestore(value: boolean) {
  restoreBlocked = value;
}

// Logout must clear even writes already running in native storage.
let writes = Promise.resolve();
export const pendingWrites = () => writes;
export function persist(job: () => Promise<void>) {
  const result = writes.then(job);
  writes = result.catch(() => {});
  return result;
}

let onSignedOut: () => void = () => {};
let onPasswordRequired: () => void = () => {};
export const setPasswordHandler = (fn: () => void) => {
  onPasswordRequired = fn;
};
export const setSignedOutHandler = (fn: () => void) => {
  onSignedOut = fn;
};
export const signedOut = () => onSignedOut();
export const passwordRequired = () => onPasswordRequired();
