import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ApiError, api, errorText } from '../../../services/api';
import { dropAnswer } from '../../../services/cache';
import { deletedIn, forgetMessages, watchDeleted } from '../../../services/chat/deleted';
import { chatError } from '../../../services/chat/errors';
import { goneIn, type Msg, type Reader, type ReadMark, readersBy, withoutGone } from '../../../services/chat/messages';
import { pagesOf } from '../../../services/chat/pages';
import { catchUp, mergeMessages, parsePage } from '../../../services/chat/sync';
import { t, w } from '../../../services/i18n';
import * as live from '../../../services/live';
import { tell } from '../../components';
import type { GroupConv } from './GroupInfo';
import { useFoundMessage } from './useFoundMessage';
import { type Kept, useOfflineCopy } from './useOfflineCopy';
import { useReadReceipts } from './useReadReceipts';

/** Group: who read each of my messages, kept per message so an unchanged row keeps the same object */
function useReaders(readBy: ReadMark[] | null, group: GroupConv | null) {
  // a poll brings new objects even when nothing changed: compare what they say, so the rows keep still
  const readKey = readBy
    ? JSON.stringify([readBy, (group?.members || []).map(({ id, name, photo }) => ({ id, name, photo }))])
    : '';
  return useMemo(() => {
    if (!readKey) return null;
    const [marks, people] = JSON.parse(readKey) as [ReadMark[], Reader[]];
    return readersBy(marks, people);
  }, [readKey]);
}

/**
 * The messages of one conversation: loaded when the screen comes into view, caught up after live events and connection gaps,
 * and marked read up to the last message that was really on screen. seq: a message to load as well, however old it is
 * (finding is true until then).
 */
