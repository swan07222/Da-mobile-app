// One team its leader (or an admin) manages: join requests, inviting by account name, and the members
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { type Account, ApiError } from '../../../services/api';
import {
  isAdmin,
  loadClaims,
  loadMyTeams,
  loadTeam,
  type Member,
  mayInvite,
  needsProof,
  type Proof,
  setCo,
  type TeamDetail,
  teamPath,
  teamStep,
} from '../../../services/features';
import { fill, t } from '../../../services/i18n';
import { Button, confirm, Input, PageScreen, Section, words } from '../../components';
import type { Act, SitePage } from '../../hooks/usePageData';
import { useRemote } from '../../hooks/useRemote';
import { ProofForm } from './Proof';
import { RequestRows } from './Requests';

type Data = TeamDetail & { invite: boolean };

export default function Team({ id, account }: { id: string; account: Account }) {
  const load = useCallback(async (): Promise<Data> => {
    // an admin opens every team, and invites only to those they manage
    const [d, mine] = await Promise.all([loadTeam(id), isAdmin(account) ? loadMyTeams() : null]);
    return { ...d, invite: mayInvite(account, mine?.manages ?? [], id) };
  }, [id, account]);
  const of = useRemote(load);
  return <PageScreen of={of}>{d => <Body id={id} d={d} of={of} admin={isAdmin(account)} />}</PageScreen>;
}

function Body({ id, d, of, admin }: { id: string; d: Data; of: SitePage<Data>; admin: boolean }) {
  const { act, busy } = of;
  const [account, setAccount] = useState('');
  const invite = () => {
    const name = account.trim();
    if (!name) return;
    void act('invite', () => teamStep(teamPath(id, 'invites'), { account: name })).then(done => done && setAccount(''));
  };
  return (
    <>
      {!!d.requests.length && (
        <Section title={`${t.teams.requests} (${d.requests.length})`}>
          <RequestRows list={d.requests} act={act} busy={busy} />
        </Section>
      )}
      {d.invite && (
        <Section title={t.teams.invite}>
          <Input
            placeholder={t.teams.accountName}
            value={account}
            onChangeText={setAccount}
            onSubmitEditing={invite}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={254}
          />
          <Button title={t.teams.send} busy={busy === 'invite'} disabled={!account.trim()} onPress={invite} />
        </Section>
      )}
      {!!d.invites.length && (
        <Section title={t.teams.pendingInvites}>
          {d.invites.map(x => (
            <View key={x.key} style={words.item}>
              <Text style={words.who}>{x.account}</Text>
              <Button
                small
                kind="ghost"
                title={t.teams.withdraw}
                busy={busy === x.key}
                onPress={() => void act(x.key, () => teamStep(teamPath(id, 'invites', x.key, 'cancel')))}
              />
            </View>
          ))}
        </Section>
      )}
      <Section title={`${t.teams.memberList} (${d.members.length})`}>
        {d.members.map(m => (
          <Row key={m.id} team={id} m={m} act={act} busy={busy} say={of.say} admin={admin} />
        ))}
      </Section>
      {!!d.subTeams.length && (
        <Section title={t.teams.subTeams}>
          {d.subTeams.map(x => (
            <View key={x.id} style={words.item}>
              <Text style={words.who}>{x.name}</Text>
              <Text style={words.meta}>
                {`${fill(t.teams.leader, { name: x.leader || '—' })} · ${fill(t.teams.members, { n: x.members })}`}
              </Text>
            </View>
          ))}
        </Section>
      )}
    </>
  );
}

function Row({
  team,
  m,
  act,
  busy,
  say,
  admin,
}: {
  team: string;
  m: Member;
  act: Act;
  busy: string;
  say: SitePage<unknown>['say'];
  admin: boolean;
}) {
  /** The site asks for the admin's password first; the text: why the one typed was refused */
  const [proof, askProof] = useState<string | null>(null);
  const co = (typed?: Proof) =>
    void act(`co${m.id}`, async () => {
      try {
        const text = await setCo(team, m.id, !m.co, typed);
        askProof(null);
        return text;
      } catch (e) {
        if (!needsProof(e)) throw e;
        askProof(typed ? (e as Error).message : '');
        return '';
      }
    });
  const path = (step: string) => teamPath(team, 'members', m.id, step);
  const release = async () => {
    try {
      const claims = await loadClaims(team, m.id);
      if (!claims.length) return say({ kind: 'ok', text: fill(t.teams.noClaims, { name: m.name }) });
      const shots = claims.map(x => x.code).join(', ');
      const skips = claims.some(x => x.uploading) ? `\n${t.teams.releaseSkips}` : '';
      confirm('', fill(t.teams.releaseAsk, { name: m.name, shots }) + skips, {
        text: t.teams.release,
        destructive: true,
        onPress: () => void act(`release${m.id}`, () => teamStep(path('release'))),
      });
    } catch (e) {
      say({ kind: 'bad', text: e instanceof ApiError && e.message !== e.code ? e.message : t.error });
    }
  };
  // removing drops a running upload only when the leader says so
  const remove = (discard: boolean) =>
    confirm('', fill(discard ? t.teams.uploadingAsk : t.teams.removeAsk, { name: m.name }), {
      text: t.teams.remove,
      destructive: true,
      onPress: () =>
        void act(`remove${m.id}`, async () => {
          try {
            return await teamStep(path('remove'), discard ? { discard: '1' } : {});
          } catch (e) {
            if (discard || !(e instanceof ApiError && e.code === 'uploading')) throw e;
            remove(true);
            return '';
          }
        }),
    });
  const tags = [m.lead && t.teams.lead, m.co && t.teams.co, m.reviewer && t.teams.reviewer].filter(Boolean);
  return (
    <View style={words.item}>
      <Text style={words.who}>{m.name}</Text>
      {!!tags.length && <Text style={words.meta}>{tags.join(' · ')}</Text>}
      {/* (a leader has a co-admin's powers already) */}
      {admin && !m.lead && proof === null && (
        <Button
          small
          kind="ghost"
          title={m.co ? t.teams.unmakeCo : t.teams.makeCo}
          busy={busy === `co${m.id}`}
          onPress={() => co()}
          style={{ alignSelf: 'flex-start' }}
        />
      )}
      {proof !== null && (
        <ProofForm
          what={fill(m.co ? t.teams.unmakeCoAsk : t.teams.makeCoAsk, { name: m.name })}
          wrong={proof}
          busy={busy === `co${m.id}`}
          send={co}
          cancel={() => askProof(null)}
        />
      )}
      {m.canManage && (
        <View style={words.pills}>
          <Button
            small
            kind="ghost"
            title={m.reviewer ? t.teams.unmakeReviewer : t.teams.makeReviewer}
            busy={busy === `reviewer${m.id}`}
            onPress={() =>
              void act(`reviewer${m.id}`, async () => {
                await teamStep(path('reviewer'), { on: m.reviewer ? '' : '1' });
                return '';
              })
            }
          />
          <Button small kind="ghost" title={t.teams.release} busy={busy === `release${m.id}`} onPress={release} />
          <Button
            small
            kind="danger"
            title={t.teams.remove}
            busy={busy === `remove${m.id}`}
            onPress={() => remove(false)}
          />
        </View>
      )}
    </View>
  );
}
