import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Account } from '../../../services/api';
import { useAppBadge, useChatBadge } from '../../../services/badges';
import { t, w } from '../../../services/i18n';
import * as live from '../../../services/live';
import { go, type HomeTab, type Stack } from '../../../services/notify';
import { connected, observeConnection } from '../../../services/online';
import { keepTab, keptTab } from '../../../services/place';
import type { Places, WorkPlace } from '../../../services/places';
import type { Check } from '../../../services/update';
import { clientOnly, waitingInMe, worksIn } from '../../../services/views';
import type { ViewState } from '../../app/useView';
import { Badge, Icon, type IconName } from '../../components';
import { CompanyLogo } from '../../components/CompanyLogo';
import { FestivalBanner } from '../../components/FestivalBanner';
import { Enter } from '../../components/Motion';
import { c, title, type } from '../../theme';
import Me from '../account/Me';
import { Briefs } from '../briefs/Briefs';
import { Conversations } from '../chat/Conversations';
import { Client } from '../client/Client';
import Tasks from '../tasks/Tasks';
import DeadlineReminder from './DeadlineReminder';
import { JobsBar } from './JobsBar';
import NoTeam, { needsTeam } from './NoTeam';
import { StartCard } from './StartCard';
import { useStart } from './useStart';

/** While loading the site's menu: the workbench of an online tasker's work group */
const worksInGroup = (a: Account) => Boolean(a.orgId) && a.roles.includes('tasker_online');

const tabIcons: Record<HomeTab, IconName> = {
  chats: 'chat',
  tasks: 'tasks',
  client: 'folder',
  briefs: 'file',
  me: 'user',
};

function TopBar({ heading }: { heading: string }) {
  const insets = useSafeAreaInsets();
  const [online, setOnline] = useState(live.isOnline());
  useEffect(() => live.onState(setOnline), []);
  // while nothing at all is reachable the bar at the bottom says so (App.tsx)
  const [reachable, setReachable] = useState(connected());
  useEffect(() => observeConnection(setReachable), []);
  // the first connection after a start is not a lost one
  const before = useRef(online);
  if (online) before.current = true;
  return (
    <View style={[st.top, { paddingTop: insets.top }]}>
      <Text style={st.heading} accessibilityRole="header" numberOfLines={2}>
        {heading}
      </Text>
      {online || !reachable ? (
        <CompanyLogo style={st.brand} accessibilityLabel={w('ui.Shell.siteName')} />
      ) : (
        <Text style={st.reconnect}>{before.current ? t.reconnecting : t.connecting}</Text>
      )}
    </View>
  );
}

type HomeProps = NativeStackScreenProps<Stack, 'Home'> & {
  account: Account;
  places: Places | null;
  role: ViewState;
  /** The account as the site has it now */
  onAccount: (a: Account) => void;
  signOut: () => void;
  onRequired: (check: Check) => void;
};

