// Model3D mobile app: the app's own screens for chat (with translation and files), notices, tasks (take, download, upload
// results), briefs (feedback and samples) and the person's account. It talks to the platform's API and reads the platform's
// pages as data (X-M3D-Page: 1); it never shows the website itself. Signs in or joins as an app (tokens in secure storage),
// keeps a live connection while open, registers for phone notifications, and offers updates published on the platform (Android).
// The places it offers are the ones the website's menu gives the person (src/shared.ts); the look is the website's (src/theme.ts).
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Account, api, resume, setSignedOutHandler, signOut as apiSignOut } from './src/api';
import { currentSite, loadSite } from './src/config';
import { registerDevice } from './src/device';
import { t, w } from './src/i18n';
import * as live from './src/live';
import { go, HomeTab, navigation as navRef, safePath, screenFor, screensReady, Stack } from './src/notify';
import Brief, { Briefs, canSeeBriefs } from './src/screens/Briefs';
import Chat from './src/screens/Chat';
import { Conversations, Notices } from './src/screens/Lists';
import Me, { UpdatePrompt } from './src/screens/Me';
import SignIn from './src/screens/SignIn';
import Task from './src/screens/Task';
import Tasks from './src/screens/Tasks';
import Waiting from './src/screens/Waiting';
import { loadPlaces, Places, WorkPlace } from './src/shared';
import { c, FONTS, type } from './src/theme';
import { Badge, Empty, MenuHost } from './src/ui';
import { checkUpdate } from './src/update';

const S = createNativeStackNavigator<Stack>();

/** Without the site's menu (offline at start): the workbench for online taskers (and repairers, admins) of a work group */
const worksInGroup = (a: Account) => Boolean(a.orgId) && a.roles.some((r) => r === 'tasker_online' || r === 'repair' || r === 'admin');

/** A notice's page: the app's own screen for it, else offered in the phone's browser */
function openPath(path: string) {
  const r = screenFor(path);
  if (r) return go(r);
  const p = safePath(path);
  if (!p) return;
  Alert.alert(t.onWebsite, '', [{ text: t.cancel, style: 'cancel' }, { text: t.openInBrowser, onPress: () => Linking.openURL(currentSite() + p) }]);
}

/** The counts on the tabs: unread chats (as the site's chat link) and unread notices (as the bell); live, and when the app comes back */
function useCounts() {
  const [chat, setChat] = useState(0);
  const [bell, setBell] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const load = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      api<{ total: number }>('/chat/api/unread').then((d) => setChat(Number(d.total) || 0)).catch(() => {});
      api<{ unread: number }>('/notices/api?limit=1').then((d) => setBell(Number(d.unread) || 0)).catch(() => {});
    }, 300);
  }, []);
  useEffect(() => {
    load();
    const offs = ['chat', 'notice', 'open'].map((e) => live.on(e, load));
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    return () => { offs.forEach((f) => f()); sub.remove(); if (timer.current) clearTimeout(timer.current); };
  }, [load]);
  return { chat, bell, setChat, setBell, reload: load };
}

function TopBar() {
  const insets = useSafeAreaInsets();
  const [online, setOnline] = useState(live.isOnline());
  useEffect(() => live.onState(setOnline), []);
  return (
    <View style={[st.top, { paddingTop: insets.top }]}>
      <Image source={require('./assets/logo-wordmark.png')} style={st.brand} resizeMode="contain" accessibilityLabel={w('ui.Shell.siteName')} />
      {!online && <Text style={st.reconnect}>{t.reconnecting}</Text>}
    </View>
  );
}

