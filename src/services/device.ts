import Constants from 'expo-constants';
// One install per device. Only the signed-in account can enable push for this session.
import * as Crypto from 'expo-crypto';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import type JPush from 'jpush-react-native';
import { AppState, Platform } from 'react-native';
import { checkSession, installedVersion, post, sessionId } from './api';
import { setAppBadge } from './badges';
import { preference, savePreference } from './database';
import { lang } from './i18n';
import { openNotification } from './notify';
import { allowNotifications } from './platform/notifications';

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

// On by default: an account that never used the switch is set up at sign-in. Turning it off is remembered.
function pushUndecided() {
  try {
    return pushAvailable && preference('push') == null;
  } catch {
    return false;
  }
}

const pushHandlers = new Set<() => void>();
/** The saved setting changed, perhaps by the default setup while the settings screen is open */
export function onPushChange(f: () => void) {
  pushHandlers.add(f);
  return () => {
    pushHandlers.delete(f);
  };
}
function savePush(value: '0' | '1') {
  savePreference('push', value);
  pushHandlers.forEach(f => {
    f();
  });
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
      savePush('0');
      remove?.();
      clearPushNotifications();
      return register(session, '');
    }
    if (enabling) return;
    if (readId) return readId();
    enabling = true;
    try {
      await start();
      if (current()) savePush('1');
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
  // The system asks once. A refusal turns the switch off; any other failure is tried again when the app returns.
  let asking = false;
  const setUpDefault = async () => {
    asking = true;
    try {
      const allowed = await allowNotifications();
      // Signed out, or decided with the switch, while the system was asking
      if (!current() || !pushUndecided()) return;
      if (allowed) return await update(true);
      savePush('0');
      await register(session, '');
    } finally {
      asking = false;
    }
  };
  const retry = () => {
    if (!current() || enabling || asking) return;
    const request = pushUndecided() ? setUpDefault() : pushEnabled() ? update(true) : register(session, '');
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
