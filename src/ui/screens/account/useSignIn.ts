import type React from 'react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { BackHandler, Keyboard, type ScrollView } from 'react-native';
import { type Account, ApiError, join, probe, type SignInResult, signIn, twoFactor } from '../../../services/api';
import { cleanSite, currentSite, saveSite } from '../../../services/config';
import { t } from '../../../services/i18n';
import { openOnSite } from '../../components';

type Mode = 'password' | 'join';

const explain = (e: unknown) => {
  if (e instanceof ApiError) {
    if (e.status === 0) return t.network;
    if (e.message && e.message !== e.code) return e.message;
    if (e.status === 401 || e.status === 400) return t.wrong;
    return e.status >= 500 ? t.serverError : t.network;
  }
  return t.network;
};

/** The sign-in form: what was typed, the step it is at, and what each step asks the platform. notice: said until then */
export function useSignIn(onSignedIn: (a: Account) => void, notice: string) {
  const [mode, setMode] = useState<Mode>('password');
  const [site, setSite] = useState(currentSite());
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState(notice);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const resetScroll = () => {
    Keyboard.dismiss();
    scroll.current?.scrollTo({ y: 0, animated: false });
  };

  /** The platform address: kept, and checked once when it changes */
  async function siteReady(): Promise<boolean> {
    const clean = cleanSite(site);
    if (!clean) {
      setError(t.badServer);
      return false;
    }
    if (clean !== currentSite()) {
      if (!(await probe(clean))) {
        setError(t.badServer);
        return false;
      }
      await saveSite(clean);
    }
    return true;
  }

  async function run(step: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    resetScroll();
    setError('');
    setInfo('');
    setBusy(true);
    try {
      await step();
    } catch (e) {
      setError(explain(e));
      // the step's token ran out or the account changed: start again
      if (e instanceof ApiError && (e.code === 'changed' || e.code === 'signin-expired')) {
        setPending('');
        setCode('');
      }
    }
    lock.current = false;
    setBusy(false);
  }

  const done = (out: SignInResult) => {
    if ('pendingToken' in out) setPending(out.pendingToken);
    else onSignedIn(out.account);
  };

  const go = () =>
    run(async () => {
      if (!account.trim() || !password || (mode === 'join' && !name.trim())) {
        setError(t.requiredFields);
        return;
      }
      if (!(await siteReady())) return;
      done(
        mode === 'join'
          ? await join(account.trim(), name.trim(), password, note.trim())
          : await signIn(account.trim(), password),
      );
    });
  /** For an account named by an email address the site mails a link to choose a new one, from its own page in the browser: nobody is signed in here yet */
  const forgot = () =>
    run(async () => {
      if (await siteReady()) await openOnSite('/login/forgot');
    });
  const checkTwoFactor = () =>
    run(async () => {
      onSignedIn(await twoFactor(pending, code.trim()));
    });

  const switchTo = (m: Mode) => {
    if (lock.current) return;
    resetScroll();
    setMode(m);
    setPassword('');
    setError('');
    setInfo('');
  };
  const back = () => {
    if (lock.current) return;
    resetScroll();
    setPending('');
    setCode('');
    setError('');
    setInfo('');
  };

  // Android's Back goes to the step before, as the links on the screen do; on the first one it leaves the app.
  const onBack = useEffectEvent(() => {
    if (pending) back();
    else if (mode === 'join') switchTo('password');
    else return false;
    return true;
  });
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => onBack());
    return () => sub.remove();
  }, []);

  return {
    scroll,
    mode,
    pending,
    error,
    info,
    busy,
    site,
    setSite,
    account,
    setAccount,
    password,
    setPassword,
    name,
    setName,
    note,
    setNote,
    code,
    setCode,
    go,
    forgot,
    checkTwoFactor,
    switchTo,
    back,
  };
}

export type SignInFlow = ReturnType<typeof useSignIn>;
