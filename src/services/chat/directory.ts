import { w } from '../i18n';

type Member = { id: string; name: string; photo: string; online?: boolean };
export type Last = {
  seq: number;
  from: string;
  fromName?: string;
  at: string;
  text: string;
  file: string;
  voice?: boolean;
  recalled?: boolean;
  system?: string;
};
export type Conv = {
  id: string;
  type: string;
  title: string;
  initials: string;
  photo: string;
  members: Member[];
  unread: number;
  last: Last | null;
  online?: boolean;
};
export type Person = {
  id: string;
  name: string;
  initials: string;
  photo: string;
  roles: string;
  group: string;
  online?: boolean;
  groups: { key: string; kind: 'team' | 'org' | 'staff' | 'client'; name: string; lead?: boolean }[];
};
export type Directory = { people: Person[]; ownTeam: string };
type Section = 'pinned' | 'team' | 'clients' | 'others' | 'direct';
const ORDER: Section[] = ['pinned', 'team', 'clients', 'others', 'direct'];

export const peerOf = (cv: Conv, me: string) =>
  cv.type === 'group' ? '' : (cv.members || []).find(m => m.id !== me)?.id || '';
export function systemLabel(kind: string) {
  if (kind === 'delivery') return w('chat.ChatList.systemDelivery');
  if (kind === 'approved') return w('chat.ChatList.systemApproved');
  if (kind === 'changes') return w('chat.ChatList.systemChanges');
  if (kind === 'call') return w('calls.chatCall');
  if (kind === 'call-missed') return w('calls.chatMissed');
  return w('chat.ChatList.systemNotice');
}

/** The list without a group the person is no longer in, and its unread messages off the total */
export function withoutChat<T extends { conversations: Conv[]; total?: number }>(list: T, id: string): T {
  const cv = list.conversations.find(x => x.id === id);
  if (!cv) return list;
  return {
    ...list,
    conversations: list.conversations.filter(x => x !== cv),
    ...(list.total === undefined ? {} : { total: Math.max(0, list.total - (cv.unread || 0)) }),
  };
}

export function conversationSections(
  listed: Conv[],
  directory: Directory | null,
  byId: ReadonlyMap<string, Person>,
  me: string,
  pins: string[],
  query: string,
) {
  // Legacy pin lists may contain duplicates. Keep the first position, as indexOf did.
  const rank = new Map<string, number>();
  pins.forEach((id, i) => {
    if (!rank.has(id)) rank.set(id, i);
  });
  const sections = new Map<Section, Conv[]>();
  for (const cv of listed) {
    if (query && !cv.title.toLowerCase().includes(query)) continue;
    let key: Section;
    if (rank.has(cv.id)) key = 'pinned';
    else if (!directory) key = 'direct';
    else {
      const groups = byId.get(peerOf(cv, me))?.groups || [];
      if (directory.ownTeam && groups.some(g => g.key === directory.ownTeam)) key = 'team';
      else key = groups.some(g => g.kind === 'client') ? 'clients' : 'others';
    }
    const section = sections.get(key);
    if (section) section.push(cv);
    else sections.set(key, [cv]);
  }
  sections.get('pinned')?.sort((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0));
  return ORDER.flatMap(key => {
    const data = sections.get(key);
    return data ? [{ key, title: w('chat.ChatList.section.' + key), data }] : [];
  });
}

export function suggestions({ people, ownTeam }: Directory) {
  const result = new Map<string, Person>();
  for (const match of [
    (g: Person['groups'][number]) => g.key === ownTeam && g.lead,
    (g: Person['groups'][number]) => g.kind === 'staff',
  ]) {
    for (const person of people) {
      if (!result.has(person.id) && person.groups.some(match)) result.set(person.id, person);
      if (result.size === 3) return [...result.values()];
    }
  }
  return [...result.values()];
}

const GROUP_RANK = { team: 1, org: 2, staff: 3, client: 4 };
const groupName = (g: Person['groups'][number]) =>
  g.name ||
  (g.kind === 'client'
    ? w('chat.dialogs.clients')
    : g.kind === 'staff'
      ? w('chat.dialogs.staff')
      : w('chat.dialogs.otherTaskers'));

/** The people picker's sections: own team first, then groups, staff, clients; leaders first. have: people to leave out */
export function peopleGroups({ people, ownTeam }: Directory, query: string, have: string[] = []) {
  const needle = query.trim().toLowerCase();
  const members = new Set(have);
  const groups = new Map<string, { key: string; title: string; rank: number; data: { p: Person; lead: boolean }[] }>();
  for (const p of people) {
    if (members.has(p.id)) continue;
    for (const g of p.groups) {
      const title = groupName(g);
      if (needle && !p.name.toLowerCase().includes(needle) && !title.toLowerCase().includes(needle)) continue;
      let group = groups.get(g.key);
      if (!group) {
        group = { key: g.key, title, rank: g.key === ownTeam ? 0 : GROUP_RANK[g.kind], data: [] };
        groups.set(g.key, group);
      }
      group.data.push({ p, lead: Boolean(g.lead) });
    }
  }
  const list = [...groups.values()];
  for (const g of list) g.data.sort((a, b) => Number(b.lead) - Number(a.lead) || a.p.name.localeCompare(b.p.name));
  return list.sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
}
