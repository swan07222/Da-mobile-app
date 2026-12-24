import { useIsFocused } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Account } from '../../../services/api';
import { useAppBadge, useBadgeSync } from '../../../services/badges';
import { t, w } from '../../../services/i18n';
import * as live from '../../../services/live';
import { go, type HomeTab, type Stack, safePath, screenFor } from '../../../services/notify';
import type { Places, WorkPlace } from '../../../services/places';
import type { Check } from '../../../services/update';
import { Badge, confirm, Icon, type IconName, openOnSite } from '../../components';
import { CompanyLogo } from '../../components/CompanyLogo';
import { FestivalBanner } from '../../components/FestivalBanner';
import { Enter } from '../../components/Motion';
import { c, title, type } from '../../theme';
import Me from '../account/Me';
import { Briefs } from '../briefs/Briefs';
import { Conversations } from '../chat/Conversations';
import { Notices } from '../notices/Notices';
import Tasks from '../tasks/Tasks';
import DeadlineReminder from './DeadlineReminder';

/** While loading the site's menu: the workbench for online taskers (and repairers, admins) of a work group */
const worksInGroup = (a: Account) =>
  Boolean(a.orgId) && a.roles.some(r => r === 'tasker_online' || r === 'repair' || r === 'admin');

/** A notice's page: the app's own screen for it, else offered in the phone's browser */
function openPath(path: string) {
  const r = screenFor(path);
  if (r) return go(r);
  const p = safePath(path);
  if (!p) return;
  confirm(t.onWebsite, '', { text: t.openInBrowser, onPress: () => openOnSite(p) });
}

const tabIcons: Record<HomeTab, IconName> = {
  chats: 'chat',
  notices: 'bell',
  tasks: 'tasks',
  briefs: 'file',
  me: 'user',
};

function TopBar({ heading }: { heading: string }) {
  const insets = useSafeAreaInsets();
  const [online, setOnline] = useState(live.isOnline());
  useEffect(() => live.onState(setOnline), []);
  return (
    <View style={[st.top, { paddingTop: insets.top }]}>
      <Text style={st.heading} accessibilityRole="header" numberOfLines={2}>
        {heading}
      </Text>
      {online && <CompanyLogo style={st.brand} accessibilityLabel={w('ui.Shell.siteName')} />}
      {!online && <Text style={st.reconnect}>{t.reconnecting}</Text>}
    </View>
  );
}

type HomeProps = NativeStackScreenProps<Stack, 'Home'> & {
  account: Account;
  places: Places | null;
  briefs: boolean;
  signOut: () => void;
  onRequired: (check: Check) => void;
};

export default function Home({ navigation, route, account, places, briefs, signOut, onRequired }: HomeProps) {
  const p = places;
  const work: WorkPlace[] = p
    ? p.work
    : worksInGroup(account)
      ? [{ org: account.orgId, group: '', name: t.tasks, badge: 0 }]
      : [];
  const focused = useIsFocused();
  const [chat, setChat] = useState(0);
  const [bell, setBell] = useState(0);
  type TabDef = { key: HomeTab; label: string; badge?: number; badgeKind?: 'act' | 'grey' | 'hot' };
  const tabs: TabDef[] = [
    { key: 'chats', label: t.chats, badge: chat, badgeKind: 'act' },
    // the bell's unread notices; red when announcements wait for this person's confirmation
    {
      key: 'notices',
      label: t.notices,
      badge: Number(p?.announcements?.badge) || bell,
      badgeKind: Number(p?.announcements?.badge) ? 'hot' : 'act',
    },
  ];
  if (work.length)
    tabs.push({ key: 'tasks', label: t.tasks, badge: work.reduce((n, x) => n + x.badge, 0), badgeKind: 'grey' });
  if (p ? p.briefs : briefs) tabs.push({ key: 'briefs', label: t.briefsTab });
  tabs.push({ key: 'me', label: t.me });
  const [tab, setTab] = useState<HomeTab>(route.params?.tab || 'chats');
  // a notification or notice asked for a tab (services/notify.ts)
  useEffect(() => {
    if (route.params?.tab) setTab(route.params.tab);
  }, [route.params]);
  const forget = () => navigation.setParams({ tab: undefined, work: undefined, org: undefined });
  /** A tab chosen by hand forgets what a notification asked for, or the tab would open there again each time */
  const choose = (next: HomeTab) => {
    forget();
    setTab(next);
  };
  const selected = tabs.find(x => x.key === tab) ?? tabs[0];
  const shown = selected.key;
  useBadgeSync('chat', focused && shown !== 'chats', setChat);
  useBadgeSync('notice', focused && shown !== 'notices', setBell);
  useAppBadge(chat + bell);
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
      <TopBar
        heading={shown === 'briefs' ? p?.briefs?.name || t.briefsTab : shown === 'me' ? t.profile : selected.label}
      />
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
      <Enter key={shown}>
        {shown === 'chats' && (
          <Conversations
            me={account.id}
            open={cv => navigation.navigate('Chat', { id: cv.id, title: cv.title, seq: cv.seq })}
            onUnread={setChat}
          />
        )}
        {shown === 'notices' && (
          <Notices
            openPath={openPath}
            announcements={p ? Boolean(p.announcements) : !account.roles.every((r: string) => r === 'client')}
            onUnread={setBell}
          />
        )}
        {shown === 'tasks' && (
          <Tasks
            places={work}
            request={route.params}
            onOrg={forget}
            open={(org, r, wt) => navigation.navigate('Task', { org, id: r.id, tab: wt, title: r.code || r.name })}
          />
        )}
        {shown === 'briefs' && <Briefs open={(id, title) => navigation.navigate('Brief', { id, title })} />}
        {shown === 'me' && <Me onRequired={onRequired} account={account} me={p?.me || null} signOut={signOut} />}
      </Enter>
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
                  <Badge n={x.badge} kind={x.badgeKind} />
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
  mark: { position: 'absolute', top: -1, width: '72%', height: 3, backgroundColor: c.act, borderRadius: 2 },
  tabText: { fontSize: 12, color: c.muted, ...type(600) },
  tabOn: { color: c.ink, ...type(800) },
  tabBadge: {
    position: 'absolute',
    top: 2,
    left: '50%',
    marginLeft: 6,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: c.surface,
  },
});
