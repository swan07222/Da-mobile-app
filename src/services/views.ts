// The role switcher (website app/web/views.js): a person with two or more roles picks one, and the tabs and links show that
// one only. A view decides what is listed, never what is allowed. Which views there are, what each one lists and how much
// waits there, the site says (GET /api/v1/views?view=); chats and the account are in every view.
import storage from 'expo-sqlite/kv-store';
import { type Account, ApiError, api } from './api';
import { lang, t } from './i18n';
import type { HomeTab } from './notify';
import { orgsIn, PAGES, type Places, type Project, placesOf, type WorkPlace } from './places';

/** The views the app knows how to show, in the order they are offered */
const VIEWS = ['admin', 'review', 'leader', 'tasker', 'client'] as const;
export type View = (typeof VIEWS)[number];
const isView = (key: unknown): key is View => VIEWS.some(v => v === key);

/** Which view each role belongs to (website app/web/views.js). A team leader's comes from the teams, not from a role */
const ROLE_VIEW: Record<string, View> = {
  superadmin: 'admin',
  admin: 'admin',
  review: 'review',
  tasker_online: 'tasker',
  tasker_offline: 'tasker',
  client: 'client',
};
/** The views that do shots: the others have no workbench among their tabs. '': an account shown whole */
const WORKS: (View | '')[] = ['', 'leader', 'tasker'];
export const worksIn = (view: View | '') => WORKS.includes(view);

/** Signed in for clients alone. An account with no role yet is a newcomer, not a client */
export const clientOnly = (a: Pick<Account, 'roles'>) => a.roles.length > 0 && a.roles.every(r => r === 'client');

type Named = { zh: string; en: string };
type Item = Named & { key: string; href: string; badge?: number };
type Listed = Named & { id: string; flow: Project['flow']; does: boolean; badge?: number; href: string };
type Group = Named & { key: string; items: Item[]; projects?: Listed[] };
type Answer = { view: string; views: (Named & { key: string; n: number })[]; menu: Group[] };

/** One view as the site tells it: its name in both languages, how much waits there, its menu */
export type RoleMenu = Named & { view: View; waiting: number; menu: Group[] };
/** One view as the app shows it */
export type RoleView = { view: View; name: string; waiting: number; places: Places };

/** The view of an account whose roles all belong to one; '' for several (or for a newcomer without any) */
export function onlyView({ roles }: Pick<Account, 'roles'>): View | '' {
  const has = new Set(roles.flatMap(r => ROLE_VIEW[r] ?? []));
  return has.size === 1 ? [...has][0] : '';
}

/**
 * The views of this person with the menu of each; none with fewer than two, and none on a site from before them. One that could
 * not be read stays as it was (before). A menu is never empty: one that is could not be made (places.ts loadPlaces)
 */
export async function loadViews(before: RoleMenu[] = []): Promise<RoleMenu[]> {
  const ask = async (query = '') => {
    const answer = await api<Answer>(`/api/v1/views${query}`);
    if (!answer.menu.length) throw new Error('No menu');
    return answer;
  };
  let first: Answer;
  try {
    first = await ask();
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return [];
    throw e;
  }
  const views = first.views.filter(v => isView(v.key));
  if (views.length < 2) return [];
  const others = views.filter(v => v.key !== first.view);
  const asked = await Promise.allSettled(others.map(v => ask(`?view=${v.key}`)));
  const failed = asked.find((x, i) => x.status === 'rejected' && !before.some(m => m.view === others[i].key));
  if (failed?.status === 'rejected') throw failed.reason;
  const answers = [first, ...asked.flatMap(x => (x.status === 'fulfilled' ? [x.value] : []))];
  return views.flatMap(({ key, zh, en }) => {
    const menu = answers.find(a => a.view === key)?.menu ?? before.find(m => m.view === key)?.menu;
    // an answer counts nothing for the view it shows, so the number comes from the answer about another one
    const waiting = Math.max(...answers.map(a => a.views.find(v => v.key === key)?.n ?? 0));
    return menu && isView(key) ? [{ view: key, zh, en, waiting, menu }] : [];
  });
}

const nameOf = (x: Named) => (lang === 'zh' ? x.zh : x.en);

/**
 * What one view lists of the site's places. whole: those of the whole menu, which names the work groups and what waits in each.
 * ownGroup: a tasker keeps their own group's workbench, also when its shots belong to no project and no menu lists it.
 */
export function placesIn(of: Pick<RoleMenu, 'view' | 'menu'>, whole: Places, ownGroup: string): Places {
  const nav = of.menu.map(g => ({
    key: g.key,
    name: nameOf(g),
    items: g.items.map(it => ({ key: it.key, href: it.href, name: nameOf(it), badge: it.badge })),
    projects: g.projects?.map(p => ({ id: p.id, name: nameOf(p), href: p.href, badge: p.badge })),
  }));
  const orgs = orgsIn(nav);
  const own = (org: string) => of.view === 'tasker' && org === ownGroup;
  const keys = new Set(nav.flatMap(g => g.items.map(it => it.key)));
  const places = placesOf({
    nav,
    places: {
      work: whole.work.filter(x => orgs.work.has(x.org) || own(x.org)),
      projects: of.menu.flatMap(g =>
        (g.projects ?? []).map(p => ({ id: p.id, name: nameOf(p), flow: p.flow, does: p.does, badge: p.badge ?? 0 })),
      ),
      pages: PAGES.filter(key => keys.has(key)),
    },
  });
  const offline = whole.offline.filter(x => orgs.offline.has(x.org) || own(x.org));
  return shownIn(of.view, { ...places, offline, me: whole.me });
}

