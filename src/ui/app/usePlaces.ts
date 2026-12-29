import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { type Account, sessionId } from '../../services/api';
import { canSeeBriefs } from '../../services/briefs';
import { keepAnswer, keptAnswer } from '../../services/cache';
import { watchDeletions } from '../../services/chat/deleted';
import { watchMembership } from '../../services/chat/membership';
import { watchResend } from '../../services/chat/resend';
import { watchDevice } from '../../services/device';
import { reportCrashes } from '../../services/diagnostics';
import * as live from '../../services/live';
import { loadPlaces, type Places } from '../../services/places';
import { tidyZips } from '../../services/tasks/zips';
import { loadViews, type RoleMenu } from '../../services/views';

/** (Not 'places', 'menu' or 'menu-2': what versions before this one kept there has another shape) */
const KEPT = 'menu-3';
type Menu = { places: Places | null; views: RoleMenu[] };
const NONE: Menu = { places: null, views: [] };

/**
 * What the website's menu offers the active account, whole and by role view, read again after live events; without the menu,
 * whether briefs may be seen. Only the active account owns menu requests, device registration and the live socket.
 */
export function usePlaces(account: Account | null, signedIn: boolean) {
  const [menu, setMenu] = useState(NONE);
  const [briefs, setBriefs] = useState(false);
  useEffect(() => {
    if (signedIn) return;
    setMenu(NONE);
    setBriefs(false);
  }, [signedIn]);
  // By id: a new name or role must not close and open the live connection
  const id = account?.id;
  useEffect(() => {
    if (!id) return;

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
          const [places, views] = await Promise.all([loadPlaces(), loadViews()]);
          if (!latest()) return;
          setMenu({ places, views });
          void keepAnswer(KEPT, { places, views });
          void tidyZips();
        } catch {
          if (!latest()) return;
          const available = await canSeeBriefs();
          if (latest()) setBriefs(available);
        }
      }, 500);
    };
    // The menu as it was last time, until the site answers
    void keptAnswer<Menu>(KEPT).then(kept => {
      if (kept && current()) setMenu(old => (old.places ? old : kept));
    });
    const offs = [
      ...['open', 'notice', 'step'].map(e => live.on(e, lookPlaces)),
      live.onShots(lookPlaces),
      watchMembership(),
      watchDeletions(),
      watchResend(),
    ];
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') lookPlaces();
    });
    const stopDevice = watchDevice();
    lookPlaces();
    live.start();
    reportCrashes();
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
  }, [id]);
  return { ...menu, briefs };
}
