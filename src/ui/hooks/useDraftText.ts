import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { draftAt, keepDraft } from '../../services/drafts';

const PAUSE_MS = 400;

/** What is typed into a box that is not a chat, kept until it was sent (services/drafts.ts). sent: forgets it */
export function useDraftText(place: string) {
  const [text, setText] = useState(() => draftAt(place));
  const latest = useRef(text);
  const change = useCallback((value: string) => {
    latest.current = value;
    setText(value);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another letter starts the pause again
  useEffect(() => {
    const timer = setTimeout(() => keepDraft(place, latest.current), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [place, text]);
  useEffect(() => {
    const save = () => keepDraft(place, latest.current);
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') save();
    });
    return () => {
      sub.remove();
      save();
    };
  }, [place]);
  // Also when the screen was left while it was being sent
  const sent = useCallback(() => {
    change('');
    keepDraft(place, '');
  }, [place, change]);
  return { text, change, sent };
}
