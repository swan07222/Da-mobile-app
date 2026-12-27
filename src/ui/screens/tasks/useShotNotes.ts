import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { t } from '../../../services/i18n';
import { jobs, onJobs } from '../../../services/jobs';
import { shotJobs } from '../../../services/tasks/jobs';
import { pending } from '../../../services/tasks/transfers';

export type ShotNote = { text: string; icon: 'upload' | 'download' };

/** What is on its way now, without how far it is: one text, so it only changes when a job begins or ends */
const moving = () =>
  jobs()
    .filter(j => j.state !== 'over')
    .map(j => `${j.upload ? '+' : '-'}${j.id}`)
    .join('\n');

/**
 * What a shot's row in the list says of its files, by the shot's id: the ZIP on its way, or a transfer that was cut off and
 * waits to go on
 */
export function useShotNotes(org: string): Record<string, ShotNote> {
  const now = useSyncExternalStore(onJobs, moving);
  const [notes, setNotes] = useState<Record<string, ShotNote>>({});
  const read = useCallback(() => {
    const next: Record<string, ShotNote> = {};
    const up = (text: string): ShotNote => ({ text, icon: 'upload' });
    const down = (text: string): ShotNote => ({ text, icon: 'download' });
    try {
      for (const x of pending())
        if (x.org === org)
          next[x.id] =
            x.kind === 'download' ? down(t.zipUnfinished) : up(x.checking ? t.checkWaits : t.uploadUnfinished);
    } catch {
      /* the profile says that the list of transfers cannot be read (account/PendingTransfers.tsx) */
    }
    const [before] = shotJobs(org, '\n').split('\n');
    for (const line of now.split('\n')) {
      const id = line.startsWith(before, 1) ? line.slice(1 + before.length).split(':')[0] : '';
      if (id) next[id] = line[0] === '+' ? up(t.sending) : down(t.downloading);
    }
    setNotes(next);
  }, [org, now]);
  useFocusEffect(read);
  return notes;
}
