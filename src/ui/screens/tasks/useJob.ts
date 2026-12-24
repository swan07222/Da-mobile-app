import { useCallback, useRef, useState } from 'react';
import { errorText } from '../../../services/api';
import { t } from '../../../services/i18n';
import type { useAlive } from '../../hooks/useAlive';

export type Message = { kind: 'ok' | 'bad' | 'warn'; text: string; detail?: string };

/**
 * One thing at a time on a shot: a form, a download or an upload. The lock is a ref, so a second tap in the same frame waits.
 * say and act stay the same functions, so a memoized part of the screen is not redrawn for them.
 */
export function useJob(alive: ReturnType<typeof useAlive>) {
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
        say({ kind: 'bad', text: errorText(e, t.network, t.error) });
      } finally {
        lock.current = false;
        if (alive.current) setBusy('');
      }
    },
    [alive, say],
  );
  return { lock, busy, msg, say, act };
}
