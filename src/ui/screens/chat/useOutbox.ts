import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Msg, Pending, Reply } from '../../../services/chat/messages';
import { outbox, watchOutbox } from '../../../services/chat/outbox';

/** One chat's messages that are being sent or were not sent, and the draft it was left with (services/chat/outbox.ts) */
export function useOutbox(id: string, merge: (list: Msg[]) => void) {
  const box = useMemo(() => outbox(id), [id]);
  const [saved] = useState(box.load);
  const [pending, setPending] = useState<Pending[]>(saved.items);
  useEffect(() => {
    const stop = watchOutbox(({ id: chat, cid, item, message }) => {
      if (chat !== id || !cid) return;
      if (message) merge([message]);
      setPending(old => [...old.filter(x => x.cid !== cid), ...(item ? [item] : [])]);
    });
    // A send may have ended between the first render and now
    setPending(box.load().items);
    return stop;
  }, [box, id, merge]);
  const discard = (p: Pending) => {
    box.discard(p);
    setPending(old => old.filter(x => x.cid !== p.cid));
  };
  return { box, saved, pending, discard };
}

const PAUSE_MS = 400;
/** Keeps what is typed: after a pause, when the app goes to the background and when the chat is left */
export function useDraft(box: ReturnType<typeof outbox>, text: string, reply: Reply | null) {
  const latest = useRef({ text, reply });
  const save = useCallback(() => box.saveDraft(latest.current.text, latest.current.reply ?? undefined), [box]);
  useEffect(() => {
    latest.current = { text, reply };
    const timer = setTimeout(save, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text, reply, save]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') save();
    });
    return () => {
      sub.remove();
      save();
    };
  }, [save]);
}
