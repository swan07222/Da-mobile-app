import { NativeModules, Platform } from 'react-native';

const native = NativeModules.Model3DTransfer;
/** From Android 10 an app may put a file into the phone's Downloads without asking; before that the share sheet does it */
export const canSave = Number(Platform.Version) >= 29 && Boolean(native?.save);
export const saveToDownloads = (uri: string, name: string, type: string): Promise<void> => native.save(uri, name, type);
