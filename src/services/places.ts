// The places the website has for this person (the page data's `shared`: website backend/src/app/web/react-pages.js shared()).
// Which ones the app has a screen for, the site says outright (shared.places, web/nav.js places()): the workbench of each work
// group, the projects they are on, and briefs, announcements, pay, plan and the client's projects. A site from before that is
// read by its menu. The menu's other pages open in the app as pages of the site (`more`, screens/site/SitePage.tsx).
import { page } from './api';

type NavItem = { key: string; href: string; name: string; badge?: number | string };
type NavGroup = {
  key: string;
  name: string;
  items: NavItem[];
  /** The projects one can choose from in this group */
  projects?: { id: string; name: string; href: string; badge?: number }[];
};
type Told = {
  work: { org: string; name: string; badge: number }[];
  projects: { id: string; name: string; flow: 'shots' | 'tasks'; does: boolean; badge: number }[];
  pages: string[];
};
type Shared = {
  me: {
    id: string;
    name: string;
    initials: string;
    photo: string;
    email: string;
    active: boolean;
    /** The names of the roles: a list, or one text from an older site */
    roles: string[] | string;
    staff: boolean;
    tasker: boolean;
    admin: boolean;
  } | null;
  nav: NavGroup[];
  places?: Told;
};

/** A work group's workbench (/<org>/work): the group, its name and its to do + to fix count */
export type WorkPlace = { org: string; name: string; badge: number };
/** A project they are on. flow tasks: a general one, whose tasks are at /work?production=; does: they work in it themselves */
export type Project = Told['projects'][number];
/** A page of the site the app has no screen for */
export type SitePage = { href: string; name: string; group: string; badge?: number };
export type Places = {
  work: WorkPlace[];
  /** The work groups they work offline for (/<org>/offline). The badge is only there for who has no workbench in the group */
  offline: WorkPlace[];
  projects: Project[];
  briefs: boolean;
  /** Announcements waiting for their confirmation; null when they get none (clients) */
  announcements: number | null;
  plan: boolean;
  earnings: boolean;
  client: boolean;
  /** The pages of the site a role is there for (ROLE_PAGES), and the menu's others */
  pages: SitePage[];
  more: SitePage[];
  me: (Omit<NonNullable<Shared['me']>, 'roles'> & { roles: string }) | null;
};

/**
 * Where to look when nothing is to do here: the first place with something to do, else a general project (free: true). The site
 * counts only a person's own tasks there, not the ones that are free to take
 */
export function otherPlace<P extends { key: string; n: number; free?: boolean }>(all: P[], key: string): P | undefined {
  const others = all.filter(x => x.key !== key);
  return others.find(x => x.n > 0) ?? others.find(x => x.free);
}

const WORK_HREF = /^\/([A-Za-z0-9_-]+)\/work(?:\?|$)/;
const OFFLINE_HREF = /^\/([A-Za-z0-9_-]+)\/offline(?:\?|$)/;
/** The pages of the menu the app has a screen of its own for, by key */
export const PAGES = ['briefs', 'notices', 'client', 'plan', 'earnings'];

/** What reviewing and leading a team is done on: listed first, in this order */
const ROLE_PAGES = ['/reviewer', '/team/review', '/dispatch/team', '/team', '/team/offline'];
/** What waits on these are join requests, which the app counts on Teams */
const COUNTED_ON_TEAMS = ['/team', '/team/offline', '/admin/teams'];

/** The work group whose workbench a menu item opens; '' when it is another page. Keys: o-<group>, <project>:work, work (older) */
function workbenchOf(it: NavItem) {
  const org = WORK_HREF.exec(it.href || '')?.[1] ?? '';
  return org && (it.key === `o-${org}` || it.key === 'work' || it.key.endsWith(':work')) ? org : '';
}

/** What an older site's menu says of the same */
function readMenu(nav: NavGroup[]): Told {
  const work = new Map<string, Told['work'][number]>();
  const projects = new Map<string, Told['projects'][number]>();
  const items = nav.flatMap(g => (g.items || []).map(it => ({ g, it })));
  for (const { g, it } of items) {
    const org = workbenchOf(it);
    if (org && !work.has(org))
      work.set(org, {
        org,
        name: it.key.endsWith(':work') ? it.name : g.name || it.name,
        badge: Number(it.badge) || 0,
      });
  }
  for (const p of nav.flatMap(g => g.projects || [])) {
    if (!/^\/work\?production=/.test(p.href)) continue;
    projects.set(p.id, { id: p.id, name: p.name, flow: 'tasks', does: true, badge: Number(p.badge) || 0 });
  }
  return {
    work: [...work.values()],
    projects: [...projects.values()],
    pages: PAGES.filter(key => items.some(({ it }) => it.key === key)),
  };
}

