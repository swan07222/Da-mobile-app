// Cards in chats: team invitations, join requests and posted projects
import type { Kind } from './hall';
import { teamPath } from './teams';

export type TeamCard = {
  type: 'invite' | 'request';
  teamId: string;
  id: string;
  team: string;
  state: 'open' | 'accepted' | 'declined' | 'expired' | 'closed';
  canAnswer: boolean;
  canCancel: boolean;
  note: string;
};
type HallCard = {
  type: 'hall';
  id: string;
  /** Absent until the site has filled the card */
  state?: 'open' | 'closed' | 'deleted';
  title?: string;
  kind?: Kind;
  replyBy?: string;
};
export type Card = TeamCard | HallCard;
export type CardStep = 'accept' | 'decline' | 'cancel';

/** What this reader may still press on a team card */
export function cardSteps(card: TeamCard): CardStep[] {
  if (card.state !== 'open') return [];
  return [
    ...(card.canAnswer ? (['accept', 'decline'] as const) : []),
    ...(card.canCancel ? (['cancel'] as const) : []),
  ];
}
export function cardPath(card: TeamCard, step: CardStep) {
  return card.type === 'invite'
    ? `/api/v1/teams/invites/${encodeURIComponent(card.teamId)}/${step}`
    : teamPath(card.teamId, 'requests', card.id, step);
}
