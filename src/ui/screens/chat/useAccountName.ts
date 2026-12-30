import { useEffect, useState } from 'react';
import { ApiError } from '../../../services/api';
import { ACCOUNT_LETTERS, findAccount } from '../../../services/features';
import { w } from '../../../services/i18n';

const TYPING_MS = 400;

/**
 * Who has exactly the account name that was typed: the site is asked (the lists show no account names), once the typing stops.
 * busy: not known yet; error: why it could not be asked
 */
export function useAccountName(typed: string) {
  const account = typed.trim();
  const [found, setFound] = useState({ account: '', id: '', error: '' });
  const asks = [...account].length >= ACCOUNT_LETTERS;
  useEffect(() => {
    if (!asks) return;
    let live = true;
    const timer = setTimeout(() => {
      findAccount(account).then(
        id => live && setFound({ account, id, error: '' }),
        e =>
          live &&
          setFound({
            account,
            id: '',
            error: e instanceof ApiError && e.status === 429 ? w('chat.store.tooManySearches') : '',
          }),
      );
    }, TYPING_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [account, asks]);
  const known = found.account === account;
  return { id: known && asks ? found.id : '', error: known && asks ? found.error : '', busy: asks && !known };
}