export default function Home({ navigation, route, account, places, role, onAccount, signOut, onRequired }: HomeProps) {
  // what the role view shown lists (all of it for who has one role)
  const p = role.places;
  const client = clientOnly(account);
  const works = worksIn(role.view);
  const work: WorkPlace[] = p
    ? p.work
    : works && worksInGroup(account)
      ? [{ org: account.orgId, name: t.tasks, badge: 0 }]
      : [];
  const offline: WorkPlace[] = p
    ? p.offline
    : works && account.orgId && account.roles.includes('tasker_offline')
      ? [{ org: account.orgId, name: '', badge: 0 }]
      : [];
  const projects = (p?.projects ?? []).filter(x => x.flow === 'tasks');
  const focused = useIsFocused();
  const [chat, setChat] = useState(0);
  type TabDef = { key: HomeTab; label: string; badge?: number };
  const tabs: TabDef[] = [{ key: 'chats', label: t.chats, badge: chat }];
  if (work.length + offline.length + projects.length)
    tabs.push({
      key: 'tasks',
      label: t.tasks,
      badge: [...work, ...offline, ...projects].reduce((n, x) => n + x.badge, 0),
    });
  if (p?.client) tabs.push({ key: 'client', label: t.clientTab });
  if (p?.briefs) tabs.push({ key: 'briefs', label: t.briefsTab });
  const start = useStart(!client);
  tabs.push({ key: 'me', label: t.me, badge: waitingInMe(role.choices, p, start.waiting) });
  const [tab, setTab] = useState<HomeTab>(() => route.params?.tab || keptTab() || 'chats');
  useEffect(() => keepTab(tab), [tab]);
  const forget = () =>
    navigation.setParams({ tab: undefined, work: undefined, org: undefined, project: undefined, path: undefined });
  // A notification or notice asked for a tab (services/notify.ts). One this person does not have (a page of a role they had, a
  // group they look at from outside) is the site's page; which tabs there are is known once the menu is
  const asked = route.params;
  const has =
    tabs.some(x => x.key === asked?.tab) &&
    (!asked?.org || [...work, ...offline].some(x => x.org === asked.org)) &&
    (!asked?.project || projects.some(x => x.id === asked.project));
  const elsewhere = !!p && !!asked?.tab && !!asked.path && !has;
  // one of another role view's: switch to that view
  const otherView = elsewhere ? role.other(asked) : undefined;
  // what was asked for is opened once: a menu read again later, or a role chosen by hand, does not lead there again
  const opened = useRef<typeof asked>(undefined);
  // biome-ignore lint/correctness/useExhaustiveDependencies: role is a new object each time; what counts is otherView
  useEffect(() => {
    if (!asked?.tab || opened.current === asked) return;
    if (otherView) return role.choose(otherView);
    if (p) opened.current = asked;
    if (!elsewhere) return setTab(asked.tab);
    navigation.setParams({ tab: undefined, work: undefined, org: undefined, project: undefined, path: undefined });
    go({ name: 'Site', params: { path: asked.path || '', title: '' } });
  }, [asked, elsewhere, otherView, !p, navigation]);
  /** A tab chosen by hand forgets what a notification asked for, or the tab would open there again each time */
  const choose = (next: HomeTab) => {
    forget();
    setTab(next);
  };
  const selected = tabs.find(x => x.key === tab) ?? tabs[0];
  const shown = selected.key;
  useChatBadge(focused && shown !== 'chats', setChat);
  useAppBadge(chat);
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
      <TopBar heading={selected.label} />
      <FestivalBanner compact />
      {work.length > 0 && shown !== 'tasks' && (
        <DeadlineReminder
          groups={work}
          open={reminder => {
            navigation.setParams({ tab: 'tasks', org: reminder.org, work: reminder.kind === 'fixAt' ? 'fix' : 'todo' });
            setTab('tasks');
          }}
        />
      )}
      {shown !== 'me' && needsTeam(account, places) && <NoTeam onAccount={onAccount} />}
      {shown !== 'me' && role.view !== 'client' && <StartCard list={start.list} />}
      <Enter key={shown}>
        {shown === 'chats' && (
          <Conversations
            me={account.id}
            client={client}
            open={cv => navigation.navigate('Chat', cv)}
            onUnread={setChat}
          />
        )}
        {shown === 'tasks' && (
          <Tasks
            places={work}
            offline={offline}
            projects={projects}
            request={route.params}
            onPick={forget}
            open={(org, r, wt) => navigation.navigate('Task', { org, id: r.id, tab: wt, title: r.code || r.name })}
          />
        )}
        {shown === 'client' && <Client />}
        {shown === 'briefs' && <Briefs open={(id, title) => navigation.navigate('Brief', { id, title })} />}
        {shown === 'me' && (
          <Me
            onRequired={onRequired}
            account={account}
            places={places}
            role={role}
            waiting={start.waiting}
            signOut={signOut}
          />
        )}
      </Enter>
      <JobsBar />
      <View style={[st.tabs, { paddingBottom: insets.bottom }]} accessibilityRole="tablist">
        {tabs.map(x => {
          const on = shown === x.key;
          return (
            <Pressable
              key={x.key}
              style={({ pressed }) => [
                st.tab,
                on && { backgroundColor: c.subtle },
                pressed && { backgroundColor: c.hover },
              ]}
              onPress={() => choose(x.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={x.badge ? x.label + ', ' + x.badge : x.label}
            >
              <Icon name={tabIcons[x.key]} size={23} color={on ? c.ink : c.muted} />
              {!!x.badge && (
                <View style={st.tabBadge}>
                  <Badge n={x.badge} />
                </View>
              )}
              <Text
                style={[st.tabText, on && st.tabOn]}
                maxFontSizeMultiplier={1.25}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                numberOfLines={1}
              >
                {x.label}
              </Text>
              {on && <View style={st.mark} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  top: {
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  heading: {
    flex: 1,
    paddingVertical: 13,
    marginRight: 12,
    color: c.text,
    fontSize: 29,
    ...title,
  },
  brand: { height: 26, width: 96 },
  reconnect: { maxWidth: '44%', fontSize: 12, color: c.warn, ...type(600) },
  tabs: { flexDirection: 'row', backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  tab: {
    flex: 1,
    minHeight: 64,
    gap: 2,
    paddingTop: 8,
    paddingBottom: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  mark: { position: 'absolute', top: -1, width: '72%', height: 3, backgroundColor: c.blue, borderRadius: 2 },
  tabText: { fontSize: 12, color: c.muted, ...type(600) },
  tabOn: { color: c.ink, ...type(800) },
  tabBadge: { position: 'absolute', top: 3, left: '50%', marginLeft: 6 },
});
