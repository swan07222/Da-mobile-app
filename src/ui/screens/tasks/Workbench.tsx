// One group's workbench: the five tabs, my shots and their clocks (WorkHeader.tsx), quick views and a search, the shots grouped
// by day, the Approved tab paged with a search over every page, and the site's words when a tab is empty. A tap opens the
// shot (Task.tsx).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { errorText } from '../../../services/api';
import { fmtDur } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { groupRows, type Preset } from '../../../services/tasks/list';
import { loadWork, type RowData, type WorkPage } from '../../../services/tasks/workbench';
import { Button, Chips, Empty, Input } from '../../components';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';
import { useNow } from '../../hooks/useNow';
import { c, fs, type } from '../../theme';
import { TabEmpty } from './TabEmpty';
import { TaskRow } from './TaskRow';
import { WorkHeader } from './WorkHeader';

const REFRESH_ON = ['work', 'open'] as const;

export function Workbench({
  org,
  start,
  open,
}: {
  org: string;
  start?: WorkTab;
  open: (r: RowData, tab: WorkTab) => void;
}) {
  const [tab, changeTab] = useState<WorkTab>(start || 'todo');
  const [data, setData] = useState<WorkPage | null>(null);
  const [rows, setRows] = useState<RowData[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [preset, setPreset] = useState<Preset>('all');
  const [asked, setAsked] = useState('');
  const revision = useRef(0);
  const shown = useRef(tab);
  const now = useNow();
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
    if (start) setTab(start);
  }, [start, setTab]);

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

  // Rows keep one handler, so a new render of the list does not redraw them all.
  const latest = useRef(open);
  latest.current = open;
  const openRow = useCallback((r: RowData) => latest.current(r, shown.current), []);
  const reset = () => {
    setQuery('');
    setPreset('all');
  };

  if (!data) return error ? <Empty title={error} action={t.retry} onAction={() => load(tab)} /> : <Empty busy />;

  const filtered = Boolean(text) || preset === 'mine' || preset === 'none';
  const visible = sections.reduce((n, g) => n + g.n, 0);
  const header = (
    <View>
      <WorkHeader data={data} rows={rows} tab={tab} error={error} now={now} setTab={setTab} />
      {(rows.length > 0 || !!data.q) && (
        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          <Input
            icon="search"
            placeholder={t.searchTasks}
            accessibilityLabel={
              serverSearch ? w('page.org-work.searchAllApproved') : w('page.org-work.searchNameTaskCodeOr')
            }
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (serverSearch || tab === 'approved') {
                const q = query.trim();
                if (q === asked) load(tab, q);
                else setAsked(q);
              }
            }}
          />
          <Chips<Preset>
            style={{ paddingHorizontal: 0, paddingVertical: 2 }}
            value={preset}
            onChange={setPreset}
            items={[
              { key: 'all', label: w('common.all') },
              ...(data.member ? [{ key: 'mine' as const, label: w('page.org-work.onlyMine') }] : []),
              ...(data.manyMembers && tab === 'todo'
                ? [{ key: 'none' as const, label: w('page.org-work.notTakenYet') }]
                : []),
              ...(tab === 'todo' || tab === 'fix'
                ? [{ key: 'due' as const, label: w('page.org-work.dueSoonest') }]
                : []),
            ]}
          />
          {filtered && rows.length > 0 && (
            <Text style={st.shown}>
              {w('page.org-work.showingOf', { n: visible, total: rows.length })}
              {visible < rows.length && (
                <Text style={st.link} onPress={reset}>
                  {' '}
                  {w('page.org-work.showAllShots')}
                </Text>
              )}
            </Text>
          )}
        </View>
      )}
    </View>
  );

  return (
    <SectionList
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      sections={sections}
      keyExtractor={r => r.id}
      stickySectionHeadersEnabled={false}
      onEndReached={more}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={busy && !!data} onRefresh={refresh} colors={[c.ink]} />}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: 24 }}
      renderSectionHeader={({ section }) =>
        section.title ? (
          <View style={st.group}>
            <Text style={st.groupTitle}>{section.title}</Text>
            <Text style={st.groupMeta}>
              {section.n === 1 ? w('page.org-work.n1Task') : w('page.org-work.tasks', { n: section.n })}
              {section.dur > 0 ? ` · ${fmtDur(section.dur)}` : ''}
            </Text>
          </View>
        ) : (
          <View style={{ height: 12 }} />
        )
      }
      ListEmptyComponent={
        rows.length || data.q ? (
          <Empty
            title={w('page.org-work.noTasksMatch')}
            text={w('page.org-work.clearTheSearchOrChoose')}
            action={w('common.clear')}
            onAction={() => {
              reset();
              setAsked('');
            }}
          />
        ) : (
          <TabEmpty tab={tab} data={data} go={setTab} />
        )
      }
      ListFooterComponent={
        data.paged.page < data.paged.pages ? (
          <Button
            kind="ghost"
            small
            busy={busy}
            title={w('ui.Bell.loadMore')}
            onPress={more}
            style={{ alignSelf: 'center', marginTop: 12 }}
          />
        ) : undefined
      }
      renderItem={({ item }) => <TaskRow r={item} now={now} open={openRow} />}
    />
  );
}

const st = StyleSheet.create({
  shown: { fontSize: fs.xs, color: c.muted, ...type(400) },
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
  group: {
    flexWrap: 'wrap',
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 6,
  },
  groupTitle: { fontSize: fs.sm, color: c.text, ...type(700) },
  groupMeta: { fontSize: fs.xs, color: c.muted, ...type(400) },
});
