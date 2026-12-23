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

// The number on the app's icon: unread chats plus unread notices. JPush keeps the same count on its server, so the
// next push's "+1" starts from it (iOS, Huawei/Honor/vivo); other launchers count the notifications themselves.
let shownOnIcon = -1;
export function setAppBadge(count: number) {
  const n = Math.max(0, Math.min(99, Math.floor(Number(count) || 0)));
  if (n === shownOnIcon) return;
  try {
    const { pushAvailable } = require('./device') as typeof import('./device');
    if (!pushAvailable) return;
    const sdk: typeof import('jpush-react-native').default = require('jpush-react-native').default;
    sdk.setBadge({ badge: n, appBadge: n });
    shownOnIcon = n;
  } catch {
    // An icon count that cannot be set must never break the screen.
  }
}

export function useAppBadge(count: number) {
  useEffect(() => {
    setAppBadge(count);
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') setAppBadge(count);
    });
    return () => sub.remove();
  }, [count]);
}
