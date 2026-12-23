// What the person wrote that the server does not have yet: a draft per chat, and messages being sent or not sent. Kept in the
// account's private documents, so leaving the chat or closing the app loses nothing; an explicit sign-out removes it with the
// account's other files. A failed message waits for a tap: nothing is sent again by itself. Its cid stays the same, and the
// server answers a repeated cid with the message it already saved.
import { File } from 'expo-file-system';
import { z } from 'zod';
import { api, checkSession, sessionId } from '../api';
import { appendFile, discardUpload, localFile } from '../files';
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
  items: z.array(
    z.object({
      cid: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
      at: z.string(),
      text: z.string(),
      // The copy of the file is named by its cid: an absolute address does not survive an iOS update
      upload: z.object({ name: z.string(), type: z.string(), size: z.number() }).optional(),
      reply: reply.optional(),
      voice: z.number().optional(),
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
  if (next.draft || next.reply || next.items.length) all[id] = next;
  else delete all[id];
  // Written beside and moved over, so an interrupted write never damages the saved ones
  const partial = kept(INDEX + '.part');
  partial.writeSync(JSON.stringify(all));
  partial.moveSync(kept(INDEX), { overwrite: true });
}

/** item: a message being sent or not sent, as it is now; message: the server's answer that replaces it; neither: a draft changed */
export type OutboxEvent = { id: string; cid?: string; item?: Pending; message?: Msg };
const watchers = new Set<(e: OutboxEvent) => void>();
export function watchOutbox(f: (e: OutboxEvent) => void) {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
}
const emit = (e: OutboxEvent) => {
  for (const f of watchers) f(e);
};
const sending = new Set<string>();

/** For the chat list: each chat's draft, and the last message that was not sent in words (its text or file name; '' for a voice message) */
export function unsentChats(): Map<string, { draft: string; failed?: string }> {
  try {
    return new Map(
      Object.entries(readAll()).map(([id, x]) => {
        const last = x.items.filter(i => !sending.has(i.cid)).at(-1);
        return [id, { draft: x.draft, failed: last && (last.text || (last.voice ? '' : last.upload?.name || '')) }];
      }),
    );
  } catch {
    return new Map();
  }
}

/** One chat's unsent messages and draft, for the account signed in now: after a sign-out it neither reads nor writes */
export function outbox(id: string) {
  const session = sessionId();
  /** Storage trouble must not stop a message from being sent: it is then kept only while the chat is open */
  const attempt = <T>(job: () => T, otherwise: T): T => {
    try {
      checkSession(session);
      return job();
    } catch {
      return otherwise;
    }
  };

  async function keep(p: Pending): Promise<Pending> {
    let copy: File | undefined;
    try {
      checkSession(session);
      let upload = p.upload;
      if (upload) {
        copy = kept(p.cid);
        if (upload.uri !== copy.uri) {
          await new File(upload.uri).copy(copy, { overwrite: true });
          checkSession(session);
        }
        upload = { ...upload, uri: copy.uri };
      }
      const item = { ...p, upload, failed: undefined };
      update(id, x => ({ ...x, items: [...x.items.filter(i => i.cid !== p.cid), item] }));
      if (p.upload && p.upload.uri !== copy?.uri) discardUpload(p.upload.uri);
      return item;
    } catch {
      if (copy && copy.uri !== p.upload?.uri) attempt(() => copy?.exists && copy.delete(), false);
      return p;
    }
  }

  function discard(p: Pending) {
    attempt(() => {
      update(id, x => ({ ...x, items: x.items.filter(i => i.cid !== p.cid) }));
      const copy = p.upload && kept(p.cid);
      if (copy?.exists) copy.delete();
    }, undefined);
    discardUpload(p.upload?.uri);
    emit({ id });
  }

  return {
    load(): { draft: string; reply?: Reply; items: Pending[] } {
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
          return { draft: saved.draft, reply: saved.reply, items };
        },
        { draft: '', items: [] },
      );
    },

    saveDraft(draft: string, answering?: Reply) {
      attempt(() => {
        const saved = readAll()[id];
        if ((saved?.draft ?? '') === draft && saved?.reply?.seq === answering?.seq) return;
        update(id, x => ({ ...x, draft, reply: answering }));
        emit({ id });
      }, undefined);
    },

    /** Sends it, or sends it again. Watchers hear every step, also when the chat was left or opened again meanwhile. */
    async send(p: Pending) {
      if (sending.has(p.cid)) return;
      sending.add(p.cid);
      let item: Pending = { ...p, failed: false };
      emit({ id, cid: p.cid, item });
      try {
        item = await keep(item);
        emit({ id, cid: p.cid, item });
        let body: FormData | string;
        if (item.upload) {
          const f = new FormData();
          appendFile(f, 'file', { uri: item.upload.uri, name: item.upload.name, type: item.upload.type });
          f.append('cid', item.cid);
          if (item.text) f.append('text', item.text);
          if (item.reply) f.append('replyTo', String(item.reply.seq));
          if (item.voice) f.append('voice', String(item.voice));
          body = f;
        } else
          body = JSON.stringify({ text: item.text, cid: item.cid, ...(item.reply ? { replyTo: item.reply.seq } : {}) });
        checkSession(session);
        const { message } = await api<{ message: Msg }>(`/chat/api/c/${id}/messages`, {
          method: 'POST',
          body,
          timeoutMs: item.upload ? 600000 : 20000,
        });
        // Not the platform's answer (a proxy's page): kept as not sent, as sending it again is safe
        if (!Number.isSafeInteger(message?.seq)) throw new Error('Invalid reply');
        sending.delete(p.cid);
        discard(item);
        emit({ id, cid: p.cid, message });
      } catch (e) {
        sending.delete(p.cid);
        emit({ id, cid: p.cid, item: { ...item, failed: true } });
        throw e;
      }
    },

    discard,
  };
}
