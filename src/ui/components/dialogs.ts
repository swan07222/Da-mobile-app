import { Alert, Linking } from 'react-native';
import { currentSite } from '../../services/config';
import { t } from '../../services/i18n';
import { go, safePath, screenFor } from '../../services/notify';

/** Asks before doing something: Cancel, or the action */
export function confirm(
  title: string,
  message: string,
  action: { text: string; destructive?: boolean; onPress: () => void },
) {
  Alert.alert(title, message, [
    { text: t.cancel, style: 'cancel' },
    { text: action.text, style: action.destructive ? 'destructive' : 'default', onPress: action.onPress },
  ]);
}

/** Opens a page of the platform in the phone's browser */
export const openOnSite = (path: string) => Linking.openURL(currentSite() + path).catch(() => Alert.alert(t.error));

/** Opens a page of the platform in the app when it has a screen for it, else in the phone's browser */
export function openPath(path: string) {
  const target = screenFor(path);
  if (target) go(target);
  else if (safePath(path)) void openOnSite(path);
}

/** Opens a web address from a message; one of the platform's own in the app when it has a screen for it */
export function openLink(url: string) {
  const site = currentSite();
  const path = site && url.startsWith(site + '/') ? url.slice(site.length) : '';
  if (path) openPath(path);
  else if (/^https?:\/\//i.test(url)) Linking.openURL(url).catch(() => Alert.alert(t.error));
}
