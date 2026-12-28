import * as DocumentPicker from 'expo-document-picker';
import type { File } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { discardUpload, sizeOf } from '../../../services/files';
import { t, w } from '../../../services/i18n';
import { forgetJob, type Job, type Message } from '../../../services/jobs';
import { checkZip, resuming, sendZip } from '../../../services/tasks/jobs';
import { lookup, restore, type TaskRef, type Transfer } from '../../../services/tasks/transfers';
import type { Pick } from '../../../services/tasks/upload';
import type { useAlive } from '../../hooks/useAlive';

/**
 * Choosing the finished ZIP, and what the phone keeps of an upload that is not finished (tasks/transfers.ts). Sending it is a
 * job of its own (services/tasks/jobs.ts), which goes on when the shot is left; job is that one, while it runs and until its
 * end was seen. local: the task ZIP on the phone, which is easily picked again by mistake.
 */
export function useTaskUpload(
  task: TaskRef,
  job: Job | undefined,
  alive: ReturnType<typeof useAlive>,
  local: File | null,
) {
  const [pick, setPick] = useState<Pick | null>(null);
  const [saved, setSaved] = useState<Transfer | null>(null);
  const [note, setNote] = useState<Message | null>(null);
  // The picker's copy, until a job takes it over
  const loose = useRef<string | undefined>(undefined);
  useEffect(() => () => discardUpload(loose.current), []);

  const { org, id } = task;
  const state = job?.state;
  const sent = job?.picks?.[0];
  // Opened, and at every turn of the job: what the phone has of it now. (A job that was forgotten changes nothing.)
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current && !state) return;
    opened.current = true;
    try {
      const entry = lookup({ org, id }, 'upload') ?? null;
      setSaved(entry);
      const copy = entry && restore(entry);
      if (entry) {
        setPick(copy);
        if (state) return;
        if (!copy && !entry.checking) setNote({ kind: 'warn', text: t.missingZip });
        else if (entry.received && !entry.checking)
          setNote({ kind: 'warn', text: resuming(entry.received, entry.size) });
      } else if (state) setPick(sent && sizeOf(sent.uri) ? sent : null); // it never got as far as the phone's own copy
    } catch {
      setNote({ kind: 'bad', text: t.storageError });
    }
  }, [org, id, state, sent]);

  async function choose() {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream', '*/*'],
      copyToCacheDirectory: true,
    }).catch(() => null);
    if (!alive.current) return discardUpload(res?.assets?.[0]?.uri);
    if (!res) return setNote({ kind: 'bad', text: t.storageError });
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    if (!/\.zip$/i.test(a.name)) {
      discardUpload(a.uri);
      return setNote({ kind: 'bad', text: w('workbench.QuickUpload.notAZipFile', { name: a.name }) });
    }
    discardUpload(loose.current);
    loose.current = a.uri;
    // what was said of the one before
    if (job) forgetJob(job.id);
    setNote(a.size && a.size === local?.size ? { kind: 'warn', text: t.sameZip } : null);
    setPick({ uri: a.uri, name: a.name, size: a.size || 0, modified: a.lastModified || 0 });
  }

  function send() {
    if (!pick || saved?.checking) return;
    loose.current = undefined;
    setNote(null);
    void sendZip(task, pick);
  }

  return {
    job,
    /** On its way, or being checked by the site */
    up: !!job && state !== 'over',
    pick,
    saved,
    /** The last word: how the job ended, or what stands in the way of one */
    said: (state === 'over' ? job?.message : null) ?? note,
    choose,
    send,
    check: () => {
      if (saved?.checking) void checkZip(saved);
    },
  };
}
export type TaskUpload = ReturnType<typeof useTaskUpload>;
