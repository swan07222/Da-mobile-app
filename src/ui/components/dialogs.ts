import { Alert, Linking } from 'react-native';
import { currentSite } from '../../services/config';
import { t } from '../../services/i18n';
import { go, routeOf } from '../../services/notify';

/** Android cuts a dialog's title after two lines. What fits on a small phone, where a Chinese character is as wide as two letters */
const TITLE_ROOM = 48;
const room = (text: string) => [...text].reduce((n, x) => n + (x > '\u2e80' ? 2 : 1), 0);

/**
 * "Give up this shot? It goes back to your group.": the question is the dialog's title, the rest its text. A longer one stays
 * whole, under the name of the action. Without a title Android leaves an empty strip where it would be.
 */
function asked(text: string, action: string): [title: string, message: string] {
  const end = text.search(/[?？]/) + 1;
  return end && room(text.slice(0, end)) <= TITLE_ROOM ? [text.slice(0, end), text.slice(end).trim()] : [action, text];
}

/** Something to say: a short text is the title. Of a longer one the first sentence is, if that is short, and the rest its text */
function headed(text: string): [title: string, message?: string] {
  if (room(text) <= TITLE_ROOM) return [text];
  const end = text.search(/[。：！？]|[.:!?](?=\s)/) + 1;
  const first = text.slice(0, end);
  const rest = text.slice(end).trim();
  return rest && first && room(first) <= TITLE_ROOM ? [first.replace(/[。：.:]$/, ''), rest] : [t.appName, text];
}

/** Says something in a dialog with OK, whole however long it is */
export const tell = (text: string) => Alert.alert(...headed(text));

/**
 * Asks before doing something: Cancel (also Back, or a tap outside), or the action. title '': the message asks and explains; message '': the title does.
 * keep: what the other button says, where "Cancel" could be taken for the action (cancelling a review)
 */
export function confirm(
  title: string,
  message: string,
  action: { text: string; destructive?: boolean; onPress: () => void; keep?: string },
) {
  const [head, body] = title && message ? [title, message] : title ? headed(title) : asked(message, action.text);
  Alert.alert(
    head,
    body,
    [
      { text: action.keep || t.cancel, style: 'cancel' },
      { text: action.text, style: action.destructive ? 'destructive' : 'default', onPress: action.onPress },
    ],
    // Android leaves its dialogs open on Back unless this says otherwise
    { cancelable: true },
  );
}

/** Opens a page of the platform in the phone's browser */
export const openOnSite = (path: string) => Linking.openURL(currentSite() + path).catch(() => tell(t.error));

/** Opens a page of the platform: the app's own screen for it, else the page in the app (screens/account/SitePage.tsx) */
export function openPath(path: string) {
  const target = routeOf(path);
  if (target) go(target);
}

/** Opens a web address from a message; one of the platform's own in the app */
export function openLink(url: string) {
  const site = currentSite();
  const path = site && url.startsWith(site + '/') ? url.slice(site.length) : '';
  if (path) openPath(path);
  else if (/^https?:\/\//i.test(url)) Linking.openURL(url).catch(() => tell(t.error));
}
