import { memo } from 'react';
import { StyleSheet, Text } from 'react-native';
import { halfWhy, refusedText, whyText } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { Flash } from '../../components';
import { c, fs, type } from '../../theme';
import { Appeal } from './Appeal';
import { Card } from './Card';
import { ReviewNote } from './ReviewNote';
import { Deadline, MetaLine, NextStep, SubLine, saysHalfPay, TitleLine } from './rowParts';
import type { ShotForm } from './useShotForms';

/** The edge of the card: red is theirs to fix, grey not begun, blue in review, ink done */
const ACCENT: Partial<Record<RowData['state'], string>> = { fix: c.red, todo: c.lineStrong, review: c.review };

/**
 * How the shot stands: the status, who is responsible, length and pay, the one main deadline, the next step, the reviewer's
 * note with the marked frames and the appeal. Memoized: a transfer draws the screen again at every percent.
 */
export const ShotCard = memo(function ShotCard({
  r,
  now,
  base,
  appealing,
  form,
}: {
  r: RowData;
  now: number;
  base: string;
  appealing: boolean;
  form: ShotForm;
}) {
  // (lateness alone is what the deadline line says: then it is not said twice)
  const said = saysHalfPay(r, now) && !!r.halfReasons?.every(x => x.kind === 'late' && !x.retaken);
  const half = r.halfPay && r.payMinor !== null && !r.test && !said && halfWhy(r);
  const note = (
    <ReviewNote r={r} base={base}>
      {r.canAppeal && <Appeal busy={appealing} send={reason => form('appeal', `${base}/appeal`, { reason })} />}
    </ReviewNote>
  );
  return (
    <Card accent={ACCENT[r.state] ?? c.ink}>
      <TitleLine r={r} now={now} />
      <MetaLine r={r} />
      {!!half && <Text style={st.small}>{half}</Text>}
      {r.state === 'fix' && note}
      <Deadline r={r} now={now} />
      <NextStep r={r} now={now} />
      {r.state !== 'fix' && note}
      <SubLine r={r} />
      {!!r.refused && (
        <Flash kind="bad" text={refusedText(r)} detail={r.refused.text ? whyText(r.refused.text) : undefined} />
      )}
    </Card>
  );
});

const st = StyleSheet.create({
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
});
