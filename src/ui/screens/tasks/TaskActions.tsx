import type { File } from 'expo-file-system';
import { StyleSheet, Text } from 'react-native';
import { t, w } from '../../../services/i18n';
import { forgetJob, type Job } from '../../../services/jobs';
import { go } from '../../../services/notify';
import { fetchShotFile, fetchZip } from '../../../services/tasks/jobs';
import type { TaskRef } from '../../../services/tasks/transfers';
import { giveUpText, memberOf } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { Button, confirm, JobLine, type MenuItem, offerFile, Said, menu as showMenu } from '../../components';
import { c, fs, type } from '../../theme';
import { Card } from './Card';
import { FinalAbandon } from './FinalAbandon';
import type { ShotForm } from './useShotForms';

const ask = (text: string, ok: string, destructive: boolean, onPress: () => void, keep?: string) =>
  confirm('', text, { text: ok, destructive, onPress, keep });

/** What one can do with the shot: one main action, then the others and the ⋯ menu (website workbench/row/RowActions.tsx) */
export function TaskActions({
  r,
  task,
  base,
  zipName,
  local,
  downloads,
  busy,
  off,
  form,
  take,
  askAbout,
}: {
  r: RowData;
  task: TaskRef;
  base: string;
  zipName: string;
  /** The shot's ZIP when it is on the phone */
  local: File | null;
  /** The shot's files on their way here, or not arrived */
  downloads: Job[];
  busy: string;
  /** A file of the shot is on its way: its state does not change under it */
  off: boolean;
  form: ShotForm;
  take: () => void;
  askAbout: () => void;
}) {
  const submission = r.sub;
  const open = r.state === 'todo' || r.state === 'fix';
  const free = r.claim === 'none';
  const giveUp = () =>
    ask(giveUpText(r), w('workbench.Row.giveUp'), !!r.giveUpFeeMinor, () =>
      form('give-up', `${base}/claim`, { action: 'give-up' }),
    );
  const get = (path: string, name: string, size?: number) => () => void fetchShotFile(task, path, name, size);

  // the ⋯ menu of the row
  const menu: MenuItem[] = [];
  if (submission?.mine && r.state === 'fix')
    menu.push({ text: w('workbench.Row.myLastUpload'), onPress: get('result', submission.name, submission.size) });
  if (submission?.comparison && r.state !== 'fix') {
    const video = { path: `${base}/comparison`, title: `${r.code || r.id}-comparison.mp4` };
    menu.push({ text: 'comparison.mp4', onPress: () => go({ name: 'Video', params: video }) });
    if (submission.mine) menu.push({ text: t.checksum, onPress: get('sha256', `${submission.name}.sha256`, 1) });
  }

  return (
    <Card>
      {downloads.map(job =>
        job.state === 'over' ? (
          <Said key={job.id} message={job.message} forget={() => forgetJob(job.id)} />
        ) : (
          <JobLine key={job.id} job={job} />
        ),
      )}
      {open && r.claim === 'other' && (
        <>
          <Text style={st.locked}>{w('workbench.Row.takenByOnlyTheyCan', { name: memberOf(r) })}</Text>
          {!!r.rejected && (
            <Button
              kind="ghost"
              icon="download"
              title={w('workbench.Row.downloadRejectedUpload')}
              onPress={get('repair-download', r.rejected)}
            />
          )}
        </>
      )}
      {open && r.claim !== 'other' && !r.trialOf && (
        <>
          {local && !free && (
            <Button kind="ink" title={`${t.openZip} · ${zipName}`} onPress={() => void offerFile(local, zipName)} />
          )}
          <Button
            kind={free ? 'primary' : local ? 'ghost' : 'ink'}
            icon="download"
            disabled={off}
            title={
              free
                ? w('workbench.Row.claimDownload')
                : local
                  ? t.downloadAgain
                  : r.rejected
                    ? w('workbench.Row.downloadRejectedUpload')
                    : r.state === 'fix'
                      ? w('workbench.Row.starterZip')
                      : w('common.download')
            }
            onPress={() => void fetchZip(task, r, !!local)}
          />
          {free && (
            <>
              <Text style={st.small}>{w('workbench.Row.downloadingMakesYouResponsibleFor')}</Text>
              <Button
                kind="link"
                title={t.takeOnly}
                disabled={off}
                busy={busy === 'take'}
                onPress={() => ask(t.takeAsk, t.take, false, take)}
              />
            </>
          )}
        </>
      )}
      {submission?.mine && r.state !== 'fix' && (
        <Button
          kind="ghost"
          icon="download"
          title={w('workbench.Row.deliverable')}
          onPress={get('result', submission.name, submission.size)}
        />
      )}
      {r.state === 'review' && !!r.withdraw && (
        <>
          <Button
            kind="ghost"
            title={w('workbench.Row.cancelReview')}
            disabled={off || r.withdraw === 'locked'}
            busy={busy === 'withdraw'}
            onPress={() =>
              ask(
                w('workbench.Row.cancelReviewConfirm'),
                w('workbench.Row.withdrawUpload'),
                false,
                () => form('withdraw', `${base}/withdraw`, { submission: r.withdrawId || '' }),
                w('workbench.Row.keepInReview'),
              )
            }
          />
          {r.withdraw === 'locked' && <Text style={st.small}>{w('workbench.Row.cancelReviewLocked')}</Text>}
        </>
      )}
      <Button
        kind="ghost"
        icon="chat"
        title={w('workbench.Row.askAboutThisShot')}
        busy={busy === 'ask'}
        onPress={askAbout}
      />
      {/* one way to give a shot up: the question says where it goes and what it costs */}
      {!!r.giveUp && (
        <Button
          kind={r.giveUpFeeMinor ? 'danger' : 'link'}
          title={w('workbench.Row.giveUp')}
          disabled={off}
          busy={busy === 'give-up'}
          onPress={giveUp}
        />
      )}
      {r.canFinalAbandon && (
        <FinalAbandon
          busy={busy === 'final'}
          send={reason =>
            ask(w('workbench.Row.finalAbandonConfirm'), w('workbench.Row.moveToFinalAbandonBox'), true, () =>
              form('final', `${base}/claim`, { action: 'final-abandon', reason }),
            )
          }
        />
      )}
      {menu.length > 0 && (
        <Button
          kind="ghost"
          small
          title={`⋯ ${w('common.moreActions')}`}
          style={{ alignSelf: 'flex-start' }}
          onPress={() => showMenu(w('common.moreActions'), undefined, menu, t.cancel)}
        />
      )}
    </Card>
  );
}

const st = StyleSheet.create({
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  locked: { fontSize: fs.sm, color: c.muted, ...type(600) },
});
