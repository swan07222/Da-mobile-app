// The join requests waiting for this person's answer, of every team they manage
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { api } from '../../../services/api';
import { type JoinRequest, teamPath, teamStep } from '../../../services/features';
import { t } from '../../../services/i18n';
import { Button, Section, words } from '../../components';
import type { Act } from '../../hooks/usePageData';

export function RequestRows({
  list,
  act,
  busy,
  team,
}: {
  list: JoinRequest[];
  act: Act;
  busy: string;
  team?: boolean;
}) {
  const answer = (x: JoinRequest, yes: boolean) =>
    void act(`${yes}${x.id}`, () => teamStep(teamPath(x.teamId, 'requests', x.id, yes ? 'accept' : 'decline')));
  return list.map(x => (
    <View key={x.id} style={words.item}>
      <Text style={words.who}>{team ? `${x.name} → ${x.team}` : x.name}</Text>
      {!!x.note && <Text style={words.meta}>{x.note}</Text>}
      <View style={words.pills}>
        <Button small title={t.teams.accept} busy={busy === `true${x.id}`} onPress={() => answer(x, true)} />
        <Button
          small
          kind="ghost"
          title={t.teams.decline}
          busy={busy === `false${x.id}`}
          onPress={() => answer(x, false)}
        />
      </View>
    </View>
  ));
}

/** count: how many wait, so the list is read again when it changes */
export function Requests({ act, busy, count }: { act: Act; busy: string; count: number }) {
  const [list, setList] = useState<JoinRequest[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another count, or a step just done, is a reason to ask again
  useEffect(() => {
    let on = true;
    api<{ requests: JoinRequest[] }>('/api/v1/teams/requests').then(
      d => {
        if (on) setList(d.requests);
      },
      () => {},
    );
    return () => {
      on = false;
    };
  }, [count, busy]);
  if (!list.length) return null;
  return (
    <Section title={`${t.teams.requests} (${list.length})`}>
      <RequestRows list={list} act={act} busy={busy} team />
    </Section>
  );
}
