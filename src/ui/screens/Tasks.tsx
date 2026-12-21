// The workbench (website pages/org-work.tsx): the group's title with its totals, the five tabs with their counts (Needs fix in
// red when shots wait), my open shots and their clocks, fixes first, quick views and a search, the shots grouped by day, the
// Approved tab paged with a search over every page, and the site's words when a tab is empty. A tap opens the shot (Task.tsx).
// With more than one work group (the site's menu lists a workbench per group), a row of chips picks the group.
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';
import { errorText } from '../../services/api';
import { dayOf, fmtDur, fmtTime } from '../../services/format';
import { t, w } from '../../services/i18n';
import * as live from '../../services/live';
import { Icon } from '../icons';
import type { WorkTab } from '../../services/notify';
import type { WorkPlace } from '../../services/shared';
import { c, fs, r as radius, title as titleType, type } from '../theme';
import { Button, Chips, Empty, Flash, Input, Tabs } from '../components';
import {
  Deadline,
  fmtTimeBj,
  isOverdue,
  leftText,
  MetaLine,
  memberOf,
  rowAccent,
  tabName,
  TitleLine,
  useNow,
} from '../work';
import { loadWork, type RowData, TAB_ORDER, type WorkPage } from '../../services/tasks/workbench';

type Preset = 'all' | 'mine' | 'none' | 'due';

export default function Tasks({
  places,
  start,
  startOrg,
  open,
}: {
  places: WorkPlace[];
  start?: WorkTab;
  startOrg?: string;
  open: (org: string, r: RowData, tab: WorkTab) => void;
}) {
  const [org, setOrg] = useState(startOrg && places.some(p => p.org === startOrg) ? startOrg : places[0]?.org || '');
  useEffect(() => {
    if (!places.some(p => p.org === org) && places[0]) setOrg(places[0].org);
  }, [places, org]);
  const requestedOrg = places.find(p => p.org === startOrg)?.org;
  useEffect(() => {
    if (requestedOrg) setOrg(requestedOrg);
  }, [requestedOrg]);
  return (
    <View style={{ flex: 1 }}>
      {places.length > 1 && (
        <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <Chips items={places.map(p => ({ key: p.org, label: p.name, n: p.badge }))} value={org} onChange={setOrg} />
        </View>
      )}
      {!!org && <Workbench key={org} org={org} start={start} open={(r, tab) => open(org, r, tab)} />}
    </View>
  );
}

function Workbench({ org, start, open }: { org: string; start?: WorkTab; open: (r: RowData, tab: WorkTab) => void }) {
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
  useFocusEffect(
    useCallback(() => {
      load(tab, asked);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const soon = () => {
        clearTimeout(timer);
        timer = setTimeout(() => load(tab, asked), 800);
      };
      const offs = ['work', 'open'].map(e => live.on(e, soon));
      return () => {
        revision.current++;
        offs.forEach(f => {
          f();
        });
        clearTimeout(timer);
      };
    }, [load, tab, asked]),
  );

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
  const sections = useMemo(() => {
    const hay = (r: RowData) =>
      [r.file, r.code, r.client, r.production, r.project, r.folder, r.pkg, memberOf(r), r.test ? 'test 测试' : '']
        .join(' ')
        .toLowerCase();
    const terms = text.split(/\s+/).filter(Boolean);
    const list = rows.filter(r => {
      if ((preset === 'mine' && r.claim !== 'mine') || (preset === 'none' && r.claim !== 'none')) return false;
      if (!terms.length) return true;
      const value = hay(r);
      return terms.every(term => value.includes(term));
    });
    if (preset === 'due') {
      list.sort((a, b) => (a.dueMs || Infinity) - (b.dueMs || Infinity) || b.timeMs - a.timeMs);
      return list.length ? [{ key: 'due', title: '', n: list.length, dur: 0, data: list }] : [];
    }
    // grouped by day (the site's default), groups in the order of their first row
    const map = new Map<string, { key: string; title: string; n: number; dur: number; data: RowData[] }>();
    for (const r of list) {
      const k = r.day || '-';
      let g = map.get(k);
      if (!g) {
        g = { key: k, title: r.dayLabel || w('page.org-work.undated'), n: 0, dur: 0, data: [] };
        map.set(k, g);
      }
      g.data.push(r);
      g.n += 1;
      g.dur += r.durationSec || 0;
    }
    return [...map.values()];
  }, [rows, text, preset]);

  if (!data) return error ? <Empty title={error} action={t.retry} onAction={() => load(tab)} /> : <Empty busy />;
  const tabs = data.tabs.filter(x => TAB_ORDER.includes(x.key));
  const fix = tabs.find(x => x.key === 'fix');
  const mine = data.mine;
  const filtered = Boolean(text) || preset === 'mine' || preset === 'none';
  const visible = sections.reduce((n, g) => n + g.n, 0);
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
  const header = (
    <View>
      <View style={st.titlebar}>
        <Text style={[st.h1, titleType]}>{w('workbench.parts.workbench', { org: data.org.name })}</Text>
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
                late={mine.halfPayAt - now < 30 * 60000}
                text={w('page.org-work.myShotsFullPayAt', {
                  time: fmtTimeBj(mine.halfPayAt),
                  left: leftText(mine.halfPayAt - now),
                })}
              />
            )}
            {mine.releaseAt !== null && (
              <MineLine
                late={mine.releaseAt - now < 30 * 60000}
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
                  late={mine.fixAt !== null && mine.fixAt - now < 30 * 60000}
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
                <Text
                  style={st.link}
                  onPress={() => {
                    setQuery('');
                    setPreset('all');
                  }}
                >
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
      refreshControl={
        <RefreshControl refreshing={busy && !!data} onRefresh={() => load(tab, asked)} colors={[c.ink]} />
      }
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
              setQuery('');
              setPreset('all');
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
      renderItem={({ item: r }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => open(r, tab)}
          style={({ pressed }) => [
            st.row,
            { borderLeftColor: rowAccent(r) },
            r.phase === 'taken' && r.state === 'todo' && { backgroundColor: c.workSoft },
            pressed && { backgroundColor: c.hover },
          ]}
        >
          <TitleLine r={r} now={now} />
          <MetaLine r={r} />
          {(r.state === 'todo' || r.state === 'fix') && <Deadline r={r} now={now} />}
          {r.state === 'fix' && !!r.review && (
            <Text style={st.fixNote} numberOfLines={2}>
              {r.review.reasons ||
                r.review.note
                  .map(p => p.text)
                  .join('')
                  .trim() ||
                w('workbench.Row.noReasonGivenContactThe')}
            </Text>
          )}
          <View style={st.openShot}>
            <Text style={st.openLabel}>
              {r.state === 'todo' && r.claim === 'mine' && !r.trialOf ? t.uploadShot : t.openShot}
            </Text>
            <Icon name="chevron" color={c.muted} size={16} />
          </View>
          {!!r.refused && (
            <Text style={st.refused} numberOfLines={2}>
              {w(r.state === 'review' ? 'workbench.Row.replacementRefusedAt' : 'workbench.Row.uploadRefusedAt', {
                time: fmtTime(r.refused.at),
              })}
            </Text>
          )}
        </Pressable>
      )}
    />
  );
}

