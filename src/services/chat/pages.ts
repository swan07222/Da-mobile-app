import { api, sessionId } from '../api';
import { hearFileLimit } from './fileLimit';

/** Reads the pages of a conversation for the person signed in now */
export function pagesOf(id: string) {
  const session = sessionId();
  return async (query: string) => hearFileLimit(await api<unknown>('/chat/api/c/' + id + '/messages' + query), session);
}
