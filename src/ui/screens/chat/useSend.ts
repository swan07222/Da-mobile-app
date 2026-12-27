import { Alert } from 'react-native';
import { ApiError } from '../../../services/api';
import { chatError } from '../../../services/chat/errors';
import { fileLimit, fileLimitText } from '../../../services/chat/fileLimit';
import type { Pending } from '../../../services/chat/messages';
import type { outbox } from '../../../services/chat/outbox';
import { sizeOf } from '../../../services/files';
import { w } from '../../../services/i18n';
import { useAlive } from '../../hooks/useAlive';
import { loadConvs } from './conversationData';

/** Is the file small enough for this account? Says so if not, before anything is sent. A recording's size is not known yet */
export function fits(file: NonNullable<Pending['upload']>, voice?: number) {
  if ((file.size || sizeOf(file.uri)) <= fileLimit()) return true;
  const name = voice ? w('chat.Messages.voiceMessage') : file.name;
  Alert.alert(w('chat.store.fileIsTooLarge', { name, size: fileLimitText() }));
  return false;
}

/** Sends a message, new or again, and says why the site did not take it */
export function useSend(box: ReturnType<typeof outbox>, reload: () => void) {
  const alive = useAlive();
  /** Goes on when the chat is left; a message that was not sent is there again when it is opened (services/chat/outbox.ts) */
  return async function send(p: Pending, after?: Promise<unknown>) {
    if (p.upload && !fits(p.upload, p.voice)) return;
    try {
      await box.send(p, after);
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof ApiError && e.status === 413) {
        // the limit became smaller since the site last said it: ask, then name the one that counts
        await loadConvs().catch(() => {});
        if (alive.current) Alert.alert(w('chat.store.fileTooLargeMax', { size: fileLimitText() }));
      } else if (e instanceof ApiError && e.status === 429) Alert.alert(chatError(e));
      // no longer in this chat: the next read says so in place of the messages
      else if (e instanceof ApiError && (e.status === 404 || e.status === 403)) reload();
    }
  };
}
