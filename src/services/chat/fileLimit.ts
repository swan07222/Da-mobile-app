// The largest file this account may send in a chat. The site says it with the chat list and with every page of messages
// (maxAttachmentBytes: staff may send more than others); a site that does not say it takes 50 MB.
import { sessionId } from '../api';
import { fmtBytes } from '../format';

const DEFAULT_BYTES = 50 * 1024 * 1024;
let said: { session: number; bytes: number } | null = null;

/** Notes the limit in an answer of the site and hands the answer on. An older answer never sets the next account's limit. */
export function hearFileLimit<T>(answer: T, session: number): T {
  const bytes = (answer as { maxAttachmentBytes?: unknown } | null)?.maxAttachmentBytes;
  if (session === sessionId())
    said = Number.isSafeInteger(bytes) && (bytes as number) > 0 ? { session, bytes: bytes as number } : null;
  return answer;
}

/** In bytes, for the account signed in now */
export const fileLimit = () => (said?.session === sessionId() ? said.bytes : DEFAULT_BYTES);
/** "20 MB" */
export const fileLimitText = () => fmtBytes(fileLimit()).replace('.0 ', ' ');
