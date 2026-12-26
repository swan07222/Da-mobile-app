import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  type Account,
  ApiError,
  signOut as apiSignOut,
  lastAccount,
  me,
  resume,
  sessionId,
  setPasswordHandler,
  setSignedOutHandler,
  unreachable,
} from '../../services/api';
import { stopTransfers } from '../../services/background';
import { clearPushNotifications } from '../../services/device';
import { clearUploadCache } from '../../services/files';
import * as live from '../../services/live';
import { clearWaitingNotification } from '../../services/notify';
import { connected, observeConnection, setConnected } from '../../services/online';
import { forgetAccount } from '../../services/tasks/transfers';

/**
 * Who is signed in: restored when the app opens, asked for again after a connection loss, and cleared on sign-out. Opened
 * without a connection, the account signed in last shows what the phone kept until the site has answered.
 */
export function useSession() {
  const [state, setState] = useState<'loading' | 'out' | 'in' | 'retry' | 'signOutFailed'>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [reachable, setReachable] = useState(connected());

  // Opened offline: the site has not confirmed the account yet
  const [unconfirmed, setUnconfirmed] = useState(false);
  // The same answer keeps the same object: what depends on the account (the live connection, push) is not set up again
  const show = useCallback((a: Account) => {
    setAccount(old => (old && JSON.stringify(old) === JSON.stringify(a) ? old : a));
    setState('in');
  }, []);
  const signedIn = useCallback(
    (a: Account) => {
      setUnconfirmed(false);
      show(a);
    },
    [show],
  );
  const reset = useCallback(() => {
    stopTransfers();
    live.stop();
    clearWaitingNotification();
    clearPushNotifications();
    clearUploadCache();
    setUnconfirmed(false);
    setAccount(null);
    setState('out');
  }, []);
  const signOut = async () => {
    stopTransfers();
    live.stop();
    setState('loading');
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
  };

  const restoring = useRef(false);
  const restore = useCallback(async () => {
    if (restoring.current) return;
    restoring.current = true;
    const id = sessionId();
    try {
      const result = await resume();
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
      restoring.current = false;
    }
  }, [reset, signedIn, show]);

  useEffect(() => {
    clearUploadCache();
    setSignedOutHandler(reset);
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

  const failed = useCallback(() => setState('out'), []);
  return { state, account, reachable, signedIn, signOut, restore, failed };
}
