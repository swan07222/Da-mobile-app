// What one told dispatch one will finish each day (website pages/plan.tsx), to read. It is changed on the site's page.
import { StyleSheet, Text, View } from 'react-native';
import { fmtMinute } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Button, PageScreen, Section, words } from '../../components';
import { useSitePage } from '../../hooks/useSitePage';
import { c, fs, type } from '../../theme';

type PlanPage = {
  /** Two weeks from Monday; value: how many tasks, null: not said */
  weeks: { id: 'this' | 'next'; days: { day: string; value: number | null }[] }[];
  today: string;
  updatedAt: string;
};
/** 2026-12-01: 12/01 */
const monthDay = (day: string) => day.slice(5).replace('-', '/');

export function Plan() {
  const of = useSitePage<PlanPage>('/plan', 'plan');
  const names = w('common.weekdays').split(',');
  return (
    <PageScreen of={of}>
      {d => (
        <>
          <Text style={words.lead}>{w('page.plan.tellDispatchHowManyShots')}</Text>
          {d.weeks.map(week => (
            <Section
              key={week.id}
              title={w(week.id === 'next' ? 'page.plan.nextWeek' : 'common.thisWeek')}
              sub={`${monthDay(week.days[0].day)} – ${monthDay(week.days[6].day)} · ${w('common.total')} ${week.days.reduce((n, x) => n + (x.value || 0), 0)}`}
            >
              {week.days.map(({ day, value }, i) => (
                <View key={day} style={[st.day, day === d.today && st.today]}>
                  <Text style={[words.note, { flex: 1 }]}>
                    {names[i]} <Text style={words.time}>{monthDay(day)}</Text>
                    {day === d.today && <Text style={words.who}> · {w('page.plan.today')}</Text>}
                  </Text>
                  <Text style={[st.n, value === null && { color: c.faint }]}>{value ?? '—'}</Text>
                </View>
              ))}
            </Section>
          ))}
          {!!d.updatedAt && (
            <Text style={words.meta}>
              {w('page.plan.lastSaved')}
              {fmtMinute(d.updatedAt)}
            </Text>
          )}
          <Button
            icon="pencil"
            title={t.changePlan}
            onPress={() => go({ name: 'Site', params: { path: '/plan', title: w('page.plan.myPlan') } })}
          />
        </>
      )}
    </PageScreen>
  );
}

const st = StyleSheet.create({
  day: { flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: 6, borderRadius: 4 },
  today: { backgroundColor: c.fresh },
  n: { fontSize: fs.md, color: c.text, ...type(700, true) },
});
