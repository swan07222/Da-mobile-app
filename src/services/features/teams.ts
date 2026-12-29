// Teams: the site's /api/v1 answers and what the screens decide from them. The site checks every step again; nothing here
// grants anything.
import { api, post } from '../api';

type TeamBrief = { id: string; name: string; section: string; leader: string; parent: string };
export type FoundTeam = TeamBrief & { members: number; requested: boolean };
export type JoinRequest = { id: string; teamId: string; team: string; name: string; note: string; at: string };
export type MyTeams = {
  team: TeamBrief | null;
  canJoin: boolean;
  admin: boolean;
  requests: Omit<JoinRequest, 'name'>[];
  invites: { teamId: string; team: string; by: string; at: string }[];
  manages: (TeamBrief & { pending: number })[];
  /** Join requests this person may answer */
  pending: number;
};
export type Member = { id: string; name: string; lead: boolean; co: boolean; reviewer: boolean; canManage: boolean };
export type TeamDetail = {
  team: TeamBrief;
  members: Member[];
  invites: { key: string; account: string; at: string; by: string }[];
  requests: JoinRequest[];
  subTeams: { id: string; name: string; leader: string; members: number }[];
};
type Claim = { id: string; code: string; uploading: boolean };

export const teamPath = (teamId: string, ...rest: string[]) =>
  ['/api/v1/teams', teamId, ...rest].map((x, i) => (i ? encodeURIComponent(x) : x)).join('/');
export const loadMyTeams = () => api<MyTeams>('/api/v1/teams/mine');
export const findTeams = async (q: string) =>
  (await api<{ teams: FoundTeam[] }>(`/api/v1/teams?q=${encodeURIComponent(q.trim())}`)).teams;
export const loadTeam = (id: string) => api<TeamDetail>(teamPath(id));
export const loadClaims = async (teamId: string, id: string) =>
  (await api<{ claims: Claim[] }>(teamPath(teamId, 'members', id, 'claims'))).claims;
/** A step on a team; resolves with what the site says happened (invited, already invited, …), rejects with why not */
export async function teamStep(path: string, data?: unknown) {
  return (await post<{ message?: string }>(path, data)).message || '';
}
/** Join requests and invitations waiting for this person */
export const teamWaiting = (m: MyTeams | null) => (m ? m.pending + m.invites.length : 0);
