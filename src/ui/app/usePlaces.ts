import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { type Account, sessionId } from '../../services/api';
import { canSeeBriefs } from '../../services/briefs';
import { watchMembership } from '../../services/chat/membership';
import { watchDevice } from '../../services/device';
import * as live from '../../services/live';
import { loadPlaces, type Places } from '../../services/places';

/**
 * What the website's menu offers the active account, read again after live events; without the menu, whether briefs may be
 * seen. Only the active account owns menu requests, device registration and the live socket.
 */
export function usePlaces(account: Account | null, signedIn: boolean) {
  const [places, setPlaces] = useState<Places | null>(null);
  const [briefs, setBriefs] = useState(false);
  useEffect(() => {
    if (signedIn) return;
    setPlaces(null);
    setBriefs(false);
  }, [signedIn]);
  useEffect(() => {
    if (!account) return;

    const session = sessionId();
    let disposed = false;
    const current = () => !disposed && session === sessionId();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let revision = 0;
    const lookPlaces = () => {
      const ticket = ++revision;
      const latest = () => current() && ticket === revision;
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!latest()) return;
        try {
          const menu = await loadPlaces();
          if (latest()) setPlaces(menu);
        } catch {
          if (!latest()) return;
          const available = await canSeeBriefs();
          if (latest()) setBriefs(available);
        }
      }, 500);
    };
    const offs = [...['open', 'notice', 'work'].map(e => live.on(e, lookPlaces)), watchMembership()];
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') lookPlaces();
    });
    const stopDevice = watchDevice();
    lookPlaces();
    live.start();
    return () => {
      disposed = true;
      stopDevice();
      clearTimeout(timer);
      offs.forEach(f => {
        f();
      });
      sub.remove();
      live.stop();
    };
  }, [account]);
  return { places, briefs };
}
