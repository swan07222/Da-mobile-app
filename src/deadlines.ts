import type { Mine } from './tasks/workbench';

export type Reminder = { org: string; kind: 'halfPayAt' | 'releaseAt' | 'fixAt'; at: number };

export function nextReminder(groups: Record<string, Mine | null>, now: number): Reminder | null {
  let next: Reminder | null = null;
  for (const [org, mine] of Object.entries(groups)) {
    if (!mine) continue;
    for (const kind of ['releaseAt', 'fixAt', 'halfPayAt'] as const) {
      const at = mine[kind];
      if (at && at > now && at <= now + 30 * 60000 && (!next || at < next.at)) {
        next = { org, kind, at };
      }
    }
  }
  return next;
}
