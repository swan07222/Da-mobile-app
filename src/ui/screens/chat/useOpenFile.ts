import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';
import type { Msg } from '../../../services/chat/messages';
import { fileErrorText } from '../../../services/fileErrors';
import { download, localFile, share } from '../../../services/files';

/** Downloads a message's file with the sign-in and shares it to the app that opens it; leaving the chat stops the downloads */
export function useOpenFile(id: string) {
  const downloads = useRef(new Map<number, AbortController>());
  useEffect(() => {
    const active = downloads.current;
    return () => {
      for (const ctrl of active.values()) ctrl.abort();
    };
  }, []);
  return async function openFile(m: Msg) {
    // A second tap while it is on its way: one download, or both would write the same file.
    if (!m.file || downloads.current.has(m.seq)) return;
    const ctrl = new AbortController();
    downloads.current.set(m.seq, ctrl);
    try {
      const target = localFile(['chat', id, String(m.seq)], `${m.seq}-${m.file.name}`);
      const f = await download(`/chat/files/${id}/${m.seq}`, target, undefined, ctrl.signal);
      if (ctrl.signal.aborted) return;
      await share(f, m.file.name);
    } catch (e) {
      if (!ctrl.signal.aborted) Alert.alert(fileErrorText(e));
    } finally {
      downloads.current.delete(m.seq);
    }
  };
}
