import type { File } from 'expo-file-system';
import { StyleSheet, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import { abandonText, memberOf, releaseFixText, releaseText } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { Button, confirm, type MenuItem, Progress, menu as showMenu } from '../../components';
import { c, fs, type } from '../../theme';
import { Card } from './Card';
import { FinalAbandon } from './FinalAbandon';
import type { useTaskDownload } from './useTaskDownload';

const ask = (text: string, ok: string, destructive: boolean, onPress: () => void) =>
  confirm('', text, { text: ok, destructive, onPress });

/** What one can do with the shot: one main action, then the others and the ⋯ menu (website Row.tsx Actions) */
export function TaskActions({
  r,
  base,
  zipName,
  local,
  busy,
  download,
  form,
}: {
  r: RowData;
  base: string;
  zipName: string;
  local: File | null;
  busy: string;
  download: ReturnType<typeof useTaskDownload>;
  form: (name: string, path: string, fields: Record<string, string>) => Promise<void>;
}) {
  const { dl, fetchFile, stopDownload } = download;
  const submission = r.sub;
  const open = r.state === 'todo' || r.state === 'fix';
  const take = r.claim === 'none';
  const canRelease = open && r.claim === 'mine';

  const release = (text: string) =>
    ask(text, w('workbench.Row.release'), false, () => form('release', `${base}/claim`, { action: 'release' }));

  // the ⋯ menu of the row
  const menu: MenuItem[] = [];
  if (submission?.mine && r.state === 'fix')
    menu.push({ text: w('workbench.Row.myLastUpload'), onPress: () => fetchFile('result', submission.name, false) });
  if (submission?.comparison && r.state !== 'fix') {
    menu.push({
      text: 'comparison.mp4',
      onPress: () => fetchFile('comparison', `${r.code || r.id}-comparison.mp4`, false),
    });
    if (submission.mine)
      menu.push({ text: '.sha256', onPress: () => fetchFile('sha256', `${submission.name}.sha256`, false) });
  }
  if (canRelease && r.state !== 'todo')
    menu.push({
      text: w('workbench.Row.release'),
      onPress: () => release(releaseFixText(r)),
    });

  return (
    <Card>
      {dl && (
        <View style={{ gap: 6 }}>
          <Text style={st.small} numberOfLines={1}>
            {t.downloading} {dl.name}
          </Text>
          <Progress pct={dl.pct} />
          {!!dl.retryIn && <Text style={st.small}>{t.downloadRetry.replace('{s}', String(dl.retryIn))}</Text>}
          <Button kind="ghost" small title={t.stop} onPress={stopDownload} />
        </View>
      )}
      {open && r.claim === 'other' && (
        <>
          <Text style={st.locked}>{w('workbench.Row.isResponsible', { name: memberOf(r) })}</Text>
          {!!r.rejected && (
            <Button
              kind="ghost"
              title={w('workbench.Row.downloadRejectedUpload')}
              disabled={!!dl}
              onPress={() => fetchFile('repair-download', r.rejected, false)}
            />
          )}
        </>
      )}
      {open && r.claim !== 'other' && !r.trialOf && (
        <>
          {local && !take && (
            <Button
              kind="ghost"
              title={`${t.openZip} · ${zipName}`}
              disabled={!!dl}
              onPress={() => fetchFile('download', zipName, true, local)}
            />
          )}
          <Button
            kind={take ? 'primary' : 'ink'}
            icon="download"
            disabled={!!dl}
            title={
              take
                ? w('workbench.Row.claimDownload')
                : r.rejected
                  ? w('workbench.Row.downloadRejectedUpload')
                  : r.state === 'fix'
                    ? w('workbench.Row.starterZip')
                    : w('common.download')
            }
            onPress={() => fetchFile('download', zipName, true)}
          />
          {take && <Text style={st.small}>{w('workbench.Row.downloadingMakesYouResponsibleFor')}</Text>}
        </>
      )}
      {submission?.mine && r.state !== 'fix' && (
        <Button
          kind="ghost"
          title={w('workbench.Row.deliverable')}
          disabled={!!dl}
          onPress={() => fetchFile('result', submission.name, false)}
        />
      )}
      {canRelease && r.state === 'todo' && (
        <Button
          kind="link"
          title={w('workbench.Row.release')}
          busy={busy === 'release'}
          onPress={() => release(releaseText(r))}
        />
      )}
      {r.state === 'review' && !!r.withdraw && (
        <>
          <Button
            kind="ghost"
            title={w('workbench.Row.cancelReview')}
            disabled={r.withdraw === 'locked'}
            busy={busy === 'withdraw'}
            onPress={() =>
              ask(w('workbench.Row.cancelReviewConfirm'), w('workbench.Row.withdrawUpload'), false, () =>
                form('withdraw', `${base}/withdraw`, { submission: r.withdrawId || '' }),
              )
            }
          />
          {r.withdraw === 'locked' && <Text style={st.small}>{w('workbench.Row.cancelReviewLocked')}</Text>}
        </>
      )}
      {r.canAbandon && (
        <Button
          kind="danger"
          title={w('workbench.Row.abandon')}
          busy={busy === 'abandon'}
          onPress={() =>
            ask(abandonText(r), w('workbench.Row.abandon'), true, () =>
              form('abandon', `${base}/claim`, { action: 'abandon' }),
            )
          }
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
