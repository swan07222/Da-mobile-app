// My earnings, to read (website pages/earnings.tsx): what is in review, approved, waiting for payment and paid, the statements
// with their lines, and the approved shots that are on none yet. Everything else about pay stays on the site's page.
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayOf, fmtCnyMinor, fmtDur } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Button, FoldArrow, PageScreen, Pill, type Tone, words } from '../../components';
import { useSitePage } from '../../hooks/useSitePage';
import { c, fs, r as radius, type } from '../../theme';

type Adjust = {
  kind: 'work' | 'inspection' | 'abandon' | 'clawback' | 'refund' | 'bonus' | 'correction';
  late: boolean;
  notAttempt?: boolean;
  returned: boolean;
  fees: { count: number; minor: number } | null;
};
type Sum = { minor: number; count: number };
type Line = { at: string; file: string; sec: number; minor: number; adjust: Adjust };
type Statement = {
  id: string;
  month: string;
  amount: string;
  /** The whole statement, when only a part of it is counted here */
  total?: string;
  status: 'ready' | 'processing' | 'paid' | 'void' | 'reversed';
  date: string;
  was: string;
  reason: string;
  endReason: string;
  reference: string;
  lines: (Line & { id: string; code: string })[];
};
type Month = { month: string; shots: number; sec: number; minor: number; rows: (Line & { name: string })[] };
/** All money is RMB fen, worked out by the site (backend/src/app/pages/earnings.js) */
type EarningsPage = {
  payDay: { day: number; next: string } | null;
  review: Sum;
  approved: Sum;
  /** Of the approved: what waits for the client's sign-off */
  onHold: number;
  waiting: Sum;
  paid: Sum;
  statements: Statement[];
  months: Month[];
};

const STATUS: Record<Statement['status'], [Tone, string]> = {
  ready: ['review', 'page.earnings.confirmedAwaitingPayment'],
  processing: ['info', 'page.earnings.paymentProcessing'],
  paid: ['pass', 'page.earnings.paid'],
  void: ['closed', 'page.earnings.voided'],
  reversed: ['bad', 'page.earnings.paymentReturned'],
};
const KIND: Partial<Record<Adjust['kind'], string>> = {
  inspection: 'ui.settlement.inspectionFee',
  abandon: 'ui.settlement.shotAbandonedInspectionFeesBorne',
  clawback: 'ui.settlement.approvalRevokedAfterPaymentPaid',
  refund: 'ui.settlement.clawbackRefunded',
  bonus: 'ui.settlement.bonus',
  correction: 'ui.settlement.correction',
};
/** Why a line pays less, or what it is when it is not a shot's own pay (website ui/settlement.tsx PayAdjustment) */
function whyOf(a: Adjust) {
  const half = [
    a.late && w('ui.settlement.lateSubmission'),
    a.notAttempt && w('ui.settlement.notARealAttempt'),
    a.returned && w('ui.settlement.repeatedReturns'),
  ].filter(Boolean);
  const kind = KIND[a.kind];
  return [
    half.length > 0 && [w('ui.settlement.halfPay'), ...half].join(' · '),
    a.fees && w('ui.settlement.inspectionFeeDeducted', { count: a.fees.count }) + fmtCnyMinor(a.fees.minor),
    kind && w(kind),
  ]
    .filter(Boolean)
    .join('\n');
}

