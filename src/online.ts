import { QueryClient } from '@tanstack/react-query';

// Share simultaneous reads within a session. Never queue a mutation to run on reconnect.
const queries = new QueryClient({
  defaultOptions: { queries: { staleTime: 0, gcTime: 0, networkMode: 'always', retry: false } },
});
let revision = 0;
export function onlineRead<T>(session: number, path: string, page: boolean, fetcher: () => Promise<T>) {
  // Only reuse display data. Messages, permissions, task pages and counts always revalidate.
  const ttl = !page && reachable && (path === '/chat/api/people' || path === '/chat/api/quick-replies') ? 60_000 : 0;
  return queries.fetchQuery({
    queryKey: [session, revision, path, page], queryFn: fetcher, staleTime: ttl, gcTime: ttl,
  });
}
export function changed() { revision++; }
export function clearQueries() { changed(); queries.clear(); }

let reachable = true;
const listeners = new Set<(v: boolean) => void>();
export const connected = () => reachable;
export function setConnected(value: boolean) {
  if (value === reachable) return;
  reachable = value;
  changed();
  listeners.forEach(fn => { fn(value); });
}
export function observeConnection(fn: (v: boolean) => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
