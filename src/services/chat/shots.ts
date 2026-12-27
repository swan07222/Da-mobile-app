// The shots shared in messages. A message carries only their ids; the site says what each one is, for the person reading
// (GET /chat/api/shots: a shot they may not open is left out of the answer). Asked for together, and again after a minute, as
// a shot's status changes. The last ones are kept on the phone with the chats, for when there is no connection.
import { z } from 'zod';
import { api, post, sessionId } from '../api';
import { keepAnswer, keptAnswer } from '../cache';

const shot = z.object({
  id: z.string(),
  code: z.string(),
  projectTitle: z.string(),
  status: z.string(),
  label: z.string(),
  thumbnail: z.string().nullish(),
  url: z.string(),
});
export type Shot = z.infer<typeof shot>;

const FRESH_MS = 60_000;
/** The most the site answers in one request */
const BATCH = 20;
const KEPT = 'chat-shots';
/** The most the phone keeps */
const KEEP = 200;

let owner = -1;
const known = new Map<string, { shot: Shot | null; at: number }>();
const queue = new Set<string>();
let running = false;
let recalled: Promise<void> = Promise.resolve();
const watchers = new Set<() => void>();

export function watchShots(f: () => void) {
  watchers.add(f);
  return () => {
    watchers.delete(f);
  };
}

/** undefined: not known (yet); null: this person may not open it, or it is gone */
export const shotOf = (id: string) => (owner === sessionId() ? known.get(id)?.shot : undefined);

export function wantShots(ids: readonly string[]) {
  if (owner !== sessionId()) {
    owner = sessionId();
    known.clear();
    queue.clear();
    recalled = recall(owner);
  }
  for (const id of ids) {
    const hit = known.get(id);
    if (!hit || Date.now() - hit.at > FRESH_MS) queue.add(id);
  }
  if (!queue.size || running) return;
  running = true;
  // Every row that is drawn now asks first, then one request goes out for all of them
  void Promise.resolve().then(ask);
}

/** What the phone kept, until the site has answered */
async function recall(session: number) {
  const kept = await keptAnswer<Shot[]>(KEPT);
  if (!kept || session !== owner) return;
  for (const x of kept) if (!known.has(x.id)) known.set(x.id, { shot: x, at: 0 });
  for (const f of watchers) f();
}

async function ask() {
  try {
    while (queue.size) {
      const session = sessionId();
      const ids = [...queue].slice(0, BATCH);
      for (const id of ids) queue.delete(id);
      try {
        const query = ids.map(encodeURIComponent).join(',');
        const { shots } = await api<{ shots: unknown[] }>('/chat/api/shots?ids=' + query);
        if (session !== sessionId() || !Array.isArray(shots)) continue;
        const found = shots.flatMap(x => {
          const out = shot.safeParse(x);
          return out.success ? [out.data] : [];
        });
        for (const id of ids) {
          // (the latest at the end)
          known.delete(id);
          known.set(id, { shot: found.find(x => x.id === id) ?? null, at: Date.now() });
        }
        void recalled.then(() => {
          if (session === sessionId())
            void keepAnswer(KEPT, [...known.values()].flatMap(x => x.shot ?? []).slice(-KEEP));
        });
      } catch {
        // Not known: a tap on the card, or drawing it again, asks once more
      }
      for (const f of watchers) f();
    }
  } finally {
    running = false;
  }
}

/** "Ask about this shot": the site finds who to ask (the reviewer, the team leader, who works on it, or its help) and opens the chat */
export async function askAboutShot(id: string) {
  const chat = await post<{ id: string; with: { name: string }; shot: unknown }>('/chat/api/ask-about-shot', {
    shotId: id,
  });
  return { id: chat.id, title: chat.with.name, shot: chat.shot ? id : undefined };
}
