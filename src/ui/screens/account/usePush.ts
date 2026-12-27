import { useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { onPushChange, PushNotConfigured, pushEnabled, pushUndecided, setPushEnabled } from '../../../services/device';
import { t } from '../../../services/i18n';

const now = () => ({ on: pushEnabled(), undecided: pushUndecided() });

/** Phone notifications for this account: on or not, whether it was asked yet, and changing it */
export function usePush() {
  const [push, setPush] = useState(now);
  const [busy, setBusy] = useState(false);
  useEffect(() => onPushChange(() => setPush(now())), []);
  async function change(on: boolean) {
    setBusy(true);
    try {
      if (!(await setPushEnabled(on))) Alert.alert(t.notifications, t.pushPermission);
    } catch (error) {
      Alert.alert(t.error, error instanceof PushNotConfigured ? t.pushServerMissing : t.pushFailed);
    } finally {
      setPush(now());
      setBusy(false);
    }
  }
  return { ...push, busy, change };
}
