import { useState } from 'react';
import { errorText } from '../../../services/api';
import { t } from '../../../services/i18n';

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
      setError(errorText(e, t.network));
    }
    setBusy('');
  }
  return { busy, error, setError, act };
}
