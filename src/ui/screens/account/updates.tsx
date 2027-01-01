import { useEffect, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fill, lang, t } from '../../../services/i18n';
import { installUpdate, openDownload, type Release, releaseLabel, updateReady } from '../../../services/update';
import { Button, tell } from '../../components';
import { c, fs, title as titleType } from '../../theme';
import { CubeDrawing } from './CubeDrawing';
import { st as shared } from './parts';

export const notesOf = (rel: Release) =>
  ((lang === 'zh' ? rel.notes?.zh || rel.notes?.en : rel.notes?.en || rel.notes?.zh) || '').trim();

const downloadUpdate = (rel: Release) => openDownload(rel).catch(() => Alert.alert(t.updateFailed, t.network));
const install = (rel: Release) =>
  installUpdate().catch(e => {
    if (e?.code === 'TRANSFER') Alert.alert(t.installBusy);
    // The copy is gone or was refused by the phone: the browser still gets it
    else
      Alert.alert(t.updateFailed, '', [
        { text: t.cancel, style: 'cancel' },
        { text: t.downloadApk, onPress: () => downloadUpdate(rel) },
      ]);
  });

/** Whether the phone already has it, and what pressing the button does then: install it, else fetch it with the browser */
export function useGetUpdate(rel: Release | null) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    setReady(false);
    if (rel)
      updateReady(rel).then(yes => {
        if (on) setReady(yes);
      });
    return () => {
      on = false;
    };
  }, [rel]);
  return { ready, get: () => rel && (ready ? install(rel) : downloadUpdate(rel)) };
}

export function offerUpdate(rel: Release, ready: boolean, automatic = false) {
  Alert.alert(
    t.updateAvailable,
    [
      fill(t.newVersion, { v: releaseLabel(rel) }),
      notesOf(rel),
      ready ? t.updateReady : automatic ? t.autoPending : t.apkHint,
    ]
      .filter(Boolean)
      .join('\n\n'),
    [
      { text: t.later, style: 'cancel' },
      ready
        ? { text: t.installNow, onPress: () => install(rel) }
        : { text: t.downloadApk, onPress: () => downloadUpdate(rel) },
    ],
  );
}

/** Shown in place of the app when the platform no longer accepts this version */
export function RequiredUpdate({ rel, retry }: { rel: Release | null; retry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const update = useGetUpdate(rel);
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
            <Text style={shared.title}>{fill(t.newVersion, { v: releaseLabel(rel) })}</Text>
            {!!notesOf(rel) && <Text style={shared.notes}>{notesOf(rel)}</Text>}
            <Text style={shared.hint}>{update.ready ? t.updateReady : t.apkHint}</Text>
            <Button icon="download" title={update.ready ? t.installNow : t.downloadApk} onPress={update.get} />
          </>
        )}
        <Button
          kind="ghost"
          title={t.checkAgain}
          busy={busy}
          onPress={() => {
            setBusy(true);
            retry()
              .catch(() => tell(t.network))
              .finally(() => setBusy(false));
          }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: fs.xl, lineHeight: 34, color: c.text },
});
