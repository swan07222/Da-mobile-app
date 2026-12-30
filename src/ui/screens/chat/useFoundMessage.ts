import { type RefObject, useEffect, useRef, useState } from 'react';
import { chatError } from '../../../services/chat/errors';
import type { Msg } from '../../../services/chat/messages';
import { pagesOf } from '../../../services/chat/pages';
import { pageAround } from '../../../services/chat/sync';
import { tell } from '../../components';

/**
 * Loads the message a chat was opened at (seq, 0 for none), however old it is, with all that lies between it and first, the
 * oldest one shown. True until it is there or cannot be had. older: older messages are on their way, one request at a time.
 */
export function useFoundMessage(
  id: string,
  seq: number,
  ready: boolean,
  first: number | undefined,
  older: RefObject<boolean>,
  visible: RefObject<boolean>,
  merge: (list: Msg[]) => void,
  setMore: (more: boolean) => void,
) {
  const [finding, setFinding] = useState(seq > 0);
  const search = useRef(false);
  useEffect(() => {
    if (!finding || !ready || search.current) return;
    if (!first || first <= seq) {
      setFinding(false);
      return;
    }
    search.current = true;
    older.current = true;
    pageAround(seq, first, pagesOf(id))
      .then(
        found => {
          merge(found.messages as Msg[]);
          setMore(found.hasMore);
        },
        e => {
          if (visible.current) tell(chatError(e));
        },
      )
      .finally(() => {
        older.current = false;
        setFinding(false);
      });
  }, [finding, ready, first, seq, id, older, visible, merge, setMore]);
  return finding;
}
