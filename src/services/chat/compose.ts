// What the box below a chat holds: a draft with the message it answers, or a sent message being edited while the draft waits.
import type { Pending, Reply } from './messages';

/** The longest message the site takes */
export const MAX_TEXT = 4000;

/**
 * Puts something chosen (an emoji, a quick reply) at the cursor, or over the selected words, and leaves the rest as it was.
 * apart: with a space between it and the words around it. null when the message would become too long
 */
export function insertAt(
  text: string,
  piece: string,
  at: { start: number; end: number } | null,
  apart = false,
): { text: string; caret: number } | null {
  const start = Math.min(at?.start ?? text.length, text.length);
  const end = Math.max(start, Math.min(at?.end ?? text.length, text.length));
  const [before, after] = [text.slice(0, start), text.slice(end)];
  const put = apart
    ? (before && !/\s$/.test(before) ? ' ' : '') + piece + (after && !/^\s/.test(after) ? ' ' : '')
    : piece;
  const next = before + put + after;
  return next.length > MAX_TEXT ? null : { text: next, caret: start + put.length };
}

export type Compose = {
  text: string;
  /** The message being edited, and the draft that comes back afterwards */
  editing: { seq: number; draft: string } | null;
  replying: Reply | null;
  /** The shot it is about, by its id */
  shot: string | null;
};

/** What is kept as the chat's draft: never the text of a message being edited */
export const draftOf = (b: Compose) => (b.editing ? b.editing.draft : b.text);
/** Edits a sent message; choosing another one while editing keeps the first draft */
export const startEdit = (b: Compose, m: { seq: number; text: string }): Compose => ({
  ...b,
  text: m.text,
  editing: { seq: m.seq, draft: draftOf(b) },
});
/** The edit is saved or given up: the draft is back */
export const endEdit = (b: Compose): Compose => ({ ...b, text: draftOf(b), editing: null });
/** Answers a message with the draft, leaving an edit first */
export const startReply = (b: Compose, replying: Reply): Compose => ({ ...endEdit(b), replying });
/** The message it answers or edits was recalled or deleted: the draft stays, on its own */
export function leaveGone(b: Compose, gone: { has(seq: number): boolean }): Compose {
  const next = b.editing && gone.has(b.editing.seq) ? endEdit(b) : b;
  return next.replying && gone.has(next.replying.seq) ? { ...next, replying: null } : next;
}
/** An unsent message goes back into the box, above anything already written there */
export function takeBack(b: Compose, p: Pick<Pending, 'text' | 'reply' | 'shots'>): Compose {
  const draft = draftOf(b);
  return {
    text: draft.trim() ? `${p.text}\n${draft}` : p.text,
    editing: null,
    replying: p.reply ?? b.replying,
    shot: p.shots?.[0] ?? b.shot,
  };
}
