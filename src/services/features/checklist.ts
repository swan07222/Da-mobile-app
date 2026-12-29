// The newcomer checklist
import { api } from '../api';
import { type Route, routeOf } from '../notify';

export type Step = {
  key: string;
  state: 'done' | 'current' | 'locked';
  stateLabel: string;
  title: string;
  body: string;
  note: string;
  href: string;
  action: string;
  guide: string;
  guideLabel: string;
};
export type Checklist = {
  show: boolean;
  complete: boolean;
  title?: string;
  progress?: string;
  done: number;
  total: number;
  tutorials?: string;
  steps: Step[];
};
export const loadChecklist = () => api<Checklist>('/api/v1/onboarding');
export const TOOL_PATH = '/work/tasker-kit.zip';
/** Where a step's button leads in the app; 'tool': the packing tool is downloaded; null: nowhere */
export function stepTarget(step: Pick<Step, 'key' | 'href'>): Route | 'tool' | null {
  if (step.key === 'team') return { name: 'Teams' };
  if (step.key.startsWith('trial')) return { name: 'Trials' };
  if (step.href === TOOL_PATH) return 'tool';
  return routeOf(step.href);
}
