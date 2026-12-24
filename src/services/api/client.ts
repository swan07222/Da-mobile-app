// How the app names itself to the site: its version and the headers every request carries.
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { lang } from '../i18n';

// No native version (a test or an unusual host): never claim a real release, so update checks offer the latest.
export const appVersion = Application.nativeApplicationVersion || '0.0.0';
export const appBuild = Platform.OS === 'android' ? Application.nativeBuildVersion || '' : '';
export const installedVersion = appBuild ? `${appVersion} (${appBuild})` : appVersion;
const os =
  Platform.OS === 'android'
    ? `Android ${Device.osVersion || ''}`
    : `${Device.osName || 'iOS'} ${Device.osVersion || ''}`;
export const clientHeaders: Record<string, string> = {
  'X-M3D-Client': `mobile/${appVersion}`,
  'User-Agent': `Model3D-Mobile/${appVersion} (${os.trim()}; ${Device.modelName || 'phone'})`,
  'Accept-Language': lang === 'zh' ? 'zh-CN' : 'en',
  // The site picks the language of its own text (roles, notices, errors) from this cookie alone; without it, Chinese
  Cookie: `m3d_lang=${lang}`,
};
