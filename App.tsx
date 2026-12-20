// Model3D mobile app: the app's own screens for chat (with translation and files), notices, tasks (take, download, upload
// results), briefs (feedback and samples) and the person's account. It talks to the platform's API and reads the platform's
// pages as data (X-M3D-Page: 1); it never shows the website itself. Signs in or joins as an app (tokens in secure storage),
// keeps a live connection while open, registers for phone notifications, and offers updates published on the platform (Android).
// The places it offers are the ones the website's menu gives the person (src/shared.ts); the look is the website's (src/theme.ts).
import { NavigationContainer, useIsFocused } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Account, resume, me, unreachable, sessionId, setPasswordHandler, setSignedOutHandler, signOut as apiSignOut } from './src/api';
import { useBadgeSync } from './src/badges';
import { currentSite, loadSite } from './src/config';
import { stopTransfers } from './src/background';
import { watchDevice } from './src/device';
import { t, w } from './src/i18n';
import { connected, observeConnection } from './src/online';
import * as live from './src/live';
import { go, HomeTab, navigation as navRef, safePath, screenFor, screensReady, Stack } from './src/notify';
import Brief, { Briefs, canSeeBriefs } from './src/screens/Briefs';
import Recovery from './src/Recovery';
import DeadlineReminder from './src/screens/DeadlineReminder';
import Chat from './src/screens/Chat';
import { Conversations, Notices } from './src/screens/Lists';
import Password from './src/screens/Password';
import Me, { offerUpdate, RequiredUpdate } from './src/screens/Me';
import SignIn from './src/screens/SignIn';
import Task from './src/screens/Task';
import Tasks from './src/screens/Tasks';
import Waiting from './src/screens/Waiting';
import { loadPlaces, Places, WorkPlace } from './src/shared';
import { c, FONTS, type } from './src/theme';
import { Icon, IconName } from './src/icons';
import { Badge, Empty, MenuHost } from './src/ui';
import { Check, checkUpdate, knownRequired, releaseLabel } from './src/update';

const S = createNativeStackNavigator<Stack>();

/** While loading the site's menu: the workbench for online taskers (and repairers, admins) of a work group */
const worksInGroup = (a: Account) => Boolean(a.orgId) && a.roles.some((r) => r === 'tasker_online' || r === 'repair' || r === 'admin');

/** A notice's page: the app's own screen for it, else offered in the phone's browser */
function openPath(path: string) {
  const r = screenFor(path);
  if (r) return go(r);
  const p = safePath(path);
  if (!p) return;
  Alert.alert(t.onWebsite, '', [{ text: t.cancel, style: 'cancel' }, { text: t.openInBrowser, onPress: () => Linking.openURL(currentSite() + p) }]);
}

const tabIcons: Record<HomeTab, IconName> = { chats: 'chat', notices: 'bell', tasks: 'tasks', briefs: 'file', me: 'user' };

function TopBar({ heading }: { heading: string }) {
  const insets = useSafeAreaInsets();
  const [online, setOnline] = useState(live.isOnline());
  useEffect(() => live.onState(setOnline), []);
  return (
    <View style={[st.top, { paddingTop: insets.top }]}>
      <Text style={st.heading} accessibilityRole="header" numberOfLines={2}>{heading}</Text>
      {online && <Image source={require('./assets/logo-wordmark.png')} style={st.brand} resizeMode="contain" accessibilityLabel={w('ui.Shell.siteName')} />}
      {!online && <Text style={st.reconnect}>{t.reconnecting}</Text>}
    </View>
  );
}

