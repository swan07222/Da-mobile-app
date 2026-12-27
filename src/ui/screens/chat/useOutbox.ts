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
      setPending(old => {
        if (!item) return old.filter(x => x.cid !== cid);
        // in its place: several photos keep the order they were picked in
        return old.some(x => x.cid === cid) ? old.map(x => (x.cid === cid ? item : x)) : [...old, item];
      });
    });
    // A send may have ended between the first render and now
    setPending(box.load().items);
    return stop;
  }, [box, id, merge]);
  /** False when it is being sent again just now, and so cannot be taken back */
  const discard = (p: Pending) => {
    if (!box.discard(p)) return false;
    setPending(old => old.filter(x => x.cid !== p.cid));
    return true;
  };
  return { box, saved, pending, discard };
}

const PAUSE_MS = 400;
/** Keeps what is typed: after a pause, when the app goes to the background and when the chat is left */
export function useDraft(box: ReturnType<typeof outbox>, text: string, reply: Reply | null, shot: string | null) {
  const latest = useRef({ text, reply, shot });
  const save = useCallback(() => {
    const { text, reply, shot } = latest.current;
    box.saveDraft(text, reply ?? undefined, shot ?? undefined);
  }, [box]);
  useEffect(() => {
    latest.current = { text, reply, shot };
    const timer = setTimeout(save, PAUSE_MS);
    return () => clearTimeout(timer);
  }, [text, reply, shot, save]);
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
