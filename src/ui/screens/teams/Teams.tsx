// Teams: the invitations and requests of the person, joining one, the join requests they answer and the teams they manage
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { type FoundTeam, findTeams, loadMyTeams, type MyTeams, teamPath, teamStep } from '../../../services/features';
import { fill, t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Badge, Button, Input, PageScreen, Section, words } from '../../components';
import type { Act } from '../../hooks/usePageData';
import { useRemote } from '../../hooks/useRemote';
import { LinkRow, st } from '../account/parts';
import { Requests } from './Requests';

type Data = { mine: MyTeams; found: FoundTeam[] };

export default function Teams() {
  const [asked, setAsked] = useState('');
  const load = useCallback(async (): Promise<Data> => {
    const mine = await loadMyTeams();
    return { mine, found: mine.canJoin || mine.admin ? await findTeams(asked) : [] };
  }, [asked]);
  const of = useRemote(load);
  return <PageScreen of={of}>{d => <Body d={d} act={of.act} busy={of.busy} search={setAsked} />}</PageScreen>;
}

function Body({ d, act, busy, search }: { d: Data; act: Act; busy: string; search: (q: string) => void }) {
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const { mine, found } = d;
  const step = (name: string, path: string, data?: unknown) => void act(name, () => teamStep(path, data));
  return (
    <>
      {!!mine.team && (
        <Section title={t.teams.mine}>
          <Text style={words.who}>{mine.team.name}</Text>
          <Text style={words.meta}>{fill(t.teams.leader, { name: mine.team.leader || '—' })}</Text>
          {!!mine.team.parent && <Text style={words.meta}>{fill(t.teams.parent, { name: mine.team.parent })}</Text>}
        </Section>
      )}
      {!!mine.invites.length && (
        <Section title={t.teams.invites}>
          {mine.invites.map(x => (
            <View key={x.teamId} style={words.item}>
              <Text style={words.who}>{x.team}</Text>
              <Text style={words.meta}>{fill(t.teams.invitedBy, { name: x.by || '—' })}</Text>
              <View style={words.pills}>
                <Button
                  small
                  title={t.teams.accept}
                  busy={busy === `yes${x.teamId}`}
                  onPress={() => step(`yes${x.teamId}`, `/api/v1/teams/invites/${x.teamId}/accept`)}
                />
                <Button
                  small
                  kind="ghost"
                  title={t.teams.decline}
                  busy={busy === `no${x.teamId}`}
                  onPress={() => step(`no${x.teamId}`, `/api/v1/teams/invites/${x.teamId}/decline`)}
                />
              </View>
            </View>
          ))}
        </Section>
      )}
      {(mine.admin || !!mine.manages.length || mine.pending > 0) && (
        <Requests act={act} busy={busy} count={mine.pending} />
      )}
      {!!mine.manages.length && (
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={words.h2}>
            {t.teams.manage}
          </Text>
          <View style={st.group}>
            {mine.manages.map((x, i) => (
              <View key={x.id}>
                <LinkRow
                  label={x.name}
                  note={x.pending ? `${t.teams.requests} ${x.pending}` : ''}
                  last={i === mine.manages.length - 1}
                  onPress={() => go({ name: 'Team', params: { id: x.id, title: x.name } })}
                />
              </View>
            ))}
          </View>
        </View>
      )}
      {mine.admin && (
        <Section title={t.teams.all}>
          <Input
            icon="search"
            placeholder={t.teams.search}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => search(q)}
            returnKeyType="search"
            maxLength={60}
          />
          {!found.length && <Text style={words.empty}>{t.teams.none}</Text>}
          <View style={st.group}>
            {found.map((x, i) => (
              <LinkRow
                key={x.id}
                label={x.name}
                note={`${x.leader} · ${fill(t.teams.members, { n: x.members })}`}
                last={i === found.length - 1}
                onPress={() => go({ name: 'Team', params: { id: x.id, title: x.name } })}
              />
            ))}
          </View>
        </Section>
      )}
      {!!mine.requests.length && (
        <Section title={t.teams.myRequests}>
          {mine.requests.map(x => (
            <View key={x.id} style={words.item}>
              <Text style={words.who}>{x.team}</Text>
              {!!x.note && <Text style={words.meta}>{x.note}</Text>}
              <Button
                small
                kind="ghost"
                title={t.teams.withdraw}
                busy={busy === x.id}
                onPress={() => step(x.id, teamPath(x.teamId, 'requests', x.id, 'cancel'))}
              />
            </View>
          ))}
        </Section>
      )}
      {mine.canJoin && !mine.admin && (
        <Section title={t.teams.join}>
          <Input
            icon="search"
            placeholder={t.teams.search}
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => search(q)}
            returnKeyType="search"
            maxLength={60}
          />
          <Input placeholder={t.teams.note} value={note} onChangeText={setNote} maxLength={300} />
          {!found.length && <Text style={words.empty}>{t.teams.none}</Text>}
          {found.map(x => (
            <View key={x.id} style={words.item}>
              <View style={words.pills}>
                <Text style={words.who}>{x.name}</Text>
                <Badge n={x.members} kind="grey" />
              </View>
              <Text style={words.meta}>{fill(t.teams.leader, { name: x.leader })}</Text>
              {!!x.parent && <Text style={words.meta}>{fill(t.teams.parent, { name: x.parent })}</Text>}
              <Button
                small
                kind="ghost"
                title={x.requested ? t.teams.asked : t.teams.ask}
                disabled={x.requested}
                busy={busy === x.id}
                onPress={() => step(x.id, teamPath(x.id, 'requests'), { note: note.trim() })}
              />
            </View>
          ))}
        </Section>
      )}
    </>
  );
}
