import { type SitePage, usePageData } from './usePageData';

const REFRESH_ON = ['notice', 'open', 'resync'] as const;

/** An answer of /api/v1 for PageScreen. load: a function that stays the same between renders */
export function useRemote<T>(load: () => Promise<T>): SitePage<T> {
  const { now, setNow: _, ...rest } = usePageData({ load, events: REFRESH_ON });
  return { d: now, name: '', ...rest };
}
