import { z } from 'zod';

// Both inputs are ordered, unique pages (or a single local send / edit). Newer data wins ties.
// A reply without a usable message (an older server, a proxy page) is skipped rather than crashing the chat.
export function mergeMessages<T extends { seq: number }>(current: T[], list: (T | null | undefined)[]): T[] {
  const incoming = list.filter((m): m is T => Number.isSafeInteger(m?.seq));
  if (!incoming.length) return current;
  if (!current.length) return incoming;
  if (current[current.length - 1].seq < incoming[0].seq) return current.concat(incoming);
  if (incoming[incoming.length - 1].seq < current[0].seq) return incoming.concat(current);
  const result: T[] = [];
  let i = 0;
  for (const message of incoming) {
    while (i < current.length && current[i].seq < message.seq) result.push(current[i++]);
    if (current[i]?.seq === message.seq) i++;
    result.push(message);
  }
  while (i < current.length) result.push(current[i++]);
  return result;
}

const page = z.object({
  messages: z.array(
    z.looseObject({ seq: z.number().int().positive(), text: z.string(), at: z.string(), from: z.string() }),
  ),
  conversation: z.looseObject({ seq: z.number().int().nonnegative().optional(), boundedReads: z.boolean().optional() }),
  hasMore: z.boolean(),
});
export function parsePage(input: unknown, after = 0) {
  const result = page.parse(input);
  let cursor = after;
  for (const m of result.messages) {
    if (m.seq <= cursor) throw new Error('Invalid message order');
    cursor = m.seq;
  }
  return result;
}

const AROUND = 30;
/** The messages from around seq up to first, the oldest one already shown, so that no gap is left between them */
export async function pageAround(seq: number, first: number, fetchPage: (q: string) => Promise<unknown>) {
  const { messages, hasMore } = parsePage(await fetchPage('?before=' + (seq + AROUND)));
  for (;;) {
    const last = messages.at(-1)?.seq;
    if (!last || last >= first - 1) break;
    const next = parsePage(await fetchPage('?after=' + last), last).messages;
    if (!next.length) break;
    messages.push(...next);
  }
  return { messages: messages.filter(m => m.seq < first), hasMore };
}

// Only ordered pages advance this cursor. Edits and local sends can arrive out of order.
export async function catchUp(
  after: number,
  fetchPage: (q: string) => Promise<unknown>,
  apply: (data: ReturnType<typeof parsePage>, cursor: number) => void,
) {
  let target: number | undefined;
  for (;;) {
    const data = parsePage(await fetchPage(after ? '?after=' + after : ''), after);
    target ??= data.conversation.seq;
    const next = data.messages.at(-1)?.seq ?? after;
    apply(data, next);
    if (next === after || (target === undefined ? data.messages.length < 500 : next >= target)) return;
    after = next;
  }
}
