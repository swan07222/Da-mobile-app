// Mobile palette. Keep the platform’s yellow accent for primary actions and active states.
import type { TextStyle } from 'react-native';
import { lang } from '../services/i18n';

export const c = {
  bg: '#f4f5f8',
  surface: '#ffffff',
  subtle: '#f5f6f9',
  hover: '#e9ecf2',
  line: '#dde1e9',
  lineStrong: '#a4aebe',
  text: '#151d2c',
  text2: '#344054',
  muted: '#586477',
  faint: '#606c7e',
  ink: '#172135',
  onInk: '#ffffff',
  act: '#ffda43',
  actHover: '#f0c522',
  actInk: '#171f2e',
  work: '#8995a6',
  workSoft: '#edf0f4',
  workLine: '#cfd6de',
  brandSoft: '#eaf1ff',
  brandLine: '#cfdcf7',
  online: '#16835e',
  red: '#c8202b',
  bad: '#c8202b',
  badSoft: '#fbecec',
  badLine: '#eebabd',
  warn: '#95560a',
  warnSoft: '#faf1e3',
  warnLine: '#e8cfa3',
  okSoft: '#e7f6ee',
  okLine: '#bde4d1',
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

export const r = 12;
export const fs = { xs: 12, sm: 14, base: 15, md: 16, lg: 20, xl: 28 };
export const ctlH = 50;

/** Archivo (SIL OFL, assets/fonts/OFL.txt), cut from the website's variable font at the weights the site uses */
export const FONTS = {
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

export const title: TextStyle = { ...type(700), letterSpacing: -0.4 };

/** A neutral colour per person, always the same (website areas/chat/parts.tsx tone) */
const TONES = ['#3a3d45', '#5b4a3f', '#3f5249', '#4a4560', '#5a4a52', '#40505e'];
export function tone(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return TONES[h % TONES.length];
}
