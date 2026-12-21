// The platform's address: the one the build came with (app.json → expo.extra.siteUrl), or the one entered at sign-in
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';

const KEY = 'm3d.site';

/** "http(s)://host[:port]" with no path, or '' (no URL class: React Native's is incomplete) */
export function cleanSite(value: string): string {
  const v = String(value || '').trim();
  const m = /^(?:(https?):\/\/)?([a-z0-9.-]+|\[[0-9a-f:.]+\])(?::(\d{1,5}))?(?:[/?#][^@]*)?$/i.exec(v);
  if (!m || (m[3] && (Number(m[3]) < 1 || Number(m[3]) > 65535)) || !/[a-z0-9]/i.test(m[2])) return '';
  return `${(m[1] || 'https').toLowerCase()}://${m[2].toLowerCase()}${m[3] ? `:${m[3]}` : ''}`;
}

/** The address the build came with: when there is one, sign-in asks for none */
export const builtInSite = () => cleanSite(String(Constants.expoConfig?.extra?.siteUrl || ''));

let site = '';
export async function loadSite(): Promise<string> {
  // a build with its own address always uses it (one typed into an older build is not kept over it)
  site = builtInSite() || cleanSite((await SecureStore.getItemAsync(KEY)) || '');
  return site;
}
export const currentSite = () => site;
export async function saveSite(value: string) {
  const next = cleanSite(value);
  if (!next) throw new Error('Invalid site');
  await SecureStore.setItemAsync(KEY, next);
  site = next;
}
