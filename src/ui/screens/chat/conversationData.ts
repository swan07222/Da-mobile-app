// Data behind the chat list and the people picker (Conversations.tsx): pinned chats kept per phone and
// account, and lists loaded on focus and refreshed by live hints.
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorText, post, sessionId } from '../../../services/api';
import { keepAnswer, keptAnswer } from '../../../services/cache';
import { type Conv, type Directory, type Last, type Person, systemLabel } from '../../../services/chat/directory';
import { hearFileLimit } from '../../../services/chat/fileLimit';
import { fileWord, isGif } from '../../../services/chat/icons';
import { unsentChats, watchOutbox } from '../../../services/chat/outbox';
import { preference, savePreference } from '../../../services/database';
import { t, w } from '../../../services/i18n';
import { tell } from '../../components';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';

/** Their first role, without how they work ("Tasker · online"): beside the dot that says who is online it reads as presence */
export const roleTag = (p: Person | undefined) => (p ? p.roles.split(/, |、/)[0].split(/ · |（/)[0] : '');
/** Project channels are not on the chat page (website chat store isListed) */
export const isListed = (cv: Conv) => cv.type !== 'project';

/** The line under the name: who wrote last and what */
export function previewOf(last: Last | null, me: string) {
  if (!last) return { text: w('chat.ChatList.noMessagesYet'), none: true };
  if (last.deleted || last.recalled) return { text: w('chat.Messages.messageDeleted'), none: true };
  const who = last.from === me ? `${w('chat.ChatList.you')}: ` : '';
  if (last.system) return { text: who + systemLabel(last.system) };
  if (last.card) return { text: who + (last.card === 'invite' ? t.teamInvitePreview : t.teamRequestPreview) };
  if (last.text) return { text: who + last.text.split('\n')[0] };
  if (last.voice) return { text: who + w('chat.Messages.voiceMessage'), icon: 'mic' as const };
  if (last.file) return { text: who + fileWord(last.file), icon: isGif(last.file) ? undefined : ('clip' as const) };
  return { text: who + w('chat.ChatList.shot') };
}

/** The list without this id if it is there, else with it at the end */
export const toggled = (ids: string[], id: string) => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]);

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
    const next = toggled(pins, id);
    try {
      savePreference('pins', JSON.stringify(next));
      setPins(next);
    } catch {
      tell(t.storageError);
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
/** chat: also after every chat event. kept: the name its last answer is kept under, shown until the site has answered */
export function useLoad<T>(load: () => Promise<T>, event?: 'chat', kept = '') {
  const [data, setData] = useState<T | null>(null);
  /** Why it could not be loaded; '' when it was */
  const [failed, setFailed] = useState('');
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    if (!kept) return;
    let mounted = true;
    void keptAnswer<T>(kept).then(last => {
      if (mounted && last) setData(now => now ?? last);
    });
    return () => {
      mounted = false;
    };
  }, [kept]);
  const refresh = useCallback(
    async (manual = true) => {
      const ticket = ++revision.current;
      if (manual) setBusy(true);
      try {
        const next = await load();
        if (ticket === revision.current) {
          setData(next);
          setFailed('');
          if (kept) void keepAnswer(kept, next);
        }
      } catch (e) {
        if (ticket === revision.current) setFailed(errorText(e, t.network, t.serverError));
      } finally {
        if (ticket === revision.current) setBusy(false);
      }
    },
    [load, kept],
  );
  /** Changes what is shown at once; a load asked for before this is dropped */
  const edit = useCallback((change: (data: T) => T) => {
    revision.current++;
    setBusy(false);
    setData(old => old && change(old));
  }, []);
  const quietly = useCallback(() => refresh(false), [refresh]);
  useFocusRefresh(quietly, revision, event ? CHAT_EVENTS : RESYNC);
  return { data, failed, busy, refresh, edit };
}

export async function loadConvs() {
  const session = sessionId();
  return hearFileLimit(await api<{ conversations: Conv[]; total?: number }>('/chat/api/conversations'), session);
}
export const loadPeople = () => api<Directory>('/chat/api/people');

/** Opens (or makes) the direct chat with a person */
export async function direct(id: string) {
  const d = await post<{ id: string }>('/chat/api/direct', { with: id });
  return d.id;
}
