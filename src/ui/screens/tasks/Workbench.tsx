// One group's workbench: the five tabs, my shots and their clocks (WorkHeader.tsx), quick views and a search
// (WorkFilter.tsx), the shots grouped by day, the Approved tab paged with a search over every page, and the site's words
// when a tab is empty. The data and its loading: useWorkbench.ts. A tap opens the shot (Task.tsx).
import { useCallback, useRef } from 'react';
import { RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { fmtDur } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import type { RowData } from '../../../services/tasks/workbench';
import { Button, Empty } from '../../components';
import { useNow } from '../../hooks/useNow';
import { c, fs, type } from '../../theme';
import { TabEmpty } from './TabEmpty';
import { TaskRow } from './TaskRow';
import { useWorkbench } from './useWorkbench';
import { WorkFilter } from './WorkFilter';
import { WorkHeader } from './WorkHeader';

export function Workbench({
  org,
  request,
  open,
}: {
  org: string;
  request?: { work?: WorkTab };
  open: (r: RowData, tab: WorkTab) => void;
}) {
  const list = useWorkbench(org, request);
  const { tab, setTab, shown, data, ready, rows, sections, busy, error, more } = list;
  const now = useNow();

  // Rows keep one handler, so a new render of the list does not redraw them all.
  const latest = useRef(open);
  latest.current = open;
  const openRow = useCallback((r: RowData) => latest.current(r, shown.current), [shown]);

  if (!data) return error ? <Empty title={error} action={t.retry} onAction={list.refresh} /> : <Empty busy />;

  const header = (
    <View>
      <WorkHeader data={data} rows={rows} tab={tab} error={error} now={now} setTab={setTab} />
      {ready && (rows.length > 0 || !!data.q) && <WorkFilter list={list} data={data} />}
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
      refreshControl={<RefreshControl refreshing={list.pulled} onRefresh={list.pull} colors={[c.ink]} />}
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
        !ready ? (
          // the error itself stands in the header
          error ? (
            <Button
              kind="ghost"
              title={t.retry}
              icon="retry"
              onPress={list.refresh}
              style={{ alignSelf: 'center', marginTop: 24 }}
            />
          ) : (
            <View style={{ height: 220 }}>
              <Empty busy />
            </View>
          )
        ) : rows.length || data.q ? (
          <Empty
            title={w('page.org-work.noTasksMatch')}
            text={w('page.org-work.clearTheSearchOrChoose')}
            action={w('common.clear')}
            onAction={list.clear}
          />
        ) : (
          <TabEmpty tab={tab} data={data} go={setTab} />
        )
      }
      ListFooterComponent={
        ready && data.paged.page < data.paged.pages ? (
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
