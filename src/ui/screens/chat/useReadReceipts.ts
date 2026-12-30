import { type RefObject, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { post } from '../../../services/api';
import type { Row } from '../../../services/chat/messages';

/**
 * Tells the site how far a chat was read: up to the last message that was really on screen (viewed), while the chat is looked
 * at (visible) and no further than its messages were loaded (last). bounded: whether the site takes such a reading.
 */
export function useReadReceipts(id: string, visible: RefObject<boolean>, last: RefObject<number>) {
  const bounded = useRef(false);
  const read = useRef({ seen: 0, ack: 0, posting: false });
  const acknowledge = useCallback(async () => {
    const s = read.current;
    if (s.posting || !bounded.current) return;
    s.posting = true;
    try {
      while (visible.current && AppState.currentState === 'active' && s.seen > s.ack && s.seen <= last.current) {
        const through = s.seen;
        await post('/chat/api/c/' + id + '/read', { readThroughSeq: through });
        s.ack = through;
      }
    } catch {
      /* retry on the next view or sync */
    } finally {
      s.posting = false;
    }
  }, [id, visible, last]);
  const viewed = useCallback(
    ({ viewableItems }: { viewableItems: { item: Row }[] }) => {
      read.current.seen = Math.max(0, ...viewableItems.map(({ item }) => (item.kind === 'day' ? 0 : item.m?.seq || 0)));
      void acknowledge();
    },
    [acknowledge],
  );
  return { bounded, acknowledge, viewed };
}
