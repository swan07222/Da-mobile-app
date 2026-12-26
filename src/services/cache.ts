// The last answers of the site, shown at once when a screen opens and while there is no connection. Encrypted (AES-GCM) with a
// key in the phone's secure storage, as the site keeps chats encrypted too; in the account's cache folder, which goes with
// every sign-out and which the phone may empty at any time. It only ever holds copies: losing it loses nothing.
import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { CACHE_KEY, checkSession, sessionId } from './api';
import { localFile } from './files';

const FOLDER = ['answers'];
let key: Promise<AESEncryptionKey> | undefined;
let keyOf = -1;

async function openKey() {
  const kept = await SecureStore.getItemAsync(CACHE_KEY);
  if (kept) {
    try {
      return await AESEncryptionKey.import(kept, 'base64');
    } catch {
      /* damaged: what it locked is lost, a new one starts over */
    }
  }
  const made = await AESEncryptionKey.generate();
  await SecureStore.setItemAsync(CACHE_KEY, await made.encoded('base64'));
  return made;
}
/** The key goes with the sign-in it belongs to (api/session.ts), and with it everything it locked */
function theKey() {
  if (keyOf !== sessionId()) key = undefined;
  keyOf = sessionId();
  key ??= openKey().catch(e => {
    key = undefined;
    throw e;
  });
  return key;
}

/** Keeps an answer. Never throws: a full phone must not break the screen that shows it. */
export async function keepAnswer(name: string, value: unknown) {
  const session = sessionId();
  try {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const sealed = await aesEncryptAsync(bytes, await theKey());
    const out = await sealed.combined();
    checkSession(session);
    const partial = localFile(FOLDER, name + '.part');
    partial.writeSync(out);
    partial.moveSync(localFile(FOLDER, name), { overwrite: true });
  } catch {
    /* signed out meanwhile, or no room */
  }
}

/** The kept answer, null when there is none */
export async function keptAnswer<T>(name: string): Promise<T | null> {
  const session = sessionId();
  try {
    const file = localFile(FOLDER, name);
    if (!file.exists) return null;
    const bytes = await aesDecryptAsync(AESSealedData.fromCombined(file.bytesSync()), await theKey());
    checkSession(session);
    return JSON.parse(new TextDecoder().decode(bytes as Uint8Array)) as T;
  } catch {
    return null;
  }
}

export function dropAnswer(name: string) {
  try {
    const file = localFile(FOLDER, name);
    if (file.exists) file.delete();
  } catch {
    /* signed out: gone with the folder */
  }
}
