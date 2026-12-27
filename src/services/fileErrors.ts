// Why a file of the site could not be opened, in words
import { ApiError } from './api';
import { t, w } from './i18n';
import { connected } from './online';

export function fileErrorText(e: unknown) {
  if (e instanceof ApiError) {
    // the site's own reason first
    if (e.status && e.message && e.message !== e.code) return e.message;
    if (e.status === 410) return w('chat.Messages.fileExpired');
    if (e.status === 404 || e.status === 403) return t.fileGone;
    return e.status ? t.error : t.network;
  }
  // It arrived but is not the file, or the phone could not hand it over
  if (e instanceof Error && /Invalid download|shar/i.test(e.message)) return t.error;
  return connected() ? t.fileFailed : t.network;
}
