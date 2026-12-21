import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api } from './api';
import * as live from './live';

// A visible list supplies its own total. Only fetch a badge separately when its list is absent.
export function useBadgeSync(event: 'chat' | 'notice', enabled: boolean, update: (count: number) => void) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let revision = 0;
    const schedule = () => {
      const ticket = ++revision;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const count =
            event === 'chat'
              ? (await api<{ total: number }>('/chat/api/unread')).total
              : (await api<{ unread: number }>('/notices/api?limit=1')).unread;
          if (ticket === revision) update(Number(count) || 0);
        } catch {
          /* keep the last count until the next refresh */
        }
      }, 300);
    };
    schedule();
    const offEvent = live.on(event, schedule);
    const offOpen = live.on('open', schedule);
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') schedule();
      else {
        revision++;
        clearTimeout(timer);
      }
    });
    return () => {
      revision++;
      clearTimeout(timer);
      offEvent();
      offOpen();
      sub.remove();
    };
  }, [event, enabled, update]);
}
