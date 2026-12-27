import { useState } from 'react';
import { chatError } from '../../../services/chat/errors';

/** One press at a time that asks the site: busy names the one that is running ('' for none), error says why the last failed */
export function useAct() {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  async function act(key: string, job: () => Promise<unknown>) {
    setBusy(key);
    setError('');
    try {
      await job();
    } catch (e) {
      setError(chatError(e));
    }
    setBusy('');
  }
  return { busy, error, setError, act };
}
