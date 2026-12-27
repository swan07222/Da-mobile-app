import { reloadAppAsync } from 'expo';
import { useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import { jobs, onJobs } from '../../services/jobs';
import { navigation } from '../../services/notify';
import { dark } from '../theme';

const SETTLE_MS = 800;

/**
 * The palette is chosen when the app starts (theme.ts). When the phone changes between light and dark after that, the app
 * starts again in the new one, but only while the tabs are in front and no file is on its way: nothing half written or being
 * sent is lost.
 * An iPhone changes back and forth for its own pictures of the app as it goes to the background: only an open app counts.
 */
export function useAppearance(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      if ((Appearance.getColorScheme() === 'dark') === dark) return;
      timer = setTimeout(() => {
        const changed = (Appearance.getColorScheme() === 'dark') !== dark;
        const atTabs = navigation.isReady() && navigation.getCurrentRoute()?.name === 'Home';
        if (changed && atTabs && !jobs().length && AppState.currentState === 'active')
          reloadAppAsync('appearance').catch(() => {});
      }, SETTLE_MS);
    };
    const subs = [Appearance.addChangeListener(check), AppState.addEventListener('change', check)];
    const offs = [navigation.addListener('state', check), onJobs(check)];
    return () => {
      clearTimeout(timer);
      for (const off of offs) off();
      for (const sub of subs) sub.remove();
    };
  }, [signedIn]);
}
