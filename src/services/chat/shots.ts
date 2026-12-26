// The shots shared in messages. A message carries only their ids; the site says what each one is, for the person reading
// (GET /chat/api/shots: a shot they may not open is left out of the answer). Asked for together, and again after a minute, as
// a shot's status changes.
import { z } from 'zod';
import { api, sessionId } from '../api';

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

let owner = -1;
const known = new Map<string, { shot: Shot | null; at: number }>();
const queue = new Set<string>();
let running = false;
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
        for (const id of ids) known.set(id, { shot: found.find(x => x.id === id) ?? null, at: Date.now() });
      } catch {
        // Not known: a tap on the card, or drawing it again, asks once more
      }
      for (const f of watchers) f();
    }
  } finally {
    running = false;
  }
}
