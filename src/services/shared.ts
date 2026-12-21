// What the website's menu shows this person (the page data's `shared`: website backend/src/app/web/react-pages.js shared()
// and web/nav.js sideNav), so the app shows the same places as the site's Shell: a workbench for each work group the person
// works in (with its to-do count), the team leader's briefs, the announcements with what waits for them, and the chat count.
import { page } from './api';

export type NavItem = { key: string; href: string; name: string; icon: string; badge: number | string; hot: boolean };
export type NavGroup = { key: string; name: string; href: string; items: NavItem[] };
export type Shared = {
  me: {
    id: string;
    name: string;
    initials: string;
    photo: string;
    email: string;
    active: boolean;
    roles: string;
    staff: boolean;
    tasker: boolean;
    admin: boolean;
  } | null;
  nav: NavGroup[];
  chatUnread: number;
  lang: string;
};

/** A work group's workbench (/<org>/work) as the menu offers it: the group, its name and its to do + to fix count */
export type WorkPlace = { org: string; group: string; name: string; badge: number };
export type Places = {
  work: WorkPlace[];
  briefs: NavItem | null;
  announcements: NavItem | null;
  me: Shared['me'];
  chatUnread: number;
};

const WORK_HREF = /^\/([A-Za-z0-9_-]+)\/work(?:\?|$)/;

/** The places of the site's menu the app has screens for */
export function placesOf(shared: Shared): Places {
  const work: WorkPlace[] = [];
  const orgs = new Set<string>();
  let briefs: NavItem | null = null;
  let announcements: NavItem | null = null;
  for (const g of shared.nav || []) {
    for (const it of g.items || []) {
      const m = WORK_HREF.exec(it.href || '');
      if (m && (it.key === `o-${m[1]}` || it.key === 'work') && !orgs.has(m[1])) {
        orgs.add(m[1]);
        work.push({ org: m[1], group: g.name, name: it.name, badge: Number(it.badge) || 0 });
      }
      if (it.key === 'briefs' && it.href === '/briefs') briefs = it;
      if (it.key === 'notices' && it.href === '/notices') announcements = it;
    }
  }
  return { work, briefs, announcements, me: shared.me, chatUnread: Number(shared.chatUnread) || 0 };
}

/** The menu as the site would show it now (any signed-in page carries it; the chat page is open to everyone signed in) */
export async function loadPlaces(): Promise<Places> {
  const out = await page<unknown>('/chat');
  return placesOf((out.shared || { nav: [], chatUnread: 0, me: null, lang: '' }) as Shared);
}