/**
 * The places a role has on the phone. Admins open every brief, though their menu lists only the page they publish them on; and who
 * looks after work groups without working in them finds the workbenches among the other pages
 */
export function shownIn(view: View | '', p: Places): Places {
  if (worksIn(view)) return p;
  // (a group has both: the headings tell its two apart)
  const benches = (list: Places['work'], page: string, group: string) =>
    list.map(x => ({
      href: `/${x.org}/${page}`,
      name: x.name,
      group,
      ...(x.badge ? { badge: x.badge } : {}),
    }));
  return {
    ...p,
    briefs: p.briefs || view === 'admin',
    work: [],
    offline: [],
    more: [...p.more, ...benches(p.work, 'work', t.tasks), ...benches(p.offline, 'offline', t.offlineWork)],
  };
}

/** What has a count, each place named the same however a view lists it */
function counted(p: Places) {
  const counts = new Map<string, number>();
  const add = (key: string, n = 0) => counts.set(key, Math.max(n, counts.get(key) ?? 0));
  for (const x of p.work) add(`/${x.org}/work`, x.badge);
  for (const x of p.offline) add(`/${x.org}/offline`, x.badge);
  for (const x of p.projects) add(`project:${x.id}`, x.badge);
  for (const x of [...p.pages, ...p.more]) add(x.href.split('?')[0], x.badge);
  return counts;
}

/** What another role's count has that the role shown already counts on the screen, so it is not counted a second time */
export function alsoShown(other: Places, shown: Places) {
  const here = counted(shown);
  return [...counted(other)].reduce((n, [key, x]) => n + Math.min(x, here.get(key) ?? 0), 0);
}

/**
 * What waits behind the Me tab: in the other roles, and in what is listed there for the one shown (its pages, announcements to
 * confirm, team: join requests and invitations)
 */
export function waitingInMe(others: { waiting: number }[], p: Places | null, team: number) {
  const pages = p ? [...p.pages, ...p.more].reduce((n, x) => n + (x.badge ?? 0), p.announcements ?? 0) : 0;
  return others.reduce((n, x) => n + x.waiting, pages + team);
}

/** What the Tasks tab lists: the workbenches, the offline work groups and the general projects */
export type TaskPlaces = { work: WorkPlace[]; offline: WorkPlace[]; projects: Project[] };
/** p: what the view shown lists; null while the site's menu loads, when an own work group is known from the account */
export function taskPlaces(a: Pick<Account, 'orgId' | 'roles'>, view: View | '', p: Places | null): TaskPlaces {
  if (p) return { work: p.work, offline: p.offline, projects: p.projects.filter(x => x.flow === 'tasks') };
  const own = (role: string, name: string): WorkPlace[] =>
    worksIn(view) && a.orgId && a.roles.includes(role) ? [{ org: a.orgId, name, badge: 0 }] : [];
  return { work: own('tasker_online', t.tasks), offline: own('tasker_offline', ''), projects: [] };
}

/** The tabs of the home screen, in their order. chat, me, more: what waits behind the tabs */
export function homeTabs(
  p: Places | null,
  { work, offline, projects }: TaskPlaces,
  chat: number,
  me: number,
  more: { client?: number; briefs?: number } = {},
) {
  const tabs: { key: HomeTab; badge?: number }[] = [{ key: 'chats', badge: chat }];
  const tasks = [...work, ...offline, ...projects];
  if (tasks.length) tabs.push({ key: 'tasks', badge: tasks.reduce((n, x) => n + x.badge, 0) });
  if (p?.client) tabs.push({ key: 'client', ...(more.client ? { badge: more.client } : {}) });
  if (p?.briefs) tabs.push({ key: 'briefs', ...(more.briefs ? { badge: more.briefs } : {}) });
  tabs.push({ key: 'me', badge: me });
  return tabs;
}

/** Whether what a notification or notice asks for is among these tabs */
export const hasAsked = (
  tabs: { key: HomeTab }[],
  { work, offline, projects }: TaskPlaces,
  { tab, org, project }: Asked = {},
) =>
  tabs.some(x => x.key === tab) &&
  (!org || [...work, ...offline].some(x => x.org === org)) &&
  (!project || projects.some(x => x.id === project));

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
export function viewFor(views: RoleView[], shown: View | '', asked: Asked) {
  const now = views.find(v => v.view === shown);
  if (!now || offers(now.places, asked)) return undefined;
  return views.find(v => offers(v.places, asked))?.view;
}

const KEY = 'm3d.view.';
export function keptView(account: string): View | '' {
  try {
    const kept = storage.getItemSync(KEY + account);
    return isView(kept) ? kept : '';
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
