import { ToastAndroid } from 'react-native';

export const toast = (text: string) => ToastAndroid.show(text, ToastAndroid.LONG);
