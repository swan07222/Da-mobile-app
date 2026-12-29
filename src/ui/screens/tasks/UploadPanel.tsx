import { StyleSheet, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import type { RowData } from '../../../services/tasks/workbench';
import { Button, FilePick, JobLine, Said } from '../../components';
import { c, fs, type } from '../../theme';
import type { TaskUpload } from './useTaskUpload';

/** An upload on its way or being checked, and what was said of it */
export function UploadState({ upload }: { upload: TaskUpload }) {
  const { job, up, saved, said } = upload;
  return (
    <>
      {up && job && <JobLine job={job} />}
      {!!saved?.checking && !up && <Button title={t.checkZip} onPress={upload.check} />}
      <Said message={said} />
    </>
  );
}

export type UploadProps = {
  r: RowData;
  zipName: string;
  upload: TaskUpload;
  /** The shot's own ZIP is being fetched: not both at once */
  off: boolean;
};

/** Choosing the finished ZIP, sending it and what the site says about it (website QuickUpload.tsx) */
export function UploadPanel({ r, zipName, upload, off }: UploadProps) {
  const { up, pick, saved } = upload;
  return (
    <View style={{ gap: 8 }}>
      {!saved?.checking && (
        <>
          <FilePick
            label={w('workbench.QuickUpload.choosePack')}
            empty={w('workbench.QuickUpload.notChosen')}
            file={pick}
            onPress={upload.choose}
            disabled={up}
          />
          <Button
            title={
              saved && pick && saved.name === pick.name && saved.received > 0
                ? t.resumeZip
                : r.state !== 'todo'
                  ? w('workbench.QuickUpload.submitFix')
                  : w('workbench.QuickUpload.submit')
            }
            disabled={!pick || up || off}
            onPress={upload.send}
          />
          {!pick && !up && <Text style={st.small}>{w('workbench.QuickUpload.chooseThePackFirst')}</Text>}
        </>
      )}
      <UploadState upload={upload} />
      <Text style={st.small}>
        {w('workbench.QuickUpload.onlyTheZipIsChecked')} <Text style={st.codeText}>{zipName}</Text>
        {w('workbench.QuickUpload.packItYourselfAndCheckIt')} {w('workbench.QuickUpload.resumeHint')}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  codeText: { color: c.text, ...type(600, true) },
});
