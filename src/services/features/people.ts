import { post } from '../api';

/** The person with exactly this account name, among those one may message; '' when there is none */
export const findAccount = async (account: string) =>
  (await post<{ id: string }>('/chat/api/find', { account: account.trim() })).id;
