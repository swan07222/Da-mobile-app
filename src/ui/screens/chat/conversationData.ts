// Data behind the chat list and the people picker (Conversations.tsx): pinned chats kept per phone and
// account, lists loaded on focus and refreshed by live hints, and message search that cancels with its query.
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { ApiError, api, post, sessionId } from '../../../services/api';
import { type Conv, type Directory, type Last, type Person, systemLabel } from '../../../services/chat/directory';
import { unsentChats, watchOutbox } from '../../../services/chat/outbox';
import { preference, savePreference } from '../../../services/database';
import { t, w } from '../../../services/i18n';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';

type Found = {
  conversation: string;
  title: string;
  seq: number;
  from: string;
  fromName: string;
  at: string;
  snippet: string;
};
export const roleTag = (p: Person | undefined) => (p ? p.roles.split(/, |、/)[0] || '' : '');
/** Project channels are not on the chat page (website chat store isListed) */
export const isListed = (cv: Conv) => cv.type !== 'project';

/** The line under the name: who wrote last and what */
export function previewOf(last: Last | null, me: string) {
  if (!last) return { text: w('chat.ChatList.noMessagesYet'), none: true };
  const who = last.from === me ? `${w('chat.ChatList.you')}: ` : '';
  if (last.recalled) return { text: who + w('chat.ChatList.recalled'), none: true };
  if (last.system) return { text: who + systemLabel(last.system) };
  if (last.text) return { text: who + last.text.split('\n')[0] };
  if (last.voice) return { text: who + w('chat.Messages.voiceMessage'), icon: 'mic' as const };
  if (last.file) return { text: who + last.file, icon: 'clip' as const };
  return { text: who + w('chat.ChatList.shot') };
}

/** Pinned chats: the site keeps them per browser, the app per phone and account */
export function usePins(me: string) {
  const key = `pins_${me.replace(/[^A-Za-z0-9._-]/g, '_')}`;
  const [pins, setPins] = useState<string[]>([]);
  useEffect(() => {
    let mounted = true;
    const session = sessionId();
    (async () => {
      const stored = preference('pins');
      const raw = stored ?? (await SecureStore.getItemAsync(key));
      if (!mounted || session !== sessionId() || preference('pins') !== stored) return;
      const list = JSON.parse(raw || '[]');
      if (Array.isArray(list)) setPins(list.filter(x => typeof x === 'string'));
      if (stored == null && raw) {
        savePreference('pins', raw);
        await SecureStore.deleteItemAsync(key);
      }
    })().catch(() => {});
    return () => {
      mounted = false;
    };
  }, [key]);
  const toggle = (id: string) => {
    const next = pins.includes(id) ? pins.filter(x => x !== id) : [...pins, id];
    try {
      savePreference('pins', JSON.stringify(next));
      setPins(next);
    } catch {
      Alert.alert(t.storageError);
    }
  };
  return { pins, toggle };
}

/** Chats with a draft or a message that was not sent, for their rows */
export function useUnsent() {
  const [chats, setChats] = useState(unsentChats);
  useEffect(() => {
    const read = () => setChats(unsentChats());
    const stop = watchOutbox(read);
    read();
    return stop;
  }, []);
  return chats;
}

const RESYNC = ['resync'] as const;
const CHAT_EVENTS = ['resync', 'chat'] as const;
/** chat: also after every chat event */
export function useLoad<T>(load: () => Promise<T>, event?: 'chat') {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  const refresh = useCallback(
    async (manual = true) => {
      const ticket = ++revision.current;
      if (manual) setBusy(true);
      try {
        const next = await load();
        if (ticket === revision.current) {
          setData(next);
          setFailed(false);
        }
      } catch {
        if (ticket === revision.current) setFailed(true);
      } finally {
        if (ticket === revision.current) setBusy(false);
      }
    },
    [load],
  );
  const quietly = useCallback(() => refresh(false), [refresh]);
  useFocusRefresh(quietly, revision, event ? CHAT_EVENTS : RESYNC);
  return { data, failed, busy, refresh };
}

export const loadConvs = () => api<{ conversations: Conv[]; total?: number }>('/chat/api/conversations');
export const loadPeople = () => api<Directory>('/chat/api/people');

/** Message search (at least 2 characters), 300 ms after typing stops, 50 at a time */
export function useSearch(q: string) {
  const [s, setS] = useState<{
    q: string;
    results: Found[];
    more: boolean;
    busy: boolean;
    failed: boolean;
    limited?: boolean;
  }>({ q: '', results: [], more: false, busy: false, failed: false });
  const search = useRef<AbortController | null>(null);
  const pending = useRef(false);
  useEffect(() => {
    pending.current = false;
    const query = q.trim();
    if (query.length < 2) {
      setS({ q: '', results: [], more: false, busy: false, failed: false });
      return;
    }
    const ctrl = new AbortController();
    search.current = ctrl;
    setS({ q: query, results: [], more: false, busy: true, failed: false });
    const timer = setTimeout(() => {
      api<{ results: Found[]; more: boolean }>(`/chat/api/search?q=${encodeURIComponent(query)}`, {
        signal: ctrl.signal,
      })
        .then(d => {
          // A reply without a result list is a failed search, not a crash.
          if (!Array.isArray(d?.results)) throw new Error('Invalid search reply');
          if (!ctrl.signal.aborted) setS({ q: query, results: d.results, more: !!d.more, busy: false, failed: false });
        })
        .catch(e => {
          if (!ctrl.signal.aborted)
            setS({
              q: query,
              results: [],
              more: false,
              busy: false,
              failed: true,
              limited: e instanceof ApiError && e.status === 429,
            });
        });
    }, 300);
    return () => {
      ctrl.abort();
      search.current = null;
      clearTimeout(timer);
    };
  }, [q]);
  const more = async () => {
    const ctrl = search.current;
    if (!ctrl || pending.current || !s.more || s.q !== q.trim()) return;
    pending.current = true;
    const offset = s.results.length;
    try {
      const page = await api<{ results: Found[]; more: boolean }>(
        `/chat/api/search?q=${encodeURIComponent(s.q)}&offset=${offset}`,
        { signal: ctrl.signal },
      );
      if (!Array.isArray(page?.results)) throw new Error('Invalid search reply');
      if (!ctrl.signal.aborted)
        setS(x => ({ ...x, results: [...x.results, ...page.results], more: !!page.more, failed: false }));
    } catch (error) {
      if (!ctrl.signal.aborted)
        setS(x => ({ ...x, failed: true, limited: error instanceof ApiError && error.status === 429 }));
    } finally {
      if (!ctrl.signal.aborted) pending.current = false;
    }
  };
  return { ...s, loadMore: more };
}

/** Opens (or makes) the direct chat with a person */
export async function direct(id: string) {
  const d = await post<{ id: string }>('/chat/api/direct', { with: id });
  return d.id;
}
