// What a tapped phone notification (or a notice) opens. The server puts a small `data` object on every notification
// (website: backend/src/modules/apps/push.js); `kind` says which screen:
//   chat   { conversation, seq }   the conversation
//   notice { path? }               what the notice is about; the chats without a path (an older site)
//   web    { path }                a page of the platform: the app's own screen for it when it has one (screenFor), else the page
//   call   { call, conversation }  the conversation, with a note to answer on the computer (no calls on the phone yet)
// The JPush listener calls openNotification with the notification's extras.
import { CommonActions, createNavigationContainerRef, StackActions } from '@react-navigation/native';
import { Alert } from 'react-native';
import { t } from './i18n';

export type HomeTab = 'chats' | 'tasks' | 'client' | 'briefs' | 'me';
export type WorkTab = 'todo' | 'fix' | 'review' | 'approved' | 'final';
export type Stack = {
  /**
   * work, org: the list and work group of the Tasks tab; project: the general project there. path: the site's page for what was
   * asked, opened instead when this person has no such tab
   */
  Home: { tab?: HomeTab; work?: WorkTab; org?: string; project?: string; path?: string } | undefined;
  /** seq: the message to open at, the newest without one; shot: goes with the next message */
  Chat: { id: string; title: string; seq?: number; shot?: string };
  /** org '': the site is asked which work group has the shot (FindTask) */
  Task: { org: string; id: string; tab: WorkTab; title: string };
  Brief: { id: string; title: string };
  /** A task of a general project (the site's /work/items/ID). said: what the step that led here did */
  Item: { id: string; title: string; said?: string };
  /** A project's guide and documents (/documents?production=ID) */
  Guide: { id: string; title: string };
  /** The client's view of a task package (/client/projects/ID), and of a general project (/client/work?production=ID) */
  Package: { id: string; title: string; at?: { shot: string; seconds: number } };
  Delivery: { id: string; title: string };
  Pay: undefined;
  Plan: undefined;
  /** The site's announcements, which each person confirms (/notices) */
  Announcements: undefined;
  /** The site's pages the app has no screen for, when they are too many for the profile */
  More: undefined;
  Privacy: undefined;
  /** The app's version, language, notifications, reporting and signing out */
  Settings: undefined;
  Teams: undefined;
  /** A team the person manages */
  Team: { id: string; title: string };
  Trials: undefined;
  Checklist: undefined;
  Projects: undefined;
  /** A post of the Projects page */
  Project: { id: string; title: string };
  /** id '': a new post */
  ProjectEdit: { id: string };
  /** A page of the site the app has no screen for, in the app and signed in; title '' : its own */
  Site: { path: string; title: string };
  /** A video on the site, or a file on the phone (uri). remark: a client may say what should change at a moment of it */
  Video: {
    path?: string;
    uri?: string;
    title: string;
    remark?: { project: string; title: string; shot: string; duration: number | null };
  };
};
export const navigation = createNavigationContainerRef<Stack>();

// Tapped before the screens were ready (the app was started by the tap): opened once they are
let waiting: Record<string, string> | null = null;

