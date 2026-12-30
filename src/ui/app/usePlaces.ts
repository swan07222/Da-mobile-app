import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { type Account, sessionId } from '../../services/api';
import { keepAnswer, keptAnswer } from '../../services/cache';
import { watchDeletions } from '../../services/chat/deleted';
import { watchMembership } from '../../services/chat/membership';
import { watchResend } from '../../services/chat/resend';
import { watchDevice } from '../../services/device';
import { reportCrashes } from '../../services/diagnostics';
import * as live from '../../services/live';
import { loadPlaces, type Places } from '../../services/places';
import { createReader } from '../../services/reader';
import { tidyZips } from '../../services/tasks/zips';
import { loadViews, type RoleMenu } from '../../services/views';

/** (Not 'places', 'menu', 'menu-2' or 'menu-3': what versions before this one kept there has another shape) */
const KEPT = 'menu-4';
type Menu = { places: Places | null; views: RoleMenu[] };
const NONE: Menu = { places: null, views: [] };

/**
 * What the website's menu offers the active account, whole and by role view, read again after live events. What could not be read
 * stays as it was: a request that failed takes no tab away. Only the active account owns menu requests, device registration and
 * the live socket.
 */
export function usePlaces(account: Account | null, signedIn: boolean) {
  const [menu, setMenu] = useState(NONE);
  useEffect(() => {
    if (!signedIn) setMenu(NONE);
  }, [signedIn]);
  // By id: a new name or role must not close and open the live connection
  const id = account?.id;
  useEffect(() => {
    if (!id) return;

    const session = sessionId();
    let disposed = false;
    const current = () => !disposed && session === sessionId();
    let shown = NONE;
    const show = (next: Menu) => {
      shown = next;
      setMenu(next);
    };
    const reader = createReader(async () => {
      const [places, views] = await Promise.allSettled([loadPlaces(), loadViews(shown.views)]);
      if (!current()) return;
      const next = {
        places: places.status === 'fulfilled' ? places.value : shown.places,
        views: views.status === 'fulfilled' ? views.value : shown.views,
      };
      if (next.places) {
        show(next);
        void keepAnswer(KEPT, next);
      }
      for (const x of [places, views]) if (x.status === 'rejected') throw x.reason;
      void tidyZips();
    });
    // The menu as it was last time, until the site answers
    void keptAnswer<Menu>(KEPT).then(kept => {
      if (kept && current() && !shown.places) show(kept);
    });
    const offs = [
      ...['open', 'notice', 'step'].map(e => live.on(e, reader.ask)),
      live.onShots(reader.ask),
      watchMembership(),
      watchDeletions(),
      watchResend(),
    ];
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') reader.ask();
    });
    const stopDevice = watchDevice();
    reader.ask();
    live.start();
    reportCrashes();
    return () => {
      disposed = true;
      stopDevice();
      reader.stop();
      offs.forEach(f => {
        f();
      });
      sub.remove();
      live.stop();
    };
  }, [id]);
  return menu;
}
