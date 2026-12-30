// What the person wrote that the server does not have yet: a draft per chat, and messages being sent or not sent. Kept in the
// account's private documents, so leaving the chat or closing the app loses nothing; an explicit sign-out removes it with the
// account's other files. A message the connection lost is sent again by itself (resend.ts); one the site refused waits for a tap.
// Its cid stays the same, and the server answers a repeated cid with the message it already saved.
import { File } from 'expo-file-system';
import { z } from 'zod';
import { api, checkSession, sessionId } from '../api';
import { appendFile, discardUpload, localFile } from '../files';
import { createListeners } from '../listeners';
import { fileWord } from './icons';
import type { Msg, Pending, Reply } from './messages';

const reply = z.looseObject({
  seq: z.number(),
  from: z.string(),
  fromName: z.string(),
  text: z.string(),
  file: z.string(),
});
const chat = z.object({
  draft: z.string(),
  reply: reply.optional(),
  shot: z.string().optional(),
  items: z.array(
    z.object({
      cid: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
      at: z.string(),
      text: z.string(),
      // The copy of the file is named by its cid: an absolute address does not survive an iOS update
      upload: z.object({ name: z.string(), type: z.string(), size: z.number() }).optional(),
      reply: reply.optional(),
      voice: z.number().optional(),
      shots: z.array(z.string()).optional(),
      refused: z.boolean().optional(),
    }),
  ),
});
type Saved = z.infer<typeof chat>;
type Store = Record<string, Saved>;

const kept = (name: string) => localFile(['unsent'], name, true);
const INDEX = 'messages.json';

function readAll(): Store {
  const file = kept(INDEX);
  if (!file.exists) return {};
  let all: unknown;
  try {
    all = JSON.parse(file.textSync());
  } catch {
    return {};
  }
  // A damaged chat is left out on its own, never hiding the others
  return Object.fromEntries(
    Object.entries(all && typeof all === 'object' ? all : {}).flatMap(([id, value]) => {
      const out = chat.safeParse(value);
      return out.success ? [[id, out.data]] : [];
    }),
  );
}

function update(id: string, change: (saved: Saved) => Saved) {
  const all = readAll();
  const next = change(all[id] ?? { draft: '', items: [] });
  if (next.draft || next.reply || next.shot || next.items.length) all[id] = next;
  else delete all[id];
  // Written beside and moved over, so an interrupted write never damages the saved ones
  const partial = kept(INDEX + '.part');
  partial.writeSync(JSON.stringify(all));
  partial.moveSync(kept(INDEX), { overwrite: true });
}

/** item: a message being sent or not sent, as it is now; message: the server's answer that replaces it; neither: a draft changed */
type OutboxEvent = { id: string; cid?: string; item?: Pending; message?: Msg };
const events = createListeners<[OutboxEvent]>();
export const watchOutbox = events.watch;
const emit = events.tell;
const sending = new Set<string>();
// Sent since the app started: "Try again" tapped in a menu that was open while it went by itself (resend.ts) does nothing
const sent = new Set<string>();
// One per chat used since the app started. Aborted when the person is no longer in it: its sends stop, and an outbox a screen
// still holds neither reads nor writes. Opened again (added back), the chat gets a new one.
const chats = new Map<string, AbortController>();

/** No longer in this chat: its running sends stop, and its draft and unsent messages go. An unknown id changes nothing */
export function forgetChat(id: string) {
  chats.get(id)?.abort();
  chats.delete(id);
  try {
    const all = readAll();
    const saved = Object.hasOwn(all, id) && all[id];
    if (!saved) return;
    update(id, () => ({ draft: '', items: [] }));
    for (const x of saved.items) {
      const copy = x.upload && kept(x.cid);
      if (copy?.exists) copy.delete();
    }
  } catch {
    /* storage unavailable: the site refuses these messages anyway */
  }
  emit({ id });
}

