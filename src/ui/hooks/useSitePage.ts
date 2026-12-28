import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, errorText, page, serverFailed } from '../../services/api';
import { dropAnswer, keepAnswer, keptAnswer } from '../../services/cache';
import { t } from '../../services/i18n';
import type { Message } from '../../services/jobs';
import { stepped } from '../../services/live';
import { useAlive } from './useAlive';
import { useFocusRefresh } from './useFocusRefresh';

/** What went wrong, in words: the site's own, or whose failure it was */
const wrong = (e: unknown) => errorText(e, t.network, serverFailed(e) ? t.serverError : t.error);
type Shown<T> = { name: string; props: T };
/** Does one step at a time (named, for its button) and says how it went: the text it gives, or why it was refused. True: done */
export type Act = (name: string, step: () => Promise<string>) => Promise<boolean>;
export type SitePage<T> = {
  d: T | null;
  /** Which page the site answered with: another than was asked for when something comes first (work-agree) */
  name: string;
  error: string;
  /** The step on its way, '' for none, and how the last one went */
  busy: string;
  said: Message | null;
  say: (message: Message | null) => void;
  act: Act;
  reload: () => Promise<void>;
};
const REFRESH_ON = ['notice', 'work', 'open', 'resync'] as const;

/**
 * A page of the site as data, read again whenever the screen comes into view or something changes. kept: the name the phone
 * keeps it under, to show it at once the next time and without a connection; '' keeps nothing. before: what the step that led
 * here did, said at once.
 */
export function useSitePage<T>(path: string, kept = '', before = ''): SitePage<T> {
  const [now, setNow] = useState<Shown<T> | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [said, say] = useState<Message | null>(before ? { kind: 'ok', text: before } : null);
  const revision = useRef(0);
  const acting = useRef(false);
  const alive = useAlive();

  const reload = useCallback(async () => {
    const ticket = ++revision.current;
    try {
      const { page: name, props } = await page<T>(path);
      if (ticket !== revision.current) return;
      setNow({ name, props });
      setError('');
      if (kept) void keepAnswer(kept, { name, props });
    } catch (e) {
      if (ticket !== revision.current) return;
      setError(wrong(e));
      // no longer theirs to see, or gone: the copy goes too
      if (e instanceof ApiError && [403, 404].includes(e.status)) {
        setNow(null);
        if (kept) dropAnswer(kept);
      }
    }
  }, [path, kept]);
  useFocusRefresh(reload, revision, REFRESH_ON);
  useEffect(() => {
    if (!kept) return;
    let on = true;
    void keptAnswer<Shown<T>>(kept).then(copy => {
      if (on && copy) setNow(old => old ?? copy);
    });
    return () => {
      on = false;
    };
  }, [kept]);

  const act: Act = useCallback(
    async (name, step) => {
      if (acting.current) return false;
      acting.current = true;
      setBusy(name);
      say(null);
      let done = false;
      try {
        const text = await step();
        done = true;
        stepped();
        if (alive.current && text) say({ kind: 'ok', text });
      } catch (e) {
        if (alive.current) say({ kind: 'bad', text: wrong(e) });
      }
      // also after a refusal: what it said no to has changed
      await reload();
      acting.current = false;
      if (alive.current) setBusy('');
      return done;
    },
    [reload, alive],
  );
  return { d: now?.props ?? null, name: now?.name ?? '', error, busy, said, say, act, reload };
}
