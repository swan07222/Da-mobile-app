// Teams: the site's /api/v1 answers and what the screens decide from them. The site checks every step again; nothing here
// grants anything.
import { type Account, ApiError, api, post } from '../api';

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
/** Asks a person into a team one manages; the site says whether they were asked already, or why they cannot be */
export const inviteTo = (teamId: string, accountId: string) => teamStep(teamPath(teamId, 'invites'), { accountId });
/** An admin's password, and the code of the two-step sign-in when theirs is on */
export type Proof = { password: string; otp?: string };
/**
 * Admins: makes a member co-admin of the team or takes it back. The site lets it through for some minutes after the password was
 * entered, and asks for it otherwise (needsProof)
 */
export const setCo = (teamId: string, id: string, on: boolean, proof?: Proof) =>
  teamStep(teamPath(teamId, 'members', id, 'co'), { on: on ? '1' : '', ...proof });
export const needsProof = (e: unknown) => e instanceof ApiError && e.code === 'password-required';
/** What an admin may do in the teams: set co-admins anywhere, and invite where they manage (super admins: everywhere) */
export const isAdmin = (a: Pick<Account, 'roles'>) => a.roles.some(r => r === 'admin' || r === 'superadmin');
export const mayInvite = (a: Pick<Account, 'roles'>, manages: { id: string }[], teamId: string) =>
  !isAdmin(a) || a.roles.includes('superadmin') || manages.some(x => x.id === teamId);
/** Join requests and invitations waiting for this person */
export const teamWaiting = (m: MyTeams | null) => (m ? m.pending + m.invites.length : 0);
