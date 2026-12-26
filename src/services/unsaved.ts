// What is only on this phone and goes with a chosen sign-out (tasks/transfers.ts forgetAccount)
import { unsentCount } from './chat/outbox';
import { draftCount } from './drafts';
import { pending } from './tasks/transfers';

export type Unsaved = { uploads: number; messages: number; drafts: number };

export function unsaved(): Unsaved {
  let uploads = 0;
  try {
    uploads = pending().filter(x => x.kind === 'upload').length;
  } catch {
    /* storage unavailable: nothing to name */
  }
  const { messages, drafts } = unsentCount();
  return { uploads, messages, drafts: drafts + draftCount() };
}
