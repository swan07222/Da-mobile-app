// Shared with the website and desktop app (base.css). Mobile controls keep touch-sized hit areas.
import { Appearance, type TextStyle } from 'react-native';
import { lang } from '../services/i18n';

const light = {
  bg: '#f2f2f1',
  surface: '#ffffff',
  subtle: '#f8f8f7',
  hover: '#e9e9e7',
  line: '#d9d9d5',
  lineStrong: '#999a9c',
  text: '#111827',
  text2: '#2c2d30',
  muted: '#55565a',
  faint: '#606165',
  ink: '#111827',
  onInk: '#ffffff',
  // the main button and where you are: always with actInk on it
  act: '#111827',
  actHover: '#2c2d30',
  actInk: '#ffffff',
  // the one colour besides black and grey, for marks and never for large areas: where you are, the field being typed in, how
  // far something is, and (review, with actInk on it) what is in review, between ink (done) and work (being worked on)
  blue: '#175ec4',
  review: '#175ec4',
  // behind words that are selected
  select: '#b5d0f5',
  work: '#a9a9a5',
  workSoft: '#ececea',
  workLine: '#b9b9b5',
  brandSoft: '#f2f2f1',
  brandLine: '#cfcfcb',
  online: '#16835e',
  // a count that waits for the person (Badge), with onInk on it
  red: '#c8202b',
  bad: '#c8202b',
  badSoft: '#fbecec',
  badLine: '#eebabd',
  warn: '#95560a',
  warnSoft: '#faf1e3',
  warnLine: '#e8cfa3',
  okSoft: '#ececea',
  okLine: '#b9b9b5',
  // the test and sample tags (base.css .test-tag)
  testBg: '#f2f2f1',
  testText: '#111827',
  testLine: '#999a9c',
  sampleBg: '#e8f1fc',
  sampleText: '#164f8f',
  sampleLine: '#9cc3f0',
  // on ink, inside my own message: its time and ticks, the words of a reply quote, and onInkAct for what stands out (read, a
  // link, the voice bar)
  onInkMeta: '#a9a9a5',
  onInkMuted: '#c9c9c6',
  inkSoft: '#293040',
  onInkAct: '#8ab4f8',
  onInkBad: '#ff9ba0',
  onInkLine: '#55565a',
  // a field being typed in, a notice not read yet, today, the row chosen
  fresh: '#e8f0fb',
};

// The same roles at night, neutral like the launch screen (app.json splash.dark). Ink turns light and what stands on it dark, as
// on the website, and act turns light with it.
const night: typeof light = {
  bg: '#121314',
  surface: '#1c1d1f',
  subtle: '#232427',
  hover: '#2c2d31',
  line: '#3a3b3f',
  lineStrong: '#77787c',
  text: '#edf1f6',
  text2: '#d4d4d1',
  muted: '#b4b4b0',
  faint: '#a3a39f',
  ink: '#edf1f6',
  onInk: '#111827',
  act: '#edf1f6',
  actHover: '#ffffff',
  actInk: '#111827',
  blue: '#8ab4f8',
  review: '#8ab4f8',
  select: '#2f5a94',
  work: '#606165',
  workSoft: '#2c2d31',
  workLine: '#4a4b4f',
  brandSoft: '#232427',
  brandLine: '#4a4b4f',
  online: '#3fb98c',
  red: '#ff6b73',
  bad: '#ff6b73',
  badSoft: '#3a1f22',
  badLine: '#6b3338',
  warn: '#f0b35c',
  warnSoft: '#35290f',
  warnLine: '#6b5222',
  okSoft: '#2c2d31',
  okLine: '#4a4b4f',
  testBg: '#232427',
  testText: '#edf1f6',
  testLine: '#77787c',
  sampleBg: '#17283c',
  sampleText: '#9cc3f0',
  sampleLine: '#2f5580',
  onInkMeta: '#55565a',
  onInkMuted: '#55565a',
  inkSoft: '#d4d4d1',
  onInkAct: '#175ec4',
  onInkBad: '#a8141f',
  onInkLine: '#a9a9a5',
  fresh: '#1f3350',
};

/** Chosen once, as the app starts: styles are made from it when their file is read (app/useAppearance.ts follows a change) */
export const dark = Appearance.getColorScheme() === 'dark';
export const c = dark ? night : light;

export const r = 8;
export const fs = { xs: 12, sm: 14, base: 15, md: 16, lg: 20, xl: 28 };
export const ctlH = 50;

/** Archivo (SIL OFL, assets/fonts/OFL.txt), cut from the website's variable font at the weights the site uses */
export const FONTS = {
  'Archivo-NarrowExtraBold': require('../../assets/fonts/Archivo-NarrowExtraBold.ttf'),
  'Archivo-Regular': require('../../assets/fonts/Archivo-Regular.ttf'),
  'Archivo-Medium': require('../../assets/fonts/Archivo-Medium.ttf'),
  'Archivo-SemiBold': require('../../assets/fonts/Archivo-SemiBold.ttf'),
  'Archivo-Bold': require('../../assets/fonts/Archivo-Bold.ttf'),
};
const FAMILY: Record<number, string> = {
  400: 'Archivo-Regular',
  500: 'Archivo-Medium',
  600: 'Archivo-SemiBold',
  650: 'Archivo-SemiBold',
  700: 'Archivo-Bold',
  800: 'Archivo-Bold',
  900: 'Archivo-Bold',
};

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

export const title: TextStyle =
  lang === 'en' ? { fontFamily: 'Archivo-NarrowExtraBold', letterSpacing: -0.25 } : type(700);

/** A neutral colour per person, always the same (website areas/chat/parts.tsx tone) */
const TONES = ['#3a3d45', '#5b4a3f', '#3f5249', '#4a4560', '#5a4a52', '#40505e'];
export function tone(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}
