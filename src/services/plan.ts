// What one tells dispatch one will finish each day (website /plan): the numbers as they are typed, and what the site says to them.
import { ApiError, postForm } from './api';
import { w } from './i18n';

export type PlanDay = { day: string; value: number | null; locked: boolean };
/** By day; only what was typed since the page was read */
export type Typed = Record<string, string>;
/** The site takes no more a day (website modules/plans/plans.js) */
export const MAX_PER_DAY = 999;

export const shownValue = ({ day, value, locked }: PlanDay, typed: Typed) =>
  (locked ? undefined : typed[day]) ?? (value === null ? '' : String(value));
export const validValue = (text: string) => !text || (/^\d+$/.test(text) && Number(text) <= MAX_PER_DAY);
export const totalOf = (days: PlanDay[], typed: Typed) =>
  days.reduce((n, x) => {
    const text = shownValue(x, typed);
    return n + (validValue(text) ? Number(text) : 0);
  }, 0);
/** What differs from what the site has: only this is sent, so a day changed on the website meanwhile stays */
export function changesOf(days: PlanDay[], typed: Typed): Typed {
  const changed = days.filter(x => !x.locked && x.day in typed && typed[x.day] !== shownValue(x, {}));
  return Object.fromEntries(changed.map(x => [x.day, typed[x.day]]));
}

/** Saves them; the site's answer in words. Throws what was wrong when a day was not saved */
export async function savePlan(changes: Typed): Promise<string> {
  const bad = Object.values(changes).some(x => !validValue(x));
  if (bad) throw new ApiError(422, 'invalid', w('page.plan.outOfRange', { max: MAX_PER_DAY }));
  const { ok } = await postForm(
    '/plan',
    Object.fromEntries(Object.entries(changes).map(([day, text]) => [`d_${day}`, text])),
  );
  // Midnight passed, or the site counts otherwise: nothing may look saved that is not
  if (ok === 'locked') throw new ApiError(409, 'locked', w('page.plan.todayAndEarlierCantBe'));
  if (ok === 'invalid') throw new ApiError(422, 'invalid', w('page.plan.outOfRange', { max: MAX_PER_DAY }));
  return w('page.plan.planSaved');
}
