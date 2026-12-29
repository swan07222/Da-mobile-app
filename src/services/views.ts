// The role switcher (website app/web/views.js): a person with two or more roles picks one, and the tabs and links show that
// one only. A view decides what is listed, never what is allowed. The site gives the app its whole menu, so it is split here
// by the same rules; chats, the account and announcements are in every view.
import storage from 'expo-sqlite/kv-store';
import type { Account } from './api';
import type { HomeTab } from './notify';
import type { Places, SitePage } from './places';

/** In the order they are offered; the first one a person has is where they start */
const VIEWS = ['admin', 'review', 'leader', 'tasker', 'client'] as const;
export type View = (typeof VIEWS)[number];

const ROLE_VIEW: Record<string, View> = {
  superadmin: 'admin',
  admin: 'admin',
  review: 'review',
  tasker_online: 'tasker',
  tasker_offline: 'tasker',
  client: 'client',
};

/**
 * 'leader' is not a role: the menu offers a team's pages only to who leads one (team reviewers have /team/review alone).
 * Unknown until the menu has been read.
 */
const leads = (a: Account, p: Places | null) =>
  !!p && a.roles.some(r => r !== 'client') && (p.briefs || p.more.some(x => /^\/team(\/offline)?(\?|$)/.test(x.href)));

export function viewsOf(account: Account, places: Places | null): View[] {
  const has = new Set(account.roles.map(r => ROLE_VIEW[r]));
  if (leads(account, places)) has.add('leader');
  return VIEWS.filter(v => has.has(v));
}

/** Which views a page of the site belongs to; a page not named here is in every one */
const PAGE_VIEWS: [RegExp, View[]][] = [
  [/^\/client([/?]|$)/, ['client']],
  [/^\/(team|briefs)([/?]|$)/, ['leader']],
  [/^\/tutorials([/?]|$)/, ['admin', 'review', 'leader', 'tasker']],
  [/^\/(reviewer|work\/review|work\/deliver|deliverer)([/?]|$)/, ['admin', 'review']],
  [/^\/repairer([/?]|$)/, ['admin', 'tasker']],
  [/^\/[\w-]+\/work\/guide([/?]|$)/, ['admin', 'leader', 'tasker']],
  [/^\/(admin|dispatch|projects|work)([/?]|$)/, ['admin']],
];

function inView(page: SitePage, view: View, views: View[]) {
  const theirs = PAGE_VIEWS.find(([re]) => re.test(page.href))?.[1];
  // never hide a page that none of this person's views would list
  return !theirs || theirs.includes(view) || !theirs.some(v => views.includes(v));
}

/** What one view lists of the site's places. With fewer than two views: all of them */
export function placesIn(places: Places, account: Account, view: View | '', views: View[]): Places {
  if (!view) return places;
  const superadmin = account.roles.includes('superadmin');
  const admin = superadmin || account.roles.includes('admin');
  const tasker = account.roles.some(r => r === 'tasker_online' || r === 'tasker_offline');
  const working = view === 'tasker' || view === 'leader';
  // an admin who is also a tasker opens their own group's work as a tasker
  const groups = (all: Places['work']) => {
    if (view === 'admin') return superadmin || !tasker ? all : [];
    if (!working) return [];
    return superadmin ? all.filter(x => x.org === account.orgId) : all;
  };
  const projects = places.projects.filter(x => {
    if (view === 'admin') return true;
    if (view === 'review') return x.flow === 'tasks';
    // (the whole menu does not say what an admin works on themselves)
    return view === 'tasker' && (x.does || admin);
  });
  return {
    ...places,
    work: groups(places.work),
    offline: groups(places.offline),
    projects,
    client: places.client && view === 'client',
    briefs: places.briefs && (view === 'leader' || !views.includes('leader')),
    plan: places.plan && view === 'tasker',
    earnings: places.earnings && (view === 'admin' || view === 'review' || view === 'tasker'),
    more: places.more.filter(x => inView(x, view, views)),
  };
}

/** How much waits in a view (not what every view shows) */
export function waitingIn(view: View, places: Places, account: Account, views: View[]) {
  const p = placesIn(places, account, view, views);
  const pages = p.more.reduce((n, x) => n + (x.badge ?? 0), 0);
  // the work groups' and projects' numbers are a tasker's own shots and tasks
  return view === 'tasker' ? [...p.work, ...p.offline, ...p.projects].reduce((n, x) => n + x.badge, pages) : pages;
}

export type Asked = { tab?: HomeTab; org?: string; project?: string };
const offers = (p: Places, { tab, org, project }: Asked) => {
  if (tab === 'client') return p.client;
  if (tab === 'briefs') return p.briefs;
  if (tab !== 'tasks') return true;
  if (org) return [...p.work, ...p.offline].some(x => x.org === org);
  const listed = p.projects.filter(x => x.flow === 'tasks');
  if (project) return listed.some(x => x.id === project);
  return p.work.length + p.offline.length + listed.length > 0;
};

/** The view to switch to for a tab a notification or notice asks for; undefined when the one shown has it, or none has */
export function viewFor(places: Places, account: Account, view: View | '', views: View[], asked: Asked) {
  if (!view || offers(placesIn(places, account, view, views), asked)) return undefined;
  return views.find(v => offers(placesIn(places, account, v, views), asked));
}

const KEY = 'm3d.view.';
export function keptView(account: string): View | '' {
  try {
    const kept = storage.getItemSync(KEY + account);
    return VIEWS.find(v => v === kept) ?? '';
  } catch {
    return '';
  }
}
export function keepView(account: string, view: View) {
  try {
    storage.setItemSync(KEY + account, view);
  } catch {
    // only the next start forgets it
  }
}
