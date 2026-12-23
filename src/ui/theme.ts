// Shared with the website and desktop app (base.css). Mobile controls keep touch-sized hit areas.
import type { TextStyle } from 'react-native';
import { lang } from '../services/i18n';

export const c = {
  bg: '#f2f2f1',
  surface: '#ffffff',
  subtle: '#f8f8f7',
  hover: '#e9e9e7',
  line: '#d9d9d5',
  lineStrong: '#999a9c',
  text: '#0a0a0a',
  text2: '#2c2d30',
  muted: '#55565a',
  faint: '#606165',
  ink: '#0a0a0a',
  onInk: '#ffffff',
  act: '#f2d64b',
  actHover: '#e3c42c',
  actInk: '#0a0a0a',
  work: '#a9a9a5',
  workSoft: '#ececea',
  workLine: '#b9b9b5',
  brandSoft: '#f2f2f1',
  brandLine: '#cfcfcb',
  online: '#16835e',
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
  testBg: '#fff4dc',
  testText: '#8a4b00',
  testLine: '#f5c26b',
  sampleBg: '#e8f1fc',
  sampleText: '#164f8f',
  sampleLine: '#9cc3f0',
  // on ink: a reply quote inside my own message
  onInkMuted: '#c9c9c6',
  inkSoft: '#1e1f22',
};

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
