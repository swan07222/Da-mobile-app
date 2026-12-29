import { useState } from 'react';
import type { Account } from '../../services/api';
import type { Places } from '../../services/places';
import { type Asked, keepView, keptView, placesIn, type View, viewFor, viewsOf, waitingIn } from '../../services/views';

/** The role view shown (services/views.ts): what it lists, the other choices, and what waits in each */
export function useView(account: Account, places: Places | null) {
  const [chosen, setChosen] = useState(() => ({ id: account.id, view: keptView(account.id) }));
  const kept = chosen.id === account.id ? chosen.view : keptView(account.id);
  const views = viewsOf(account, places);
  const view: View | '' = views.length < 2 ? '' : (views.find(v => v === kept) ?? views[0]);
  const choose = (next: View) => {
    keepView(account.id, next);
    setChosen({ id: account.id, view: next });
  };
  return {
    view,
    choose,
    places: places && placesIn(places, account, view, views),
    /** The choices of the switcher; none with fewer than two */
    choices: view
      ? views.map(v => ({
          view: v,
          on: v === view,
          waiting: v === view || !places ? 0 : waitingIn(v, places, account, views),
        }))
      : [],
    /** The view that has what a notification asks for, when the one shown does not */
    other: (asked: Asked) => (places ? viewFor(places, account, view, views, asked) : undefined),
  };
}
export type ViewState = ReturnType<typeof useView>;
