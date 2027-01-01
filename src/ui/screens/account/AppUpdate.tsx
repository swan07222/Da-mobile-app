import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { installedVersion } from '../../../services/api';
import { fmtBytes } from '../../../services/format';
import { fill, t } from '../../../services/i18n';
import { type Check, checkUpdate, releaseLabel, updateReady } from '../../../services/update';
import { Button, Flash, Icon } from '../../components';
import { c, fs, type } from '../../theme';
import { st as shared } from './parts';
import { notesOf, offerUpdate, useGetUpdate } from './updates';

/**
 * The check for a newer app (Android), made as the screen opens: what it found, and with version, the installed one and the
 * button that checks again
 */
export function AppUpdate({
  version,
  stacked,
  onRequired,
}: {
  version?: boolean;
  stacked: boolean;
  onRequired: (u: Check) => void;
}) {
  const [check, setCheck] = useState<Check | null>(null);
  const [result, setResult] = useState<'current' | 'failed' | null>(null);
  const [checking, setChecking] = useState(false);

  const look = useCallback(
    async (say: boolean) => {
      if (Platform.OS !== 'android') return;
      setChecking(true);
      setResult(null);
      try {
        const u = await checkUpdate(say ? 'manual' : 'automatic');
        if (u.update === 'required') {
          onRequired(u);
          return;
        }
        setCheck(u);
        if (say) {
          if (u.update === 'offer' && u.latest) offerUpdate(u.latest, await updateReady(u.latest));
          else setResult('current');
        }
      } catch {
        if (say) setResult('failed');
      } finally {
        setChecking(false);
      }
    },
    [onRequired],
  );
  useEffect(() => {
    look(false);
  }, [look]);

  const rel = check && check.update !== 'none' ? check.latest : null;
  const update = useGetUpdate(rel);
  return (
    <>
      {!!rel && (
        <View style={[shared.card, { borderLeftWidth: 3, borderLeftColor: c.act, gap: 6 }]}>
          <Text style={shared.title}>
            {check?.update === 'required' ? t.updateRequired : t.updateAvailable} ·{' '}
            {fill(t.newVersion, { v: releaseLabel(rel) })}
          </Text>
          {!!notesOf(rel) && <Text style={shared.notes}>{notesOf(rel)}</Text>}
          <Text style={shared.hint}>{update.ready ? t.updateReady : t.apkHint}</Text>
          <Button
            title={update.ready ? t.installNow : `${t.downloadApk}${rel.size ? ` (${fmtBytes(rel.size)})` : ''}`}
            onPress={update.get}
            style={{ marginTop: 6 }}
          />
        </View>
      )}
      {check?.update === 'required' && !rel && <Flash kind="warn" text={t.updateRequired} />}

      {version && (
        <View style={shared.card}>
          <View style={[st.update, stacked && { alignItems: 'stretch', flexDirection: 'column' }]}>
            <View style={{ flexShrink: 1, gap: 4 }}>
              <Text style={shared.title}>{t.appName}</Text>
              <Text style={st.version}>
                {t.version} {installedVersion}
              </Text>
            </View>
            {Platform.OS === 'android' && (
              <Button
                small
                kind="ghost"
                busy={checking}
                title={t.checkUpdate}
                onPress={() => look(true)}
                icon="retry"
                style={{ flexShrink: 1 }}
              />
            )}
          </View>
          {result && (
            <View style={st.outcome}>
              {result === 'current' && <Icon name="check" size={17} color={c.online} />}
              <Text
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[st.resultText, result === 'failed' && { color: c.bad }]}
              >
                {result === 'current' ? t.upToDate : t.network}
              </Text>
            </View>
          )}
        </View>
      )}
    </>
  );
}

const st = StyleSheet.create({
  outcome: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: c.line,
  },
  resultText: { flexShrink: 1, color: c.text, fontSize: fs.sm, ...type(500) },
  update: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  version: { fontSize: fs.sm, color: c.muted, ...type(500) },
});
