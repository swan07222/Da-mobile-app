// Icons and GIFs in messages: which are sent alone and so shown large, without a bubble (website areas/chat/art.ts)
import type { Msg, Pending } from './messages';

/** What a picture of an icon is named by: its characters in hex, without the sign that only says "in colour" */
export const codeOf = (icon: string) =>
  [...icon]
    .filter(ch => ch !== '\ufe0f')
    .map(ch => ch.codePointAt(0)?.toString(16))
    .join('_');

const PART = '\\p{Extended_Pictographic}(?:\\ufe0f|\\p{Emoji_Modifier})?';
const ONE = new RegExp(`^(?:\\p{Regional_Indicator}{2}|[#*0-9]\\ufe0f?\\u20e3|${PART}(?:\\u200d${PART})*)$`, 'u');
// (© and ™ are icons only when they say so)
const COLOUR = /\p{Emoji_Presentation}|\ufe0f|\u20e3/u;
/** The words are one icon and nothing else */
export function isOneIcon(text: string) {
  const s = text.trim();
  return s.length > 0 && s.length <= 32 && ONE.test(s) && COLOUR.test(s);
}

export const isGif = (name: string) => /\.gif$/i.test(name);
/** A file in the line under a chat's name */
export const fileWord = (name: string) => (isGif(name) ? 'GIF' : name);

/** An icon or a GIF sent alone: large, without the bubble. With words, a quote or anything else it is a message like the others */
export function largeOf(m?: Msg, p?: Pending): 'icon' | 'gif' | null {
  const x = m ?? p;
  if (!x || x.shots?.length || x.reply || m?.forwarded || m?.card) return null;
  const file = m ? m.file : p?.upload;
  if (!file) return isOneIcon(x.text) ? 'icon' : null;
  const there = !m || (m.file?.image && !m.file.expired && !m.fileExpired);
  return there && !x.text && isGif(file.name) ? 'gif' : null;
}

const [SMALLEST, LARGEST] = [160, 280];
/** How large a GIF of this size stands in the chat: whole, a small one made larger */
export function gifSize({ width, height }: { width: number; height: number }) {
  if (!(width > 0 && height > 0)) return { width: SMALLEST, height: SMALLEST };
  const by = Math.min(LARGEST / width, LARGEST / height, Math.max(1, SMALLEST / width));
  return { width: Math.round(width * by), height: Math.round(height * by) };
}
