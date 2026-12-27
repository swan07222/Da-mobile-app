import { Alert } from 'react-native';

/** A short word that something is done; on Android it goes by itself (toast.android.ts) */
export const toast = (text: string) => Alert.alert(text);