function MineLine({ text, late, link }: { text: string; late?: boolean; link?: boolean }) {
  return (
    <Text style={[st.mineLine, late && { color: c.red, ...type(600) }, link && { textDecorationLine: 'underline' }]}>
      {text}
    </Text>
  );
}

/** What an empty tab says, and where to go instead (WorkPanels.tsx Empty) */
function TabEmpty({ tab, data, go }: { tab: WorkTab; data: WorkPage; go: (t: WorkTab) => void }) {
  const n = (k: WorkTab) => data.tabs.find(x => x.key === k)?.n || 0;
  const text: Record<WorkTab, [string, string]> = {
    todo: [w('page.org-work.nothingToDoRightNow'), w('page.org-work.newAssignmentsAppearHereRejected')],
    fix: [w('page.org-work.noFixesNeeded'), w('page.org-work.whenTheDispatcherRejectsA')],
    review: [w('page.org-work.nothingWaitingForReview'), w('page.org-work.packagesYouUploadAppearHere')],
    approved: [w('page.org-work.noApprovedTasksYet'), w('page.org-work.approvedWorkIsListedHere')],
    final: [w('page.org-work.noClientApprovedTasksYet'), w('page.org-work.clientApprovedWorkIsListedHere')],
  };
  let action: [string, WorkTab] | null = null;
  if ((tab === 'todo' || tab === 'review') && n('fix') > 0)
    action = [w('page.org-work.openNeedsFix', { n: n('fix') }), 'fix'];
  else if (tab === 'fix' || tab === 'review')
    action = [
      n('todo') ? w('page.org-work.takeANewTaskFrom', { n: n('todo') }) : w('page.org-work.backToToDo'),
      'todo',
    ];
  else if (tab === 'approved' && n('review') > 0)
    action = [w('page.org-work.seeWhatIsInReview', { n: n('review') }), 'review'];
  return (
    <Empty
      title={text[tab][0]}
      text={text[tab][1]}
      action={action?.[0]}
      onAction={action ? () => go(action[1]) : undefined}
    />
  );
}

const st = StyleSheet.create({
  titlebar: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, backgroundColor: c.bg },
  h1: { fontSize: 19, lineHeight: 25, color: c.text },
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
  row: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 16,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderLeftWidth: 3,
    borderRadius: radius,
  },
  openShot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderTopColor: c.line,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
  },
  openLabel: { color: c.ink, fontSize: fs.sm, flexShrink: 1, ...type(600) },
  fixNote: {
    fontSize: fs.sm,
    color: c.bad,
    backgroundColor: c.badSoft,
    padding: 8,
    borderRadius: radius,
    ...type(400),
  },
  refused: { fontSize: fs.xs, color: c.bad, ...type(400) },
});
