import { useEffect } from 'react';
import { AppState } from 'react-native';
import { api } from './api';
import * as live from './live';

/** What a badge says: 99+ above 99 */
export const badgeText = (n: number) => (n > 99 ? '99+' : String(n));

// The unread messages. The chat list supplies its own total: they are only asked for separately while it is not on screen.
export function useChatBadge(enabled: boolean, update: (count: number) => void) {
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let revision = 0;
    const schedule = () => {
      const ticket = ++revision;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const { total } = await api<{ total: number }>('/chat/api/unread');
          if (ticket === revision) update(Number(total) || 0);
        } catch {
          /* keep the last count until the next refresh */
        }
      }, 300);
    };
    schedule();
    const offEvent = live.on('chat', schedule);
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
  }, [enabled, update]);
}

// The number on the app's icon: unread chats. JPush keeps the same count on its server, so the
// next push's "+1" starts from it (iOS, Huawei/Honor/vivo); other launchers count the notifications themselves.
let shownOnIcon = -1;
export function setAppBadge(count: number) {
  const n = Math.max(0, Math.min(99, Math.floor(Number(count) || 0)));
  if (n === shownOnIcon) return;
  try {
    const { pushStarted } = require('./device') as typeof import('./device');
    if (!pushStarted()) return;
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
