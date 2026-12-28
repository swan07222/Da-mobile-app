import type React from 'react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { BackHandler, Keyboard, type ScrollView } from 'react-native';
import {
  type Account,
  ApiError,
  codeResend,
  codeStart,
  codeVerify,
  joinStart,
  probe,
  type SignInResult,
  signIn,
  twoFactor,
} from '../../../services/api';
import { cleanSite, currentSite, saveSite } from '../../../services/config';
import { t } from '../../../services/i18n';
import { openOnSite } from '../../components';

type Mode = 'password' | 'code' | 'join';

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
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  // the code step (email code sign-in and join): the token the next step sends back, and where the code went
  const [verify, setVerify] = useState<{ token: string; sentTo: string } | null>(null);
  const [mailCode, setMailCode] = useState('');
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
        setVerify(null);
        setPending('');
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
      if (!email.trim() || (mode === 'password' && !password) || (mode === 'join' && !name.trim())) {
        setError(t.requiredFields);
        return;
      }
      if (!(await siteReady())) return;
      if (mode === 'password') return done(await signIn(email.trim(), password));
      const out =
        mode === 'join' ? await joinStart(name.trim(), email.trim(), note.trim()) : await codeStart(email.trim());
      setVerify({ token: out.verifyToken, sentTo: out.sentTo });
      setMailCode('');
    });
  /** The site mails a link to choose a new one, from its own page in the browser: nobody is signed in here yet */
  const forgot = () =>
    run(async () => {
      if (await siteReady()) await openOnSite('/login/forgot');
    });
  const checkMailCode = () =>
    run(async () => {
      if (verify) done(await codeVerify(verify.token, mailCode.trim()));
    });
  const resend = () =>
    run(async () => {
      if (!verify) return;
      const out = await codeResend(verify.token);
      setVerify({ token: out.verifyToken, sentTo: out.sentTo });
      setInfo(t.resent);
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
    setVerify(null);
  };
  const back = () => {
    if (lock.current) return;
    resetScroll();
    setPending('');
    setCode('');
    setVerify(null);
    setMailCode('');
    setError('');
    setInfo('');
  };

  // Android's Back goes to the step before, as the links on the screen do; on the first one it leaves the app.
  const onBack = useEffectEvent(() => {
    if (pending || verify) back();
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
    verify,
    pending,
    error,
    info,
    busy,
    site,
    setSite,
    email,
    setEmail,
    password,
    setPassword,
    name,
    setName,
    note,
    setNote,
    mailCode,
    setMailCode,
    code,
    setCode,
    go,
    forgot,
    checkMailCode,
    resend,
    checkTwoFactor,
    switchTo,
    back,
  };
}

export type SignInFlow = ReturnType<typeof useSignIn>;
