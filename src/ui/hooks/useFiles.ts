import { fetchFile } from '../../services/fetchFile';
import type { Route } from '../../services/notify';
import { useJobs } from './useJobs';

/**
 * The site's files on one screen, by the beginning of their jobs' names. get fetches one: it goes on when the screen is left,
 * and is offered once it is here (useJobs.ts). title and to: what it belongs to, and where that is shown
 */
export function useFiles(prefix: string, title: string, to: Route | null) {
  const list = useJobs(prefix);
  return {
    job: (key: string) => list.find(j => j.id === prefix + key),
    get(key: string, path: string, name: string, size?: number) {
      void fetchFile({ id: prefix + key, title, name, to }, path, ['files', prefix, key], size);
    },
  };
}