/** Only a path on the platform itself: "/briefs/b-1", never "//host" or "https://…" */
export const safePath = (p: unknown) => (typeof p === 'string' && /^\/(?!\/)[^\s\\]*$/.test(p) ? p : '');
/** Where the site's sign-in page leads on to (/login?next=…); '' when it does not say */
export function pathAfterLogin(login: string) {
  try {
    return safePath(decodeURIComponent(/[?&]next=([^&#]*)/.exec(login)?.[1] ?? ''));
  } catch {
    return '';
  }
}

export type Route =
  | { name: 'Home'; params: NonNullable<Stack['Home']> }
  | { name: 'Chat'; params: Stack['Chat']; call?: boolean }
  | { name: 'Task'; params: Stack['Task'] }
  | { name: 'Item'; params: Stack['Item'] }
  | { name: 'Brief' | 'Guide' | 'Package' | 'Delivery'; params: { id: string; title: string } }
  | {
      name:
        | 'Pay'
        | 'Plan'
        | 'Announcements'
        | 'More'
        | 'Privacy'
        | 'Settings'
        | 'Teams'
        | 'Trials'
        | 'Checklist'
        | 'Projects';
      params?: undefined;
    }
  | { name: 'Team' | 'Project'; params: { id: string; title: string } }
  | { name: 'ProjectEdit'; params: Stack['ProjectEdit'] }
  | { name: 'Site'; params: Stack['Site'] }
  | { name: 'Video'; params: Stack['Video'] };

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

const ONE = [
  ['Brief', /^\/briefs\/([^/]+)$/, t.briefsTab],
  ['Item', /^\/work\/items\/([^/]+)$/, t.tasks],
  ['Package', /^\/client\/projects\/([^/]+)$/, t.clientTab],
] as const;

/** The app's own screen for a page of the platform ("/briefs/b-1", "/g/work/fix#task-t1", "/chat/…"), or null */
export function screenFor(rawPath: string): Route | null {
  const p = safePath(rawPath);
  if (!p) return null;
  const [beforeHash, hash = ''] = p.split('#');
  const [beforeQuery, query = ''] = beforeHash.split('?');
  const path = beforeQuery.replace(/\/+$/, '');
  const asked = (name: string) => new RegExp(`(?:^|&)${name}=([^&]*)`).exec(query)?.[1] ?? '';
  const production = routeId(asked('production'));
  // One thing, named by the last part of the address
  for (const [name, at, title] of ONE) {
    const found = at.exec(path);
    if (!found) continue;
    const id = routeId(found[1]);
    return id ? { name, params: { id, title } } : null;
  }
  const home = (params: NonNullable<Stack['Home']>): Route => ({ name: 'Home', params: { ...params, path: p } });
  if (path === '/briefs') return home({ tab: 'briefs' });
  if (path === '/chat' || path.startsWith('/chat/')) return home({ tab: 'chats' });
  if (path === '/client') return home({ tab: 'client' });
  if (path === '/earnings') return { name: 'Pay' };
  if (path === '/plan') return { name: 'Plan' };
  if (path === '/notices') return { name: 'Announcements' };
  if (path === '/hall') return { name: 'Projects' };
  if (path === '/hall/new') return { name: 'ProjectEdit', params: { id: '' } };
  const hallPost = /^\/hall\/(h_[0-9a-f]+)$/.exec(path)?.[1];
  if (hallPost) return { name: 'Project', params: { id: hallPost, title: '' } };
  if (production) {
    if (path === '/work') return home({ tab: 'tasks', project: production });
    if (path === '/client/work') return { name: 'Delivery', params: { id: production, title: t.clientTab } };
    if (path === '/documents') return { name: 'Guide', params: { id: production, title: t.guide } };
  }
  // (/client/work without a project is no work group's)
  let m = /^\/(?!client\/)([A-Za-z0-9_-]+)\/work(?:\/(fix|review|approved|final))?$/.exec(path);
  if (m) {
    const tab = WORK_TABS[m[2] || ''];
    // (an address that was redirected has lost its #: the site names the shot in ?open= as well)
    const task = /^task-(.+)$/.exec(hash)?.[1] || asked('open');
    if (task) {
      const id = routeId(task);
      return id ? { name: 'Task', params: { org: m[1], id, tab, title: t.tasks } } : null;
    }
    return home({ tab: 'tasks', work: tab, org: m[1] });
  }
  m = /^\/work\/shot\/([^/]+)$/.exec(path);
  if (m) {
    const id = routeId(m[1]);
    return id ? { name: 'Task', params: { org: '', id, tab: 'todo', title: t.tasks } } : null;
  }
  return null;
}

/** What a page of the platform opens: the app's own screen, else the page itself in the app; null for anything else */
export function routeOf(path: string): Route | null {
  return screenFor(path) ?? (safePath(path) ? { name: 'Site', params: { path: safePath(path), title: '' } } : null);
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
  if (data.kind === 'notice') return routeOf(data.path) ?? { name: 'Home', params: { tab: 'chats' } };
  if (data.kind === 'web') return routeOf(data.path);
  return null;
}

/** Opens a route (from a notification or a notice). instead: in the place of the open page, so Back does not lead there again */
export function go(r: Route, instead = false) {
  if (!navigation.isReady()) return;
  // (navigate's overloads want each screen's name and params together: every Route is such a pair)
  const navigate = navigation.navigate as (
    name: Route['name'],
    params: Route['params'],
    how?: { pop: boolean },
  ) => void;
  // The tabs lie under everything else: what is open over them closes. (Without pop they would open a second time on top)
  if (r.name === 'Home') return navigate(r.name, r.params, { pop: true });
  // Already open further down (a chat, a shot from it, then "Ask about this shot"): that one goes, or its draft would be
  // there twice
  const page = pageOf(r);
  const routes = navigation.getRootState()?.routes ?? [];
  const kept = routes.filter((x, i) => i === routes.length - 1 || pageOf(x) !== page);
  if (kept.length < routes.length)
    navigation.dispatch(state => CommonActions.reset({ ...state, routes: kept, index: kept.length - 1 }));
  if (instead) navigation.dispatch(StackActions.replace(r.name, r.params));
  else navigate(r.name, r.params);
}

/** What a screen shows: which chat, shot, project or page */
function pageOf({ name, params }: { name: string; params?: object }) {
  const p = (params ?? {}) as { id?: string; path?: string; uri?: string };
  return `${name} ${p.id ?? p.path ?? p.uri ?? ''}`;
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
