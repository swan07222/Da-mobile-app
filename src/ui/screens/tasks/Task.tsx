// One shot, as its row on the website's workbench opens (website areas/workbench/Row.tsx, QuickUpload.tsx): how it stands
// (ShotCard.tsx), the same actions (TaskActions.tsx) and the upload of the finished ZIP (UploadSection.tsx). Everything goes
// through the workbench's own addresses with the app's sign-in.
import { useHeaderHeight } from '@react-navigation/elements';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { postForm } from '../../../services/api';
import { t, w } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { lookup } from '../../../services/tasks/transfers';
import { goneText } from '../../../services/tasks/words';
import { Empty, Flash, KeyboardScreen } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';
import { useNow } from '../../hooks/useNow';
import { c } from '../../theme';
import { ShotCard } from './ShotCard';
import { TaskActions } from './TaskActions';
import { UploadSection } from './UploadSection';
import { useJob } from './useJob';
import { useShot } from './useShot';
import { useTaskDownload } from './useTaskDownload';
import { useTaskUpload } from './useTaskUpload';

const LIVE = ['work', 'resync'] as const;

export default function Task({
  org,
  id,
  tab: firstTab,
  navigation,
}: {
  org: string;
  id: string;
  tab: WorkTab;
  navigation?: { setOptions: (o: object) => void };
}) {
  const [replaceOpen, setReplaceOpen] = useState(false);
  const alive = useAlive();
  const { row, tab, error, gone, setGone, local, setLocal, taskFile, load, revision } = useShot(
    org,
    id,
    firstTab,
    alive,
  );
  const now = useNow();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { lock, busy, msg, say, act } = useJob(alive);
  // a shot opened by a notification does not know its name yet
  const heading = row?.code || row?.name;
  useEffect(() => {
    if (heading) navigation?.setOptions({ title: heading });
  }, [heading, navigation]);
  const base = `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(id)}`;
  const taskRef = { org, id, tab, title: row?.code || row?.name || id };

  const download = useTaskDownload({
    taskRef,
    base,
    row,
    taskFile,
    lock,
    alive,
    say,
    onGone: () => setGone(true),
    onSaved: setLocal,
    onOpened: load,
  });
  const upload = useTaskUpload({ taskRef, lock, alive, onChecked: load });
  // Reviewed, taken or withdrawn elsewhere while it is open. Not during a transfer: each piece sent is such an event too,
  // and the shot is read again when the transfer ends.
  const refresh = useCallback(() => {
    if (!lock.current) void load();
  }, [load, lock]);
  useFocusRefresh(refresh, revision, LIVE);
  const openTask = useEffectEvent(() => {
    try {
      if (upload.recall()) setReplaceOpen(true);
      if (lookup(taskRef, 'download')) say({ kind: 'warn', text: t.pendingZip });
    } catch {
      say({ kind: 'bad', text: t.storageError });
    }
  });

  useEffect(() => {
    openTask();
  }, []);

  /** A workbench form (claim, withdraw, appeal): the site's answer (?msg / ?err) shown at the top, the shot read again */
  const form = useCallback(
    (name: string, path: string, fields: Record<string, string>) =>
      act(name, async () => {
        const res = await postForm(`${path}${path.includes('?') ? '&' : '?'}tab=${tab}`, fields);
        say({ kind: 'ok', text: res.ok || t.submitted });
        await load();
      }),
    [act, say, tab, load],
  );

  // Gone also while it was open: an abandoned shot is the repairers' now, and its old buttons would only be refused
  if (gone || !row) {
    if (gone) return <Empty {...goneText(msg)} action={w('common.refresh')} onAction={load} />;
    return error ? <Empty title={error} action={t.retry} onAction={load} /> : <Empty busy />;
  }
  const zipName = row.zip || `${row.pkg}.zip`;

  return (
    <KeyboardScreen offset={headerHeight}>
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        {!!msg && <Flash kind={msg.kind} text={msg.text} />}
        <ShotCard r={row} now={now} base={base} appealing={busy === 'appeal'} form={form} />
        <TaskActions r={row} base={base} zipName={zipName} local={local} busy={busy} download={download} form={form} />
        <UploadSection
          r={row}
          zipName={zipName}
          upload={upload}
          replaceOpen={replaceOpen}
          toggleReplace={() => setReplaceOpen(v => !v)}
        />
      </ScrollView>
    </KeyboardScreen>
  );
}
