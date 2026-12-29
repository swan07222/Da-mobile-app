import { useCallback, useEffect } from 'react';
import { page } from '../../services/api';
import { dropAnswer, keepAnswer, keptAnswer } from '../../services/cache';
import { stepped } from '../../services/live';
import { type SitePage, usePageData } from './usePageData';

type Shown<T> = { name: string; props: T };
const REFRESH_ON = ['notice', 'work', 'open', 'resync'] as const;

/**
 * A page of the site as data, for PageScreen. kept: the name the phone keeps it under, to show it at once the next time and
 * without a connection; '' keeps nothing. before: what the step that led here did, said at once.
 */
export function useSitePage<T>(path: string, kept = '', before = ''): SitePage<T> {
  const load = useCallback(async (): Promise<Shown<T>> => {
    const { page: name, props } = await page<T>(path);
    return { name, props };
  }, [path]);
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
      if (on && copy) setNow(old => old ?? copy);
    });
    return () => {
      on = false;
    };
  }, [kept, setNow]);
  return { d: now?.props ?? null, name: now?.name ?? '', ...rest };
}
