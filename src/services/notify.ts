// What a tapped phone notification (or a notice) opens. The server puts a small `data` object on every notification
// (website: backend/src/modules/apps/push.js); `kind` says which screen:
//   chat   { conversation, seq }   the conversation
//   notice {}                      the notices tab
//   web    { path }                a page of the platform: opened as the app's own screen when the app has one (screenFor)
//   call   { call, conversation }  the conversation, with a note to answer on the computer (no calls on the phone yet)
// The JPush listener calls openNotification with the notification's extras.
import { createNavigationContainerRef } from '@react-navigation/native';
import { Alert } from 'react-native';
import { t } from './i18n';

export type HomeTab = 'chats' | 'notices' | 'tasks' | 'briefs' | 'me';
export type WorkTab = 'todo' | 'fix' | 'review' | 'approved' | 'final';
export type Stack = {
  Home: { tab?: HomeTab; work?: WorkTab; org?: string } | undefined;
  /** seq: the message to open at, the newest without one */
  Chat: { id: string; title: string; seq?: number };
  /** org '': the site is asked which work group has the shot (FindTask) */
  Task: { org: string; id: string; tab: WorkTab; title: string };
  Brief: { id: string; title: string };
};
export const navigation = createNavigationContainerRef<Stack>();

// Tapped before the screens were ready (the app was started by the tap): opened once they are
let waiting: Record<string, string> | null = null;

/** Only a path on the platform itself: "/briefs/b-1", never "//host" or "https://…" */
export const safePath = (p: unknown) => (typeof p === 'string' && /^\/(?!\/)[^\s\\]*$/.test(p) ? p : '');

type Route =
  | { name: 'Home'; params: { tab: HomeTab; work?: WorkTab; org?: string } }
  | { name: 'Chat'; params: { id: string; title: string }; call?: boolean }
  | { name: 'Task'; params: Stack['Task'] }
  | { name: 'Brief'; params: Stack['Brief'] };

function routeId(value: string) {
  try {
    const id = decodeURIComponent(value);
    return id && id !== '.' && id !== '..' && !/[\\/]/.test(id) && !/\p{Cc}/u.test(id) ? id : null;
  } catch {
    return null;
  }
}

const WORK_TABS: Record<string, WorkTab> = {
  '': 'todo',
  fix: 'fix',
  review: 'review',
  approved: 'approved',
  final: 'final',
};

/** The app's own screen for a page of the platform ("/briefs/b-1", "/g/work/fix#task-t1", "/chat/…"), or null */
export function screenFor(rawPath: string): Route | null {
  const p = safePath(rawPath);
  if (!p) return null;
  const [beforeHash, hash = ''] = p.split('#');
  const path = beforeHash.split('?')[0].replace(/\/+$/, '');
  let m = /^\/briefs\/([^/]+)$/.exec(path);
  if (m) {
    const id = routeId(m[1]);
    return id ? { name: 'Brief', params: { id, title: t.briefsTab } } : null;
  }
  if (path === '/briefs') return { name: 'Home', params: { tab: 'briefs' } };
  if (path === '/notices') return { name: 'Home', params: { tab: 'notices' } };
  if (path === '/chat' || path.startsWith('/chat/')) return { name: 'Home', params: { tab: 'chats' } };
  m = /^\/([A-Za-z0-9_-]+)\/work(?:\/(fix|review|approved|final))?$/.exec(path);
  if (m) {
    const tab = WORK_TABS[m[2] || ''];
    const task = /^task-(.+)$/.exec(hash);
    if (task) {
      const id = routeId(task[1]);
      return id ? { name: 'Task', params: { org: m[1], id, tab, title: t.tasks } } : null;
    }
    return { name: 'Home', params: { tab: 'tasks', work: tab, org: m[1] } };
  }
  m = /^\/work\/shot\/([^/]+)$/.exec(path);
  if (m) {
    const id = routeId(m[1]);
    return id ? { name: 'Task', params: { org: '', id, tab: 'todo', title: t.tasks } } : null;
  }
  return null;
}

/** The screen for a notification's data, or null if it names nothing the app knows */
export function routeFor(data: Record<string, string> | null | undefined): Route | null {
  if (!data) return null;
  if (
    (data.kind === 'chat' || data.kind === 'call') &&
    typeof data.conversation === 'string' &&
    routeId(data.conversation) === data.conversation &&
    !/[?#%\s]/.test(data.conversation)
  ) {
    return {
      name: 'Chat',
      params: { id: String(data.conversation), title: data.kind === 'call' ? t.callTitle : t.chats },
      call: data.kind === 'call',
    };
  }
  if (data.kind === 'notice') return { name: 'Home', params: { tab: 'notices' } };
  if (data.kind === 'web') return screenFor(data.path);
  return null;
}

/** Opens a route (from a notification or a notice) */
export function go(r: Route) {
  if (!navigation.isReady()) return;
  // (each branch typed on its own: navigate's overloads want the screen name and its params together)
  if (r.name === 'Home') navigation.navigate('Home', r.params);
  else if (r.name === 'Chat') navigation.navigate('Chat', r.params);
  else if (r.name === 'Task') navigation.navigate('Task', r.params);
  else navigation.navigate('Brief', r.params);
}

export function openNotification(data: Record<string, string> | null | undefined) {
  const r = routeFor(data);
  if (!r) return;
  if (!navigation.isReady()) {
    waiting = data || null;
    return;
  }
  go(r);
  if (r.name === 'Chat' && r.call) Alert.alert(t.callTitle, t.callOnComputer);
}

/** The screens are ready (NavigationContainer onReady): open what was tapped meanwhile */
export function screensReady() {
  const d = waiting;
  waiting = null;
  if (d) openNotification(d);
}

// A tap queued while navigation is mounting belongs only to the outgoing session.
export function clearWaitingNotification() {
  waiting = null;
}