/** Deleted messages: what waits here does not quote them any more, as the site would leave the quote out */
export function forgetQuotes(id: string, deleted: ReadonlySet<number>) {
  const kept = (r?: Reply) => (r && deleted.has(r.seq) ? undefined : r);
  try {
    const all = readAll();
    const saved = Object.hasOwn(all, id) && all[id];
    if (!saved || ![saved, ...saved.items].some(x => x.reply && !kept(x.reply))) return;
    update(id, x => ({ ...x, reply: kept(x.reply), items: x.items.map(i => ({ ...i, reply: kept(i.reply) })) }));
  } catch {
    /* storage unavailable: the chat leaves them out when it is opened */
  }
}

/** Sending the same again cannot change this answer: the site refused the message (not a lost connection or a pause it asks for) */
const isRefusal = (e: unknown) => {
  const { status = 0, code } = (e ?? {}) as { status?: number; code?: string };
  // 429 is a pause (too many messages in a minute), except for the day's files: those are used up until tomorrow
  if (status === 429) return code === 'daily file quota';
  return status >= 400 && status < 500 && status !== 401 && status !== 408;
};

/** Messages the connection lost, by chat, oldest first. since: older ones wait for a tap, as they may no longer be wanted */
export function lostMessages(since: number): { id: string; items: Pending[] }[] {
  try {
    return Object.entries(readAll()).flatMap(([id, x]) => {
      const lost = new Set(
        x.items.filter(i => !i.refused && !sending.has(i.cid) && Date.parse(i.at) >= since).map(i => i.cid),
      );
      const items = lost.size
        ? outbox(id)
            .load()
            .items.filter(i => lost.has(i.cid))
        : [];
      return items.length ? [{ id, items }] : [];
    });
  } catch {
    return [];
  }
}

/** For the chat list: each chat's draft, and the last message that was not sent in words (its text or file name; '' for a voice message) */
export function unsentChats(): Map<string, { draft: string; failed?: string }> {
  try {
    return new Map(
      Object.entries(readAll()).map(([id, x]) => {
        const last = x.items.filter(i => !sending.has(i.cid)).at(-1);
        return [
          id,
          { draft: x.draft, failed: last && (last.text || (last.voice ? '' : fileWord(last.upload?.name || ''))) },
        ];
      }),
    );
  } catch {
    return new Map();
  }
}

/** How many messages the server does not have, and how many chats hold a draft */
export function unsentCount() {
  try {
    const all = Object.values(readAll());
    return {
      messages: all.reduce((n, x) => n + x.items.length, 0),
      drafts: all.filter(x => x.draft.trim()).length,
    };
  } catch {
    return { messages: 0, drafts: 0 };
  }
}

