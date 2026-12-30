import { useCallback, useEffect, useState } from 'react';
import { chatError } from '../../../services/chat/errors';
import { inviteTo, loadMyTeams, type MyTeams } from '../../../services/features';
import { t, w } from '../../../services/i18n';
import { menu, tell } from '../../components';
import { loadPeople } from './conversationData';

/**
 * The menu of a chat of two: "Invite to <team>" for each team this person manages. null: nothing to offer (no such team, a group,
 * or a client, who joins no team). peer: the other one; '' in a group or channel
 */
export function useInvite(peer: string, name: string): (() => void) | null {
  const [offer, setOffer] = useState<{ peer: string; teams: MyTeams['manages'] } | null>(null);
  useEffect(() => {
    if (!peer) return;
    let live = true;
    loadMyTeams()
      .then(async ({ manages: teams }) => {
        if (!teams.length) return;
        const person = (await loadPeople()).people.find(p => p.id === peer);
        if (live && !person?.groups.some(g => g.kind === 'client')) setOffer({ peer, teams });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [peer]);
  const teams = offer?.peer === peer ? offer.teams : null;
  const open = useCallback(() => {
    const invite = (teamId: string) =>
      inviteTo(teamId, peer).then(
        said => said && tell(said),
        e => tell(chatError(e)),
      );
    menu(
      name,
      undefined,
      (teams ?? []).map(x => ({ text: w('chat.team.inviteTo', { team: x.name }), onPress: () => void invite(x.id) })),
      t.cancel,
    );
  }, [teams, peer, name]);
  return teams && open;
}
