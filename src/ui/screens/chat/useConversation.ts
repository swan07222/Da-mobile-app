import { useIsFocused } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ApiError, api, post } from '../../../services/api';
import type { Msg, ReadMark, Row } from '../../../services/chat/messages';
import { catchUp, mergeMessages, parsePage } from '../../../services/chat/sync';
import { w } from '../../../services/i18n';
import * as live from '../../../services/live';
import type { GroupConv } from './GroupInfo';

/**
 * The messages of one conversation: loaded when the screen comes into view, caught up after live events and connection gaps,
 * and marked read up to the last message that was really on screen.
 */
export function useConversation(id: string) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [gone, setGone] = useState('');
  const [peerRead, setPeerRead] = useState(0);
  // Group: how far each other member has read
  const [readBy, setReadBy] = useState<ReadMark[] | null>(null);
  const [title, setTitle] = useState('');
  const [group, setGroup] = useState<GroupConv | null>(null);
  const focused = useIsFocused();
  const visible = useRef(false);
  const last = useRef(0);
  const older = useRef(false);

  const merge = useCallback((list: Msg[]) => {
    if (list.length) setMsgs(old => mergeMessages(old, list));
  }, []);

  const sync = useRef({ busy: false, again: false, reload: false, bounded: false, seen: 0, ack: 0, posting: false });
  const acknowledge = useCallback(async () => {
    const s = sync.current;
    if (s.posting || !s.bounded) return;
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
  }, [id]);
  const viewed = useCallback(
    ({ viewableItems }: { viewableItems: { item: Row }[] }) => {
      sync.current.seen = Math.max(0, ...viewableItems.map(({ item }) => (item.kind === 'day' ? 0 : item.m?.seq || 0)));
      void acknowledge();
    },
    [acknowledge],
  );
  const load = useCallback(
    async (q = '') => {
      const s = sync.current;
      const history = q.startsWith('?before');
      const fetchPage = (query: string) => api<unknown>('/chat/api/c/' + id + '/messages' + query);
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
          const data = parsePage(await fetchPage(q));
          merge(data.messages as Msg[]);
          setMore(data.hasMore);
          return;
        }
        const show = (data: ReturnType<typeof parsePage>) => {
          const conv = data.conversation as GroupConv & {
            peerRead?: number;
            type?: string;
            boundedReads?: boolean;
            readBy?: ReadMark[];
          };
          merge(data.messages as Msg[]);
          setPeerRead(Number(conv.peerRead) || 0);
          setReadBy(conv.type === 'group' && Array.isArray(conv.readBy) ? conv.readBy : null);
          setTitle(conv.title || '');
          setGroup(conv.type === 'group' ? conv : null);
          s.bounded = conv.boundedReads === true;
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
        if (e instanceof ApiError && (e.status === 404 || e.status === 403))
          setGone(w('chat.store.thisConversationIsGoneOr'));
        setState(state => (state === 'loading' ? 'failed' : state));
      } finally {
        if (!history) s.busy = false;
      }
    },
    [id, acknowledge, merge],
  );
  const refresh = useCallback(
    async (seq: number) => {
      try {
        const d = await api<{ message: Msg }>(`/chat/api/c/${id}/messages/${seq}`);
        merge([d.message]);
      } catch {
        /* the next load shows it */
      }
    },
    [id, merge],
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
      if (d?.id && d.id !== id) return;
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

  const loadOlder = () => {
    if (!more || !msgs[0] || older.current) return;
    older.current = true;
    load(`?before=${msgs[0].seq}`).finally(() => {
      older.current = false;
    });
  };
  const retry = () => {
    setState('loading');
    load();
  };
  return {
    msgs,
    more,
    state,
    gone,
    peerRead,
    readBy,
    title,
    group,
    focused,
    visible,
    merge,
    viewed,
    reload: reloadAll,
    loadOlder,
    retry,
  };
}
