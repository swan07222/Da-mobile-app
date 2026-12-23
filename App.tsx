// Model3D mobile app: the app's own screens for chat (with translation and files), notices, tasks (take, download, upload
// results), briefs (feedback and samples) and the person's account. It talks to the platform's API and reads the platform's
// pages as data (X-M3D-Page: 1); it never shows the website itself. Signs in or joins as an app (tokens in secure storage),
// keeps a live connection while open, registers for phone notifications, and offers updates published on the platform (Android).
// The places it offers are the ones the website's menu gives the person (src/services/shared.ts); the look is the website's (src/ui/theme.ts).
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Platform, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  type Account,
  resume,
  me,
  unreachable,
  sessionId,
  setPasswordHandler,
  setSignedOutHandler,
  signOut as apiSignOut,
} from './src/services/api';
import { currentSite, loadSite } from './src/services/config';
import { stopTransfers } from './src/services/background';
import { forgetAccount } from './src/services/transfers';
import { clearUploadCache } from './src/services/files';
import { clearPushNotifications, watchDevice } from './src/services/device';
import { t } from './src/services/i18n';
import { connected, observeConnection } from './src/services/online';
import * as live from './src/services/live';
import { clearWaitingNotification, navigation as navRef, screensReady, type Stack } from './src/services/notify';
import Brief, { canSeeBriefs } from './src/ui/screens/Briefs';
import Recovery from './src/ui/Recovery';
import Chat from './src/ui/screens/Chat';
import Home from './src/ui/screens/Home';
import Password from './src/ui/screens/Password';
import { offerUpdate, RequiredUpdate } from './src/ui/screens/Me';
import SignIn from './src/ui/screens/SignIn';
import Task from './src/ui/screens/Task';
import Waiting from './src/ui/screens/Waiting';
import { loadPlaces, type Places } from './src/services/shared';
import { c, FONTS, type } from './src/ui/theme';
import { Empty, MenuHost } from './src/ui/components';
import {
  automaticUpdates,
  type Check,
  checkUpdate,
  knownRequired,
  releaseLabel,
  setAutomaticUpdates,
  watchUpdates,
} from './src/services/update';

const S = createNativeStackNavigator<Stack>();

