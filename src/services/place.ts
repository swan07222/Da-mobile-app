// Where the person is in the app: kept while it runs, so that Android starting the screens again (a new text size) leads back to
// the same one, and for a moment on the phone when the app starts itself again in another language or in light or dark.
import type { InitialState } from '@react-navigation/native';
import storage from 'expo-sqlite/kv-store';
import { sessionId } from './api';
import type { HomeTab } from './notify';

const KEY = 'm3d.tab';
/** A start later than this is the person's own: it begins with the chats */
const FRESH_MS = 60_000;

let place: { session: number; screens?: InitialState; tab?: HomeTab } = { session: -1 };
/** Of this sign-in only: the next account begins anew */
function here() {
  if (place.session !== sessionId()) place = { session: sessionId() };
  return place;
}

export const keepScreens = (screens: InitialState | undefined) => {
  here().screens = screens;
};
export const keptScreens = () => here().screens;
export const keepTab = (tab: HomeTab) => {
  here().tab = tab;
};
export function keptTab(): HomeTab | undefined {
  const now = here();
  if (now.tab) return now.tab;
  try {
    const kept = JSON.parse(storage.getItemSync(KEY) || 'null') as { tab?: HomeTab; at?: number } | null;
    if (!kept) return undefined;
    storage.removeItemSync(KEY);
    if (Math.abs(Date.now() - (kept.at ?? 0)) < FRESH_MS) now.tab = kept.tab;
  } catch {
    /* it begins with the chats */
  }
  return now.tab;
}
/** The app is about to start again by itself */
export function keepForRestart() {
  try {
    storage.setItemSync(KEY, JSON.stringify({ tab: here().tab, at: Date.now() }));
  } catch {
    /* see above */
  }
}
