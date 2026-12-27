// What the app tells the platform when something goes wrong: a fixed category, the app's build and the account, never a message,
// a file name, a task or any text. Only when the person agreed to it before the first start (services/privacy.ts) or turned it
// on since (screens/account/Reporting.tsx). The server applies the same allowlist (website modules/apps/errors.js).
import storage from 'expo-sqlite/kv-store';
import { NativeModules, Platform } from 'react-native';
import { ApiError, appBuild, post, sessionId } from './api';
import { preference } from './database';
import { consent } from './privacy';

/** The fixed category of an error in the app's code; never the message, which may hold account data */
export const errorKind = (error: unknown) =>
  error instanceof Error && ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError'].includes(error.name)
    ? error.name
    : 'Error';

/** render: drawing a screen; js: anywhere else in the app's code; native: the phone closed the app */
type Area = 'render' | 'js' | 'native' | 'upload' | 'download' | 'receipt';
const TRANSFERS: Area[] = ['upload', 'download', 'receipt'];

/** Whether the person lets these be sent */
export function reportsOn(name: 'diagnostics' | 'transferDiagnostics') {
  const own = preference(name);
  return own == null ? consent()?.reports === true : own === '1';
}
const send = (kind: Area, message: string) => post('/api/v1/app/errors', { message, kind, where: appBuild || '' });

export function reportFailure(area: Area, error: unknown, session = sessionId()) {
  try {
    if (session !== sessionId() || !reportsOn('diagnostics')) return;
    const transfer = TRANSFERS.includes(area);
    if (transfer && !reportsOn('transferDiagnostics')) return;
    let message = transfer ? 'Error' : errorKind(error);
    if (error instanceof ApiError) {
      if (!error.status || error.status === 401) return;
      message = error.status >= 500 ? 'ServiceError' : 'TransferError';
    }
    void send(area, message).catch(() => {});
  } catch {
    /* Reporting must not interrupt recovery. */
  }
}

// An error that ends the app leaves no time to send anything: its category waits here for the next start
const FATAL = 'm3d.fatal';
/** The time of the last end of the app that was looked at */
const SEEN = 'm3d.exitSeen';

type Handler = (error: unknown, fatal?: boolean) => void;
type ErrorUtils = { getGlobalHandler: () => Handler; setGlobalHandler: (handler: Handler) => void };

/** Errors outside a screen's drawing (Recovery.tsx has those); what React Native does with them stays the same */
export function watchErrors(utils = (globalThis as { ErrorUtils?: ErrorUtils }).ErrorUtils) {
  if (!utils) return;
  const before = utils.getGlobalHandler();
  utils.setGlobalHandler((error, fatal) => {
    try {
      if (fatal) storage.setItemSync(FATAL, errorKind(error));
      else reportFailure('js', error);
    } catch {
      /* the error itself matters more */
    }
    before(error, fatal);
  });
}

const native = Platform.OS === 'android' ? NativeModules?.Model3DUpdates : undefined;

/** After signing in or opening the app: what ended it since the last time, sent once */
export async function reportCrashes() {
  const session = sessionId();
  try {
    const fatal = storage.getItemSync(FATAL);
    const since = Number(storage.getItemSync(SEEN)) || 0;
    // Android 11 and later say why the app ended; { at, kind: 'Crash' | 'NotResponding' }, newest first
    const exits: { at: number; kind: string }[] = (await native?.exits?.(since)) ?? [];
    if (session !== sessionId()) return;
    if (reportsOn('diagnostics')) {
      if (fatal) await send('js', fatal);
      // an error in the app's code also ends the app as a crash: told once
      const ended = fatal ? exits.filter((_, i) => i !== exits.findIndex(y => y.kind === 'Crash')) : exits;
      for (const x of ended.slice(0, 3)) await send('native', x.kind);
    }
    // Kept until here, so a report that could not be sent is tried at the next start
    if (session !== sessionId()) return;
    if (fatal) storage.removeItemSync(FATAL);
    if (exits.length) storage.setItemSync(SEEN, String(exits[0].at));
  } catch {
    /* told next time */
  }
}
