import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';
import { waitForForeground } from '../../services/background';
import { forgetJob, type Job, jobs, onJobs } from '../../services/jobs';
import { offerFile } from '../components/fileMenu';

/** One job as it stands, for the thing it is about; undefined: none */
export const useJob = (id: string) => useSyncExternalStore(onJobs, () => jobs().find(j => j.id === id));

const same = (a: Job[], b: Job[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * The jobs whose name begins with this, as they go on. A screen that shows them has told what is over: it is forgotten when
 * the screen closes. A file that arrives while the screen is open is offered at once.
 */
export function useJobs(prefix: string): Job[] {
  const last = useRef<Job[]>([]);
  const read = useCallback(() => {
    const now = jobs().filter(j => j.id.startsWith(prefix));
    // the same array while nothing here changed: other jobs do not redraw this screen
    if (!same(now, last.current)) last.current = now;
    return last.current;
  }, [prefix]);
  const mine = useSyncExternalStore(onJobs, read);
  useEffect(
    () => () => {
      for (const j of jobs()) if (j.state === 'over' && j.id.startsWith(prefix)) forgetJob(j.id);
    },
    [prefix],
  );
  const arrived = mine.find(j => j.state === 'over' && j.file);
  useEffect(() => {
    if (!arrived?.file) return;
    const { id, file, name } = arrived;
    const ctrl = new AbortController();
    void waitForForeground(ctrl.signal).then(here => {
      if (!here) return;
      forgetJob(id);
      void offerFile(file, name);
    });
    return () => ctrl.abort();
  }, [arrived]);
  return mine;
}
