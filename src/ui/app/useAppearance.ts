import { reloadAppAsync } from 'expo';
import { useEffect } from 'react';
import { Appearance, AppState } from 'react-native';
import { lang, onLangChosen, wantedLang } from '../../services/i18n';
import { jobs, onJobs } from '../../services/jobs';
import { navigation } from '../../services/notify';
import { keepForRestart } from '../../services/place';
import { dark } from '../theme';

const SETTLE_MS = 800;
const changed = () => (Appearance.getColorScheme() === 'dark') !== dark || wantedLang() !== lang;

/**
 * The palette and the language are chosen when the app starts (theme.ts, i18n.ts). When the phone changes between light and dark
 * or another language is chosen after that, the app starts again in the new one, on the same tab, but only while the tabs or
 * Settings are in front and no file is on its way: nothing half written or being sent is lost.
 * An iPhone changes back and forth for its own pictures of the app as it goes to the background: only an open app counts.
 */
export function useAppearance(signedIn: boolean) {
  useEffect(() => {
    if (!signedIn) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      if (!changed()) return;
      timer = setTimeout(() => {
        const screen = navigation.isReady() ? navigation.getCurrentRoute()?.name : undefined;
        // (what a finished file has to say waits to be read, unless the person asked for another language)
        const held = wantedLang() === lang ? jobs() : jobs().filter(j => j.state !== 'over');
        if (
          !changed() ||
          (screen !== 'Home' && screen !== 'Settings') ||
          held.length ||
          AppState.currentState !== 'active'
        )
          return;
        keepForRestart();
        reloadAppAsync('appearance').catch(() => {});
      }, SETTLE_MS);
    };
    const subs = [Appearance.addChangeListener(check), AppState.addEventListener('change', check)];
    const offs = [navigation.addListener('state', check), onJobs(check), onLangChosen(check)];
    return () => {
      clearTimeout(timer);
      for (const off of offs) off();
      for (const sub of subs) sub.remove();
    };
  }, [signedIn]);
}
