import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { errorText, serverFailed } from '../../../services/api';
import { t } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { groupRows, type Preset } from '../../../services/tasks/list';
import { keepWork, keptWork, loadWork, type RowData, type WorkPage } from '../../../services/tasks/workbench';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';

const REFRESH_ON = ['work', 'open'] as const;
const NONE: RowData[] = [];

/**
 * One group's workbench as data: the open tab, its rows page by page, and what the search and the quick views leave of them.
 * data stays while another tab loads (ready is false until its rows are there), so the title and the tabs never go away.
 */
export function useWorkbench(org: string, request?: { work?: WorkTab }) {
  const [tab, changeTab] = useState<WorkTab>(request?.work || 'todo');
  const [loaded, setLoaded] = useState<{ tab: WorkTab; q: string; data: WorkPage; rows: RowData[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pulled, setPulled] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [preset, setPreset] = useState<Preset>('all');
  const [asked, setAsked] = useState('');
  const revision = useRef(0);
  const shown = useRef(tab);
  // How many pages of the open tab are on the screen: a refresh reads them all again, or the list would jump back to the first
  const pages = useRef(1);
  const setTab = useCallback((next: WorkTab) => {
    if (next === shown.current) return;
    shown.current = next;
    pages.current = 1;
    changeTab(next);
    setError('');
    setQuery('');
    setAsked('');
    setPreset('all');
  }, []);
  useEffect(() => {
    if (request?.work) setTab(request.work);
  }, [request, setTab]);

  // What this phone last saw of the tab, until the site answers or when it cannot be reached
  useEffect(() => {
    let on = true;
    keptWork(org, tab).then(kept => {
      if (!on || !kept) return;
      setLoaded(old => {
        if (old?.tab === tab) return old;
        const { rows, paged, q } = kept;
        return { tab, q: '', rows, data: old ? { ...old.data, tab, rows, paged, q } : kept };
      });
    });
    return () => {
      on = false;
    };
  }, [org, tab]);

  const load = useCallback(
    async (which: WorkTab, q = '') => {
      const ticket = ++revision.current;
      const current = () => ticket === revision.current && shown.current === which;
      setBusy(true);
      setError('');
      try {
        const search = q ? `q=${encodeURIComponent(q)}` : '';
        const first = await loadWork(org, which, search && `?${search}`);
        if (!current()) return;
        const rows = [...first.rows];
        const ids = new Set(rows.map(r => r.id));
        let data = first;
        for (let n = 2; n <= Math.min(pages.current, first.paged.pages); n++) {
          data = await loadWork(org, which, `?page=${n}${search && `&${search}`}`);
          if (!current()) return;
          for (const r of data.rows) if (!ids.has(r.id)) rows.push(r);
          for (const r of data.rows) ids.add(r.id);
        }
        pages.current = data.paged.page;
        setLoaded({ tab: which, q, data, rows });
        if (!q) keepWork(org, which, first);
      } catch (e) {
        if (current()) setError(errorText(e, t.network, serverFailed(e) ? t.serverError : t.error));
      } finally {
        if (ticket === revision.current) {
          setBusy(false);
          setPulled(false);
        }
      }
    },
    [org],
  );

  // A single load on tab/search changes and after returning from a task.
  const refresh = useCallback(() => load(tab, asked), [load, tab, asked]);
  useFocusRefresh(refresh, revision, REFRESH_ON, 800);
  /** Pulled down by the person, who is then at the top: the first page is enough, and only this shows the spinner */
  const pull = () => {
    pages.current = 1;
    setPulled(true);
    void refresh();
  };

  const ready = loaded?.tab === tab && loaded.q === asked;
  const data = loaded?.data ?? null;
  const rows = loaded && ready ? loaded.rows : NONE;

  async function more() {
    if (!data || !ready || busy || data.paged.page >= data.paged.pages) return;
    const ticket = ++revision.current;
    setBusy(true);
    try {
      const d = await loadWork(
        org,
        tab,
        `?page=${data.paged.page + 1}${asked ? `&q=${encodeURIComponent(asked)}` : ''}`,
      );
      if (ticket !== revision.current || shown.current !== tab) return;
      pages.current = d.paged.page;
      const ids = new Set(rows.map(r => r.id));
      setLoaded({ tab, q: asked, data: d, rows: [...rows, ...d.rows.filter(r => !ids.has(r.id))] });
    } catch {
      /* tried again on the next scroll */
    }
    if (ticket === revision.current) setBusy(false);
  }

  // Approved is paged: the search goes to the server over every page
  const serverSearch = tab === 'approved' && Boolean(data && (data.paged.pages > 1 || data.q || asked));
  const text = serverSearch ? '' : query.trim().toLowerCase();

  const sections = useMemo(() => groupRows(rows, text, preset), [rows, text, preset]);
  const filtered = Boolean(text) || preset === 'mine' || preset === 'none';

  /** The search box was submitted: only the Approved tab asks the server */
  const search = () => {
    if (tab !== 'approved') return;
    const q = query.trim();
    pages.current = 1;
    if (q === asked) load(tab, q);
    else setAsked(q);
  };
  const reset = () => {
    setQuery('');
    setPreset('all');
  };
  const clear = () => {
    reset();
    pages.current = 1;
    setAsked('');
  };

  return {
    tab,
    setTab,
    shown,
    data,
    ready,
    rows,
    sections,
    busy,
    pulled,
    error,
    refresh,
    pull,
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
