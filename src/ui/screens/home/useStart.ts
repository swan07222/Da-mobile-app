import { useCallback, useRef, useState } from 'react';
import { type Checklist, loadChecklist, loadMyTeams, teamWaiting } from '../../../services/features';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';

const REFRESH_ON = ['notice', 'open', 'resync'] as const;

/** What the tabs show of teams and the newcomer's steps; a site without them shows nothing */
export function useStart(on: boolean) {
  const [waiting, setWaiting] = useState(0);
  const [list, setList] = useState<Checklist | null>(null);
  const revision = useRef(0);
  const load = useCallback(() => {
    if (!on) return;
    const ticket = ++revision.current;
    loadMyTeams().then(
      m => ticket === revision.current && setWaiting(teamWaiting(m)),
      () => {},
    );
    loadChecklist().then(
      l => ticket === revision.current && setList(l),
      () => {},
    );
  }, [on]);
  useFocusRefresh(load, revision, REFRESH_ON);
  return { waiting, list };
}
