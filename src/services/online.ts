import { QueryClient } from '@tanstack/react-query';

// Share simultaneous reads within a session. Never queue a mutation to run on reconnect.
const queries = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, gcTime: 60_000, networkMode: 'always', retry: false } },
});
const pending = new Map<string, Promise<unknown>>();
let revision = 0;
export function onlineRead<T>(session: number, path: string, page: boolean, fetcher: () => Promise<T>) {
  // Only reuse display data. Messages, permissions, task pages and counts always revalidate.
  if (!page && reachable && (path === '/chat/api/people' || path === '/chat/api/quick-replies')) {
    return queries.fetchQuery({ queryKey: [session, revision, path], queryFn: fetcher });
  }

  // Uncached reads need no query state or cleanup timers. A write starts a new revision
  // so a previous request finishing late cannot evict its replacement.
  const key = `${session}:${revision}:${page}:${path}`;
  const current = pending.get(key);
  if (current) return current as Promise<T>;
  const request = fetcher().finally(() => {
    pending.delete(key);
  });
  pending.set(key, request);
  return request;
}
export function changed() {
  revision++;
}
export function clearQueries() {
  changed();
  pending.clear();
  queries.clear();
}

let reachable = true;
const listeners = new Set<(v: boolean) => void>();
export const connected = () => reachable;
export function setConnected(value: boolean) {
  if (value === reachable) return;
  reachable = value;
  changed();
  listeners.forEach(fn => {
    fn(value);
  });
}
export function observeConnection(fn: (v: boolean) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
