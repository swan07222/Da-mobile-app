import { useEffect, useState } from 'react';
import { watchGone } from '../../../services/chat/membership';
import { t, w } from '../../../services/i18n';
import { showHint } from '../../../services/platform/notifications';
import type { Nav } from './useChatHeader';

/**
 * No longer in this group: closed once it is the screen in front, saying so unless the person left it here ('').
 * null while the person is in the chat
 */
export function useLeftGroup(id: string, name: string, focused: boolean, navigation?: Nav) {
  const [left, setLeft] = useState<string | null>(null);
  useEffect(
    () =>
      watchGone((chat, own) => {
        if (chat !== id) return;
        const message = name ? t.leftGroup.replace('{title}', () => name) : w('chat.store.thisConversationIsGoneOr');
        setLeft(old => old ?? (own ? '' : message));
      }),
    [id, name],
  );
  useEffect(() => {
    if (left === null || !focused) return;
    if (left) showHint(left);
    navigation?.goBack();
  }, [left, focused, navigation]);
  return left;
}