function Home({ navigation, route, account, places, briefs, signOut }: any) {
  const p: Places | null = places;
  const work: WorkPlace[] = p ? p.work : worksInGroup(account) ? [{ org: account.orgId, group: '', name: t.tasks, badge: 0 }] : [];
  const counts = useCounts();
  type TabDef = { key: HomeTab; label: string; badge?: number; badgeKind?: 'act' | 'grey' | 'hot' };
  const tabs: TabDef[] = [
    { key: 'chats', label: w('page.chat.messages'), badge: counts.chat, badgeKind: 'act' },
    // the bell's unread notices; red when announcements wait for this person's confirmation
    { key: 'notices', label: w('ui.Bell.title'), badge: Number(p?.announcements?.badge) || counts.bell, badgeKind: Number(p?.announcements?.badge) ? 'hot' : 'act' },
  ];
  if (work.length) tabs.push({ key: 'tasks', label: work[0].name || t.tasks, badge: work.reduce((n, x) => n + x.badge, 0), badgeKind: 'grey' });
  if (p ? p.briefs : briefs) tabs.push({ key: 'briefs', label: t.briefsTab });
  tabs.push({ key: 'me', label: w('ui.Shell.myPage') });
  const [tab, setTab] = useState<HomeTab>(route.params?.tab || 'chats');
  // a notification or notice asked for a tab (src/notify.ts)
  useEffect(() => { if (route.params?.tab) setTab(route.params.tab); }, [route.params?.tab, route.params?.work]);
  const shown = tabs.some((x) => x.key === tab) ? tab : 'chats';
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
      <TopBar />
      <View style={{ flex: 1 }}>
        {shown === 'chats' && <Conversations me={account.id} open={(cv) => navigation.navigate('Chat', { id: cv.id, title: cv.title })} onUnread={counts.setChat} />}
        {shown === 'notices' && <Notices openPath={openPath} announcements={p ? Boolean(p.announcements) : !account.roles.every((r: string) => r === 'client')} onUnread={counts.setBell} />}
        {shown === 'tasks' && <Tasks places={work} start={route.params?.work} startOrg={route.params?.org}
          open={(org, r, wt) => navigation.navigate('Task', { org, id: r.id, tab: wt, title: r.code || r.name })} />}
        {shown === 'briefs' && <Briefs title={p?.briefs?.name} open={(id, title) => navigation.navigate('Brief', { id, title })} />}
        {shown === 'me' && <Me account={account} me={p?.me || null} signOut={signOut} />}
      </View>
      <View style={[st.tabs, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
        {tabs.map((x) => {
          const on = shown === x.key;
          return (
            <Pressable key={x.key} style={st.tab} onPress={() => setTab(x.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <View style={[st.mark, on && { backgroundColor: c.act }]} />
              <Text style={[st.tabText, on && st.tabOn]} numberOfLines={1}>{x.label}</Text>
              {!!x.badge && <View style={st.tabBadge}><Badge n={x.badge} kind={x.badgeKind} /></View>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  const [state, setState] = useState<'loading' | 'out' | 'in'>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [places, setPlaces] = useState<Places | null>(null);
  const [briefs, setBriefs] = useState(false);
  const updateAsked = useRef(false);
  const placesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const askUpdate = () => {
    if (Platform.OS !== 'android' || updateAsked.current || !currentSite()) return;
    updateAsked.current = true;
    checkUpdate().then((u) => { if (u.latest && u.update !== 'none') UpdatePrompt({ rel: u.latest, required: u.update === 'required' }); }).catch(() => { updateAsked.current = false; });
  };

  // the site's menu: read again when something changes (a shot taken or sent back, a notice), a little later
  const lookPlaces = useCallback(() => {
    if (placesTimer.current) clearTimeout(placesTimer.current);
    placesTimer.current = setTimeout(() => {
      loadPlaces().then(setPlaces).catch(() => canSeeBriefs().then(setBriefs));
    }, 500);
  }, []);
  useEffect(() => {
    const offs = ['open', 'notice', 'work'].map((e) => live.on(e, lookPlaces));
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') lookPlaces(); });
    return () => { offs.forEach((f) => f()); sub.remove(); };
  }, [lookPlaces]);

  const signedIn = (a: Account, offline = false) => {
    setAccount(a);
    setState('in');
    askUpdate();
    // an account waiting for an admin sees only the waiting screen (Waiting.tsx)
    if (a.status && a.status !== 'active') return;
    live.start();
    if (offline) {
      // registered once the network is back
      const off = live.on('open', () => { off(); registerDevice(); });
      return;
    }
    registerDevice();
    lookPlaces();
  };
  const signOut = async () => {
    live.stop();
    await apiSignOut();
    setAccount(null);
    setPlaces(null);
    setBriefs(false);
    setState('out');
  };

  useEffect(() => {
    setSignedOutHandler(() => { live.stop(); setAccount(null); setPlaces(null); setBriefs(false); setState('out'); });
    (async () => {
      await loadSite();
      // Offline at start: the kept sign-in opens the app; lists fill in when the live connection is back
      const r = await resume();
      if (r) signedIn(r.account, r.offline);
      else { setState('out'); askUpdate(); }
    })();
  }, []);

  let body: React.ReactNode;
  if (!fontsLoaded && !fontError) body = null;
  else if (state === 'loading') body = <View style={{ flex: 1, backgroundColor: c.bg }}><Empty busy /></View>;
  else if (state === 'out' || !account) body = <SignIn onSignedIn={signedIn} />;
  else if (account.status && account.status !== 'active') body = <Waiting account={account} onChange={(a) => signedIn(a)} signOut={signOut} />;
  else {
    body = (
      <NavigationContainer ref={navRef} onReady={screensReady}
        theme={{ dark: false, colors: { primary: c.ink, background: c.bg, card: c.surface, text: c.text, border: c.line, notification: c.act }, fonts: NAV_FONTS }}>
        <S.Navigator screenOptions={{
          headerTintColor: c.ink, headerShadowVisible: false, headerStyle: { backgroundColor: c.surface },
          headerTitleStyle: { color: c.text, fontSize: 16, ...type(700) } as any, contentStyle: { backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line },
        }}>
          <S.Screen name="Home" options={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>{(p) => <Home {...p} account={account} places={places} briefs={briefs} signOut={signOut} />}</S.Screen>
          <S.Screen name="Chat" options={({ route }) => ({ title: route.params.title })}>{(p) => <Chat id={p.route.params.id} me={account.id} navigation={p.navigation} />}</S.Screen>
          <S.Screen name="Task" options={({ route }) => ({ title: route.params.title })}>{(p) => <Task org={p.route.params.org} id={p.route.params.id} tab={p.route.params.tab} />}</S.Screen>
          <S.Screen name="Brief" options={({ route }) => ({ title: route.params.title })}>{(p) => <Brief id={p.route.params.id} />}</S.Screen>
        </S.Navigator>
      </NavigationContainer>
    );
  }
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {body}
      <MenuHost />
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
  brand: { height: 30, width: 102, marginVertical: 13 },
  reconnect: { fontSize: 12, color: c.warn, ...type(600) },
  tabs: { flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  tab: { flex: 1, height: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  mark: { position: 'absolute', top: -1, left: 10, right: 10, height: 3 },
  tabText: { fontSize: 13, color: c.muted, ...type(600) },
  tabOn: { color: c.ink, ...type(800) },
  tabBadge: { position: 'absolute', top: 5, right: 6 },
});
