import { chatFile, type Msg } from '../../../services/chat/messages';
import { fetchFile } from '../../../services/fetchFile';
import { useJobs } from '../../hooks/useJobs';

/** Fetches a message's file, which goes on when the chat is left, and offers it once it is here */
export function useOpenFile(id: string, title: string) {
  useJobs(`chat:${id}:`);
  return (m: Msg) => {
    if (!m.file) return;
    const { name, size } = m.file;
    void fetchFile(
      { id: chatFile(id, m.seq), title, name, to: { name: 'Chat', params: { id, title, seq: m.seq } } },
      `/chat/files/${encodeURIComponent(id)}/${m.seq}`,
      ['chat', id, String(m.seq)],
      size,
    );
  };
}
