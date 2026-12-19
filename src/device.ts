// This install, registered with the platform after sign-in (POST /api/v1/app/devices) so it gets phone notifications for the
// person's new messages while the app is not open. The install id is random and kept in secure storage.
// Notifications go through JPush (Google's service does not reach phones in mainland China). Until the JPush SDK is added
// (needs the JPush AppKey: README), the install registers without a push id and gets no notifications.
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { appVersion, post } from './api';
import { lang } from './i18n';

const KEY = 'm3d.install';
const MUTED_KEY = 'm3d.muted';

/** "No phone notifications", as chosen on this phone (kept, so a start does not turn them on again) */
export async function isMuted(): Promise<boolean> {
  return (await SecureStore.getItemAsync(MUTED_KEY).catch(() => null)) === '1';
}

export async function installId(): Promise<string> {
  let id = await SecureStore.getItemAsync(KEY);
  if (!id) {
    id = Crypto.randomUUID().replace(/-/g, '');
    await SecureStore.setItemAsync(KEY, id);
  }
  return id;
}

/** The push service's id for this phone: '' until JPush is added */
async function pushId(): Promise<{ pushService: string; pushId: string }> {
  return { pushService: '', pushId: '' };
}

export async function registerDevice(mute?: boolean) {
  if (mute !== undefined) await SecureStore.setItemAsync(MUTED_KEY, mute ? '1' : '0').catch(() => {});
  const muted = mute ?? (await isMuted());
  try {
    await post('/api/v1/app/devices', {
      id: await installId(), platform: Platform.OS, appVersion, muted, lang,
      name: [Device.manufacturer, Device.modelName].filter(Boolean).join(' ').slice(0, 80),
      ...(await pushId()),
    });
  } catch { /* tried again at the next start */ }
}
