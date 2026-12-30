// The client's own projects (website areas/delivery/ClientList.tsx): how far each package is, and which ones wait for an answer.
// A package is a set of shots (Package.tsx); a general project delivers tasks one by one (Delivery.tsx).
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  type ClientPage,
  countsText,
  generalAnswerBy,
  type Package,
  packageAnswerBy,
  stageText,
} from '../../../services/client';
import { dayOf, fmtDate } from '../../../services/format';
import { w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Empty, PageScreen, Pill, Progress, words } from '../../components';
import { useSitePage } from '../../hooks/useSitePage';
import { c, fs, r as radius, type } from '../../theme';

/** The packages under their projects, both in the site's order */
function groupsOf(list: Package[]) {
  const groups = new Map<string, { title: string; items: Package[] }>();
  for (const p of list) {
    const key = p.productionId || '';
    const group = groups.get(key) ?? { title: p.productionTitle || w('delivery.ClientList.noProject'), items: [] };
    group.items.push(p);
    groups.set(key, group);
  }
  return [...groups.entries()];
}

export function Client() {
  const of = useSitePage<ClientPage>('/client', 'client');
  return (
    <PageScreen of={of}>
      {({ list = [], general = [] }) => (
        <>
          <Text style={words.lead}>{w('delivery.ClientList.progressOfYourProjectsDelivery')}</Text>
          {!list.length && !general.length && (
            <Empty
              title={w('delivery.ClientList.noProjectsLinkedToYou')}
              text={w('delivery.ClientList.onceYourProjectStartsWe')}
            />
          )}
          {general.map(g => (
            <Row
              key={g.id}
              title={g.title}
              waiting={g.waiting > 0 ? w('delivery.ClientList.tasksWaiting', { n: g.waiting }) : ''}
              facts={[w('delivery.ClientList.tasksDone', { done: g.done, total: g.total }), dueText(g.dueOn)]}
              answerBy={generalAnswerBy(g)}
              pct={g.total ? Math.floor((100 * g.done) / g.total) : 0}
              open={() => go({ name: 'Delivery', params: { id: g.id, title: g.title } })}
            />
          ))}
          {groupsOf(list).map(([key, group]) => (
            <View key={key} style={{ gap: 8 }}>
              <Text accessibilityRole="header" style={words.h2}>
                {group.title}
              </Text>
              {group.items.map(p => (
                <Row
                  key={p.id}
                  title={p.title}
                  waiting={p.ready ? stageText(p.stage, p.signedPartial) : ''}
                  state={p.ready ? '' : stageText(p.stage, p.signedPartial)}
                  facts={[countsText(p), p.deadline && dueText(dayOf(p.deadline))]}
                  answerBy={packageAnswerBy(p)}
                  pct={p.pct}
                  open={() => go({ name: 'Package', params: { id: p.id, title: p.title } })}
                />
              ))}
            </View>
          ))}
        </>
      )}
    </PageScreen>
  );
}

const dueText = (day: string) => (day ? w('common.due') + fmtDate(day) : '');

/** waiting: what waits for the client here; state: how it stands when nothing does; answerBy: until when it waits */
function Row({
  title,
  waiting,
  state,
  facts,
  answerBy,
  pct,
  open,
}: {
  title: string;
  waiting: string;
  state?: string;
  facts: (string | false)[];
  answerBy: string;
  pct: number;
  open: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      style={({ pressed }) => [
        st.row,
        !!waiting && { borderLeftColor: c.act },
        pressed && { backgroundColor: c.hover },
      ]}
    >
      <Text style={st.title}>{title}</Text>
      {!!waiting && <Pill tone="act" text={waiting} />}
      {!!state && <Pill tone="info" text={state} />}
      <Text style={words.meta}>{facts.filter(Boolean).join(' · ')}</Text>
      {!!answerBy && <Text style={words.meta}>{answerBy}</Text>}
      <View style={st.bar}>
        <View style={{ flex: 1 }}>
          <Progress pct={pct} />
        </View>
        <Text style={st.pct}>{pct}%</Text>
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: {
    gap: 7,
    padding: 14,
    borderWidth: 1,
    borderColor: c.line,
    borderLeftWidth: 4,
    borderLeftColor: c.lineStrong,
    borderRadius: radius,
    backgroundColor: c.surface,
  },
  title: { fontSize: fs.md, lineHeight: 22, color: c.text, ...type(700) },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pct: { fontSize: fs.xs, color: c.text2, ...type(700, true) },
});
