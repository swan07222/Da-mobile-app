import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fmtCnyMinor } from '../../../services/format';
import { inARow, t, w } from '../../../services/i18n';
import { go, type Route } from '../../../services/notify';
import { type AgreePage, agree, type Item } from '../../../services/tasks/general';
import { fmtTimeBj } from '../../../services/tasks/words';
import { Button, confirm, Flash, openLink, openPath, Pill, Tick, type Tone, words } from '../../components';
import type { Act } from '../../hooks/usePageData';
import { c, fs, type } from '../../theme';

const TONES: Record<Item['status'], Tone> = {
  todo: 'info',
  doing: 'taken',
  submitted: 'review',
  returned: 'bad',
  approved: 'pass',
  delivered: 'pass',
  accepted: 'pass',
  cancelled: 'closed',
};
/** A state a shot has too goes by the shot's name for it (the tabs of the workbench) */
const statusText = (of: Item['status']) =>
  w(of === 'returned' ? 'common.needsFix' : of === 'submitted' ? 'common.inReview' : `work.status.${of}`);
export const Status = ({ of }: { of: Item['status'] }) => <Pill tone={TONES[of] ?? 'info'} text={statusText(of)} />;

/** none: this project pays outside the site, so nothing is missing */
export const payText = (fen: number | null, none: boolean) =>
  fen === null ? w(none ? 'work.payBy.none' : 'work.noPrice') : fmtCnyMinor(fen);

export const dueText = (i: Pick<Item, 'due' | 'late'>) =>
  i.due ? `${fmtTimeBj(i.due)}${i.late ? ` · ${w('work.late')}` : ''}` : '';

/** What the take button says: how long there is, for a task without a date of its own */
export const takeText = (i: Pick<Item, 'due' | 'passed'>, hours: number | null) =>
  w('page.work.claim') + (hours && (!i.due || i.passed) ? ` · ${w('work.hoursToFinish', { n: hours })}` : '');

/**
 * To the next task. One of another project is one they have not finished there, or a free shot when nothing here can be taken: they
 * are asked, instead of finding themselves in another project
 */
export function goNext({ to, elsewhere }: { to: Route; elsewhere: boolean }, replace = false) {
  if (!elsewhere) return go(to, replace);
  confirm('', t.otherProject, { text: t.open, onPress: () => go(to, replace) });
}

/** What holds for the whole project: it is paused or over, or something has to be read before the first task */
export function ProjectNotes({
  of: { production, may, toRead, error },
}: {
  of: {
    production: { id: string; status: string };
    may: object | null;
    toRead?: { guide: boolean; titles: string[] } | null;
    error: string;
  };
}) {
  return (
    <>
      {!!error && <Flash kind="bad" text={error} />}
      {production.status !== 'active' && !!may && (
        <Flash kind="warn" text={w(`work.projectState.${production.status}`)} />
      )}
      {!!toRead && (
        <View style={st.read}>
          <Text style={st.readText}>
            {inARow(
              w('work.readFirst'),
              [toRead.guide && w('work.theGuide'), ...toRead.titles].filter(Boolean).join(', '),
            )}
          </Text>
          <Button
            small
            icon="file"
            title={w('work.readNow')}
            onPress={() => openPath(`/documents?production=${encodeURIComponent(production.id)}`)}
            style={{ alignSelf: 'flex-start' }}
          />
        </View>
      )}
    </>
  );
}

/** What has to be agreed to before a project's tasks open (website pages/work-agree.tsx) */
export function Agree({ d, of }: { d: AgreePage; of: { busy: string; act: Act } }) {
  const [on, setOn] = useState(false);
  return (
    <View style={words.card}>
      <Text accessibilityRole="header" style={words.h2}>
        {w('page.work-agree.title')}
      </Text>
      <Text selectable style={words.note}>
        {d.terms}
      </Text>
      <Tick label={w('page.work-agree.agree')} on={on} onChange={setOn} />
      <Button
        title={w('page.work-agree.go')}
        disabled={!on}
        busy={of.busy === 'agree'}
        onPress={() =>
          void of.act('agree', async () => {
            await agree(d.production.id);
            return '';
          })
        }
      />
    </View>
  );
}

/** The text and the link of what was handed in or delivered */
export function BodyAndLink({ body, link }: { body?: string; link?: string }) {
  return (
    <>
      {!!body && (
        <Text selectable style={words.note}>
          {body}
        </Text>
      )}
      {!!link && (
        <Text style={[words.note, st.link]} onPress={() => openLink(link)}>
          {link}
        </Text>
      )}
    </>
  );
}

const st = StyleSheet.create({
  link: { textDecorationLine: 'underline' },
  read: {
    gap: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: c.warnLine,
    borderRadius: 8,
    backgroundColor: c.warnSoft,
  },
  readText: { fontSize: fs.sm, lineHeight: 20, color: c.warn, ...type(600) },
});
