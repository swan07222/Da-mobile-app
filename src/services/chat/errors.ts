// Why the site refused something in a chat, in words: its short codes as the website says them (website areas/chat/errors.ts)
import { ApiError } from '../api';
import { fmtBytes } from '../format';
import { t, w } from '../i18n';
import { fileLimit } from './fileLimit';

const size = (bytes: number) => fmtBytes(bytes).replace('.0 ', ' ');

export function chatError(e: unknown): string {
  if (!(e instanceof ApiError)) return w('chat.store.theActionFailedTryAgain');
  if (e.status === 0) return t.network;
  switch (e.code) {
    case 'file too large':
      return w('chat.store.fileTooLargeMax', { size: size(e.max || fileLimit()) });
    case 'daily file quota':
      return w('chat.store.dailyFileQuota', { size: e.max ? size(e.max) : '' });
    case 'not found':
      return w('chat.store.thisConversationIsGoneOr');
    case 'not allowed':
      return w('chat.store.youAreNotAllowedTo');
    case 'person not found':
      return w('chat.store.thatPersonCouldNotBe');
    case 'too many':
    case 'too many messages':
      return w('chat.store.youAreSendingTooFast');
    case 'too many searches':
      return w('chat.store.tooManySearches');
  }
  // another short code says nothing to the person; a sentence is the site's reason
  return e.message && !/^(?:[a-z ]+|http-\d+|\d+)$/.test(e.message)
    ? e.message
    : w('chat.store.theActionFailedTryAgain');
}
