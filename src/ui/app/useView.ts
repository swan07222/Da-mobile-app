import { useMemo, useState } from 'react';
import type { Account } from '../../services/api';
import { lang } from '../../services/i18n';
import type { Places } from '../../services/places';
import {
  type Asked,
  alsoShown,
  keepView,
  keptView,
  onlyView,
  placesIn,
  type RoleMenu,
  shownIn,
  type View,
  viewFor,
} from '../../services/views';

/** The role view shown (services/views.ts): what it lists, the other choices, and what waits in each */
export function useView(account: Account, places: Places | null, menus: RoleMenu[]) {
  const [chosen, setChosen] = useState(() => ({ id: account.id, view: keptView(account.id) }));
  const kept = chosen.id === account.id ? chosen.view : keptView(account.id);
  const views = useMemo(
    () =>
      places
        ? menus.map(m => ({
            view: m.view,
            name: lang === 'zh' ? m.zh : m.en,
            waiting: m.waiting,
            places: placesIn(m, places, account.orgId),
          }))
        : [],
    [menus, places, account.orgId],
  );
  const shown = views.find(v => v.view === kept) ?? views[0];
  const choose = (next: View) => {
    keepView(account.id, next);
    setChosen({ id: account.id, view: next });
  };
  const only = onlyView(account);
  const whole = useMemo(() => places && shownIn(only, places), [only, places]);
  return {
    view: shown?.view ?? only,
    choose,
    places: shown?.places ?? whole,
    /** The roles to choose from; none with fewer than two */
    choices: views.map(v => ({
      view: v.view,
      name: v.name,
      on: v === shown,
      // (what the role shown lists too is on the screen already)
      waiting: v === shown || !shown ? 0 : Math.max(0, v.waiting - alsoShown(v.places, shown.places)),
    })),
    /** The view that has what a notification asks for, when the one shown does not */
    other: (asked: Asked) => viewFor(views, shown?.view ?? '', asked),
  };
}
export type ViewState = ReturnType<typeof useView>;
