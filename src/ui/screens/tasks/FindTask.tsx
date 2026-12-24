// A shot opened from a notice or a chat card, whose link (/work/shot/ID) does not say which work group has it: the site is
// asked, then the shot opens as from the list. Shots that are on no workbench of this person open in the phone's browser.
import { type ComponentProps, useCallback, useEffect, useState } from 'react';
import { errorText } from '../../../services/api';
import { t } from '../../../services/i18n';
import { locateTask } from '../../../services/tasks/workbench';
import { Empty, openOnSite } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import Task from './Task';

export function FindTask({ id, navigation }: Pick<ComponentProps<typeof Task>, 'id' | 'navigation'>) {
  const [place, setPlace] = useState<Awaited<ReturnType<typeof locateTask>> | undefined>();
  const [error, setError] = useState('');
  const alive = useAlive();
  const look = useCallback(async () => {
    setError('');
    try {
      const found = await locateTask(id);
      if (alive.current) setPlace(found);
    } catch (e) {
      if (alive.current) setError(errorText(e, t.network, t.error));
    }
  }, [id, alive]);
  useEffect(() => {
    void look();
  }, [look]);
  if (place) return <Task {...place} id={id} navigation={navigation} />;
  if (error) return <Empty title={error} action={t.retry} onAction={look} />;
  if (place === undefined) return <Empty busy />;
  return (
    <Empty
      title={t.onWebsite}
      action={t.openInBrowser}
      onAction={() => openOnSite(`/work/shot/${encodeURIComponent(id)}`)}
    />
  );
}
