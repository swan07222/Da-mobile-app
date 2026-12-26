import { Pressable, StyleSheet, Text } from 'react-native';
import { t, w } from '../../../services/i18n';
import { memberOf } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { Button, Flash } from '../../components';
import { c, fs, type } from '../../theme';
import { Card } from './Card';
import { UploadPanel } from './UploadPanel';
import type { useTaskUpload } from './useTaskUpload';

/** Whether this person may send a ZIP for the shot now, and the panel to do it (UploadPanel.tsx) */
export function UploadSection({
  r,
  zipName,
  upload,
  replaceOpen,
  toggleReplace,
}: {
  r: RowData;
  zipName: string;
  upload: ReturnType<typeof useTaskUpload>;
  /** Under review the panel is folded away behind "found a mistake" */
  replaceOpen: boolean;
  toggleReplace: () => void;
}) {
  const { up, upMsg, saved } = upload;
  const canUpload = r.state !== 'approved' && r.state !== 'final' && !r.trialOf;
  const panel = <UploadPanel r={r} zipName={zipName} upload={upload} />;
  return (
    <>
      {!!upMsg && !saved && (!canUpload || (r.state === 'review' && !replaceOpen) || r.claim === 'other') && (
        <Flash kind={upMsg.kind} text={upMsg.text} detail={upMsg.detail} />
      )}
      {saved?.checking && (!canUpload || r.claim === 'other') && (
        <Card>
          <Button title={t.checkZip} busy={!!up} onPress={() => upload.checkResult(saved)} />
          {!!upMsg && <Flash kind={upMsg.kind} text={upMsg.text} detail={upMsg.detail} />}
        </Card>
      )}
      {canUpload && (
        <Card>
          {r.claim === 'other' ? (
            <Text style={st.taken}>
              {w('workbench.Row.takenByOnlyTheyCan', { name: memberOf(r) }).replace(/<\/?strong>/g, '')}
            </Text>
          ) : r.state === 'review' ? (
            <>
              <Pressable
                onPress={toggleReplace}
                style={st.toggle}
                accessibilityRole="button"
                accessibilityState={{ expanded: replaceOpen }}
              >
                <Text style={st.summaryLink}>
                  {replaceOpen ? '▾' : '▸'} {w('workbench.Row.foundAMistakeUploadA')}
                </Text>
              </Pressable>
              {replaceOpen && panel}
            </>
          ) : (
            <>
              {r.claim === 'none' && <Text style={st.upnote}>{w('workbench.Row.startingTheUploadClaimsThis')}</Text>}
              {panel}
            </>
          )}
        </Card>
      )}
    </>
  );
}

const st = StyleSheet.create({
  taken: { fontSize: fs.sm, color: c.text2, lineHeight: 20, ...type(400) },
  upnote: { fontSize: fs.sm, color: c.text2, ...type(400) },
  toggle: { minHeight: 44, justifyContent: 'center' },
  summaryLink: { fontSize: fs.sm, color: c.ink, ...type(600) },
});
