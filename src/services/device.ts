import { allowNotifications } from './platform/notifications';
import { setAppBadge } from './badges';
// One install per device. Only the signed-in account can enable push for this session.
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { preference, savePreference } from './database';
import { openNotification } from './notify';
import type JPush from 'jpush-react-native';
import { installedVersion, post, sessionId, checkSession } from './api';
import { lang } from './i18n';

const KEY = 'm3d.install';
export const pushAvailable = Constants.expoConfig?.extra?.pushEnabled === true;
// Clear only JPush alerts, leaving Android installer and transfer notices alone.
export function clearPushNotifications() {
  setAppBadge(0);
  if (!pushAvailable || Platform.OS !== 'android') return;
  try {
    const sdk: typeof JPush = require('jpush-react-native').default;
    sdk.clearAllNotifications();
  } catch {
    // Failure to clear the notification tray must never prevent sign-out.
  }
}

export function pushEnabled() {
  try {
    return pushAvailable && preference('push') === '1';
  } catch {
    return false;
  }
}

let installing: Promise<string> | undefined;
export function installId(): Promise<string> {
  installing ??= loadId().finally(() => {
    installing = undefined;
  });
  return installing;
}

async function loadId(): Promise<string> {
  let id = await SecureStore.getItemAsync(KEY);
  if (!id) {
    id = Crypto.randomUUID().replace(/-/g, '');
    await SecureStore.setItemAsync(KEY, id);
  }
  return id;
}

// Serialize changes so a delayed registration cannot overwrite a newer opt-out.
let writes = Promise.resolve();
function register(session: number, pushId: string) {
  const request = writes.then(async () => {
    const id = await installId();
    checkSession(session);
    const result = await post<{ pushConfigured?: boolean; device?: { muted: boolean } }>('/api/v1/app/devices', {
      id,
      platform: Platform.OS,
      appVersion: installedVersion,
      muted: !pushId,
      lang,
      name: [Device.manufacturer, Device.modelName].filter(Boolean).join(' ').slice(0, 80),
      pushService: pushId ? 'jpush' : '',
      pushId,
    });
    if (pushId && result.pushConfigured !== true) throw new PushNotConfigured();
    if (pushId && result.device?.muted !== false) throw new Error('Device registration failed');
  });
  writes = request.catch(() => {});
  return request;
}

export class PushNotConfigured extends Error {}

let change: ((enabled: boolean) => Promise<void>) | undefined;
export async function setPushEnabled(enabled: boolean) {
  const update = change;
  if (!pushAvailable || !update) throw new Error('Notifications unavailable');
  const session = sessionId();
  if (enabled && !(await allowNotifications())) return false;
  checkSession(session);
  if (update !== change) throw new Error('Session changed');
  await update(enabled);
  return true;
}

export function watchDevice() {
  const session = sessionId();
  let active = true;
  let remove: (() => void) | undefined;
  let readId: (() => void) | undefined;
  let enabling = false;
  const current = () => active && sessionId() === session;

  // Resolve only after this install has a real ID and the server accepts it.
  const start = async () => {
    const sdk: typeof JPush = require('jpush-react-native').default;
    let subscribed = true;
    const valid = () => subscribed && current();
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const ready = new Promise<void>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    const timeout = setTimeout(() => reject(new Error('JPush registration timed out')), 20000);
    let sending = '';
    const read = () =>
      sdk.getRegistrationID(({ registerID }) => {
        if (!valid() || !registerID || registerID === sending) return;
        sending = registerID;
        register(session, registerID)
          .then(resolve, reject)
          .finally(() => {
            if (sending === registerID) sending = '';
          });
      });
    const connect = ({ connectEnable }: { connectEnable: boolean }) => {
      if (connectEnable && valid()) read();
    };
    const tapped = (event: { notificationEventType: string; extras: Record<string, string> }) => {
      if (valid() && pushEnabled() && event.notificationEventType === 'notificationOpened')
        openNotification(event.extras);
    };
    remove = () => {
      subscribed = false;
      readId = remove = undefined;
      clearTimeout(timeout);
      reject(new Error('Registration cancelled'));
      sdk.removeListener(tapped);
      sdk.removeListener(connect);
      if (Platform.OS === 'android') sdk.setBackgroundEnable(false);
      sdk.stopPush();
    };
    try {
      sdk.addNotificationListener(tapped);
      sdk.addConnectEventListener(connect);
      if (Platform.OS === 'android') sdk.setBackgroundEnable(true);
      sdk.init();
      sdk.resumePush();
      readId = read;
      read();
    } catch (error) {
      reject(error);
    }
    try {
      await ready;
      if (!valid()) throw new Error('Session changed');
    } catch (error) {
      if (subscribed) remove?.();
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  };

  const update = async (enabled: boolean) => {
    if (!current()) return;
    if (!enabled) {
      savePreference('push', '0');
      remove?.();
      clearPushNotifications();
      return register(session, '');
    }
    if (enabling) return;
    if (readId) return readId();
    enabling = true;
    try {
      await start();
      if (current()) savePreference('push', '1');
    } catch (error) {
      if (current() && !pushEnabled()) {
        remove?.();
        void register(session, '').catch(() => {});
      }
      throw error;
    } finally {
      enabling = false;
    }
  };
  change = update;
  const retry = () => {
    if (!current() || enabling) return;
    const request = pushEnabled() ? update(true) : register(session, '');
    request.catch(() => {});
  };
  retry();
  const sub = AppState.addEventListener('change', s => {
    if (s === 'active') retry();
  });
  return () => {
    active = false;
    if (change === update) change = undefined;
    sub.remove();
    remove?.();
  };
}
