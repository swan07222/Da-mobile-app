// The website's look ("Wire": website frontend/public/base.css): paper, ink and one wireframe yellow. Yellow is the main
// button, where you are and "in review"; ink is done and selected; red is sent back, overdue and delete; grey is being
// worked on. No blue or green, no gradients, shadows or pills; corners are 2px. Every screen takes its colours, sizes and
// type from here.
import { TextStyle } from 'react-native';
import { lang } from './i18n';

export const c = {
  bg: '#f2f2f1', surface: '#ffffff', subtle: '#f8f8f7', hover: '#e9e9e7',
  line: '#cfcfcb', lineStrong: '#77787a',
  text: '#0a0a0a', text2: '#2c2d30', muted: '#55565a', faint: '#66676b',
  ink: '#0a0a0a', onInk: '#ffffff',
  act: '#f2d64b', actHover: '#e3c42c', actInk: '#0a0a0a',
  work: '#a9a9a5', workSoft: '#ececea', workLine: '#b9b9b5',
  brandSoft: '#ececea', brandLine: '#77787a',
  red: '#c8202b', bad: '#c8202b', badSoft: '#fbecec', badLine: '#eebabd',
  warn: '#95560a', warnSoft: '#faf1e3', warnLine: '#e8cfa3',
  okSoft: '#ececea', okLine: '#b9b9b5',
  // the test and sample tags (base.css .test-tag)
  testBg: '#fff4dc', testText: '#8a4b00', testLine: '#f5c26b',
  sampleBg: '#e8f1fc', sampleText: '#164f8f', sampleLine: '#9cc3f0',
  dark: '#15171b',
};

/** corners (--r, --r-sm, --r-lg are all 2px) */
export const r = 2;
/** --fs-xs … --fs-xl */
export const fs = { xs: 12, sm: 13, base: 14, md: 16, lg: 20, xl: 28 };
/** top bar and control heights (--bar-h, --ctl-h); on phones the site makes controls 44–48 */
export const barH = 56;
export const ctlH = 44;

/** Archivo (SIL OFL, assets/fonts/OFL.txt), cut from the website's variable font at the weights the site uses */
export const FONTS = {
  'Archivo-Regular': require('../assets/fonts/Archivo-Regular.ttf'),
  'Archivo-Medium': require('../assets/fonts/Archivo-Medium.ttf'),
  'Archivo-SemiBold': require('../assets/fonts/Archivo-SemiBold.ttf'),
  'Archivo-Bold': require('../assets/fonts/Archivo-Bold.ttf'),
  'Archivo-NarrowExtraBold': require('../assets/fonts/Archivo-NarrowExtraBold.ttf'),
};
const FAMILY: Record<number, string> = { 400: 'Archivo-Regular', 500: 'Archivo-Medium', 600: 'Archivo-SemiBold', 650: 'Archivo-SemiBold', 700: 'Archivo-Bold', 800: 'Archivo-Bold', 900: 'Archivo-Bold' };

/**
 * Type at a weight. Latin text (English, and numbers, codes and times in either language) is set in Archivo at that weight;
 * Chinese uses the phone's own font with the weight, as the site's font stack falls back to PingFang / YaHei / Noto Sans SC.
 * latin: the text is always Latin (a count, a code, a time).
 */
export function type(weight: 400 | 500 | 600 | 650 | 700 | 800 | 900 = 400, latin = false): TextStyle {
  if (lang === 'en' || latin) return { fontFamily: FAMILY[weight] };
  // only whole hundreds are valid weights (iOS reports others as errors, Android sets them at the normal weight)
  return { fontWeight: String(weight === 650 ? 600 : weight) as TextStyle['fontWeight'] };
}

/** Page titles: Archivo set narrow at 800, upper case in English; Chinese at 900 with tight lines (base.css h1) */
export const title: TextStyle = lang === 'en'
  ? { fontFamily: 'Archivo-NarrowExtraBold', textTransform: 'uppercase', letterSpacing: 0.2 }
  : { fontWeight: '900' };

/** A neutral colour per person, always the same (website areas/chat/parts.tsx tone) */
const TONES = ['#3a3d45', '#5b4a3f', '#3f5249', '#4a4560', '#5a4a52', '#40505e'];
export function tone(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}
