// Trial clips: one's own, with the way to each shot on the workbench (the normal download, hand-in, review and fix), and, for
// a leader, releasing, withdrawing and ending their members' trials
import { useState } from 'react';
import { Text, View } from 'react-native';
import {
  clipTab,
  loadMyTrials,
  loadTeamTrials,
  type MyTrials,
  type TeamTrials,
  trialStep,
  trialSteps,
} from '../../../services/features';
import { fill, lang, t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Button, confirm, Input, PageScreen, Section, words } from '../../components';
import type { Act } from '../../hooks/usePageData';
import { useRemote } from '../../hooks/useRemote';

type Data = { mine: MyTrials; team: TeamTrials | null };
const load = async (): Promise<Data> => {
  const [mine, team] = await Promise.all([loadMyTrials(), loadTeamTrials()]);
  return { mine, team };
};
const nameOf = (x: { zh: string; en: string }) => (lang === 'zh' ? x.zh : x.en);

export default function Trials() {
  const of = useRemote(load);
  return (
    <PageScreen of={of}>
      {({ mine, team }) => (
        <>
          <Mine d={mine} />
          {!!team && <Members d={team} act={of.act} busy={of.busy} />}
        </>
      )}
    </PageScreen>
  );
}

function Mine({ d }: { d: MyTrials }) {
  return (
    <Section title={t.trials.mine}>
      {!d.trials.length && !d.needed.length && <Text style={words.empty}>{t.trials.none}</Text>}
      {d.needed.map(x => (
        <View key={x.level} style={words.item}>
          <Text style={words.note}>{fill(t.trials.needed, { level: nameOf(x) })}</Text>
          {!!x.note && <Text style={words.meta}>{x.note}</Text>}
        </View>
      ))}
      {d.trials.map(x => (
        <View key={x.level} style={words.item}>
          <Text style={words.who}>{`${nameOf(x)} · ${t.trials.status[x.status]}`}</Text>
          <Text style={words.meta}>{fill(t.trials.progress, { done: x.approved, pass: x.pass })}</Text>
          {!!x.note && <Text style={words.meta}>{x.note}</Text>}
          {!!x.reason && <Text style={words.meta}>{x.reason}</Text>}
          {x.clips.map(clip => (
            <View key={clip.id} style={{ gap: 4 }}>
              <Text style={words.label}>{`${clip.code} · ${t.trials.clip[clip.state]}`}</Text>
              {!!clip.note && <Text style={words.meta}>{clip.note}</Text>}
              <Button
                small
                kind="ghost"
                title={t.trials.open}
                onPress={() =>
                  go({ name: 'Task', params: { org: '', id: clip.id, tab: clipTab(clip.state), title: clip.code } })
                }
              />
            </View>
          ))}
        </View>
      ))}
    </Section>
  );
}

function Members({ d, act, busy }: { d: TeamTrials; act: Act; busy: string }) {
  const [reason, setReason] = useState('');
  if (!d.members.length || !d.levels.length) return null;
  const ask = (step: 'release' | 'withdraw' | 'end', person: string, name: string, level: string, title: string) => {
    const question = { release: t.trials.releaseAsk, withdraw: t.trials.withdrawAsk, end: t.trials.endAsk }[step];
    confirm('', fill(question, { name, level: title }), {
      text: t.trials[step],
      destructive: step !== 'release',
      onPress: () =>
        void act(step + person + level, () => trialStep(step, person, level, step === 'end' ? reason.trim() : '')),
    });
  };
  return (
    <Section title={t.trials.team}>
      <Input placeholder={t.trials.endReason} value={reason} onChangeText={setReason} maxLength={300} />
      {d.members.map(m => (
        <View key={m.id} style={words.item}>
          <Text style={words.who}>{`${m.name} · ${m.team}`}</Text>
          {d.levels.map(level => {
            const trial = m.trials.find(x => x.level === level.level);
            return (
              <View key={level.level} style={{ gap: 4 }}>
                <Text style={words.meta}>{`${nameOf(level)} · ${t.trials.status[trial?.status ?? 'none']}`}</Text>
                <View style={words.pills}>
                  {trialSteps(trial).map(step => (
                    <Button
                      key={step}
                      small
                      kind={step === 'release' ? 'ghost' : 'danger'}
                      title={t.trials[step]}
                      busy={busy === step + m.id + level.level}
                      onPress={() => ask(step, m.id, m.name, level.level, nameOf(level))}
                    />
                  ))}
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </Section>
  );
}
