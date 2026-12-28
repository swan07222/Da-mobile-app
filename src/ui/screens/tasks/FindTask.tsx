// A shot opened from a notice or a chat card, whose link (/work/shot/ID) does not say which work group has it: the site is
// asked, then the shot opens as from the list. For a shot that is on no workbench of this person, the site's own page opens in
// the app instead: it knows where they see it (the review desk, the project).
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { errorText, serverFailed } from '../../../services/api';
import { t } from '../../../services/i18n';
import type { Stack } from '../../../services/notify';
import { locateTask } from '../../../services/tasks/workbench';
import { Empty } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import Task from './Task';

export function FindTask({ id, navigation }: { id: string; navigation: NativeStackNavigationProp<Stack, 'Task'> }) {
  const [place, setPlace] = useState<Awaited<ReturnType<typeof locateTask>>>(null);
  const [error, setError] = useState('');
  const alive = useAlive();
  const look = useCallback(async () => {
    setError('');
    try {
      const found = await locateTask(id);
      if (!alive.current) return;
      if (found) setPlace(found);
      else navigation.replace('Site', { path: `/work/shot/${encodeURIComponent(id)}`, title: '' });
    } catch (e) {
      if (alive.current) setError(errorText(e, t.network, serverFailed(e) ? t.serverError : t.error));
    }
  }, [id, alive, navigation]);
  useEffect(() => {
    void look();
  }, [look]);
  if (place) return <Task {...place} id={id} navigation={navigation} />;
  if (error) return <Empty title={error} action={t.retry} onAction={look} />;
  return <Empty busy />;
}