export function Pay() {
  const of = useSitePage<EarningsPage>('/earnings', 'earnings');
  return (
    <PageScreen of={of}>
      {d => (
        <>
          {d.payDay && (
            <Text style={words.note}>{w('page.earnings.payDay', { day: d.payDay.day, next: d.payDay.next })}</Text>
          )}
          <View style={st.tiles}>
            <Tile of={d.review} name={w('page.earnings.inReviewEstimate')} count="common.nShots" />
            <Tile of={d.approved} name={w('page.earnings.approvedAwaitingConfirmation')} count="common.nShots" />
            <Tile of={d.waiting} name={w('page.earnings.confirmedAwaitingPayment')} count="page.earnings.nStatements" />
            <Tile of={d.paid} name={w('page.earnings.paid')} count="page.earnings.nStatements" />
          </View>
          <Text accessibilityRole="header" style={words.h2}>
            {w('page.earnings.mySettlementStatements')}
          </Text>
          {!d.statements.length && <Text style={words.empty}>{w('page.earnings.yourStatementsWillAppearHere')}</Text>}
          {d.statements.map(s => {
            const [tone, status] = STATUS[s.status];
            return (
              <Fold
                key={s.id}
                title={`${s.month} · ${s.amount}`}
                pill={<Pill tone={tone} text={`${w(status)}${s.date ? ` · ${s.date}` : ''}`} />}
                facts={[
                  !!s.total && w('page.earnings.partOfStatement', { total: s.total }),
                  !!s.was && `${w('page.earnings.adjustedFrom', { amount: s.was })}${s.reason ? ` · ${s.reason}` : ''}`,
                  !!s.endReason && w('page.earnings.why', { reason: s.endReason }),
                  !!s.reference && `${w('page.earnings.transactionReference')} ${s.reference}`,
                ]}
              >
                {s.lines.map(x => (
                  <Row key={x.id} name={x.code} of={x} />
                ))}
              </Fold>
            );
          })}
          <Text accessibilityRole="header" style={words.h2}>
            {w('page.earnings.approvedShotsAwaitingFinanceConfirmation')}
          </Text>
          {d.onHold > 0 && (
            <Text style={words.lead}>{w('page.earnings.onHold', { amount: fmtCnyMinor(d.onHold) })}</Text>
          )}
          {!d.months.length && <Text style={words.empty}>{w('page.earnings.noApprovedShotsAreAwaiting')}</Text>}
          {d.months.map((m, i) => (
            <Fold
              key={m.month}
              title={`${m.month} · ${fmtCnyMinor(m.minor)}`}
              facts={[m.shots > 0 && `${w('common.nShots', { n: m.shots })} · ${fmtDur(m.sec)}`]}
              open={i === 0}
            >
              {m.rows.map(x => (
                <Row key={`${x.at}:${x.name}:${x.adjust.kind}`} name={x.name} of={x} />
              ))}
            </Fold>
          ))}
          <Button
            kind="ghost"
            title={t.payDetails}
            onPress={() => go({ name: 'Site', params: { path: '/earnings', title: w('page.earnings.myEarnings') } })}
          />
        </>
      )}
    </PageScreen>
  );
}

function Tile({ of, name, count }: { of: Sum; name: string; count: string }) {
  return (
    <View style={st.tile}>
      <Text style={[st.sum, !of.minor && { color: c.muted }]} adjustsFontSizeToFit numberOfLines={1}>
        {fmtCnyMinor(of.minor)}
      </Text>
      <Text style={words.meta}>
        {name} · {w(count, { n: of.count })}
      </Text>
    </View>
  );
}

/** A statement or a month: its sum in sight, its lines on a tap */
function Fold({
  title,
  pill,
  facts,
  open: first = false,
  children,
}: {
  title: string;
  pill?: ReactNode;
  facts: (string | false)[];
  open?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(first);
  return (
    <View style={st.fold}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [st.head, pressed && { opacity: 0.6 }]}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={words.who}>{title}</Text>
          {pill}
          {facts.filter(Boolean).map(x => (
            <Text key={String(x)} style={words.meta}>
              {x}
            </Text>
          ))}
        </View>
        <FoldArrow open={open} size={18} />
      </Pressable>
      {open && <View style={st.lines}>{children}</View>}
    </View>
  );
}

function Row({ name, of }: { name: string; of: Line }) {
  const why = whyOf(of.adjust);
  return (
    <View style={st.row}>
      <View style={{ flex: 1 }}>
        <Text style={words.who} numberOfLines={1}>
          {name}
        </Text>
        <Text style={words.meta} numberOfLines={1}>
          {[dayOf(of.at), of.file, of.sec > 0 && fmtDur(of.sec)].filter(Boolean).join(' · ')}
        </Text>
        {!!why && <Text style={[words.meta, { color: c.warn }]}>{why}</Text>}
      </View>
      <Text style={st.money}>{fmtCnyMinor(of.minor)}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    gap: 2,
    padding: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius,
    backgroundColor: c.surface,
  },
  sum: { fontSize: fs.lg, color: c.text, ...type(700, true) },
  fold: { borderWidth: 1, borderColor: c.line, borderRadius: radius, backgroundColor: c.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, padding: 14 },
  lines: { paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: c.line },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: c.subtle,
  },
  money: { fontSize: fs.sm, color: c.text, ...type(700, true) },
});