export function useConversation(id: string, me: string, seq = 0) {
  const [loaded, setLoaded] = useState<Msg[]>([]);
  // Whichever way this phone heard of a deletion: an answer that was already on its way still brings the message
  const deleted = useSyncExternalStore(watchDeleted, () => deletedIn(id));
  const goneMessages = useMemo(() => goneIn(loaded, deleted), [loaded, deleted]);
  const msgs = useMemo(() => withoutGone(loaded, goneMessages), [loaded, goneMessages]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  /** Why the last load failed */
  const [why, setWhy] = useState('');
  const [gone, setGone] = useState('');
  const [peerRead, setPeerRead] = useState(0);
  // Group: how far each other member has read
  const [readBy, setReadBy] = useState<ReadMark[] | null>(null);
  const [title, setTitle] = useState('');
  const [group, setGroup] = useState<GroupConv | null>(null);
  /** The other one in a chat of two, once the site has said who */
  const [peer, setPeer] = useState('');
  const readersOf = useReaders(readBy, group);
  // the Projects channel: read only
  const [board, setBoard] = useState(false);
  const focused = useIsFocused();
  const visible = useRef(false);
  const last = useRef(0);
  // The messages shown are the kept ones. The site's first answer takes their place: there may be a gap between the two
  const fromPhone = useRef(false);
  const older = useRef(false);

  const showKept = useCallback((kept: Kept) => {
    setLoaded(old => mergeMessages(kept.msgs, old));
    setTitle(kept.title);
    setGroup(kept.group);
    setPeerRead(kept.peerRead);
    setReadBy(kept.readBy);
    setBoard(!!kept.board);
    setState('ready');
  }, []);
  const ready = state === 'ready';
  // Opened at a found message: that needs the site
  useOfflineCopy(id, !seq, showKept, ready, { msgs, title, group, peerRead, readBy, board }, last, fromPhone);

  const merge = useCallback((list: Msg[]) => {
    if (list.length) setLoaded(old => mergeMessages(old, list));
  }, []);
  /** Changes a message on the site and shows the answer; says why if it did not work. Whether it did */
  const change = async (step: () => Promise<{ message: Msg }>) => {
    try {
      merge([(await step()).message]);
      return true;
    } catch (e) {
      tell(chatError(e));
      return false;
    }
  };

  const { bounded, acknowledge, viewed } = useReadReceipts(id, visible, last);
  const sync = useRef({ busy: false, again: false, reload: false });
  const load = useCallback(
    async (q = '') => {
      const s = sync.current;
      const history = q.startsWith('?before');
      const fetchPage = pagesOf(id);
      if (!history) {
        s.reload ||= !q && !!last.current;
        if (s.busy) {
          s.again = true;
          return;
        }
        s.busy = true;
      }
      try {
        if (history) {
          for (let page = q; page; ) {
            const { messages, hasMore } = parsePage(await fetchPage(page));
            merge(messages as Msg[]);
            setMore(hasMore);
            // nothing but deleted messages: there is nothing to see yet
            page = hasMore && messages.length && messages.every(m => m.deleted) ? `?before=${messages[0].seq}` : '';
          }
          return;
        }
        const show = (data: ReturnType<typeof parsePage>) => {
          const conv = data.conversation as GroupConv & {
            peerRead?: number;
            type?: string;
            boundedReads?: boolean;
            readBy?: ReadMark[];
            deleted?: number[];
          };
          forgetMessages(id, conv.deleted);
          if (fromPhone.current) {
            fromPhone.current = false;
            setLoaded(mergeMessages([], data.messages as Msg[]));
          } else merge(data.messages as Msg[]);
          setPeerRead(Number(conv.peerRead) || 0);
          setReadBy(conv.type === 'group' && Array.isArray(conv.readBy) ? conv.readBy : null);
          setTitle(conv.title || '');
          setGroup(conv.type === 'group' ? conv : null);
          setPeer(conv.type === 'direct' ? (conv.members?.find(x => x.id !== me)?.id ?? '') : '');
          setBoard(conv.type === 'board');
          bounded.current = conv.boundedReads === true;
          setState('ready');
        };
        do {
          s.again = false;
          await catchUp(last.current, fetchPage, (data, cursor) => {
            if (!last.current) setMore(data.hasMore);
            last.current = cursor;
            show(data);
            void acknowledge();
          });
          if (s.reload) {
            s.reload = false;
            show(parsePage(await fetchPage('')));
          }
        } while (s.again && visible.current);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) {
          dropAnswer(`chat-${id}`);
          setGone(w('chat.store.thisConversationIsGoneOr'));
        }
        setWhy(errorText(e, t.network, t.serverError));
        setState(state => (state === 'loading' ? 'failed' : state));
      } finally {
        if (!history) s.busy = false;
      }
    },
    [id, me, bounded, acknowledge, merge],
  );
  const refresh = useCallback(
    async (seq: number) => {
      try {
        const { message } = await api<{ message: Msg }>(`/chat/api/c/${id}/messages/${seq}`);
        // Only one that is loaded: an older one put before the others would hide what lies between them
        setLoaded(old => (old.some(m => m.seq === seq) ? mergeMessages(old, [message]) : old));
      } catch {
        /* the next load shows it */
      }
    },
    [id],
  );
  const loadNew = useCallback(() => load('new'), [load]);
  // Reconcile older edits and recalls after a connection gap.
  const reloadAll = useCallback(() => load(''), [load]);

  useEffect(() => {
    if (!focused) return;
    visible.current = true;
    load();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const offChat = live.on('chat', d => {
      // no longer in this group: the screen closes (Chat.tsx), there is nothing to read
      if ((d?.id && d.id !== id) || d?.gone) return;
      // one was deleted: watchDeleted says so here as well
      if (d?.change === 'delete') return;
      // one message changed (edited, recalled, a reaction): that one again
      if (d?.change && Number.isSafeInteger(Number(d.seq)) && Number(d.seq) > 0) {
        refresh(Number(d.seq));
        return;
      }
      clearTimeout(timer);
      // The incremental response includes peerRead even when there are no messages.
      timer = setTimeout(loadNew, 200);
    });
    const offOpen = live.onResync(reloadAll);
    return () => {
      visible.current = false;
      offChat();
      offOpen();
      clearTimeout(timer);
    };
  }, [id, focused, load, loadNew, refresh, reloadAll]);

  const first = msgs[0]?.seq;
  const loadOlder = useCallback(() => {
    if (!more || !first || older.current) return;
    older.current = true;
    load(`?before=${first}`).finally(() => {
      older.current = false;
    });
  }, [more, first, load]);
  // The newest messages were all deleted: what was said before them
  const bare = more && msgs.length > 0 && msgs.every(m => m.deleted);
  useEffect(() => {
    if (bare) loadOlder();
  }, [bare, loadOlder]);
  const finding = useFoundMessage(id, seq, ready, first, older, visible, merge, setMore);
  const retry = () => {
    setState('loading');
    load();
  };
  return {
    msgs,
    /** Recalled and deleted ones */
    goneMessages,
    more,
    state,
    why,
    finding,
    gone,
    peerRead,
    readersOf,
    title,
    group,
    peer,
    board,
    focused,
    visible,
    merge,
    change,
    viewed,
    reload: reloadAll,
    loadOlder,
    retry,
  };
}
