import { useEffect, useRef, useState } from 'react';
import { fileErrorText } from '../../../services/fileErrors';
import { download, localFile, share } from '../../../services/files';
import { useAlive } from '../../hooks/useAlive';

/** Downloads the files of a brief, one at a time, and offers each to the phone's apps. getting: the one under way, p 0..1 */
export function useBriefFiles(id: string, base: string, onFail: (text: string) => void) {
  const [getting, setGetting] = useState<{ key: string; p: number } | null>(null);
  const alive = useAlive();
  const downloading = useRef<AbortController | null>(null);
  useEffect(() => () => downloading.current?.abort(), []);

  async function getFile(kind: string, f: { idx: number; name: string }) {
    const key = `${kind}-${f.idx}`;
    if (downloading.current) return;
    const ctrl = new AbortController();
    downloading.current = ctrl;
    setGetting({ key, p: 0 });
    try {
      const file = await download(
        `${base}/file/${kind}/${f.idx}?dl=1`,
        localFile(['briefs', id], `${kind}-${f.idx}-${f.name}`),
        p => alive.current && setGetting({ key, p }),
        ctrl.signal,
      );
      if (alive.current && !ctrl.signal.aborted) await share(file, f.name);
    } catch (e) {
      if (alive.current) onFail(fileErrorText(e));
    }
    downloading.current = null;
    if (alive.current) setGetting(null);
  }
  return { getting, getFile };
}

export type BriefFiles = ReturnType<typeof useBriefFiles>;
