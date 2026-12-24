import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { errorText } from '../../../services/api';
import { t } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { groupRows, type Preset } from '../../../services/tasks/list';
import { loadWork, type RowData, type WorkPage } from '../../../services/tasks/workbench';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';

const REFRESH_ON = ['work', 'open'] as const;

/** One group's workbench as data: the open tab, its rows page by page, and what the search and the quick views leave of them */
export function useWorkbench(org: string, request?: { work?: WorkTab }) {
  const [tab, changeTab] = useState<WorkTab>(request?.work || 'todo');
  const [data, setData] = useState<WorkPage | null>(null);
  const [rows, setRows] = useState<RowData[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [preset, setPreset] = useState<Preset>('all');
  const [asked, setAsked] = useState('');
  const revision = useRef(0);
  const shown = useRef(tab);
  const setTab = useCallback((next: WorkTab) => {
    if (next === shown.current) return;
    shown.current = next;
    changeTab(next);
    setRows([]);
    setData(null);
    setQuery('');
    setAsked('');
    setPreset('all');
  }, []);
  useEffect(() => {
    if (request?.work) setTab(request.work);
  }, [request, setTab]);

  const load = useCallback(
    async (which: WorkTab, q = '') => {
      const ticket = ++revision.current;
      setBusy(true);
      setError('');
      try {
        const d = await loadWork(org, which, q ? `?q=${encodeURIComponent(q)}` : '');
        if (ticket !== revision.current || shown.current !== which) return;
        setData(d);
        setRows(d.rows);
      } catch (e) {
        if (ticket === revision.current && shown.current === which) setError(errorText(e, t.network, t.error));
      } finally {
        if (ticket === revision.current) setBusy(false);
      }
    },
    [org],
  );

  // A single load on tab/search changes and after returning from a task.
  const refresh = useCallback(() => load(tab, asked), [load, tab, asked]);
  useFocusRefresh(refresh, revision, REFRESH_ON, 800);

  async function more() {
    if (!data || busy || data.paged.page >= data.paged.pages) return;
    const ticket = ++revision.current;
    setBusy(true);
    try {
      const d = await loadWork(
        org,
        tab,
        `?page=${data.paged.page + 1}${asked ? `&q=${encodeURIComponent(asked)}` : ''}`,
      );
      if (ticket !== revision.current || shown.current !== tab) return;
      setData(d);
      setRows(old => {
        const ids = new Set(old.map(r => r.id));
        return [...old, ...d.rows.filter(r => !ids.has(r.id))];
      });
    } catch {
      /* tried again on the next scroll */
    }
    if (ticket === revision.current) setBusy(false);
  }

  // Approved is paged: the search goes to the server over every page
  const serverSearch = tab === 'approved' && Boolean(data && (data.paged.pages > 1 || data.q));
  const text = serverSearch ? '' : query.trim().toLowerCase();

  const sections = useMemo(() => groupRows(rows, text, preset), [rows, text, preset]);
  const filtered = Boolean(text) || preset === 'mine' || preset === 'none';

  /** The search box was submitted: only the Approved tab asks the server */
  const search = () => {
    if (tab !== 'approved') return;
    const q = query.trim();
    if (q === asked) load(tab, q);
    else setAsked(q);
  };
  const reset = () => {
    setQuery('');
    setPreset('all');
  };
  const clear = () => {
    reset();
    setAsked('');
  };

  return {
    tab,
    setTab,
    shown,
    data,
    rows,
    sections,
    busy,
    error,
    load,
    refresh,
    more,
    query,
    setQuery,
    preset,
    setPreset,
    serverSearch,
    filtered,
    search,
    reset,
    clear,
  };
}
