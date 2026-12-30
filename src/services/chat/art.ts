// The chat's icons and GIFs, read from the site while the app runs (website public/chat-art), so new ones need no new app
import { Platform } from 'react-native';
import { api } from '../api';
import { currentSite } from '../config';
import { preference, savePreference } from '../database';
import { download, localFile } from '../files';
import { createListeners } from '../listeners';
import type { Pending } from './messages';

export type Gif = { id: string; zh: string; en: string };
/** v: of the pictures (their ?v=); an icon: [itself, its name in Chinese, in English]; moving: codes of the icons that move (icons.ts codeOf) */
export type Art = {
  v: string;
  groups: { zh: string; en: string; icons: [string, string, string][] }[];
  moving?: string[];
  gifs: Gif[];
};
export type ArtState = { pack: Art | null; failed: boolean };

let state: ArtState = { pack: null, failed: false };
let site = '';
let asked: Promise<void> | null = null;
let failedAt = 0;
const changes = createListeners();
export const watchArt = changes.watch;
export const artNow = () => state;
function set(next: ArtState) {
  state = next;
  changes.tell();
}

const AGAIN_MS = 60_000;
/** Reads the list once for the site signed in to. One that failed is read again when the person asks (again), or after a minute */
export function loadArt(again = false): Promise<void> {
  if (site !== currentSite()) {
    site = currentSite();
    asked = null;
    failedAt = 0;
    if (state.pack || state.failed) set({ pack: null, failed: false });
  }
  if (asked) return asked;
  if (failedAt && !again && Date.now() - failedAt < AGAIN_MS) return Promise.resolve();
  if (state.failed) set({ pack: null, failed: false });
  const from = site;
  const read = async () => {
    try {
      const pack = await api<Art>('/static/chat-art/pack.json');
      if (!Array.isArray(pack.groups) || !Array.isArray(pack.gifs)) throw new Error('Invalid list');
      if (from === site) set({ pack, failed: false });
    } catch {
      if (from !== site) return;
      asked = null;
      failedAt = Date.now();
      set({ pack: null, failed: true });
    }
  };
  asked = read();
  return asked;
}

const gifPath = (id: string, v: string) =>
  `/static/chat-art/g/${encodeURIComponent(id)}.gif?v=${encodeURIComponent(v)}`;
export const gifUri = (id: string, v: string) => currentSite() + gifPath(id, v);
/**
 * The moving picture of an icon; undefined: there is none, and its own character stands for it. Android shows the site's animated
 * WebP (plugins/android-packaging.js builds that in); an iPhone's image view does not move them, so there it is a GIF or nothing
 */
export const movingUri = (pack: Art | null, code: string) => {
  if (!pack) return undefined;
  if (Platform.OS === 'android' && pack.moving?.includes(code))
    return `${currentSite()}/static/chat-art/e/${encodeURIComponent(code)}.webp?v=${encodeURIComponent(pack.v)}`;
  return pack.gifs.some(g => g.id === code) ? gifUri(code, pack.v) : undefined;
};

/** A GIF of the list as a file to send */
export async function gifFile(gif: Gif, v: string): Promise<NonNullable<Pending['upload']>> {
  const name = `${gif.en || gif.id}.gif`;
  let file = localFile(['chat-gifs', v], name);
  if (!file.exists) file = await download(gifPath(gif.id, v), file);
  return { uri: file.uri, name, type: 'image/gif', size: file.size };
}

const RECENT = 'chat-icons';
const KEEP = 24;
/** The icons picked last on this phone, newest first */
export function recentIcons(): string[] {
  try {
    const list: unknown = JSON.parse(preference(RECENT) || '[]');
    return Array.isArray(list) ? list.filter(x => typeof x === 'string').slice(0, KEEP) : [];
  } catch {
    return [];
  }
}
export function keepIcon(icon: string) {
  try {
    savePreference(RECENT, JSON.stringify([icon, ...recentIcons().filter(x => x !== icon)].slice(0, KEEP)));
  } catch {
    /* no room: no recent ones */
  }
}
