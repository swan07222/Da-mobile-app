// The role switcher (website app/web/views.js): a person with two or more roles picks one, and the tabs and links show that
// one only. A view decides what is listed, never what is allowed. Which views there are, what each one lists and how much
// waits there, the site says (GET /api/v1/views?view=); chats and the account are in every view.
import storage from 'expo-sqlite/kv-store';
import { type Account, ApiError, api } from './api';
import { lang } from './i18n';
import type { HomeTab } from './notify';
import { orgsIn, PAGES, type Places, type Project, placesOf } from './places';

/** The views the app knows how to show, in the order they are offered */
const VIEWS = ['admin', 'review', 'leader', 'tasker', 'client'] as const;
export type View = (typeof VIEWS)[number];
const isView = (key: unknown): key is View => VIEWS.some(v => v === key);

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

/** The views of this person with the menu of each; none with fewer than two, and none on a site from before them */
export async function loadViews(): Promise<RoleMenu[]> {
  const ask = (query = '') => api<Answer>(`/api/v1/views${query}`);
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
  const answers = [first, ...(await Promise.all(others.map(v => ask(`?view=${v.key}`))))];
  return views.flatMap(({ key, zh, en }) => {
    const menu = answers.find(a => a.view === key)?.menu;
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
  return { ...places, offline: whole.offline.filter(x => orgs.offline.has(x.org) || own(x.org)), me: whole.me };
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
