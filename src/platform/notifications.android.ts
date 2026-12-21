import { PermissionsAndroid, Platform, ToastAndroid } from 'react-native';

export function showHint(message: string) {
  ToastAndroid.show(message, ToastAndroid.LONG);
}

export async function allowNotifications(): Promise<boolean> {
  if (Number(Platform.Version) < 33) return true;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permission)) return true;
  return (await PermissionsAndroid.request(permission)) === PermissionsAndroid.RESULTS.GRANTED;
}
