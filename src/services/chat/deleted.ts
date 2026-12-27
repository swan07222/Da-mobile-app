// Deleted for everyone: by who wrote it, in a chat of two by the other person as well, in a group also by its owner. The site's
// live event chat {id, seq, change: 'delete'} says so; a phone that was away finds the numbers of the messages deleted last with
// each chat (deleted). What this phone keeps of such a message goes, then the screens that show it hear about it.
import { post } from '../api';
import { keepAnswer, keptAnswer } from '../cache';
import { forgetDownloads } from '../files';
import { forgetJob, stopJob } from '../jobs';
import * as live from '../live';
import { type Conv, withoutDeleted } from './directory';
import { chatFile, goneIn, type Msg, withoutGone } from './messages';
import { forgetQuotes } from './outbox';

const NONE: ReadonlySet<number> = new Set();
/** By chat, what was heard of since the app started. Never changed in place: a screen sees news by its being another map */
let known: ReadonlyMap<string, ReadonlySet<number>> = new Map();
export const deletedMessages = () => known;
/** One chat's: the same set until there is news of it */
export const deletedIn = (id: string) => known.get(id) ?? NONE;

const watchers = new Set<() => void>();
export function watchDeleted(f: () => void) {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
}

/** What the phone keeps of a chat for a time without a connection (useConversation.ts) */
async function cleanChat(id: string) {
  const name = `chat-${id}`;
  const kept = await keptAnswer<{ msgs: Msg[] }>(name);
  if (!Array.isArray(kept?.msgs)) return;
  const msgs = withoutGone(kept.msgs, goneIn(kept.msgs, deletedIn(id)));
  if (msgs !== kept.msgs) await keepAnswer(name, { ...kept, msgs: msgs.filter(m => !m.deleted) });
}
/** The same for the chat list. The site's next list takes its place anyway */
async function cleanList() {
  const kept = await keptAnswer<{ conversations: Conv[] }>('chats');
  if (!Array.isArray(kept?.conversations)) return;
  const conversations = withoutDeleted(kept.conversations, known);
  if (conversations !== kept.conversations) await keepAnswer('chats', { ...kept, conversations });
}

/** seqs: as the site sends them, so mostly numbers heard of before; those change nothing */
export function forgetMessages(id: string, seqs: unknown) {
  const old = deletedIn(id);
  const news = (Array.isArray(seqs) ? seqs : []).filter((x): x is number => Number.isSafeInteger(x) && !old.has(x));
  if (!news.length) return;
  known = new Map(known).set(id, new Set([...old, ...news]));
  for (const seq of news) {
    // its file, on its way or already here
    stopJob(chatFile(id, seq));
    forgetJob(chatFile(id, seq));
  }
  forgetDownloads(['chat', id], news.map(String));
  forgetQuotes(id, deletedIn(id));
  void cleanChat(id);
  for (const f of watchers) f();
}
function heard(id: string, seq: number) {
  forgetMessages(id, [seq]);
  void cleanList();
}

/** The live event may come before the answer, or not at all */
export async function deleteMessage(id: string, seq: number) {
  await post(`/chat/api/c/${id}/messages/${seq}/delete`, {});
  heard(id, seq);
}

/** Listens for the whole time an account is signed in, whichever screen is open */
export const watchDeletions = () =>
  live.on('chat', d => {
    if (d.change === 'delete' && typeof d.id === 'string' && d.id) heard(d.id, Number(d.seq));
  });
