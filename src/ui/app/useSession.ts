import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  type Account,
  ApiError,
  signOut as apiSignOut,
  endSessions,
  lastAccount,
  me,
  resume,
  sessionId,
  setPasswordHandler,
  setSignedOutHandler,
  signedOutHere,
  unreachable,
} from '../../services/api';
import { clearPushNotifications } from '../../services/device';
import { clearUploadCache, forgetSeen } from '../../services/files';
import { stopJobs } from '../../services/jobs';
import * as live from '../../services/live';
import { clearWaitingNotification } from '../../services/notify';
import { connected, observeConnection, setConnected } from '../../services/online';
import { forgetAccount } from '../../services/tasks/transfers';

/** How long the start screen waits for the site's answer before what the phone kept is shown */
const PATIENCE_MS = 2500;

/**
 * Who is signed in: restored when the app opens, asked for again after a connection loss, and cleared on sign-out. Opened
 * without a connection, or on one that takes its time, the account signed in last shows what the phone kept until the site has
 * answered.
 */
export function useSession() {
  const [state, setState] = useState<'loading' | 'out' | 'in' | 'retry' | 'signOutFailed'>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [reachable, setReachable] = useState(connected());
  /** Signed out by the platform, not by the person: the sign-in screen says so */
  const [ended, setEnded] = useState(false);
  /** The server has not heard of a sign-out yet */
  const [ending, setEnding] = useState(false);
  const tellServer = useCallback(() => void endSessions().then(done => setEnding(!done)), []);

  // Opened offline or on a slow line: the site has not confirmed the account yet
  const [unconfirmed, setUnconfirmed] = useState(false);
  // The same answer keeps the same object: what depends on the account (the live connection, push) is not set up again
  const show = useCallback((a: Account) => {
    setAccount(old => (old && JSON.stringify(old) === JSON.stringify(a) ? old : a));
    setState('in');
  }, []);
  const signedIn = useCallback(
    (a: Account) => {
      setUnconfirmed(false);
      setEnded(false);
      show(a);
    },
    [show],
  );
  const reset = useCallback(() => {
    stopJobs();
    live.stop();
    clearWaitingNotification();
    clearPushNotifications();
    clearUploadCache();
    setUnconfirmed(false);
    setAccount(null);
    setState('out');
  }, []);
  const signOut = async () => {
    stopJobs();
    live.stop();
    setState('loading');
    setEnded(false);
    // A forced sign-out (an expired session) keeps them for the same person's next sign-in; this one is chosen.
    try {
      forgetAccount();
    } catch {
      /* nothing kept, or storage unavailable */
    }
    try {
      await apiSignOut();
    } catch {
      reset();
      setState('signOutFailed');
      return;
    }
    reset();
    tellServer();
  };

  const restoring = useRef(false);
  const restore = useCallback(async () => {
    if (restoring.current) return;
    restoring.current = true;
    tellServer();
    const id = sessionId();
    let answered = false;
    const slow = setTimeout(async () => {
      const last = await lastAccount().catch(() => null);
      if (!last || answered || id !== sessionId()) return;
      setUnconfirmed(true);
      show(last);
    }, PATIENCE_MS);
    try {
      const result = await resume().finally(() => {
        answered = true;
      });
      if (id !== sessionId()) return;
      if (result) signedIn(result);
      else reset();
    } catch (e) {
      if (id !== sessionId()) return;
      if (!unreachable(e) && !(e instanceof ApiError && e.status !== 401)) return setState('out');
      const last = await lastAccount();
      if (id !== sessionId()) return;
      if (!last) return setState('retry');
      setConnected(false);
      setUnconfirmed(true);
      show(last);
    } finally {
      clearTimeout(slow);
      restoring.current = false;
    }
  }, [reset, signedIn, show, tellServer]);

  useEffect(() => {
    clearUploadCache();
    try {
      if (signedOutHere()) forgetSeen(true);
    } catch {
      // Storage unavailable: again at the next start.
    }
    setSignedOutHandler(() => {
      reset();
      setEnded(true);
    });
    setPasswordHandler(() => setAccount(a => (a && !a.mustSetPassword ? { ...a, mustSetPassword: true } : a)));
    return observeConnection(setReachable);
  }, [reset]);

  useEffect(() => {
    if (state !== 'retry' && (state !== 'in' || (reachable && !unconfirmed))) return;
    let active = true;
    const retry = () => {
      if (!active || AppState.currentState !== 'active') return;
      if (state === 'retry') restore();
      else
        me()
          .then(a => {
            if (active) signedIn(a);
          })
          .catch(() => {});
    };
    const timer = setInterval(retry, 8000);
    const sub = AppState.addEventListener('change', retry);
    return () => {
      active = false;
      clearInterval(timer);
      sub.remove();
    };
  }, [state, reachable, unconfirmed, restore, signedIn]);

  // Signed out without a connection: the server is told as soon as it can be reached
  useEffect(() => {
    if (!ending) return;
    const tell = () => {
      if (AppState.currentState === 'active') tellServer();
    };
    if (reachable) tell();
    const timer = setInterval(tell, 30_000);
    const sub = AppState.addEventListener('change', tell);
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [ending, reachable, tellServer]);

  const failed = useCallback(() => setState('out'), []);
  return { state, account, ended, reachable, signedIn, signOut, restore, failed };
}
