import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { w } from '../../../services/i18n';
import { memberOf } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { FoldLine } from '../../components';
import { c, fs, type } from '../../theme';
import { Card } from './Card';
import { UploadPanel, UploadState } from './UploadPanel';
import type { TaskUpload } from './useTaskUpload';

/** Whether this person may send a ZIP for the shot now, and the panel to do it (UploadPanel.tsx) */
export function UploadSection({
  r,
  zipName,
  upload,
  off,
}: {
  r: RowData;
  zipName: string;
  upload: TaskUpload;
  off: boolean;
}) {
  // Under review the panel is folded away behind "found a mistake"; an upload begun earlier opens it
  const [chosen, setChosen] = useState<boolean | null>(null);
  const replacing = chosen ?? !!upload.saved;
  const canUpload = r.state !== 'approved' && r.state !== 'final' && !r.trialOf;
  const shown = canUpload && r.claim !== 'other' && (r.state !== 'review' || replacing);
  const panel = <UploadPanel r={r} zipName={zipName} upload={upload} off={off} />;
  return (
    <>
      {!shown && (upload.up || !!upload.said || !!upload.saved?.checking) && (
        <Card>
          <UploadState upload={upload} />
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
              <FoldLine
                title={w('workbench.Row.foundAMistakeUploadA')}
                open={replacing}
                onPress={() => setChosen(!replacing)}
              />
              {replacing && panel}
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
});
