import * as DocumentPicker from 'expo-document-picker';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { ApiError, checkSession, errorText, sessionId } from '../../../services/api';
import { beginTransfer, waitForForeground } from '../../../services/background';
import { reportFailure } from '../../../services/diagnostics';
import { discardUpload } from '../../../services/files';
import { fmtBytes } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import {
  discard,
  lookup,
  prepare,
  record,
  restore,
  type TaskRef,
  type Transfer,
} from '../../../services/tasks/transfers';
import { pollReceipt, Stopped, uploadResult } from '../../../services/tasks/upload';
import type { useAlive } from '../../hooks/useAlive';
import type { Message } from './useJob';

/**
 * The upload of the finished ZIP with the site's own messages: resumable (tasks/upload.ts), kept on the phone until the site
 * has checked it (tasks/transfers.ts), and picked up again when the shot is opened later.
 */
export function useTaskUpload({
  taskRef,
  lock,
  alive,
  onChecked,
}: {
  taskRef: TaskRef;
  lock: RefObject<boolean>;
  alive: ReturnType<typeof useAlive>;
  onChecked: () => void;
}) {
  const { org, id } = taskRef;

  const [pick, setPick] = useState<{ uri: string; name: string; size: number; modified: number } | null>(null);
  useEffect(() => () => discardUpload(pick?.uri), [pick?.uri]);
  const [saved, setSaved] = useState<Transfer | null>(null);

  const [up, setUp] = useState<{ pct: number } | null>(null);
  const [upMsg, setUpMsg] = useState<Message | null>(null);

  const stop = useRef<AbortController | null>(null);
  const checking = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      stop.current?.abort();
      checking.current?.abort();
    },
    [],
  );

  /** An upload begun earlier: its file and where it stood. Returns whether there is one */
  function recall() {
    const upload = lookup(taskRef, 'upload');
    if (!upload) return false;
    setSaved(upload);
    const copy = restore(upload);
    if (copy) setPick(copy);
    if (!copy && !upload.checking) setUpMsg({ kind: 'warn', text: t.missingZip });
    else if (upload.received && !upload.checking)
      setUpMsg({ kind: 'warn', text: resuming(upload.received, upload.size) });
    return true;
  }

  async function choose() {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream', '*/*'],
      copyToCacheDirectory: true,
    }).catch(() => null);
    if (!alive.current) return discardUpload(res?.assets?.[0]?.uri);
    if (!res) {
      setUpMsg({ kind: 'bad', text: t.storageError });
      return;
    }
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    if (!/\.zip$/i.test(a.name)) {
      discardUpload(a.uri);
      setUpMsg({ kind: 'bad', text: w('workbench.QuickUpload.notAZipFile', { name: a.name }) });
      return;
    }
    setUpMsg(null);
    setPick({ uri: a.uri, name: a.name, size: a.size || 0, modified: a.lastModified || 0 });
  }

  async function send() {
    if (!pick || up || lock.current || saved?.checking) return;
    lock.current = true;
    const ctrl = new AbortController();
    stop.current = ctrl;
    setUpMsg(null);
    setUp({ pct: 0 });
    let done = 0;
    const total = pick.size || 1;
    let staged = false;
    let lease: Awaited<ReturnType<typeof beginTransfer>> | undefined;
    const session = sessionId();
    try {
      lease = await beginTransfer(ctrl, true);
      checkSession(session);
      const entry = await prepare(taskRef, pick);
      checkSession(session);
      const copy = restore(entry);
      if (!copy) throw new Error('Missing copy');
      staged = true;
      if (!alive.current) return;
      setSaved(entry);
      setPick(copy);
      const end = await uploadResult(
        org,
        id,
        copy,
        ctrl.signal,
        p => {
          if (!alive.current) return;
          done = p.received;
          if (done !== entry.received) {
            entry.received = done;
            record(entry);
          }
          const pct = p.total ? Math.min(100, Math.floor((p.received / p.total) * 100)) : 0;
          lease?.progress(pct);
          setUp({ pct });
          if (p.retryIn) setUpMsg({ kind: 'warn', text: w('workbench.QuickUpload.droppedWaiting', { s: p.retryIn }) });
          else if (p.resumedFrom)
            setUpMsg({
              kind: 'ok',
              text: resuming(p.resumedFrom, p.total),
            });
          else setUpMsg(m => (m?.kind === 'warn' ? null : m));
        },
        uploadId => {
          // Persist the receipt before /finish so a lost reply cannot cause a second submission.
          const receipt = { ...entry, checking: uploadId };
          record(receipt);
          setSaved(receipt);
        },
      );
      lease.finish();
      if ((await waitForForeground(ctrl.signal)) && alive.current) {
        checkSession(session);
        await checkResult({ ...entry, checking: end.id }, end);
      }
    } catch (e) {
      if (!(e instanceof Stopped)) reportFailure('upload', e, session);
      const text = staged ? failureText(e, Math.floor((done / total) * 100)) : t.storageError;
      if (alive.current) setUpMsg({ kind: e instanceof Stopped ? 'warn' : 'bad', text });
    } finally {
      lease?.finish(staged);
      stop.current = null;
      lock.current = false;
      if (alive.current) setUp(null);
    }
  }

  async function checkResult(entry: Transfer, initial?: { state: string; ok?: boolean; text?: string }) {
    if (!entry.checking || checking.current) return;
    const ctrl = new AbortController();
    checking.current = ctrl;
    const session = sessionId();
    setUp({ pct: 100 });
    setUpMsg({ kind: 'ok', text: w('workbench.QuickUpload.receivedChecking') });
    try {
      const result = await pollReceipt(org, id, entry.checking, ctrl.signal, initial);
      if (!alive.current || ctrl.signal.aborted) return;
      checkSession(session);
      if (result.state === 'receiving') {
        const pending = { ...entry, checking: undefined };
        record(pending);
        setSaved(pending);
        setUpMsg({ kind: 'warn', text: w('workbench.QuickUpload.cancelledResume') });
        return;
      }
      if (result.state === 'queued' || result.state === 'checking') return;
      if (!['done', 'failed', 'refused'].includes(result.state)) throw new Error('Unknown upload state');
      const passed = result.state === 'done' && result.ok;
      setUpMsg({
        kind: passed ? 'ok' : 'bad',
        text: passed ? w('workbench.QuickUpload.uploadPassedPlain') : w('workbench.QuickUpload.uploadRefusedPlain'),
        detail: result.text,
      });
      if (result.state === 'failed') {
        const retry = { ...entry, checking: undefined };
        record(retry);
        setSaved(retry);
      } else {
        discard(entry);
        setSaved(null);
        setPick(null);
      }
      onChecked();
    } catch (e) {
      if (ctrl.signal.aborted) return;
      reportFailure('receipt', e, session);
      if (alive.current) setUpMsg({ kind: 'warn', text: errorText(e, t.network, t.error) });
    } finally {
      checking.current = null;
      if (alive.current) setUp(null);
    }
  }

  return { up, upMsg, pick, saved, recall, choose, send, checkResult, stopUpload: () => stop.current?.abort() };
}

const resuming = (done: number, total: number) =>
  w('workbench.QuickUpload.resuming', { done: fmtBytes(done), total: fmtBytes(total) });

/** Why the upload stopped, and that it can go on. pct: how far it came */
function failureText(e: unknown, pct: number) {
  if (e instanceof Stopped) return w('workbench.QuickUpload.cancelledResume');
  if (!(e instanceof ApiError)) return w('workbench.QuickUpload.theConnectionDroppedTryAgain');
  if (e.message && e.message !== e.code) return e.message;
  if (e.status === 401) return w('workbench.QuickUpload.signInAgain');
  if (e.status) return w('workbench.QuickUpload.uploadFailedHttp', { status: e.status });
  return w('workbench.QuickUpload.connectionLostResume', { pct });
}
