import type { File } from 'expo-file-system';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { ApiError, checkSession, errorText, readJson, request, sessionId } from '../../../services/api';
import { beginTransfer, waitForForeground } from '../../../services/background';
import { reportFailure } from '../../../services/diagnostics';
import { download, type ExpectedFile, localFile, matches, share } from '../../../services/files';
import { t, w } from '../../../services/i18n';
import { downloadZip } from '../../../services/tasks/download';
import { discard, startDownload, type TaskRef } from '../../../services/tasks/transfers';
import type { RowData } from '../../../services/tasks/workbench';
import type { useAlive } from '../../hooks/useAlive';
import type { Message } from './useJob';

/** Downloads of one shot: checked with the site first, brought to the phone, then opened or shared */
export function useTaskDownload({
  taskRef,
  base,
  row,
  taskFile,
  lock,
  alive,
  say,
  onGone,
  onSaved,
  onOpened,
}: {
  taskRef: TaskRef;
  base: string;
  row: RowData | null;
  taskFile: (row: RowData) => File;
  lock: RefObject<boolean>;
  alive: ReturnType<typeof useAlive>;
  say: (m: Message | null) => void;
  onGone: () => void;
  onSaved: (file: File) => void;
  onOpened: () => void;
}) {
  const { org, id } = taskRef;
  const [dl, setDl] = useState<{ name: string; pct: number; retryIn?: number } | null>(null);
  const downloading = useRef<AbortController | null>(null);
  useEffect(() => () => downloading.current?.abort(), []);

  /** A download of the shot (task ZIP, deliverable, comparison…): checked first like the site (can-download), then shared */
  async function fetchFile(path: string, name: string, task: boolean, cached?: File) {
    say(null);
    const session = sessionId();
    if (lock.current) return;
    lock.current = true;
    const ctrl = new AbortController();
    downloading.current = ctrl;
    const expected: ExpectedFile = {};
    let stored = false;
    let lease: Awaited<ReturnType<typeof beginTransfer>> | undefined;
    setDl({ name, pct: 0 });
    try {
      if (task) {
        // the same check the website makes first: may this person download it now (it takes the shot when nobody has it)
        const can = await request(`${base}/can-download.json`, { signal: ctrl.signal });
        const b = (await readJson(can)) ?? {};
        checkSession(session);
        if (!can.ok || b.ok !== true) {
          if (b.gone) onGone();
          throw new Error(typeof b.error === 'string' ? b.error : w('page.org-work.downloadNotPossible'));
        }
        if (b.exact) expected.size = b.size;
        stored = b.exact === true;
        if (b.sha256) expected.sha256 = b.sha256;
        if (cached?.exists && row?.claim === 'mine' && (await matches(cached, expected))) {
          checkSession(session);
          if (ctrl.signal.aborted) return;
          if ((await waitForForeground(ctrl.signal)) && alive.current) {
            checkSession(session);
            await share(cached, name);
          }
          if (alive.current) setDl(null);
          return;
        }
      }
      if (!alive.current) return;
      const target = task && row ? taskFile(row) : localFile(['tasks', org, id, path], name);
      const entry = task ? startDownload(taskRef, name) : null;
      lease = await beginTransfer(ctrl, false, task);
      checkSession(session);
      let lastPercent = 0;
      const onProgress = (p: number) => {
        if (!alive.current) return;
        const pct = Math.floor(p * 100);
        if (lastPercent === pct) return;
        lastPercent = pct;
        lease?.progress(pct);
        setDl({ name, pct });
      };
      const onRetry = (retryIn: number) => {
        const pct = Math.max(0, lastPercent);
        lastPercent = -1; // the next progress takes the notice away, also at the same percent
        if (alive.current) setDl({ name, pct, retryIn });
      };
      const f = task
        ? await downloadZip(`${base}/${path}`, target, { signal: ctrl.signal, expected, stored, onProgress, onRetry })
        : await download(`${base}/${path}`, target, onProgress, ctrl.signal, expected);
      checkSession(session);
      if (entry) discard(entry);
      lease.finish();
      if (!alive.current) return;
      if (task) onSaved(f);
      setDl(null);
      if (!(await waitForForeground(ctrl.signal)) || !alive.current) return;
      checkSession(session);
      if (task) onOpened();
      await share(f, name);
    } catch (e) {
      if (ctrl.signal.aborted) {
        if (task) say({ kind: 'warn', text: t.pendingZip });
        return;
      }
      reportFailure('download', e, session);
      say({
        kind: 'bad',
        text:
          e instanceof Error && e.message && !(e instanceof ApiError)
            ? e.message
            : errorText(e, t.network, w('page.org-work.downloadFailedTryAgain')),
      });
    } finally {
      lease?.finish(true);
      downloading.current = null;
      lock.current = false;
      if (alive.current) setDl(null);
    }
  }

  return { dl, fetchFile, stopDownload: () => downloading.current?.abort() };
}
