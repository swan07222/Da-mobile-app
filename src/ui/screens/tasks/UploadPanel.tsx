import { StyleSheet, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import type { RowData } from '../../../services/tasks/workbench';
import { Button, FilePick, Flash, Progress } from '../../components';
import { c, fs, type } from '../../theme';
import type { Message } from './useJob';
import type { useTaskUpload } from './useTaskUpload';

const uploadFlash = (m: Message) => (
  <Flash
    kind={m.kind}
    text={m.text}
    detail={m.detail ? `${w('workbench.QuickUpload.details')}: ${m.detail}` : undefined}
  />
);

/** Choosing the finished ZIP, sending it and what the site says about it (website QuickUpload.tsx) */
export function UploadPanel({
  r,
  zipName,
  upload,
}: {
  r: RowData;
  zipName: string;
  upload: ReturnType<typeof useTaskUpload>;
}) {
  const { up, upMsg, pick, saved } = upload;
  return (
    <View style={{ gap: 8 }}>
      {saved?.checking && <Button title={t.checkZip} busy={!!up} onPress={() => upload.checkResult(saved)} />}
      {!saved?.checking && (
        <>
          <FilePick
            label={w('workbench.QuickUpload.choosePack')}
            empty={w('workbench.QuickUpload.notChosen')}
            file={pick}
            onPress={upload.choose}
            disabled={!!up}
          />
          <Button
            title={
              saved && pick && saved.name === pick.name && saved.received > 0
                ? t.resumeZip
                : r.state !== 'todo'
                  ? w('workbench.QuickUpload.submitFix')
                  : w('workbench.QuickUpload.submit')
            }
            disabled={!pick || !!up}
            onPress={upload.send}
          />
          {!pick && !up && <Text style={st.small}>{w('workbench.QuickUpload.chooseThePackFirst')}</Text>}
        </>
      )}
      {up && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Progress pct={up.pct} />
            </View>
            <Text style={st.pct}>{up.pct}%</Text>
          </View>
          {up.pct < 100 && (
            <Button
              kind="danger"
              small
              title={t.stop}
              onPress={upload.stopUpload}
              style={{ alignSelf: 'flex-start' }}
            />
          )}
        </View>
      )}
      {!!upMsg && uploadFlash(upMsg)}
      <Text style={st.small}>
        {w('workbench.QuickUpload.onlyTheZipIsChecked')} <Text style={st.codeText}>{zipName}</Text>
        {w('workbench.QuickUpload.packItYourselfAndCheckIt')} {w('workbench.QuickUpload.resumeHint')}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  pct: { fontSize: fs.xs, color: c.text2, ...type(600, true) },
  codeText: { color: c.text, ...type(600, true) },
});
