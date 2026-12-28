import type { File } from 'expo-file-system';
import { useCallback, useRef, useState } from 'react';
import { errorText, serverFailed, unreachable } from '../../../services/api';
import { pruneKept } from '../../../services/files';
import { t } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { forgetOutdated, zipOf } from '../../../services/tasks/jobs';
import { findRow, keptRow, type RowData } from '../../../services/tasks/workbench';
import type { useAlive } from '../../hooks/useAlive';

/** How long the site may take before the shot is shown as the phone last saw it in the list */
const PATIENCE_MS = 700;

/**
 * The shot as the workbench shows it now, the tab that lists it, and its ZIP when that is on the phone. On a slow line, and
 * without a connection (kept): as the phone last saw it in the list.
 */
export function useShot(org: string, id: string, firstTab: WorkTab, alive: ReturnType<typeof useAlive>) {
  const [row, setRow] = useState<RowData | null>(null);
  const [tab, setTab] = useState(firstTab);
  const [error, setError] = useState('');
  const [gone, setGone] = useState(false);
  const [kept, setKept] = useState(false);
  const [local, setLocal] = useState<File | null>(null);

  // ZIPs of earlier versions or states of this shot are never offered again, and none of a shot that is approved: free their space
  const tidy = useCallback(
    (current: File | null) => {
      try {
        pruneKept(['tasks', org, id], current);
      } catch {
        /* best effort */
      }
    },
    [org, id],
  );
  const revision = useRef(0);
  const lastTab = useRef(firstTab);
  const known = useRef(false);
  const fromPhone = useRef(false);
  const load = useCallback(async () => {
    const ticket = ++revision.current;
    const current = () => alive.current && ticket === revision.current;
    const show = (item: RowData, at: WorkTab) => {
      known.current = true;
      setGone(false);
      setRow(item);
      lastTab.current = at;
      setTab(at);
      const f = zipOf(org, item);
      setLocal(f.exists ? f : null);
      return f;
    };
    let answered = false;
    const recall = async () => {
      const last = known.current ? null : await keptRow(org, id, lastTab.current);
      if (!last || answered || !current()) return;
      show(last.row, last.tab);
      fromPhone.current = true;
    };
    const slow = setTimeout(recall, PATIENCE_MS);
    try {
      const found = await findRow(org, id, lastTab.current);
      answered = true;
      if (!current()) return;
      fromPhone.current = false;
      if (!found) {
        setGone(true);
        tidy(null);
        return;
      }
      const f = show(found.row, found.tab);
      setKept(false);
      setError('');
      try {
        forgetOutdated(org, found.row);
      } catch {
        /* storage trouble: said when something is kept again */
      }
      tidy(found.tab === 'approved' || found.tab === 'final' ? null : f);
    } catch (e) {
      await recall();
      if (!current()) return;
      // (the site's own failure is not a missing connection)
      setKept(fromPhone.current && unreachable(e) && !serverFailed(e));
      setError(errorText(e, t.network, serverFailed(e) ? t.serverError : t.error));
    } finally {
      clearTimeout(slow);
    }
  }, [org, id, tidy, alive]);

  return { row, tab, error, gone, setGone, kept, local, load, revision };
}
