// No longer in a group: the site's live event chat {id, gone: true} says so (taken out, or left on another device), or the
// person left here. Everything the phone keeps of the group goes, then the screens that show it hear about it. Being added
// back needs nothing: the list brings the group again and opening it starts afresh.
import { post } from '../api';
import { dropAnswer } from '../cache';
import { forgetDownloads } from '../files';
import * as live from '../live';
import { changed } from '../online';
import { forgetChat } from './outbox';

/** own: the person left the group on this phone, so there is nothing to tell them */
type Handler = (id: string, own: boolean) => void;
const watchers = new Set<Handler>();
export function watchGone(f: Handler) {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
}

function drop(id: string, own: boolean) {
  // A list asked for before this still holds the group: the next read must not share its answer
  changed();
  forgetChat(id);
  forgetDownloads(['chat', id]);
  dropAnswer(`chat-${id}`);
  for (const f of watchers) f(id, own);
}

const leaving = new Set<string>();
/** The event may come before the answer, or alone when the answer is lost */
export async function leaveGroup(id: string) {
  leaving.add(id);
  try {
    await post(`/chat/api/c/${id}/leave`, {});
    drop(id, true);
  } finally {
    leaving.delete(id);
  }
}

/** Listens for the whole time an account is signed in, whichever screen is open */
export const watchMembership = () =>
  live.on('chat', d => {
    if (d.gone === true && typeof d.id === 'string' && d.id) drop(d.id, leaving.has(d.id));
  });