export default function App() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  const [state, setState] = useState<'loading' | 'out' | 'in' | 'retry' | 'signOutFailed'>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [places, setPlaces] = useState<Places | null>(null);
  const [briefs, setBriefs] = useState(false);
  const [required, setRequired] = useState<Check | null>(null);
  const [reachable, setReachable] = useState(connected());
  const offered = useRef('');
  const asked = useRef(false);

  const askUpdate = useCallback(async () => {
    if (Platform.OS !== 'android' || !currentSite()) return;
    const mode = await automaticUpdates();
    const u = await checkUpdate();
    if (u.update === 'required') {
      setRequired(u);
      return;
    }
    setRequired(null);
    if (AppState.currentState !== 'active') return;
    if (mode === 'ask' && !asked.current) {
      asked.current = true;
      const choose = async (enable: boolean) => {
        try {
          await setAutomaticUpdates(enable);
          if (!enable && u.latest && u.update === 'offer') offerUpdate(u.latest);
        } catch {
          Alert.alert(t.updateFailed);
        }
      };
      const version =
        u.latest && u.update === 'offer' ? t.updateAvailable + ' · ' + releaseLabel(u.latest) + '\n\n' : '';
      Alert.alert(t.autoUpdates, version + t.autoHint, [
        { text: t.later, style: 'cancel', onPress: () => choose(false) },
        { text: t.enableUpdates, onPress: () => choose(true) },
      ]);
      return;
    }
    if (u.update === 'offer' && u.latest && offered.current !== releaseLabel(u.latest)) {
      offered.current = releaseLabel(u.latest);
      offerUpdate(u.latest, mode === 'on');
    }
  }, []);

  const signedIn = useCallback((a: Account) => {
    setAccount(a);
    setState('in');
  }, []);
  const reset = useCallback(() => {
    stopTransfers();
    live.stop();
    clearWaitingNotification();
    clearPushNotifications();
    clearUploadCache();
    setAccount(null);
    setPlaces(null);
    setBriefs(false);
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
      if (id === sessionId()) setState(unreachable(e) ? 'retry' : 'out');
    } finally {
      restoring.current = false;
    }
  }, [reset, signedIn]);

  useEffect(() => {
    clearUploadCache();
    const off = observeConnection(setReachable);
    setSignedOutHandler(reset);
    setPasswordHandler(() => setAccount(a => (a && !a.mustSetPassword ? { ...a, mustSetPassword: true } : a)));
    const check = () => askUpdate().catch(() => {});
    const stopUpdates = watchUpdates(check);
    (async () => {
      await loadSite();
      if (Platform.OS === 'android' && (await knownRequired())) setRequired({ update: 'required', latest: null });
      await Promise.all([restore(), check()]);
    })().catch(() => setState('out'));
    return () => {
      off();
      stopUpdates();
    };
  }, [askUpdate, reset, restore]);

  useEffect(() => {
    if (state !== 'retry' && (state !== 'in' || reachable)) return;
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
  }, [state, reachable, restore, signedIn]);

  // Only the active account owns menu requests, device registration and the live socket.
  useEffect(() => {
    if (
      state !== 'in' ||
      !account ||
      required ||
      account.mustSetPassword ||
      (account.status && account.status !== 'active')
    )
      return;
    const session = sessionId();
    let disposed = false;
    const current = () => !disposed && session === sessionId();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let revision = 0;
    const lookPlaces = () => {
      const ticket = ++revision;
      const latest = () => current() && ticket === revision;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!latest()) return;
        try {
          const menu = await loadPlaces();
          if (latest()) setPlaces(menu);
        } catch {
          if (!latest()) return;
          const available = await canSeeBriefs();
          if (latest()) setBriefs(available);
        }
      }, 500);
    };
    const offs = ['open', 'notice', 'work'].map(e => live.on(e, lookPlaces));
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') lookPlaces();
    });
    const stopDevice = watchDevice();
    lookPlaces();
    live.start();
    return () => {
      disposed = true;
      stopDevice();
      clearTimeout(timer);
      offs.forEach(f => {
        f();
      });
      sub.remove();
      live.stop();
    };
  }, [account, state, required]);

  let body: React.ReactNode;
  if (!fontsLoaded && !fontError) body = null;
  else if (required) body = <RequiredUpdate rel={required.latest} retry={askUpdate} />;
  else if (state === 'loading')
    body = (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Empty busy />
      </View>
    );
  else if (state === 'signOutFailed')
    body = (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Empty title={t.signOutIncomplete} action={t.retry} onAction={signOut} />
      </View>
    );
  else if (state === 'retry')
    body = (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        <Empty title={t.network} action={t.retry} onAction={restore} />
      </View>
    );
  else if (state === 'out' || !account) body = <SignIn onSignedIn={signedIn} />;
  else if (account.status && account.status !== 'active')
    body = <Waiting account={account} onChange={signedIn} signOut={signOut} />;
  else if (account.mustSetPassword) body = <Password account={account} done={signedIn} signOut={signOut} />;
  else {
    body = (
      <NavigationContainer
        ref={navRef}
        onReady={screensReady}
        theme={{
          dark: false,
          colors: {
            primary: c.ink,
            background: c.bg,
            card: c.surface,
            text: c.text,
            border: c.line,
            notification: c.act,
          },
          fonts: NAV_FONTS,
        }}
      >
        <S.Navigator
          screenOptions={{
            headerTintColor: c.ink,
            headerShadowVisible: false,
            headerStyle: { backgroundColor: c.surface },
            headerTitleStyle: { ...type(700), color: c.text, fontSize: 16 },
            contentStyle: { backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line },
          }}
        >
          <S.Screen name="Home" options={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
            {p => (
              <Home
                {...p}
                onRequired={setRequired}
                account={account}
                places={places}
                briefs={briefs}
                signOut={signOut}
              />
            )}
          </S.Screen>
          <S.Screen name="Chat" options={({ route }) => ({ title: route.params.title })}>
            {p => <Chat key={p.route.params.id} id={p.route.params.id} me={account.id} navigation={p.navigation} />}
          </S.Screen>
          <S.Screen name="Task" options={({ route }) => ({ title: route.params.title })}>
            {p => (
              <Task
                key={`${p.route.params.org}/${p.route.params.id}`}
                org={p.route.params.org}
                id={p.route.params.id}
                tab={p.route.params.tab}
              />
            )}
          </S.Screen>
          <S.Screen name="Brief" options={({ route }) => ({ title: route.params.title })}>
            {p => <Brief key={p.route.params.id} id={p.route.params.id} />}
          </S.Screen>
        </S.Navigator>
      </NavigationContainer>
    );
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Recovery key={required ? 'required' : state}>{body}</Recovery>
      {!required && state === 'in' && <MenuHost />}
      {!required && state === 'in' && !reachable && (
        <View style={{ paddingVertical: 8, paddingHorizontal: 12, backgroundColor: c.warnSoft }}>
          <Text style={{ color: c.warn, textAlign: 'center' }}>
            {t.network} · {t.reconnecting}
          </Text>
        </View>
      )}
    </SafeAreaProvider>
  );
}

const NAV_FONTS = {
  regular: { fontFamily: 'System', fontWeight: '400' as const },
  medium: { fontFamily: 'System', fontWeight: '500' as const },
  bold: { fontFamily: 'System', fontWeight: '600' as const },
  heavy: { fontFamily: 'System', fontWeight: '700' as const },
};
