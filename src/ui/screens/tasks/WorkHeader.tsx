import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayOf, fmtDur } from '../../../services/format';
import { w } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { fmtTimeBj, isOverdue, leftText, tabName } from '../../../services/tasks/words';
import { type RowData, TAB_ORDER, type WorkPage } from '../../../services/tasks/workbench';
import { Flash, Tabs } from '../../components';
import { c, fs, r as radius, title as titleType, type } from '../../theme';
import { SOON_MS } from './rowParts';

/** The group's title with its totals, the tabs with their counts, my open shots and their clocks, and what needs attention */
export function WorkHeader({
  data,
  rows,
  tab,
  error,
  now,
  setTab,
}: {
  data: WorkPage;
  rows: RowData[];
  tab: WorkTab;
  error: string;
  now: number;
  setTab: (tab: WorkTab) => void;
}) {
  const tabs = data.tabs.filter(x => TAB_ORDER.includes(x.key));
  const fix = tabs.find(x => x.key === 'fix');
  const mine = data.mine;

  const overdue = rows.filter(r => isOverdue(r, now)).length;
  const late = data.summary.nextDue && Date.parse(data.summary.nextDue) < now;

  const showMine = tab === 'todo' && data.member && mine && (mine.open > 0 || mine.fixes > 0);
  const hasClocks =
    mine && ((mine.halfPayAt !== null && mine.halfPayAt > now) || mine.releaseAt !== null || mine.fixes > 0);
  const myCount =
    showMine && mine ? (
      <Text style={[hasClocks ? st.mineN : st.sum, mine.max > 0 && mine.open >= mine.max && { color: c.red }]}>
        {mine.max > 0
          ? w('page.org-work.myShotsOpenOf', { n: mine.open, max: mine.max })
          : w('page.org-work.myShotsOpen', { n: mine.open })}
      </Text>
    ) : null;

  return (
    <>
      <View style={st.titlebar}>
        <Text style={[st.h1, titleType]}>{w('workbench.parts.workbench', { org: data.org.name })}</Text>
        {data.summary.total > 0 && (
          <View style={st.meter} accessible={false}>
            <View
              style={{
                backgroundColor: c.ink,
                width: `${Math.min(100, (100 * data.summary.approved) / data.summary.total)}%`,
              }}
            />
            <View
              style={{
                backgroundColor: c.act,
                width: `${Math.min(100, (100 * data.summary.review) / data.summary.total)}%`,
              }}
            />
          </View>
        )}
        <View style={st.summary}>
          <Text style={st.sum}>
            <Text style={st.sumB}>{data.summary.approved}</Text> / {data.summary.total} {w('common.approved')}
          </Text>
          {data.summary.review > 0 && (
            <Text style={st.sum}>
              <Text style={st.sumB}>{data.summary.review}</Text> {w('workbench.parts.inReview')}
            </Text>
          )}
          {!hasClocks && myCount}
          {data.summary.totalSec > 0 && (
            <Text style={st.sum}>
              {fmtDur(data.summary.totalSec)} {w('workbench.parts.inTotal')}
            </Text>
          )}
          {!!data.summary.nextDue &&
            (late ? (
              <Text style={[st.sum, { color: c.red, ...type(600) }]}>
                {w('workbench.parts.overdueSince', { date: dayOf(data.summary.nextDue) })}
              </Text>
            ) : (
              <Text style={st.sum}>{w('workbench.parts.nextDue', { date: dayOf(data.summary.nextDue) })}</Text>
            ))}
        </View>
      </View>
      <Tabs
        items={tabs.map(x => ({ key: x.key, label: tabName(x.key), n: x.n, alert: x.key === 'fix' && x.n > 0 }))}
        value={tab}
        onChange={setTab}
      />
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
        {!!error && <Flash kind="bad" text={error} />}
        {!!data.errorMsg && <Flash kind="bad" text={data.errorMsg.split(' | ').join('\n')} />}
        {showMine && mine && hasClocks && (
          <View style={st.mine}>
            {myCount}
            {mine.halfPayAt !== null && mine.halfPayAt > now && (
              <MineLine
                late={mine.halfPayAt - now < SOON_MS}
                text={w('page.org-work.myShotsFullPayAt', {
                  time: fmtTimeBj(mine.halfPayAt),
                  left: leftText(mine.halfPayAt - now),
                })}
              />
            )}
            {mine.releaseAt !== null && (
              <MineLine
                late={mine.releaseAt - now < SOON_MS}
                text={w('page.org-work.myShotsReleaseAt', {
                  time: fmtTimeBj(mine.releaseAt),
                  left: mine.releaseAt > now ? leftText(mine.releaseAt - now) : w('page.org-work.myShotsNow'),
                })}
              />
            )}
            {mine.fixes > 0 && (
              <Pressable onPress={() => setTab('fix')}>
                <MineLine
                  link
                  late={mine.fixAt !== null && mine.fixAt - now < SOON_MS}
                  text={
                    mine.fixAt === null
                      ? w('page.org-work.myShotsFixesNoClock', { n: mine.fixes })
                      : mine.fixAt > now
                        ? w('page.org-work.myShotsFixes', {
                            n: mine.fixes,
                            time: fmtTimeBj(mine.fixAt),
                            left: leftText(mine.fixAt - now),
                          })
                        : w('page.org-work.myShotsFixesPast', { n: mine.fixes, time: fmtTimeBj(mine.fixAt) })
                  }
                />
              </Pressable>
            )}
          </View>
        )}
        {tab === 'todo' && data.member && !!fix && fix.n > 0 && (
          <Pressable onPress={() => setTab('fix')} style={({ pressed }) => [st.fixFirst, pressed && { opacity: 0.85 }]}>
            <Text style={st.fixFirstText}>
              {w('page.org-work.fixesWaiting', { n: fix.n })}{' '}
              <Text style={type(700)}>{w('page.org-work.openNeedsFix', { n: fix.n })} →</Text>
            </Text>
          </Pressable>
        )}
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
        {overdue > 0 && tab === 'todo' && (
          <Flash
            kind="bad"
            text={w('page.org-work.ofYourShotsWereTaken', { overdueCount: overdue }).replace(
              /（[^）]*）|\([^)]*\)$/,
              '',
            )}
          />
        )}
      </View>
    </>
  );
}

function MineLine({ text, late, link }: { text: string; late?: boolean; link?: boolean }) {
  return (
    <Text style={[st.mineLine, late && { color: c.red, ...type(600) }, link && { textDecorationLine: 'underline' }]}>
      {text}
    </Text>
  );
}

const st = StyleSheet.create({
  titlebar: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, backgroundColor: c.surface },
  meter: {
    height: 5,
    backgroundColor: c.hover,
    flexDirection: 'row',
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 12,
    marginBottom: 3,
  },
  h1: { fontSize: 23, lineHeight: 28, color: c.text },
  summary: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 2, marginTop: 6 },
  sum: { fontSize: fs.sm, color: c.muted, ...type(400) },
  sumB: { color: c.text, ...type(700, true) },
  mine: {
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
    borderRadius: radius,
    padding: 12,
    marginBottom: 12,
    gap: 4,
  },
  mineN: { fontSize: fs.base, color: c.text, ...type(700) },
  mineLine: { fontSize: fs.sm, color: c.text2, ...type(400) },
  fixFirst: {
    backgroundColor: c.badSoft,
    borderWidth: 1,
    borderColor: c.badLine,
    borderRadius: radius,
    padding: 12,
    marginBottom: 12,
  },
  fixFirstText: { fontSize: fs.sm, color: c.bad, ...type(400) },
});
