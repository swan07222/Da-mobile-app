import { useCallback, useRef, useState } from 'react';
import { errorText, postForm, serverFailed } from '../../../services/api';
import { t } from '../../../services/i18n';
import type { Message } from '../../../services/jobs';
import type { WorkTab } from '../../../services/notify';
import type { useAlive } from '../../hooks/useAlive';

/** Sends one of the workbench's forms about the shot (take, give up, withdraw, appeal) */
export type ShotForm = (name: string, path: string, fields: Record<string, string>) => Promise<void>;

/**
 * What the person does with a shot, one thing at a time, and what the site said to it. The lock is a ref, so a second tap in
 * the same frame waits. say, act and form stay the same functions, so a memoized part of the screen is not redrawn for them.
 */
export function useShotForms(tab: WorkTab, load: () => Promise<void>, alive: ReturnType<typeof useAlive>) {
  const lock = useRef(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<Message | null>(null);
  const say = useCallback(
    (m: Message | null) => {
      if (alive.current) setMsg(m);
    },
    [alive],
  );
  const act = useCallback(
    async (name: string, step: () => Promise<void>) => {
      if (lock.current) return;
      lock.current = true;
      setBusy(name);
      say(null);
      try {
        await step();
      } catch (e) {
        say({ kind: 'bad', text: errorText(e, t.network, serverFailed(e) ? t.serverError : t.error) });
      } finally {
        lock.current = false;
        if (alive.current) setBusy('');
      }
    },
    [alive, say],
  );
  /** The site's answer (?msg / ?err) is shown at the top, and the shot is read again */
  const form: ShotForm = useCallback(
    (name, path, fields) =>
      act(name, async () => {
        const res = await postForm(`${path}?tab=${tab}`, fields);
        say({ kind: 'ok', text: res.ok || res.message || t.submitted });
        await load();
      }),
    [act, say, tab, load],
  );
  return { busy, msg, say, act, form };
}
