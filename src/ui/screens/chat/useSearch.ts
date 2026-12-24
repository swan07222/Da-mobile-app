import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../../services/api';

type Found = {
  conversation: string;
  title: string;
  seq: number;
  from: string;
  fromName: string;
  at: string;
  snippet: string;
};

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
