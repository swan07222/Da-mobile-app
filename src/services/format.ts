// Times, sizes, lengths and pay the way the website writes them (website frontend/app/src/core/format.ts and
// areas/chat/parts.tsx): always in Beijing time (UTC+8, no daylight saving), whatever the phone's own time zone.
import { lang, w } from './i18n';

type Time = string | number | null | undefined;
const BJ = 8 * 3600e3;

function parts(value: Time) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  const [day, time] = new Date(date.getTime() + BJ).toISOString().split('T');
  const [year, month, dd] = day.split('-');
  return { year, day: `${month}/${dd}`, time: time.slice(0, 5) };
}
/** The Beijing calendar day of a moment: "2026-12-17" */
export function dayKey(v: Time) {
  if (v == null) return '';
  const date = new Date((typeof v === 'number' ? v : Date.parse(v)) + BJ);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/** 11/16 04:18 this year, otherwise the date */
export function fmtTime(v: Time) {
  const p = parts(v);
  if (!p) return '-';
  return p.year === parts(Date.now())?.year ? `${p.day} ${p.time}` : `${p.year}/${p.day}`;
}
/** The same with the time of day in another year too */
export function fmtMinute(v: Time) {
  const p = parts(v);
  if (!p) return '-';
  return p.year === parts(Date.now())?.year ? `${p.day} ${p.time}` : `${p.year}/${p.day} ${p.time}`;
}
/** 11/16 04:18 Beijing time: for what a person has to answer or finish by */
export const fmtMinuteBj = (v: Time) => `${fmtMinute(v)} ${w('workbench.Row.beijingTime')}`;
/** A calendar day the site wrote as "2027-01-04", written as dayOf writes a moment */
export function fmtDate(day: string) {
  const [, year, month, dd] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) ?? [];
  if (!year) return day;
  return year === parts(Date.now())?.year ? `${month}/${dd}` : `${year}/${month}/${dd}`;
}
/** The date of fmtTime: "11/16" */
export const dayOf = (v: Time) => fmtTime(v).split(' ')[0];

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];
/** 512 B, 1.5 KB, 2.25 GB */
export function fmtBytes(bytes: unknown) {
  let n = Number(bytes) || 0;
  let i = 0;
  while (n >= 1024 && i < UNITS.length - 1) {
    n /= 1024;
    i += 1;
  }
  if (!i) return `${n} B`;
  return `${n.toFixed(i >= 3 ? 2 : 1)} ${UNITS[i]}`;
}
/** Lengths are seconds with two decimals: 12.34 s */
export function fmtDur(seconds: unknown) {
  const raw = Number(seconds) || 0;
  return raw <= 0 ? '-' : `${(Math.round(raw * 100) / 100).toFixed(2)} s`;
}
/** seconds → [h:]mm:ss */
export function fmtClock(sec: unknown) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
/** Pay from RMB fen: ¥12.30 */
export const fmtCnyMinor = (minor: unknown) => `¥${((Number(minor) || 0) / 100).toFixed(2)}`;

// ---- chat times (website areas/chat/parts.tsx): the clock today, else the day
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_ZH = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
/** 14:05 in Beijing */
export const clock = (v: Time) => parts(v)?.time || '';
/** Today / Yesterday / "Wed, Dec 17" (en-US) / "12月17日周三" (zh-CN) */
export function dayLabel(v: Time) {
  const d = new Date(v as string | number);
  if (Number.isNaN(d.getTime())) return '';
  const key = dayKey(d.getTime());
  if (key === dayKey(Date.now())) return w('chat.parts.today');
  if (key === dayKey(Date.now() - 86400000)) return w('chat.parts.yesterday');
  const bj = new Date(d.getTime() + BJ);
  const m = bj.getUTCMonth();
  const day = bj.getUTCDate();
  const wd = bj.getUTCDay();
  return lang === 'en' ? `${DAYS_EN[wd]}, ${MONTHS[m]} ${day}` : `${m + 1}月${day}日${DAYS_ZH[wd]}`;
}
/** Said beside chat days on a phone that is not on Beijing time, whose own clock would say another hour */
export const zoneNote = () => (new Date().getTimezoneOffset() === -480 ? '' : w('workbench.Row.beijingTime'));
/** The chat list's time: the clock today, else the day */
export function shortTime(v: Time) {
  if (!parts(v)) return '';
  return dayKey(new Date(v as string | number).getTime()) === dayKey(Date.now()) ? clock(v) : dayLabel(v);
}

// An account without an email address is kept as <name>@login.local by the site: people see the name alone
export const shownAccount = (email: string) => email.replace(/@login\.local$/i, '');
