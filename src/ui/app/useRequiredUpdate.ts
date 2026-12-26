import { useCallback, useRef, useState } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import { currentSite } from '../../services/config';
import { t } from '../../services/i18n';
import {
  automaticUpdates,
  type Check,
  checkUpdate,
  knownRequired,
  releaseLabel,
  setAutomaticUpdates,
  updateReady,
} from '../../services/update';
import { offerUpdate } from '../screens/account/updates';

/** App updates on Android: offers a new version once, asks once about automatic ones, and says when one is required */
export function useRequiredUpdate() {
  const [required, setRequired] = useState<Check | null>(null);

  const offered = useRef('');
  const asked = useRef(false);

  const askUpdate = useCallback(async () => {
    if (Platform.OS !== 'android' || !currentSite()) return;
    const mode = await automaticUpdates();
    const u = await checkUpdate();
    if (u.update === 'required') {
      setRequired(u);
      return;
    }
    setRequired(null);
    if (AppState.currentState !== 'active') return;
    if (mode === 'ask' && !asked.current) {
      asked.current = true;
      const choose = async (enable: boolean) => {
        try {
          await setAutomaticUpdates(enable);
          if (!enable && u.latest && u.update === 'offer') offerUpdate(u.latest, false);
        } catch {
          Alert.alert(t.updateFailed);
        }
      };
      const version =
        u.latest && u.update === 'offer' ? t.updateAvailable + ' · ' + releaseLabel(u.latest) + '\n\n' : '';
      Alert.alert(t.autoUpdates, version + t.autoHint, [
        { text: t.later, style: 'cancel', onPress: () => choose(false) },
        { text: t.enableUpdates, onPress: () => choose(true) },
      ]);
      return;
    }
    if (u.update === 'offer' && u.latest) {
      // Said once when it appears, and once more when the phone has it and it only has to be installed
      const ready = await updateReady(u.latest);
      const news = releaseLabel(u.latest) + (ready ? ' ready' : '');
      if (offered.current === news || AppState.currentState !== 'active') return;
      offered.current = news;
      offerUpdate(u.latest, ready, mode === 'on');
    }
  }, []);

  /** What the last check already knew, before the platform can be reached */
  const recall = useCallback(async () => {
    if (Platform.OS === 'android' && (await knownRequired())) setRequired({ update: 'required', latest: null });
  }, []);
  return { required, setRequired, askUpdate, recall };
}
