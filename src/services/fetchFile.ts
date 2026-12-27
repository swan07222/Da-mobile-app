// One file of the site to the phone, as a job that goes on when the screen is left (services/jobs.ts): a brief's document, a
// file in a chat, a project's guide … It is a copy in the cache, which the phone may empty; a shot's ZIP is kept (tasks/jobs.ts).
import { fileErrorText } from './fileErrors';
import { download, localFile } from './files';
import { type Job, needsNotice, type Outcome, runJob } from './jobs';

/** folder: the file's own place, so two files of one name never meet. size: what the site says of it */
export function fetchFile(
  about: Pick<Job, 'id' | 'title' | 'name' | 'to'>,
  path: string,
  folder: string[],
  size?: number,
  failed: (e: unknown) => Outcome = e => ({ message: { kind: 'bad', text: fileErrorText(e) } }),
) {
  return runJob(
    { ...about, upload: false },
    {
      awake: needsNotice(size),
      step: async s => ({
        message: null,
        file: await download(path, localFile(folder, about.name), s.progress, s.signal),
      }),
      failed: (e, stopped) => (stopped ? { message: null } : failed(e)),
    },
  );
}
