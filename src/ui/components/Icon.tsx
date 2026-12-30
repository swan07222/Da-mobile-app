// The website's line icons (frontend/public/base.css .ic-*), the same drawings, for the phone: <Icon name="mic" />.
// Made from the site's CSS; pause, check and image are drawn here in the same style.
import { type JsxAST, parse, SvgAst } from 'react-native-svg';
import { c } from '../theme';

const ICONS = {
  smile: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='9'/><path d='M9 10v.5m6-.5v.5M8.5 14a4 4 0 0 0 7 0'/></svg>`,
  quick: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M6 3.5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-7L6 21v-3.5a3 3 0 0 1-3-3v-8a3 3 0 0 1 3-3ZM13 7l-3 4h4l-3 3.5'/></svg>`,
  retry: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M4 10a8 8 0 1 1 1 6M4 4v6h6'/></svg>`,
  inbox: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M3 13l4-8h10l4 8v6H3zM3 13h6l1 2h4l1-2h6'/></svg>`,
  arrow: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 12h16m-7-7 7 7-7 7'/></svg>`,
  bell: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M5 10a7 7 0 0 1 14 0v3l2 4H3l2-4zM10 20q2 2 4 0'/></svg>`,
  tasks: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><rect x='4' y='4.5' width='16' height='17' rx='3'/><rect x='8' y='2' width='8' height='5' rx='2' fill='${c.surface}'/><path d='m8 14 3 3 5-6'/></svg>`,
  user: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='8' r='4'/><path d='M4 21a8 7 0 0 1 16 0'/></svg>`,
  eye: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M2 12Q12 -3 22 12Q12 27 2 12Z'/><circle cx='12' cy='12' r='3'/></svg>`,
  hidden: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M3 3l18 18M9 5Q16 3 22 12l-3 4M6 7l-4 5q6 9 14 6M10 10a3 3 0 0 0 4 4'/></svg>`,
  lock: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><rect x='4.5' y='10' width='15' height='11' rx='2.5'/><path d='M8 10V7a4 4 0 0 1 8 0v3m-4 5v2'/></svg>`,
  mail: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><rect x='2' y='4' width='20' height='16' rx='3'/><path d='m3 6 9 7 9-7'/></svg>`,
  clip: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='m20.5 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8'/></svg>`,
  chat: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M4 5.5h16v10.5H10l-4.5 3.5V16H4z'/></svg>`,
  mic: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round'><rect x='9' y='3' width='6' height='11' rx='3'/><path d='M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21'/></svg>`,
  send: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M20.5 3.5 10 14M20.5 3.5 14 20.5 10 14 3.5 10z'/></svg>`,
  x: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round'><path d='M6 6l12 12M18 6 6 18'/></svg>`,
  forward: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M14 8V4l7 7-7 7v-4c-6 0-9 2-11 6 0-7 3-12 11-12z'/></svg>`,
  users: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><circle cx='9' cy='9' r='3.2'/><path d='M3 19.5c.6-3 2.9-4.7 6-4.7s5.4 1.7 6 4.7M16 6.2a3 3 0 0 1 0 5.6M17.5 15.2c1.8.6 3 2 3.5 4.3'/></svg>`,
  'user-plus': `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round'><circle cx='9' cy='8' r='3.5'/><path d='M3 20a6 6 0 0 1 12 0M19 8v6M16 11h6'/></svg>`,
  pin: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M9 4h6l-1 6 3 3H7l3-3zM12 13v7'/></svg>`,
  download: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M12 4v11M7 10l5 5 5-5'/><path d='M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3'/></svg>`,
  play: `<svg viewBox='0 0 24 24' fill='currentColor'><path d='M8 5.5v13a.5.5 0 0 0 .77.42l10-6.5a.5.5 0 0 0 0-.84l-10-6.5A.5.5 0 0 0 8 5.5z'/></svg>`,
  more: `<svg viewBox='0 0 24 24' fill='currentColor'><circle cx='5' cy='12' r='1.9'/><circle cx='12' cy='12' r='1.9'/><circle cx='19' cy='12' r='1.9'/></svg>`,
  pencil: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M4 20h4L19 9l-4-4L4 16z'/><path d='M13 7l4 4'/></svg>`,
  clock: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round'><circle cx='12' cy='12' r='8.5'/><path d='M12 7.5V12l3 2'/></svg>`,
  chevron: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='m9 6 6 6-6 6'/></svg>`,
  upload: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M12 15V4M7 9l5-5 5 5'/><path d='M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3'/></svg>`,
  link: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'><path d='M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1'/><path d='M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'/></svg>`,
  file: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z'/><path d='M14 3.5v5h5'/><path d='M8.5 13h7M8.5 16.5h5'/></svg>`,
  folder: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M3 7V5h7l2 3h9v11H3z'/></svg>`,
  search: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round'><circle cx='10.5' cy='10.5' r='6'/><path d='M15 15l5 5'/></svg>`,
  pause: `<svg viewBox='0 0 24 24' fill='currentColor'><rect x='6.5' y='5' width='3.6' height='14' rx='1'/><rect x='13.9' y='5' width='3.6' height='14' rx='1'/></svg>`,
  check: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'><path d='M5 12.5l4.5 4.5L19 7.5'/></svg>`,
  image: `<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'><rect x='3.5' y='4.5' width='17' height='15' rx='2'/><circle cx='9' cy='10' r='1.8'/><path d='M20.5 16l-5-5L6 19.5'/></svg>`,
} as const;
export type IconName = keyof typeof ICONS;

// SvgXml reads the drawing again for every icon on screen; each is read once here.
const parsed = new Map<IconName, JsxAST | null>();
function drawing(name: IconName) {
  let ast = parsed.get(name);
  if (ast === undefined) {
    ast = parse(ICONS[name]);
    parsed.set(name, ast);
  }
  return ast;
}

export function Icon({ name, size = 20, color = c.ink }: { name: IconName; size?: number; color?: string }) {
  return <SvgAst ast={drawing(name)} override={{ width: size, height: size, color }} />;
}