/** Whether the app has its own screen for a menu item */
const hasScreen = (it: NavItem) =>
  PAGES.includes(it.key) ||
  // the Projects page, listed under Me
  /^\/hall([/?]|$)/.test(it.href) ||
  Boolean(workbenchOf(it)) ||
  OFFLINE_HREF.test(it.href) ||
  /^cw:|:w-mine$/.test(it.key) ||
  /^\/documents\?production=/.test(it.href);

/**
 * The work groups whose workbench or offline work a menu opens. A project in the picker opens its own first page: for whoever
 * works in a group that is one of these two, and only the project that is open now is listed as items as well
 */
export function orgsIn(nav: Pick<NavGroup, 'items' | 'projects'>[]) {
  const hrefs = nav.flatMap(g => [...(g.items || []), ...(g.projects || [])]).map(x => x.href || '');
  const orgs = (re: RegExp) => new Set(hrefs.flatMap(href => re.exec(href)?.[1] ?? []));
  return { work: orgs(WORK_HREF), offline: orgs(OFFLINE_HREF) };
}

const pathOf = (x: { href: string }) => x.href.split('?')[0];

/** The places of the site's menu, as the app shows them */
export function placesOf(shared: Partial<Shared>): Places {
  const nav = shared.nav || [];
  const { work, projects, pages } = shared.places ?? readMenu(nav);
  const items = nav.flatMap(g => (g.items || []).map(it => ({ g, it })));
  // (each project of the group lists it too, under the project's name; the picker says what waits in each project)
  const offline = [...orgsIn(nav).offline].map(org => {
    const here = (x: { href: string }) => OFFLINE_HREF.exec(x.href || '')?.[1] === org;
    const count = (x: { badge?: number | string }) => Number(x.badge) || 0;
    const listed = items.filter(({ it }) => here(it));
    const inProjects = nav.flatMap(g => g.projects || []).filter(here);
    return {
      org,
      name: work.find(x => x.org === org)?.name ?? listed[0]?.g.name ?? '',
      badge: Math.max(
        0,
        ...listed.map(({ it }) => count(it)),
        inProjects.reduce((n, x) => n + count(x), 0),
      ),
    };
  });
  const listed = new Map<string, SitePage>();
  for (const { g, it } of items)
    if (it.href && !hasScreen(it) && !listed.has(it.href))
      listed.set(it.href, {
        href: it.href,
        name: it.name,
        group: g.name,
        ...(Number(it.badge) > 0 && !COUNTED_ON_TEAMS.includes(pathOf(it)) ? { badge: Number(it.badge) } : {}),
      });
  const all = [...listed.values()];
  return {
    work,
    offline,
    projects,
    briefs: pages.includes('briefs'),
    announcements: pages.includes('notices')
      ? Number(items.find(({ it }) => it.key === 'notices')?.it.badge) || 0
      : null,
    plan: pages.includes('plan'),
    earnings: pages.includes('earnings'),
    client: pages.includes('client'),
    pages: ROLE_PAGES.flatMap(path => all.filter(x => pathOf(x) === path)),
    more: all.filter(x => !ROLE_PAGES.includes(pathOf(x))),
    me: shared.me ? { ...shared.me, roles: [shared.me.roles ?? []].flat().join(' · ') } : null,
  };
}

/**
 * The menu as the site would show it now (any signed-in page carries it; the chat page is open to everyone signed in). Nobody's
 * is empty: one that is says that the site could not make it, not that nothing is theirs
 */
export async function loadPlaces(): Promise<Places> {
  const shared = ((await page<unknown>('/chat')).shared || {}) as Partial<Shared>;
  if (!shared.nav?.length) throw new Error('No menu');
  return placesOf(shared);
}

/** Whether two addresses are the same page of the site: a form that was saved comes back to it with ?ok=, ?err= or ?msg= */
export function samePage(a: string, b: string) {
  const plain = (at: string) => {
    const [path, query = ''] = at.split('#')[0].split('?');
    return [path, ...query.split('&').filter(x => x && !/^(?:ok|err|msg)=/.test(x))].join('&');
  };
  return plain(a) === plain(b);
}
