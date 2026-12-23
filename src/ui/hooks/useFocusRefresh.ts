import { useFocusEffect } from '@react-navigation/native';
import { type RefObject, useCallback } from 'react';
import * as live from '../../services/live';

/**
 * Loads when the screen comes into view and again, once per burst, when a live event says something changed. 'resync': also
 * after the app or the connection comes back (live.onResync). Leaving the screen raises revision, so a reply that arrives
 * later is dropped by the screen's own ticket check. events: a constant, or every render subscribes again.
 */
export function useFocusRefresh(
  refresh: () => void,
  revision: RefObject<number>,
  events: readonly string[],
  delay = 300,
) {
  useFocusEffect(
    useCallback(() => {
      refresh();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(refresh, delay);
      };
      const offs = events.map(e => (e === 'resync' ? live.onResync(soon) : live.on(e, soon)));
      return () => {
        revision.current++;
        clearTimeout(timer);
        for (const off of offs) off();
      };
    }, [refresh, revision, events, delay]),
  );
}
