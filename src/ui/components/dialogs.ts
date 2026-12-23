import { Alert, Linking } from 'react-native';
import { currentSite } from '../../services/config';
import { t } from '../../services/i18n';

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
