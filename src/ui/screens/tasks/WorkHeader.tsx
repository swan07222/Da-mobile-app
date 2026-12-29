import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { dayOf, fmtDur } from '../../../services/format';
import { w } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { isOverdue } from '../../../services/tasks/words';
import type { RowData, WorkPage } from '../../../services/tasks/workbench';
import { Flash, Stale } from '../../components';
import { c, fs, type } from '../../theme';
import { MyClocks } from './MyClocks';

/**
 * What stands over the shots: the group with its totals, what was said, and what runs against me (MyClocks.tsx). Memoized, so
 * typing in the search box does not redraw it.
 */
export const WorkHeader = memo(function WorkHeader({
  data,
  rows,
  tab,
  error,
  now,
  setTab,
  showMine,
}: {
  data: WorkPage;
  rows: RowData[];
  tab: WorkTab;
  error: string;
  now: number;
  setTab: (tab: WorkTab) => void;
  showMine: () => void;
}) {
  const { mine, summary: sum } = data;
  const late = !!sum.nextDue && Date.parse(sum.nextDue) < now;
  const part = (n: number) => `${Math.min(100, (100 * n) / sum.total)}%` as const;
  const clocks = tab === 'todo' && data.member ? mine : null;
  const full = !!mine && mine.max > 0 && mine.open >= mine.max;
  return (
    <>
      <View style={st.titlebar}>
        <View style={st.summary}>
          <Text style={st.name}>{data.org.name}</Text>
          <Text style={st.sum}>
            <Text style={st.sumB}>{sum.approved}</Text> / {sum.total} {w('common.approved')}
          </Text>
          {sum.review > 0 && (
            <Text style={st.sum}>
              <Text style={st.sumB}>{sum.review}</Text> {w('workbench.parts.inReview')}
            </Text>
          )}
          {!!clocks && clocks.open > 0 && (
            <Text style={[st.sum, st.mine, full && { color: c.red }]}>
              {clocks.max > 0
                ? w('page.org-work.myShotsOpenOf', { n: clocks.open, max: clocks.max })
                : w('page.org-work.myShotsOpen', { n: clocks.open })}
            </Text>
          )}
          {sum.totalSec > 0 && (
            <Text style={st.sum}>
              {fmtDur(sum.totalSec)} {w('workbench.parts.inTotal')}
            </Text>
          )}
          {!!sum.nextDue && (
            <Text style={[st.sum, late && { color: c.red, ...type(600) }]}>
              {w(late ? 'workbench.parts.overdueSince' : 'workbench.parts.nextDue', { date: dayOf(sum.nextDue) })}
            </Text>
          )}
        </View>
        {sum.total > 0 && (
          <View style={st.meter} accessible={false}>
            <View style={{ backgroundColor: c.ink, width: part(sum.approved) }} />
            <View style={{ backgroundColor: c.review, width: part(sum.review) }} />
          </View>
        )}
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <Flash
          text={
            data.uploaded
              ? w(data.uploaded.team ? 'page.org-work.uploadedTeam' : 'page.org-work.uploadedSite', {
                  code: data.uploaded.code,
                })
              : data.message
          }
        />
        {rows.length ? <Stale error={error} /> : <Flash kind="bad" text={error} />}
        {!!data.errorMsg && <Flash kind="bad" text={data.errorMsg.split(' | ').join('\n')} />}
        {data.qUnread > 0 && (
          <Flash
            kind="warn"
            text={
              data.qUnread === 1
                ? w('page.org-work.theDispatcherRepliedToYour')
                : w('page.org-work.theDispatcherRepliedToOf', { n: data.qUnread })
            }
          />
        )}
        {clocks && (
          <MyClocks
            mine={clocks}
            overdue={rows.filter(r => isOverdue(r, now)).length}
            now={now}
            openFixes={() => setTab('fix')}
            showMine={showMine}
          />
        )}
      </View>
    </>
  );
});

const st = StyleSheet.create({
  titlebar: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, backgroundColor: c.surface },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, rowGap: 2 },
  name: { fontSize: fs.md, color: c.text, ...type(700) },
  sum: { fontSize: fs.sm, lineHeight: 20, color: c.muted, ...type(400) },
  sumB: { color: c.text, ...type(700, true) },
  mine: { color: c.text, ...type(600) },
  meter: {
    height: 5,
    marginTop: 8,
    flexDirection: 'row',
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: c.hover,
  },
});
