// Updates without an app store (Android): the platform says whether a newer APK is out (GET /api/v1/app/release); the app
// shows what is new and opens the APK's download address in the phone's browser, which downloads it and hands it to Android's
// installer (the person confirms; the first time Android asks to allow installs from the browser). The app itself asks for
// no install permission. A required update blocks the app until it is installed.
// iPhone: updates come from TestFlight or the App Store, not from here.
import * as SecureStore from 'expo-secure-store';
import { Linking, Platform } from 'react-native';
import { appVersion, appBuild, clientHeaders } from './api';
import { currentSite } from './config';
import { installId } from './device';

export type Release = { version: string; build?: number; percent?: number; minVersion: string; file: string; sha256: string; size: number; date?: string; notes: { zh: string; en: string }; url: string };
export type Check = { update: 'none' | 'offer' | 'required'; latest: Release | null };

const REQUIRED = 'm3d.requiredUpdate';
const buildKey = () => currentSite() + '/' + appVersion + (appBuild ? '+' + appBuild : '');
export const releaseLabel = (rel: Release) => rel.build ? `${rel.version} (${rel.build})` : rel.version;
let checking: Promise<Check> | undefined;

// Remember a known requirement across offline restarts of this site and build.
export async function knownRequired() {
  return (await SecureStore.getItemAsync(REQUIRED).catch(() => null)) === buildKey();
}

export async function checkUpdate(mode: 'automatic' | 'manual' = 'automatic'): Promise<Check> {
  checking ??= fetchRelease().finally(() => { checking = undefined; });
  const result = await checking;
  const rel = result.latest;
  // A staged APK is also public on /app. Only an explicit tap can opt in
  // early. Never change the result shared with launch/foreground checks.
  if (mode !== 'manual' || result.update !== 'none' || !rel || typeof rel.percent !== 'number' ||
      !Number.isInteger(rel.percent) || rel.percent < 1 || rel.percent >= 100) return result;
  validateRelease(rel);
  const installed = appVersion.split('.').map(Number);
  const available = rel.version.split('.').map(Number);
  const diff = available.findIndex((n, i) => n !== installed[i]);
  const newer = diff < 0 ? !!appBuild && !!rel.build : available[diff] > installed[diff];
  if (!newer || (rel.build !== undefined && rel.build <= Number(appBuild))) return result;
  return { update: 'offer', latest: rel };
}

function validateRelease(rel: Release | null): asserts rel is Release {
  if (!rel || typeof rel.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(rel.version) || !apkPath(rel.url) ||
      [rel.notes?.zh, rel.notes?.en].some(note => note != null && typeof note !== 'string') ||
      (rel.build !== undefined && (!Number.isSafeInteger(rel.build) || rel.build < 1))) {
    throw new Error('invalid update');
  }
}

async function fetchRelease(): Promise<Check> {
  // device: this install's id, for a release given to part of the phones first (a staged rollout)
  const site = currentSite();
  const device = await installId().catch(() => '');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let body: Check & { ok?: boolean };
  let r: Response;
  try {
    r = await fetch(`${site}/api/v1/app/release?platform=${Platform.OS}&version=${encodeURIComponent(appVersion)}&build=${encodeURIComponent(appBuild || '')}&device=${device}`, { headers: clientHeaders, signal: ctrl.signal });
    body = await r.json();
  } finally {
    clearTimeout(timer);
  }
  if (site !== currentSite() || !r.ok || !body?.ok || !['none', 'offer', 'required'].includes(body.update)) throw new Error('update check failed');
  if (body.update !== 'none') {
    const rel = body.latest;
    validateRelease(rel);
    if (rel.build !== undefined && rel.build <= Number(appBuild)) throw new Error('invalid update');
  }
  if (body.update === 'required') await SecureStore.setItemAsync(REQUIRED, buildKey()).catch(() => {});
  else if (await knownRequired()) await SecureStore.deleteItemAsync(REQUIRED).catch(() => {});
  return { update: body.update, latest: body.latest || null };
}

const apkPath = (url: unknown) => typeof url === 'string' && /^\/app\/download\/android\/[A-Za-z0-9][A-Za-z0-9._-]*\.apk$/i.test(url);

/** Opens the APK's download address in the browser (only an address on the platform itself) */
export async function openDownload(rel: Release) {
  if (Platform.OS !== 'android') throw new Error('android only');
  if (!apkPath(rel.url)) throw new Error('bad address');
  await Linking.openURL(currentSite() + rel.url);
}
