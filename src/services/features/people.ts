import { post } from '../api';

/** The site is asked from this many letters on: every question counts towards its limit */
export const ACCOUNT_LETTERS = 3;
/** The person with exactly this account name, among those one may message; '' when there is none */
export const findAccount = async (account: string) =>
  (await post<{ id: string }>('/chat/api/find', { account: account.trim() })).id;
