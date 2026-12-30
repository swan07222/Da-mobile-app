import { useState } from 'react';
import { Text, View } from 'react-native';
import { fmtMinute } from '../../../services/format';
import { inARow, w } from '../../../services/i18n';
import { type ItemPage, itemStep } from '../../../services/tasks/general';
import { Button, confirm, Input, Section, words } from '../../components';
import { useDraftText } from '../../hooks/useDraftText';
import type { Act } from '../../hooks/usePageData';

/** What happened to the task and was said about it; a question, more time, or giving it back (website TalkBox) */
export function Talk({
  d,
  of,
  running,
  said,
}: {
  d: ItemPage;
  of: { busy: string; act: Act };
  running: boolean;
  /** The reason already at the top of the task */
  said: string;
}) {
  const { id } = d.item;
  const talk = useDraftText(`talk:${id}`);
  const [open, setOpen] = useState<'' | 'time' | 'release'>('');
  const [hours, setHours] = useState('');
  const [why, setWhy] = useState('');
  const mine = d.own && running;
  const ask = w(d.own ? 'page.work-item.ask' : 'page.work-item.answer');
  const show = (what: 'time' | 'release') => () => {
    setWhy('');
    setOpen(open === what ? '' : what);
  };
  const step = async (name: string, fields: Record<string, string>) => {
    if (await of.act(name, () => itemStep(id, name, fields))) setOpen('');
  };
  const reason = <Input value={why} onChangeText={setWhy} maxLength={500} placeholder={w('page.work-item.why')} />;
  return (
    <Section title={w('page.work-item.talk')}>
      {d.history.map(h => (
        <View key={`${h.at}:${h.kind}:${h.note}`} style={words.item}>
          <Text style={words.meta}>
            {fmtMinute(h.at)} <Text style={words.who}>{w(`work.log.${h.kind}`)}</Text> {h.by}
          </Text>
          {!!h.note && h.note !== said && (
            <Text selectable style={words.note}>
              {h.note}
            </Text>
          )}
        </View>
      ))}
      <Input
        multiline
        maxLength={2000}
        value={talk.text}
        onChangeText={talk.change}
        placeholder={ask}
        style={{ minHeight: 72 }}
      />
      <Button
        small
        title={w('page.work-item.send')}
        disabled={!talk.text.trim()}
        busy={of.busy === 'talk'}
        onPress={() =>
          void of.act('talk', async () => {
            const said = await itemStep(id, 'talk', { note: talk.text.trim() });
            talk.sent();
            return said;
          })
        }
        style={{ alignSelf: 'flex-start' }}
      />
      {d.item.askTime && (
        <Text style={words.note}>
          {w('page.work-item.askedTime', { n: d.item.askTime.hours })} {d.item.askTime.why}
        </Text>
      )}
      {mine && (
        <View style={words.pills}>
          {!d.item.askTime && (
            <Button kind="ghost" small icon="clock" title={w('page.work-item.moreTime')} onPress={show('time')} />
          )}
          <Button kind="ghost" small title={w('page.work-item.giveBack')} onPress={show('release')} />
        </View>
      )}
      {mine && open === 'time' && (
        <View style={{ gap: 8 }}>
          <Input
            value={hours}
            onChangeText={x => setHours(x.replace(/\D/g, '').slice(0, 4))}
            keyboardType="number-pad"
            placeholder={w('page.work-item.hours')}
          />
          {reason}
          <Button
            small
            title={w('page.work-item.send')}
            disabled={!Number(hours)}
            busy={of.busy === 'time'}
            onPress={() => void step('time', { hours, note: why.trim() })}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      )}
      {mine && open === 'release' && (
        <View style={{ gap: 8 }}>
          {reason}
          <Button
            small
            kind="danger"
            title={w('page.work-item.giveBack')}
            busy={of.busy === 'release'}
            onPress={() =>
              confirm('', inARow(w('page.work-item.giveBackSure'), d.settled && w('page.work-item.payBack')), {
                text: w('page.work-item.giveBack'),
                destructive: true,
                onPress: () => void step('release', { note: why.trim() }),
              })
            }
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      )}
    </Section>
  );
}
