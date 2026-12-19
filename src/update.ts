// Updates without an app store (Android): the platform says whether a newer APK is out (GET /api/v1/app/release); the app
// shows what is new and opens the APK's download address in the phone's browser, which downloads it and hands it to Android's
// installer (the person confirms; the first time Android asks to allow installs from the browser). The app itself asks for
// no install permission. A required update blocks the app until it is installed.
// iPhone: updates come from TestFlight or the App Store, not from here.
import { Linking, Platform } from 'react-native';
import { appVersion, clientHeaders } from './api';
import { currentSite } from './config';
import { installId } from './device';

export type Release = { version: string; minVersion: string; file: string; sha256: string; size: number; date?: string; notes: { zh: string; en: string }; url: string };
export type Check = { update: 'none' | 'offer' | 'required'; latest: Release | null };

export async function checkUpdate(): Promise<Check> {
  // device: this install's id, for a release given to part of the phones first (a staged rollout)
  const device = await installId().catch(() => '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let body: any;
  let r: Response;
  try {
    r = await fetch(`${currentSite()}/api/v1/app/release?platform=${Platform.OS}&version=${encodeURIComponent(appVersion)}&device=${device}`, { headers: clientHeaders, signal: ctrl.signal });
    body = await r.json();
  } finally {
    clearTimeout(timer);
  }
  if (!r.ok || !body.ok) throw new Error('update check failed');
  return { update: body.update || 'none', latest: body.latest || null };
}

/** Opens the APK's download address in the browser (only an address on the platform itself) */
export async function openDownload(rel: Release) {
  if (Platform.OS !== 'android') throw new Error('android only');
  if (!/^\/app\/download\/[^/]+\/[^/]+$/.test(rel.url)) throw new Error('bad address');
  await Linking.openURL(currentSite() + rel.url);
}
