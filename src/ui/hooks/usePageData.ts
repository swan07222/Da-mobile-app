import { useCallback, useRef, useState } from 'react';
import { ApiError, errorText, serverFailed } from '../../services/api';
import { t } from '../../services/i18n';
import type { Message } from '../../services/jobs';
import { useAlive } from './useAlive';
import { useFocusRefresh } from './useFocusRefresh';

/** Does one step at a time (named, for its button) and says how it went: the text it gives, or why it was refused. True: done */
export type Act = (name: string, step: () => Promise<string>) => Promise<boolean>;
/** What a screen shows and does with one answer of the site (PageScreen takes it) */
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

/** What went wrong, in words: the site's own, or whose failure it was */
const wrong = (e: unknown) => errorText(e, t.network, serverFailed(e) ? t.serverError : t.error);

type Source<T> = {
  load: () => Promise<T>;
  /** Live events that read it again (useFocusRefresh) */
  events: readonly string[];
  /** A new answer is shown */
  loaded?: (now: T) => void;
  /** No longer theirs to see, or gone */
  gone?: () => void;
  /** A step was done */
  acted?: () => void;
  /** Said at once: what the step that led here did */
  before?: string;
};

/**
 * One answer of the site, read whenever the screen comes into view, when a live event says so and after each step. The
 * functions given stay the same between renders, or it is read again. useSitePage and useRemote are this for the two kinds
 * of answers.
 */
export function usePageData<T>({ load, events, loaded, gone, acted, before }: Source<T>) {
  const [now, setNow] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [said, say] = useState<Message | null>(before ? { kind: 'ok', text: before } : null);
  const revision = useRef(0);
  const acting = useRef(false);
  const alive = useAlive();

  const reload = useCallback(async () => {
    const ticket = ++revision.current;
    try {
      const next = await load();
      if (ticket !== revision.current) return;
      setNow(() => next);
      setError('');
      loaded?.(next);
    } catch (e) {
      if (ticket !== revision.current) return;
      setError(wrong(e));
      if (e instanceof ApiError && [403, 404].includes(e.status)) {
        setNow(null);
        gone?.();
      }
    }
  }, [load, loaded, gone]);
  useFocusRefresh(reload, revision, events);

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
        acted?.();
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
    [reload, alive, acted],
  );
  return { now, setNow, error, busy, said, say, act, reload };
}