/** One chat's unsent messages and draft, for the account signed in now: after a sign-out it neither reads nor writes */
export function outbox(id: string) {
  const session = sessionId();
  const running = chats.get(id) ?? new AbortController();
  chats.set(id, running);
  const { signal } = running;
  const check = () => {
    checkSession(session);
    if (signal.aborted) throw new Error('no longer in this chat');
  };
  /** Storage trouble must not stop a message from being sent: it is then kept only while the chat is open */
  const attempt = <T>(job: () => T, otherwise: T): T => {
    try {
      check();
      return job();
    } catch {
      return otherwise;
    }
  };

  async function keep(p: Pending): Promise<Pending> {
    let copy: File | undefined;
    try {
      check();
      let upload = p.upload;
      if (upload) {
        copy = kept(p.cid);
        if (upload.uri !== copy.uri) {
          await new File(upload.uri).copy(copy, { overwrite: true });
          check();
        }
        upload = { ...upload, uri: copy.uri };
      }
      const item = { ...p, upload, failed: undefined, refused: undefined };
      // One sent again keeps its place, so those that wait go in the order they were written
      update(id, x => ({
        ...x,
        items: x.items.some(i => i.cid === p.cid) ? x.items.map(i => (i.cid === p.cid ? item : i)) : [...x.items, item],
      }));
      if (p.upload && p.upload.uri !== copy?.uri) discardUpload(p.upload.uri);
      return item;
    } catch {
      try {
        checkSession(session);
        if (copy?.exists && copy.uri !== p.upload?.uri) copy.delete();
      } catch {
        /* goes with the account's other files */
      }
      return p;
    }
  }

  /** False, and nothing changes, while it is on its way */
  function discard(p: Pending) {
    if (sending.has(p.cid)) return false;
    attempt(() => {
      update(id, x => ({ ...x, items: x.items.filter(i => i.cid !== p.cid) }));
      const copy = p.upload && kept(p.cid);
      if (copy?.exists) copy.delete();
    }, undefined);
    discardUpload(p.upload?.uri);
    emit({ id });
    return true;
  }

  return {
    load(): { draft: string; reply?: Reply; shot?: string; items: Pending[] } {
      return attempt(
        () => {
          const saved = readAll()[id];
          if (!saved) return { draft: '', items: [] };
          const items = saved.items.flatMap((x): Pending[] => {
            const failed = !sending.has(x.cid);
            if (!x.upload) return [{ ...x, upload: undefined, failed }];
            const copy = kept(x.cid);
            return copy.exists ? [{ ...x, upload: { ...x.upload, uri: copy.uri }, failed }] : [];
          });
          return { draft: saved.draft, reply: saved.reply, shot: saved.shot, items };
        },
        { draft: '', items: [] },
      );
    },

    /** answering: the message it answers; shot: the shot it is about */
    saveDraft(draft: string, answering?: Reply, shot?: string) {
      attempt(() => {
        const saved = readAll()[id];
        if ((saved?.draft ?? '') === draft && saved?.reply?.seq === answering?.seq && saved?.shot === shot) return;
        update(id, x => ({ ...x, draft, reply: answering, shot }));
        emit({ id });
      }, undefined);
    },

    /**
     * Sends it, or sends it again. Watchers hear every step, also when the chat was left or opened again meanwhile.
     * after: kept at once, but sent only when this has ended (several photos arrive in the order they were picked)
     */
    async send(p: Pending, after?: Promise<unknown>) {
      if (sending.has(p.cid) || sent.has(p.cid) || signal.aborted) return;
      sending.add(p.cid);
      let item: Pending = { ...p, failed: false };
      emit({ id, cid: p.cid, item });
      try {
        item = await keep(item);
        emit({ id, cid: p.cid, item });
        await after;
        let body: FormData | string;
        if (item.upload) {
          const f = new FormData();
          appendFile(f, 'file', { uri: item.upload.uri, name: item.upload.name, type: item.upload.type });
          // React Native percent-encodes the name beside the file (中文.txt arrives as %E4%B8%AD…): the site takes this one
          f.append('fileName', item.upload.name);
          f.append('cid', item.cid);
          if (item.text) f.append('text', item.text);
          if (item.reply) f.append('replyTo', String(item.reply.seq));
          if (item.voice) f.append('voice', String(item.voice));
          if (item.shots?.length) f.append('shots', item.shots.join(','));
          body = f;
        } else {
          const { text, cid, reply, shots } = item;
          body = JSON.stringify({ text, cid, ...(reply && { replyTo: reply.seq }), ...(shots?.length && { shots }) });
        }
        check();
        const { message } = await api<{ message: Msg }>(`/chat/api/c/${id}/messages`, {
          method: 'POST',
          body,
          signal,
          timeoutMs: item.upload ? 600000 : 20000,
        });
        // Not the platform's answer (a proxy's page): kept as not sent, as sending it again is safe
        if (!Number.isSafeInteger(message?.seq)) throw new Error('Invalid reply');
        sending.delete(p.cid);
        sent.add(p.cid);
        discard(item);
        emit({ id, cid: p.cid, message });
      } catch (e) {
        sending.delete(p.cid);
        if (signal.aborted) {
          discardUpload(item.upload?.uri);
          emit({ id, cid: p.cid });
          return;
        }
        const refused = isRefusal(e);
        if (refused)
          attempt(
            () => update(id, x => ({ ...x, items: x.items.map(i => (i.cid === p.cid ? { ...i, refused } : i)) })),
            undefined,
          );
        emit({ id, cid: p.cid, item: { ...item, failed: true, refused } });
        throw e;
      }
    },

    discard,
  };
}
