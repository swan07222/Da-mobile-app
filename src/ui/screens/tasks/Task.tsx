// One shot, as its row on the website's workbench opens (website areas/workbench/row/Row.tsx, QuickUpload.tsx): its picture and
// how it stands (ShotCard.tsx), the same actions (TaskActions.tsx) and the upload of the finished ZIP (UploadSection.tsx).
// Everything goes through the workbench's own addresses with the app's sign-in; files on their way are jobs, which go on when
// the shot is left (services/tasks/jobs.ts).
import { useHeaderHeight } from '@react-navigation/elements';
import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askAboutShot } from '../../../services/chat/shots';
import { t, w } from '../../../services/i18n';
import { go, type WorkTab } from '../../../services/notify';
import { askForZip, shotJobs, shotPath } from '../../../services/tasks/jobs';
import { lookup } from '../../../services/tasks/transfers';
import { goneText } from '../../../services/tasks/words';
import { Empty, Flash, KeyboardScreen, Said } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { useFocusRefresh } from '../../hooks/useFocusRefresh';
import { useJobs } from '../../hooks/useJobs';
import { useNow } from '../../hooks/useNow';
import { c } from '../../theme';
import { ShotCard } from './ShotCard';
import { ShotPicture } from './ShotPicture';
import { TaskActions } from './TaskActions';
import { UploadSection } from './UploadSection';
import { useShot } from './useShot';
import { useShotForms } from './useShotForms';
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
  const alive = useAlive();
  const { row, tab, error, gone, kept, local, load, revision } = useShot(org, id, firstTab, alive);
  const { busy, msg, say, act, form } = useShotForms(tab, load, alive);
  const jobs = useJobs(shotJobs(org, id));
  const now = useNow();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  // a shot opened by a notification does not know its name yet
  const heading = row?.code || row?.name;
  useEffect(() => {
    if (heading) navigation?.setOptions({ title: heading });
  }, [heading, navigation]);
  const base = shotPath(org, id);
  const task = { org, id, tab, title: heading || id };
  const upload = useTaskUpload(
    task,
    jobs.find(j => j.upload),
    alive,
  );

  // Reviewed, taken or withdrawn elsewhere while it is open. Not during a transfer: each piece sent is such an event too, and
  // the shot is read again when the transfer ends.
  const moving = jobs.some(j => j.state !== 'over');
  const quiet = useRef(false);
  quiet.current = moving && !!row;
  const refresh = useCallback(() => {
    if (!quiet.current) void load();
  }, [load]);
  useFocusRefresh(refresh, revision, LIVE);
  const wasMoving = useRef(moving);
  useEffect(() => {
    if (wasMoving.current && !moving) void load();
    wasMoving.current = moving;
  }, [moving, load]);

  const recall = useEffectEvent(() => {
    try {
      if (!jobs.length && lookup(task, 'download')) say({ kind: 'warn', text: t.pendingZip });
    } catch {
      say({ kind: 'bad', text: t.storageError });
    }
  });
  useEffect(() => {
    recall();
  }, []);

  /** Taking it without its ZIP. The same question as before a download comes first: its answer names the guide to be read */
  async function take() {
    let refused = false;
    await act('take', async () => {
      const may = await askForZip(org, id);
      if (may.refused) {
        refused = true;
        say(may.refused);
      }
    });
    if (!refused) await form('take', `${base}/claim`, { action: 'take' });
  }
  const askAbout = () =>
    void act('ask', async () => {
      const chat = await askAboutShot(id);
      go({ name: 'Chat', params: chat });
    });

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
        <Said message={msg} forget={() => say(null)} />
        {kept && <Flash kind="warn" text={t.savedCopy} />}
        <ShotPicture r={row} base={base} />
        <ShotCard r={row} now={now} base={base} appealing={busy === 'appeal'} form={form} />
        <TaskActions
          r={row}
          task={task}
          base={base}
          zipName={zipName}
          local={local}
          downloads={jobs.filter(j => !j.upload)}
          busy={busy}
          off={moving}
          form={form}
          take={take}
          askAbout={askAbout}
        />
        <UploadSection r={row} zipName={zipName} upload={upload} off={moving} />
      </ScrollView>
    </KeyboardScreen>
  );
}
