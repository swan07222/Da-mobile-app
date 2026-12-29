// Trial clips: one's own, and what a leader may do with those of the team
import { api } from '../api';
import { teamStep } from './teams';

type TrialStatus = 'passed' | 'trying' | 'notStarted' | 'failed' | 'archived' | 'withdrawn' | 'none';
type Level = { level: string; zh: string; en: string };
type ClipState = 'todo' | 'doing' | 'pending' | 'team' | 'rejected' | 'approved';
type Trial = Level & {
  status: TrialStatus;
  given: number;
  approved: number;
  pass: number;
  reason: string;
};
export type MyTrials = {
  trials: (Trial & { note: string; clips: { id: string; code: string; state: ClipState; note: string }[] })[];
  needed: (Level & { note: string })[];
};
export type TeamTrials = {
  levels: (Level & { note: string })[];
  members: { id: string; name: string; teamId: string; team: string; trials: Trial[] }[];
};
export const loadMyTrials = () => api<MyTrials>('/api/v1/trials/mine');
/** null: this person manages no team */
export const loadTeamTrials = () =>
  api<TeamTrials>('/api/v1/trials/team').catch(e => {
    if ((e as { status?: number })?.status === 403) return null;
    throw e;
  });
export const trialStep = (step: 'release' | 'withdraw' | 'end', person: string, level: string, reason = '') =>
  teamStep(`/api/v1/trials/${step}`, { person, level, ...(reason ? { reason } : {}) });

/** What a leader may do with one member's trial of a level */
export function trialSteps(trial: Trial | undefined): ('release' | 'withdraw' | 'end')[] {
  if (!trial) return ['release'];
  // passed for good; failed is reopened by an admin alone
  if (trial.status === 'passed' || trial.status === 'failed') return [];
  return trial.given && (trial.status === 'trying' || trial.status === 'notStarted')
    ? ['withdraw', 'end']
    : ['release'];
}
/** The workbench list a trial clip is on */
export const clipTab = (state: ClipState) =>
  state === 'rejected'
    ? 'fix'
    : state === 'approved'
      ? 'approved'
      : state === 'pending' || state === 'team'
        ? 'review'
        : 'todo';
