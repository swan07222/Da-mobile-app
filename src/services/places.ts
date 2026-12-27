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
  chatUnread: number;
};

/** A work group's workbench (/<org>/work): the group, its name and its to do + to fix count */
export type WorkPlace = { org: string; name: string; badge: number };
/** A project they are on. flow tasks: a general one, whose tasks are at /work?production=; does: they work in it themselves */
export type Project = Told['projects'][number];
/** A page of the site the app has no screen for */
export type SitePage = { href: string; name: string; group: string };
export type Places = {
  work: WorkPlace[];
  projects: Project[];
  briefs: boolean;
  /** Announcements waiting for their confirmation; null when they get none (clients) */
  announcements: number | null;
  plan: boolean;
  earnings: boolean;
  client: boolean;
  more: SitePage[];
  me: (Omit<NonNullable<Shared['me']>, 'roles'> & { roles: string }) | null;
  chatUnread: number;
};

const WORK_HREF = /^\/([A-Za-z0-9_-]+)\/work(?:\?|$)/;
const PAGES = ['briefs', 'notices', 'client', 'plan', 'earnings'];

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
  Boolean(workbenchOf(it)) ||
  /^cw:|:w-mine$/.test(it.key) ||
  /^\/documents\?production=/.test(it.href);

/** The places of the site's menu, as the app shows them */
export function placesOf(shared: Partial<Shared>): Places {
  const nav = shared.nav || [];
  const { work, projects, pages } = shared.places ?? readMenu(nav);
  const items = nav.flatMap(g => (g.items || []).map(it => ({ g, it })));
  const more = new Map<string, SitePage>();
  for (const { g, it } of items)
    if (it.href && !hasScreen(it) && !more.has(it.href))
      more.set(it.href, { href: it.href, name: it.name, group: g.name });
  return {
    work,
    projects,
    briefs: pages.includes('briefs'),
    announcements: pages.includes('notices')
      ? Number(items.find(({ it }) => it.key === 'notices')?.it.badge) || 0
      : null,
    plan: pages.includes('plan'),
    earnings: pages.includes('earnings'),
    client: pages.includes('client'),
    more: [...more.values()],
    me: shared.me ? { ...shared.me, roles: [shared.me.roles ?? []].flat().join(' · ') } : null,
    chatUnread: Number(shared.chatUnread) || 0,
  };
}

/** The menu as the site would show it now (any signed-in page carries it; the chat page is open to everyone signed in) */
export async function loadPlaces(): Promise<Places> {
  return placesOf(((await page<unknown>('/chat')).shared || {}) as Partial<Shared>);
}

/** Whether two addresses are the same page of the site: a form that was saved comes back to it with ?ok=, ?err= or ?msg= */
export function samePage(a: string, b: string) {
  const plain = (at: string) => {
    const [path, query = ''] = at.split('#')[0].split('?');
    return [path, ...query.split('&').filter(x => x && !/^(?:ok|err|msg)=/.test(x))].join('&');
  };
  return plain(a) === plain(b);
}
