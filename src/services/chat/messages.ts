// Messages as the chat screen shows them: what the server sends, what is still being sent, and how both become rows.
import { dayKey, dayLabel } from '../format';
import { w } from '../i18n';

export type Reply = {
  seq: number;
  from: string;
  fromName: string;
  text: string;
  file: string;
  voice?: boolean;
  image?: boolean;
  /** Recalled or deleted since, and the text says so */
  gone?: boolean;
};
export type Reaction = { emoji: string; count: number; mine: boolean; names: string[] };

type MsgFile = { name: string; size: number; image: boolean; audio?: string; expired?: boolean };
export type Msg = {
  seq: number;
  from: string;
  fromName?: string;
  fromPhoto?: string;
  at: string;
  text: string;
  file: MsgFile | null;
  fileExpired?: boolean;
  editedAt?: string;
  shots?: string[];
  recalled?: boolean;
  /** Deleted for everyone: only its number is left, and it is not shown */
  deleted?: boolean;
  /** This person may delete it for everyone */
  mayDelete?: boolean;
  original?: { text: string; file: { name: string } | null };
  system?: { kind: string; note?: string; url?: string };
  changeUntil?: string;
  reply?: Reply;
  forwarded?: { from: string; fromName: string };
  reactions?: Reaction[];
  voice?: { ms: number };
};
export type Pending = {
  cid: string;
  at: string;
  text: string;
  upload?: { uri: string; name: string; type: string; size: number };
  failed?: boolean;
  /** the site said no: only a tap sends it again */
  refused?: boolean;
  reply?: Reply;
  voice?: number;
  /** The shots it is about, by their ids */
  shots?: string[];
};
export type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'sys'; key: string; m: Msg }
  | { kind: 'msg'; key: string; m?: Msg; p?: Pending; from: string; head: boolean; at: string };

/** May I still edit or recall this message (checked when it is pressed, so no clock has to redraw the list) */
export const canChange = (m: Msg, me: string) =>
  m.from === me && !!m.changeUntil && Date.parse(m.changeUntil) > Date.now() && !m.recalled;

/** The name of the job that fetches a message's file; its card in the chat shows how far it is (MessageBody.tsx) */
export const chatFile = (conv: string, seq: number) => `chat:${conv}:${seq}`;

/** The messages nobody quotes, answers or edits any more, by number */
export type Gone = ReadonlyMap<number, 'recalled' | 'deleted'>;
/** deleted: heard of as deleted, also some that are not loaded */
export function goneIn(msgs: Msg[], deleted: ReadonlySet<number>): Gone {
  const gone = new Map<number, 'recalled' | 'deleted'>();
  for (const m of msgs) if (m.recalled) gone.set(m.seq, m.deleted ? 'deleted' : 'recalled');
  for (const seq of deleted) gone.set(seq, 'deleted');
  return gone;
}
function withoutWords(m: Msg, gone: Gone): Msg {
  if (m.deleted) return m;
  if (gone.get(m.seq) === 'deleted')
    return { seq: m.seq, from: m.from, at: m.at, text: '', file: null, recalled: true, deleted: true };
  const quoted = m.reply && !m.reply.gone && gone.get(m.reply.seq);
  if (!m.reply || !quoted) return m;
  const { seq, from, fromName } = m.reply;
  const text = quoted === 'deleted' ? w('chat.Messages.messageDeleted') : w('chat.Messages.messageRecalled');
  return { ...m, reply: { seq, from, fromName, text, file: '', gone: true } };
}
/**
 * The messages without what is gone: of a deleted one its number stays (what is new is asked for by numbers), and a quote says
 * what became of its message. The same list when there is nothing to take out
 */
export function withoutGone(msgs: Msg[], gone: Gone): Msg[] {
  if (!gone.size) return msgs;
  const list = msgs.map(m => withoutWords(m, gone));
  return list.some((m, i) => m !== msgs[i]) ? list : msgs;
}

/** A group's members who have read a message, and those who have not (names joined, so a memoized row keeps still) */
export type Readers = { count: number; total: number; names: string; waiting: string };
/** How far a member has read: they read message s when from < s <= read (from: where they joined or cleared) */
export type ReadMark = { id: string; read: number; from: number };

/** What a reply snapshot looks like before the server sends it back */
export const quoteOf = (m: Msg): Reply => ({
  seq: m.seq,
  from: m.from,
  fromName: m.fromName || '',
  text: m.text.slice(0, 200),
  file: m.file?.name || '',
  voice: Boolean(m.voice),
  image: Boolean(m.file?.image),
});

const GROUP_MS = 5 * 60000;
/** What is shown, newest first (the list is inverted): day marks, sender heads (a new one after 5 minutes), system cards */
export function rowsOf(msgs: Msg[], pending: Pending[], me: string, gone?: Gone): Row[] {
  const out: Row[] = [];
  let day = '';
  let from = '';
  let at = 0;
  let system = false;
  const items: { m?: Msg; p?: Pending; from: string; at: string; key: string }[] = [
    ...msgs.filter(m => !m.deleted).map(m => ({ m, from: m.from, at: m.at, key: `m${m.seq}` })),
    // the site sends an answer to a message that is gone without the quote
    ...pending.map(p => ({
      p: p.reply && gone?.has(p.reply.seq) ? { ...p, reply: undefined } : p,
      from: me,
      at: p.at,
      key: `p${p.cid}`,
    })),
  ];
  for (const it of items) {
    // One not sent on an earlier day still stands last: it belongs to the day above it, not to a second mark of its own.
    const time = Math.max(new Date(it.at).getTime(), it.p ? at : 0);
    const k = dayKey(time);
    const newDay = k !== day;
    if (newDay) out.push({ kind: 'day', key: `d${k}`, label: dayLabel(it.at) });
    const isSystem = Boolean(it.m?.system) || it.from === 'system';
    const head = newDay || isSystem || system || from !== it.from || time - at >= GROUP_MS;
    day = k;
    from = it.from;
    at = time;
    system = isSystem;
    if (isSystem && it.m) out.push({ kind: 'sys', key: it.key, m: it.m });
    else out.push({ kind: 'msg', key: it.key, m: it.m, p: it.p, from: it.from, head, at: it.at });
  }
  return out.reverse();
}

/** Who has read each message, kept per message so an unchanged row keeps the same object */
export function readersBy(marks: ReadMark[], names: ReadonlyMap<string, string>) {
  const cache = new Map<number, Readers>();
  const join = (list: ReadMark[]) => list.map(x => names.get(x.id) || '?').join(', ');
  return (seq: number): Readers => {
    const hit = cache.get(seq);
    if (hit) return hit;
    const members = marks.filter(x => x.from < seq);
    const done = members.filter(x => x.read >= seq);
    const waiting = members.filter(x => x.read < seq);
    const readers = { count: done.length, total: members.length, names: join(done), waiting: join(waiting) };
    cache.set(seq, readers);
    return readers;
  };
}
