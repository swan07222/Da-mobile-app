import { Alert } from 'react-native';

export function showHint(message: string) {
  Alert.alert(message);
}

// Only Android 13+ needs an explicit runtime request here. JPush handles iOS.
export async function allowNotifications(): Promise<boolean> {
  return true;
}