function Home({ navigation, route, account, places, briefs, signOut, onRequired }: any) {
  const p: Places | null = places;
  const work: WorkPlace[] = p ? p.work : worksInGroup(account) ? [{ org: account.orgId, group: '', name: t.tasks, badge: 0 }] : [];
  const focused = useIsFocused();
  const [chat, setChat] = useState(0);
  const [bell, setBell] = useState(0);
  type TabDef = { key: HomeTab; label: string; badge?: number; badgeKind?: 'act' | 'grey' | 'hot' };
  const tabs: TabDef[] = [
    { key: 'chats', label: t.chats, badge: chat, badgeKind: 'act' },
    // the bell's unread notices; red when announcements wait for this person's confirmation
    { key: 'notices', label: t.notices, badge: Number(p?.announcements?.badge) || bell, badgeKind: Number(p?.announcements?.badge) ? 'hot' : 'act' },
  ];
  if (work.length) tabs.push({ key: 'tasks', label: t.tasks, badge: work.reduce((n, x) => n + x.badge, 0), badgeKind: 'grey' });
  if (p ? p.briefs : briefs) tabs.push({ key: 'briefs', label: t.briefsTab });
  tabs.push({ key: 'me', label: t.me });
  const [tab, setTab] = useState<HomeTab>(route.params?.tab || 'chats');
  // a notification or notice asked for a tab (src/notify.ts)
  useEffect(() => { if (route.params?.tab) setTab(route.params.tab); }, [route.params?.tab, route.params?.work]);
  const shown = tabs.some((x) => x.key === tab) ? tab : 'chats';
  useBadgeSync('chat', focused && shown !== 'chats', setChat);
  useBadgeSync('notice', focused && shown !== 'notices', setBell);
  const insets = useSafeAreaInsets();
  // Android's Back on another tab goes to Chats first (as the phone's own chat apps), on Chats it leaves the app
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused() || shown === 'chats') return false;
      setTab('chats');
      return true;
    });
    return () => sub.remove();
  }, [shown, navigation]);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <TopBar heading={shown === 'briefs' ? p?.briefs?.name || t.briefsTab : shown === 'me' ? t.profile : tabs.find(x => x.key === shown)!.label} />
      {work.length > 0 && shown !== 'tasks' && <DeadlineReminder groups={work} open={reminder => {
        navigation.setParams({ tab: 'tasks', org: reminder.org, work: reminder.kind === 'fixAt' ? 'fix' : 'todo' });
        setTab('tasks');
      }} />}
      <View style={{ flex: 1 }}>
        {shown === 'chats' && <Conversations me={account.id} open={(cv) => navigation.navigate('Chat', { id: cv.id, title: cv.title })} onUnread={setChat} />}
        {shown === 'notices' && <Notices openPath={openPath} announcements={p ? Boolean(p.announcements) : !account.roles.every((r: string) => r === 'client')} onUnread={setBell} />}
        {shown === 'tasks' && <Tasks places={work} start={route.params?.work} startOrg={route.params?.org}
          open={(org, r, wt) => navigation.navigate('Task', { org, id: r.id, tab: wt, title: r.code || r.name })} />}
        {shown === 'briefs' && <Briefs open={(id, title) => navigation.navigate('Brief', { id, title })} />}
        {shown === 'me' && <Me onRequired={onRequired} account={account} me={p?.me || null} signOut={signOut} />}
      </View>
      <View style={[st.tabs, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
        {tabs.map((x) => {
          const on = shown === x.key;
          return (
            <Pressable key={x.key} style={({ pressed }) => [st.tab, pressed && { backgroundColor: c.subtle }]}
              onPress={() => setTab(x.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={x.badge ? x.label + ', ' + x.badge : x.label}>
              <Icon name={tabIcons[x.key]} size={24} color={on ? c.ink : c.muted} />
              {!!x.badge && <View style={st.tabBadge}><Badge n={x.badge} kind={x.badgeKind} /></View>}
              <Text style={[st.tabText, on && st.tabOn]} maxFontSizeMultiplier={1.25} adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1}>{x.label}</Text>
              {on && <View style={st.mark} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  const [state, setState] = useState<'loading' | 'out' | 'in' | 'retry'>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [places, setPlaces] = useState<Places | null>(null);
  const [briefs, setBriefs] = useState(false);
  const [required, setRequired] = useState<Check | null>(null);
  const [reachable, setReachable] = useState(connected());
  const offered = useRef('');
  const placesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const askUpdate = useCallback(async () => {
    if (Platform.OS !== 'android' || !currentSite()) return;
    const u = await checkUpdate();
    if (u.update === 'required') { setRequired(u); return; }
    setRequired(null);
    if (u.update === 'offer' && u.latest && offered.current !== releaseLabel(u.latest)) {
      offered.current = releaseLabel(u.latest);
      offerUpdate(u.latest);
    }
  }, []);

  const signedIn = (a: Account) => {
    setAccount(a);
    setState('in');
  };
  const reset = () => {
    stopTransfers();
    live.stop();
    setAccount(null);
    setPlaces(null);
    setBriefs(false);
    setState('out');
  };
  const signOut = async () => {
    stopTransfers();
    live.stop();
    setState('loading');
    try { await apiSignOut(); }
    catch { Alert.alert(t.error); }
    finally { reset(); }
  };

  useEffect(() => {
    const off = observeConnection(setReachable);
    setSignedOutHandler(reset);
    setPasswordHandler(() => setAccount(a => a && !a.mustSetPassword ? { ...a, mustSetPassword: true } : a));
    const check = () => askUpdate().catch(() => {});
    const foreground = AppState.addEventListener('change', s => { if (s === 'active') check(); });
    (async () => {
      await loadSite();
      if (Platform.OS === 'android' && await knownRequired()) setRequired({ update: 'required', latest: null });
      await Promise.all([restore(), check()]);
    })().catch(() => setState('out'));
    return () => { off(); foreground.remove(); };
  }, [askUpdate]);

  const restoring = useRef(false);
  async function restore() {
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
    } finally { restoring.current = false; }
  }

  useEffect(() => {
    if (state !== 'retry' && (state !== 'in' || reachable)) return;
    let active = true;
    const retry = () => {
      if (!active || AppState.currentState !== 'active') return;
      if (state === 'retry') restore();
      else me().then(a => { if (active) signedIn(a); }).catch(() => {});
    };
    const timer = setInterval(retry, 8000);
    const sub = AppState.addEventListener('change', retry);
    return () => { active = false; clearInterval(timer); sub.remove(); };
  }, [state, reachable]);

  // Only the active account owns menu requests, device registration and the live socket.
  useEffect(() => {
    if (state !== 'in' || !account || required || account.mustSetPassword ||
        (account.status && account.status !== 'active')) return;
    const session = sessionId();
    let disposed = false;
    const current = () => !disposed && session === sessionId();
    const lookPlaces = () => {
      if (placesTimer.current) clearTimeout(placesTimer.current);
      placesTimer.current = setTimeout(async () => {
        if (!current()) return;
        try {
          const menu = await loadPlaces();
          if (current()) setPlaces(menu);
        } catch {
          if (!current()) return;
          const available = await canSeeBriefs();
          if (current()) setBriefs(available);
        }
      }, 500);
    };
    const offs = ['open', 'notice', 'work'].map(e => live.on(e, lookPlaces));
    const sub = AppState.addEventListener('change', s => { if (s === 'active') lookPlaces(); });
    const stopDevice = watchDevice();
    lookPlaces();
    live.start();
    return () => {
      disposed = true;
      stopDevice();
      if (placesTimer.current) clearTimeout(placesTimer.current);
      offs.forEach(f => f());
      sub.remove();
      live.stop();
    };
  }, [account, state, required]);

  let body: React.ReactNode;
  if (!fontsLoaded && !fontError) body = null;
  else if (required) body = <RequiredUpdate rel={required.latest} retry={askUpdate} />;
  else if (state === 'loading') body = <View style={{ flex: 1, backgroundColor: c.bg }}><Empty busy /></View>;
  else if (state === 'retry') body = <View style={{ flex: 1, backgroundColor: c.bg }}><Empty title={t.network} action={t.retry} onAction={restore} /></View>;
  else if (state === 'out' || !account) body = <SignIn onSignedIn={signedIn} />;
  else if (account.status && account.status !== 'active') body = <Waiting account={account} onChange={(a) => signedIn(a)} signOut={signOut} />;
  else if (account.mustSetPassword) body = <Password account={account} done={signedIn} signOut={signOut} />;
  else {
    body = (
      <NavigationContainer ref={navRef} onReady={screensReady}
        theme={{ dark: false, colors: { primary: c.ink, background: c.bg, card: c.surface, text: c.text, border: c.line, notification: c.act }, fonts: NAV_FONTS }}>
        <S.Navigator screenOptions={{
          headerTintColor: c.ink, headerShadowVisible: false, headerStyle: { backgroundColor: c.surface },
          headerTitleStyle: { color: c.text, fontSize: 16, ...type(700) } as any, contentStyle: { backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line },
        }}>
          <S.Screen name="Home" options={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>{(p) => <Home {...p} onRequired={setRequired} account={account} places={places} briefs={briefs} signOut={signOut} />}</S.Screen>
          <S.Screen name="Chat" options={({ route }) => ({ title: route.params.title })}>{(p) => <Chat key={p.route.params.id} id={p.route.params.id} me={account.id} navigation={p.navigation} />}</S.Screen>
          <S.Screen name="Task" options={({ route }) => ({ title: route.params.title })}>{(p) => <Task key={`${p.route.params.org}/${p.route.params.id}`} org={p.route.params.org} id={p.route.params.id} tab={p.route.params.tab} />}</S.Screen>
          <S.Screen name="Brief" options={({ route }) => ({ title: route.params.title })}>{(p) => <Brief key={p.route.params.id} id={p.route.params.id} />}</S.Screen>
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
          <Text style={{ color: c.warn, textAlign: 'center' }}>{t.network} · {t.reconnecting}</Text>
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

const st = StyleSheet.create({
  top: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  heading: { flex: 1, paddingVertical: 13, marginRight: 12, color: c.text, fontSize: 25, letterSpacing: -0.5, ...type(700) },
  brand: { height: 26, width: 96 },
  reconnect: { maxWidth: '44%', fontSize: 12, color: c.warn, ...type(600) },
  tabs: { flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  tab: { flex: 1, minHeight: 66, gap: 2, paddingTop: 8, paddingBottom: 6, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  mark: { position: 'absolute', top: -1, width: 36, height: 3, backgroundColor: c.act, borderRadius: 3 },
  tabText: { fontSize: 12, color: c.muted, ...type(600) },
  tabOn: { color: c.ink, ...type(800) },
  tabBadge: { position: 'absolute', top: 3, left: '50%', marginLeft: 2, borderRadius: 13, borderWidth: 1, borderColor: c.surface },
});
