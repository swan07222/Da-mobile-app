import type { File } from 'expo-file-system';
import { useCallback, useRef, useState } from 'react';
import { errorText } from '../../../services/api';
import { localFile, pruneKept } from '../../../services/files';
import { t } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { findRow, type RowData } from '../../../services/tasks/workbench';
import type { useAlive } from '../../hooks/useAlive';

/** The shot as the workbench shows it now, the tab that lists it, and its ZIP when that is on the phone */
export function useShot(org: string, id: string, firstTab: WorkTab, alive: ReturnType<typeof useAlive>) {
  const [row, setRow] = useState<RowData | null>(null);
  const [tab, setTab] = useState(firstTab);
  const [error, setError] = useState('');
  const [gone, setGone] = useState(false);
  const [local, setLocal] = useState<File | null>(null);

  const taskFile = useCallback(
    (item: RowData) =>
      localFile(
        ['tasks', org, id, item.state, String(item.sub?.version || ''), item.sub?.sha || ''],
        item.zip || `${item.pkg}.zip`,
        true,
      ),
    [org, id],
  );
  // ZIPs of earlier versions or states of this shot are never offered again: free their space.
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
  const load = useCallback(async () => {
    const ticket = ++revision.current;
    try {
      const found = await findRow(org, id, lastTab.current);
      if (!alive.current || ticket !== revision.current) return;
      if (!found) {
        setGone(true);
        tidy(null);
        return;
      }
      setGone(false);
      setRow(found.row);
      lastTab.current = found.tab;
      setTab(found.tab);
      setError('');
      const f = taskFile(found.row);
      setLocal(f.exists ? f : null);
      tidy(f);
    } catch (e) {
      if (alive.current && ticket === revision.current) setError(errorText(e, t.network, t.error));
    }
  }, [org, id, taskFile, tidy, alive]);

  return { row, tab, error, gone, setGone, local, setLocal, taskFile, load, revision };
}
