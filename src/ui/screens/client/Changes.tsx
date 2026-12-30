import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  askChanges,
  maxRemarks,
  type Project,
  type ProjectPage,
  type Remark,
  timeFits,
} from '../../../services/client';
import { fmtClock } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Button, Icon, Input, type InputRef, menu, Section, words } from '../../components';
import type { SitePage } from '../../hooks/usePageData';
import { c, fs, r as radius, type } from '../../theme';
import type { Remarks } from './useRemarks';

/**
 * Asking for changes (website areas/delivery/ChangeRequest.tsx): what should change, in the whole delivery or in one shot at a
 * moment of it. Several are collected and sent together. at: a shot and moment taken from its player
 */
export function Changes({
  p,
  of,
  remarks,
  at,
}: {
  p: Project;
  of: SitePage<ProjectPage>;
  remarks: Remarks;
  at?: { shot: string; seconds: number };
}) {
  const [shotId, setShot] = useState('');
  const [seconds, setSeconds] = useState('');
  const [wrong, setWrong] = useState(false);
  // signing off is what most do: the form waits behind a button, unless something is written in it already
  const [asked, setAsked] = useState(false);
  const field = useRef<InputRef>(null);
  const { list, note } = remarks;
  const released = p.shots.filter(s => s.released);
  const shot = released.find(s => s.id === shotId);
  const nameOf = (id: string) => p.shots.find(s => s.id === id)?.code || w('delivery.ClientProject.wholeDelivery');
  useEffect(() => {
    if (!at) return;
    setAsked(true);
    setShot(at.shot);
    setSeconds(String(at.seconds));
    setWrong(false);
    // once this screen is in front again: the page moves to the box, and one can write at once
    const timer = setTimeout(() => field.current?.focus(), 400);
    return () => clearTimeout(timer);
  }, [at]);

  /** The remark in the fields, when the site would take it; null: something is wrong or missing */
  function written(): Remark | null {
    const remark = { shotId, seconds: seconds.trim(), note: note.text.trim() };
    const fits = timeFits(remark.seconds, shot);
    setWrong(!fits);
    return fits && remark.note ? remark : null;
  }
  function empty() {
    note.change('');
    setShot('');
    setSeconds('');
  }
  function add() {
    const remark = written();
    if (!remark) return;
    remarks.put([...list, remark]);
    empty();
  }
  async function send() {
    const last = written();
    if (note.text.trim() && !last) return;
    const all = last ? [...list, last] : list;
    if (!all.length || !(await of.act('changes', () => askChanges(p, all)))) return;
    remarks.clear();
    empty();
  }
  const pickShot = () =>
    menu(
      w('delivery.ClientProject.shotOptional'),
      undefined,
      [
        { text: w('delivery.ClientProject.wholeDelivery'), onPress: () => setShot('') },
        ...released.map(s => ({ text: `${s.code} · ${s.file}`, onPress: () => setShot(s.id) })),
      ],
      t.cancel,
    );

  if (!asked && !remarks.unsent)
    return <Button kind="ghost" title={w('delivery.ClientProject.requestChanges')} onPress={() => setAsked(true)} />;
  return (
    <Section title={w('delivery.ClientProject.requestChanges')} sub={w('delivery.ClientProject.addRemarkHint')}>
      {list.map((x, i) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: two remarks may say the same
          key={i}
          style={st.remark}
        >
          <Text style={[words.note, { flex: 1 }]}>
            <Text style={words.who}>
              {nameOf(x.shotId)}
              {!!x.seconds && ` @ ${fmtClock(x.seconds)}`}{' '}
            </Text>
            {x.note}
          </Text>
          <Pressable
            onPress={() => remarks.put(list.filter((_, n) => n !== i))}
            accessibilityRole="button"
            accessibilityLabel={`${w('delivery.ClientProject.removeRemark')} ${i + 1}`}
            style={st.remove}
          >
            <Icon name="x" size={18} color={c.muted} />
          </Pressable>
        </View>
      ))}
      <Text style={words.label}>{w('delivery.ClientProject.whatShouldChange')}</Text>
      <Input
        ref={field}
        multiline
        maxLength={1000}
        value={note.text}
        onChangeText={note.change}
        accessibilityLabel={w('delivery.ClientProject.whatShouldChange')}
        style={{ minHeight: 84 }}
      />
      {released.length > 0 && (
        <>
          <Text style={words.label}>{w('delivery.ClientProject.shotOptional')}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityHint={w('delivery.ClientProject.shotOptional')}
            onPress={pickShot}
            style={({ pressed }) => [st.pick, pressed && { backgroundColor: c.hover }]}
          >
            <Text style={st.picked} numberOfLines={1}>
              {shot ? `${shot.code} · ${shot.file}` : w('delivery.ClientProject.wholeDelivery')}
            </Text>
            <Icon name="chevron" size={16} color={c.muted} />
          </Pressable>
        </>
      )}
      {shot && (
        <>
          <Text style={words.label}>{w('delivery.ClientProject.timeInShotSecondsOptional')}</Text>
          <Input value={seconds} onChangeText={setSeconds} keyboardType="decimal-pad" maxLength={12} />
          {!!shot.duration && (
            <Text style={words.meta}>
              {w('delivery.ClientProject.validRange0ToSeconds', { duration: shot.duration })}
            </Text>
          )}
        </>
      )}
      {wrong && <Text style={[words.meta, { color: c.bad }]}>{w('delivery.ClientProject.enterATimeWithinThe2')}</Text>}
      <Button
        kind="ghost"
        small
        title={w('delivery.ClientProject.addRemark')}
        disabled={!note.text.trim() || list.length >= maxRemarks - 1}
        onPress={add}
        style={{ alignSelf: 'flex-start' }}
      />
      <Button
        title={
          list.length
            ? w('delivery.ClientProject.sendAll', { n: list.length })
            : w('delivery.ClientProject.sendChangeRequest')
        }
        disabled={!remarks.unsent || !!of.busy}
        busy={of.busy === 'changes'}
        onPress={() => void send()}
      />
      {!remarks.unsent && <Button kind="link" small title={t.cancel} onPress={() => setAsked(false)} />}
    </Section>
  );
}

const st = StyleSheet.create({
  remark: { flexDirection: 'row', alignItems: 'flex-start', borderBottomWidth: 1, borderBottomColor: c.subtle },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  // a choice from a list, not a place to put a file
  pick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: c.lineStrong,
    borderRadius: radius,
    backgroundColor: c.surface,
  },
  picked: { flex: 1, fontSize: fs.base, color: c.text, ...type(400) },
});
