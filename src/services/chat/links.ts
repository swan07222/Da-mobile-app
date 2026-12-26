// The web addresses in a message, found as the website finds them (areas/chat/Messages.tsx ADDRESS): one ends before the full
// stop or bracket of the sentence around it, and before Chinese text and punctuation. Only http and https.
const ADDRESS =
  /(https?:\/\/[^\s<>"'\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]*[^\s<>"'\u3000-\u303f\u4e00-\u9fff\uff00-\uffef.,;:!?)\]}])/g;

export type TextPart = { text: string; link: boolean };

/** A message's words in order, the addresses among them marked */
export const linkParts = (text: string): TextPart[] =>
  text
    .split(ADDRESS)
    .map((part, i) => ({ text: part, link: i % 2 === 1 }))
    .filter(part => part.text);
