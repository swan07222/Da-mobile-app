import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fill, lang, t } from '../../../services/i18n';
import { openDownload, type Release, releaseLabel } from '../../../services/update';
import { CubeDrawing } from './CubeDrawing';
import { Button } from '../../components';
import { c, fs, title as titleType, type } from '../../theme';

export const notesOf = (rel: Release) =>
  ((lang === 'zh' ? rel.notes?.zh || rel.notes?.en : rel.notes?.en || rel.notes?.zh) || '').trim();

export const downloadUpdate = (rel: Release) => openDownload(rel).catch(() => Alert.alert(t.updateFailed, t.network));

export function offerUpdate(rel: Release, automatic = false) {
  Alert.alert(
    t.updateAvailable,
    [fill(t.newVersion, { v: releaseLabel(rel) }), notesOf(rel), automatic ? t.autoPending : t.apkHint]
      .filter(Boolean)
      .join('\n\n'),
    [
      { text: automatic ? 'OK' : t.later, style: 'cancel' },
      { text: t.downloadApk, onPress: () => downloadUpdate(rel) },
    ],
  );
}

/** Shown in place of the app when the platform no longer accepts this version */
export function RequiredUpdate({ rel, retry }: { rel: Release | null; retry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          padding: 24,
          gap: 16,
          alignSelf: 'center',
          width: '100%',
          maxWidth: 480,
        }}
      >
        <View style={{ width: 125, height: 98 }} accessible={false}>
          <CubeDrawing />
        </View>
        <Text style={[st.h1, titleType]}>{t.updateRequired}</Text>
        {!!rel && (
          <>
            <Text style={st.updateTitle}>{fill(t.newVersion, { v: releaseLabel(rel) })}</Text>
            {!!notesOf(rel) && <Text style={st.updateNotes}>{notesOf(rel)}</Text>}
            <Text style={st.hint}>{t.apkHint}</Text>
            <Button icon="download" title={t.downloadApk} onPress={() => downloadUpdate(rel)} />
          </>
        )}
        <Button
          kind="ghost"
          title={t.checkAgain}
          busy={busy}
          onPress={() => {
            setBusy(true);
            retry()
              .catch(() => Alert.alert(t.network))
              .finally(() => setBusy(false));
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: 30, lineHeight: 36, color: c.text },
  updateTitle: { fontSize: fs.md, color: c.text, ...type(700) },
  updateNotes: { fontSize: fs.base, color: c.text, lineHeight: 20, ...type(400) },
  hint: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
});
