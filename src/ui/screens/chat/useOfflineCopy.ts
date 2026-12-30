import { type RefObject, useEffect } from 'react';
import { keepAnswer, keptAnswer } from '../../../services/cache';
import type { Msg, ReadMark } from '../../../services/chat/messages';
import type { GroupConv } from './GroupInfo';

/** What the phone keeps of a chat: its newest messages, shown until the site has answered */
export type Kept = {
  board?: boolean;
  msgs: Msg[];
  title: string;
  group: GroupConv | null;
  peerRead: number;
  readBy: ReadMark[] | null;
};
const KEPT_MESSAGES = 60;
const KEEP_MS = 500;

/**
 * Shows the kept copy of a chat (show) unless the site was faster, and keeps a new one once what the site sent is quiet.
 * wanted: false when the chat needs the site anyway. last: the last message the site sent, 0 before its first answer.
 * fromPhone: the messages shown are the kept ones.
 */
export function useOfflineCopy(
  id: string,
  wanted: boolean,
  show: (kept: Kept) => void,
  ready: boolean,
  { msgs, title, group, peerRead, readBy, board }: Kept,
  last: RefObject<number>,
  fromPhone: RefObject<boolean>,
) {
  useEffect(() => {
    if (!wanted) return;
    let mounted = true;
    void keptAnswer<Kept>(`chat-${id}`).then(kept => {
      if (!mounted || last.current || !Array.isArray(kept?.msgs) || !kept.msgs.length) return;
      fromPhone.current = true;
      show(kept);
    });
    return () => {
      mounted = false;
    };
  }, [id, wanted, show, last, fromPhone]);
  useEffect(() => {
    if (!last.current || fromPhone.current || !ready) return;
    const timer = setTimeout(() => {
      const newest = msgs.filter(m => !m.deleted).slice(-KEPT_MESSAGES);
      const kept: Kept = { msgs: newest, title, group, peerRead, readBy, board };
      void keepAnswer(`chat-${id}`, kept);
    }, KEEP_MS);
    return () => clearTimeout(timer);
  }, [id, ready, msgs, title, group, peerRead, readBy, board, last, fromPhone]);
}
