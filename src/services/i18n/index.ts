// The app's words in the language chosen under Me, else the phone's: Chinese when it is in Chinese, else English. What the site says (its messages, task names, review
// notes) comes in the same language: the app sends the site's language cookie.
import { getLocales } from 'expo-localization';
import storage from 'expo-sqlite/kv-store';
import { createListeners } from '../listeners';
import { siteEn, siteZh } from '../site-words';
import { en } from './en';
import { fill } from './fill';
import { type Texts, zh } from './zh';

export type Lang = 'zh' | 'en';
const LANGUAGE = 'm3d.language';
/** The language chosen in the app for this phone; '' follows the phone's */
export function chosenLang(): Lang | '' {
  try {
    const kept = storage.getItemSync(LANGUAGE);
    return kept === 'zh' || kept === 'en' ? kept : '';
  } catch {
    return '';
  }
}
/** The language the app should be in now. Its words are chosen when it starts: another one needs a new start (useAppearance) */
export const wantedLang = (): Lang => chosenLang() || (/^zh/i.test(getLocales()[0]?.languageCode || '') ? 'zh' : 'en');
const choices = createListeners();
export function chooseLang(next: Lang | '') {
  storage.setItemSync(LANGUAGE, next);
  choices.tell();
}
export const onLangChosen = choices.watch;

export const lang = wantedLang();
export const t: Texts = lang === 'zh' ? zh : en;

// ---- the website's own words (src/services/site-words.ts, copied from the site's locale files by scripts/site-words.mjs)
const site = lang === 'zh' ? siteZh : siteEn;

/** The website's text for a key ("ui.Bell.markAllRead"), in the app's language; the key itself when the site has none */
export function w(key: string, vars?: Record<string, unknown>): string {
  const raw = site[key];
  if (raw === undefined) return key;
  return vars || raw.includes('{') ? fill(raw, vars || {}) : raw;
}

/** Sentences one after the other: Chinese has no space between them */
export const inARow = (...parts: (string | false)[]) => parts.filter(Boolean).join(lang === 'zh' ? '' : ' ');

export { fill };
