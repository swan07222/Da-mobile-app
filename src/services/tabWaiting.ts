import { useEffect, useState } from 'react';
import { page } from './api';
import { type ClientPage, clientWaiting } from './client';
import * as live from './live';

// What waits behind the Projects and Briefs tabs. The site's menu counts neither, so their own pages are asked while the
// home screen is the one in front: again after something changed, and on the way back from what was answered or read.
const WAITS_ON = ['notice', 'work', 'open', 'resync'] as const;
export function useTabWaiting(client: boolean, briefs: boolean, focused: boolean) {
  const [waiting, setWaiting] = useState({ client: 0, briefs: 0 });
  useEffect(() => {
    if (!focused || !(client || briefs)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let revision = 0;
    const read = <T>(wanted: boolean, path: string, count: (props: T) => number, key: 'client' | 'briefs') => {
      if (!wanted) return;
      const ticket = revision;
      page<T>(path).then(
        ({ props }) => ticket === revision && setWaiting(old => ({ ...old, [key]: count(props) || 0 })),
        () => {}, // keep the last count until the next refresh
      );
    };
    const schedule = () => {
      revision++;
      clearTimeout(timer);
      timer = setTimeout(() => {
        read<ClientPage>(client, '/client', clientWaiting, 'client');
        read<{ unreadCount?: number }>(briefs, '/briefs', x => Number(x.unreadCount), 'briefs');
      }, 300);
    };
    schedule();
    const offs = WAITS_ON.map(event => live.on(event, schedule));
    return () => {
      revision++;
      clearTimeout(timer);
      for (const off of offs) off();
    };
  }, [client, briefs, focused]);
  return waiting;
}
