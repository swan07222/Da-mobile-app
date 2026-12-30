import { useCallback, useEffect } from 'react';
import { page } from '../../services/api';
import { dropAnswer, keepAnswer, keptAnswer } from '../../services/cache';
import { stepped } from '../../services/live';
import { type SitePage, usePageData } from './usePageData';

type Shown<T> = { name: string; props: T };
const REFRESH_ON = ['notice', 'work', 'open', 'resync'] as const;

/**
 * A page of the site as data, for PageScreen. kept: the name the phone keeps it under, to show it at once the next time and
 * without a connection; '' keeps nothing. before: what the step that led here did, said at once. only: the one page it can be:
 * another in its place counts as a failed read, and what is shown stays.
 */
export function useSitePage<T>(path: string, kept = '', before = '', only = ''): SitePage<T> {
  const load = useCallback(async (): Promise<Shown<T>> => {
    const { page: name, props } = await page<T>(path);
    if (only && name !== only) throw new Error(`Another page: ${name}`);
    return { name, props };
  }, [path, only]);
  const loaded = useCallback(
    (now: Shown<T>) => {
      if (kept) void keepAnswer(kept, now);
    },
    [kept],
  );
  const gone = useCallback(() => {
    if (kept) dropAnswer(kept);
  }, [kept]);
  const { now, setNow, ...rest } = usePageData({ load, events: REFRESH_ON, loaded, gone, acted: stepped, before });
  useEffect(() => {
    if (!kept) return;
    let on = true;
    void keptAnswer<Shown<T>>(kept).then(copy => {
      if (on && copy && (!only || copy.name === only)) setNow(old => old ?? copy);
    });
    return () => {
      on = false;
    };
  }, [kept, only, setNow]);
  return { d: now?.props ?? null, name: now?.name ?? '', ...rest };
}
