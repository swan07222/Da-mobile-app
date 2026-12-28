// What one told dispatch one will finish each day (website pages/plan.tsx): to read, and to change from tomorrow on.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fmtMinute } from '../../../services/format';
import { w } from '../../../services/i18n';
import {
  changesOf,
  MAX_PER_DAY,
  type PlanDay,
  savePlan,
  shownValue,
  type Typed,
  totalOf,
  validValue,
} from '../../../services/plan';
import { Button, Flash, Input, PageScreen, Section, words } from '../../components';
import { useSitePage } from '../../hooks/useSitePage';
import { c, fs, type } from '../../theme';

type PlanPage = {
  /** Two weeks from Monday; value: how many tasks, null: not said; locked: today and earlier */
  weeks: { id: 'this' | 'next'; days: PlanDay[] }[];
  today: string;
  updatedAt: string;
};
/** 2026-12-01: 12/01 */
const monthDay = (day: string) => day.slice(5).replace('-', '/');

export function Plan() {
  const of = useSitePage<PlanPage>('/plan', 'plan');
  // Stays while the page is read again under it
  const [typed, setTyped] = useState<Typed>({});
  const names = w('common.weekdays').split(',');
  return (
    <PageScreen of={of}>
      {d => {
        const changes = changesOf(
          d.weeks.flatMap(x => x.days),
          typed,
        );
        const wrong = Object.values(changes).some(x => !validValue(x));
        const save = async () => {
          if (await of.act('save', () => savePlan(changes))) setTyped({});
        };
        return (
          <>
            <Text style={words.lead}>{w('page.plan.tellDispatchHowManyShots')}</Text>
            {d.weeks.map(week => (
              <Section
                key={week.id}
                title={w(week.id === 'next' ? 'page.plan.nextWeek' : 'common.thisWeek')}
                sub={`${monthDay(week.days[0].day)} – ${monthDay(week.days[6].day)} · ${w('common.total')} ${totalOf(week.days, typed)}`}
              >
                {week.days.map((x, i) => {
                  const value = shownValue(x, typed);
                  const date = monthDay(x.day);
                  return (
                    <View key={x.day} style={[st.day, x.day === d.today && st.today]}>
                      <Text style={[words.note, { flex: 1 }]}>
                        {names[i]} <Text style={words.time}>{date}</Text>
                        {x.day === d.today && <Text style={words.who}> · {w('page.plan.today')}</Text>}
                      </Text>
                      {x.locked ? (
                        <Text style={[st.n, !value && { color: c.faint }]}>{value || '—'}</Text>
                      ) : (
                        <Input
                          accessibilityLabel={`${names[i]} ${date}`}
                          keyboardType="number-pad"
                          maxLength={3}
                          selectTextOnFocus
                          placeholder="—"
                          value={value}
                          onChangeText={text => setTyped(old => ({ ...old, [x.day]: text.trim() }))}
                          style={[st.input, !validValue(value) && { borderColor: c.bad }]}
                        />
                      )}
                    </View>
                  );
                })}
              </Section>
            ))}
            {wrong && <Flash kind="bad" text={w('page.plan.outOfRange', { max: MAX_PER_DAY })} />}
            <Button
              title={w('page.plan.savePlan')}
              busy={of.busy === 'save'}
              disabled={wrong || !Object.keys(changes).length}
              onPress={() => void save()}
            />
            {!!d.updatedAt && (
              <Text style={words.meta}>
                {w('page.plan.lastSaved')}
                {fmtMinute(d.updatedAt)}
              </Text>
            )}
          </>
        );
      }}
    </PageScreen>
  );
}

const st = StyleSheet.create({
  day: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 6, borderRadius: 4 },
  today: { backgroundColor: c.fresh },
  n: { width: 84, textAlign: 'center', fontSize: fs.md, color: c.text, ...type(700, true) },
  input: { width: 84, textAlign: 'center', ...type(700, true) },
});
