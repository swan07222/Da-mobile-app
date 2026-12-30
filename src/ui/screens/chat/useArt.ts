import { useEffect, useSyncExternalStore } from 'react';
import { artNow, loadArt, watchArt } from '../../../services/chat/art';

/** The site's icons and GIFs, asked for by whoever shows them. read: false where they are not needed */
export function useArt(read = true) {
  const state = useSyncExternalStore(watchArt, artNow);
  useEffect(() => {
    if (read) void loadArt();
  }, [read]);
  return state;
}
