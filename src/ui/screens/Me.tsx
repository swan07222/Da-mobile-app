// My page in the site's look (the Shell's account menu: photo, name, email, roles, sign out), phone notifications, app version and updates (from the platform: src/update.ts), sign out
import { useFocusEffect } from '@react-navigation/native';
import { discard, pending, type Transfer } from '../../services/transfers';
import { go } from '../../services/notify';
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { preference, savePreference } from '../../services/database';
import {
  useWindowDimensions,
  ActivityIndicator,
  AppState,
  Switch,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { type Account, installedVersion } from '../../services/api';
import { clearRecoveryNotice } from '../../services/background';
import { pushAvailable, pushEnabled, PushNotConfigured, setPushEnabled } from '../../services/device';
import { currentSite } from '../../services/config';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fill, lang, t, w } from '../../services/i18n';
import {
  automaticUpdates,
  checkUpdate,
  type Check,
  openDownload,
  releaseLabel,
  type Release,
  setAutomaticUpdates,
} from '../../services/update';
import { fmtBytes } from '../../services/format';
import type { Places } from '../../services/shared';
import { c, fs, r as radius, title as titleType, type } from '../theme';
import { Icon } from '../icons';
import { Avatar, Button, Flash } from '../components';

const ROLE_NAMES: Record<string, [string, string]> = {
  superadmin: ['超级管理员', 'Super admin'],
  admin: ['管理员', 'Admin'],
  dispatch: ['分配台', 'Dispatch'],
  review: ['检视', 'Review'],
  repair: ['修正者', 'Repairer'],
  tasker_online: ['作业员', 'Tasker'],
  tasker_offline: ['作业员（离线）', 'Tasker · offline'],
  deliverer: ['交付', 'Deliverer'],
  client: ['客户', 'Client'],
};
const roleName = (r: string) => (ROLE_NAMES[r] ? ROLE_NAMES[r][lang === 'zh' ? 0 : 1] : r);
const notesOf = (rel: Release) =>
  ((lang === 'zh' ? rel.notes?.zh || rel.notes?.en : rel.notes?.en || rel.notes?.zh) || '').trim();

export function offerUpdate(rel: Release, automatic = false) {
  Alert.alert(
    t.updateAvailable,
    [fill(t.newVersion, { v: releaseLabel(rel) }), notesOf(rel), automatic ? t.autoPending : t.apkHint]
      .filter(Boolean)
      .join('\n\n'),
    [
      { text: automatic ? 'OK' : t.later, style: 'cancel' },
      { text: t.downloadApk, onPress: () => openDownload(rel).catch(() => Alert.alert(t.updateFailed, t.network)) },
    ],
  );
}

export function RequiredUpdate({ rel, retry }: { rel: Release | null; retry: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text style={[st.h1, titleType]}>{t.updateRequired}</Text>
        {!!rel && (
          <>
            <Text style={st.updateTitle}>{fill(t.newVersion, { v: releaseLabel(rel) })}</Text>
            {!!notesOf(rel) && <Text style={st.updateNotes}>{notesOf(rel)}</Text>}
            <Text style={st.hint}>{t.apkHint}</Text>
            <Button
              title={t.downloadApk}
              onPress={() => openDownload(rel).catch(() => Alert.alert(t.updateFailed, t.network))}
            />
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

function PendingTransfers() {
  const [items, setItems] = useState<Transfer[]>([]);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    try {
      setItems(pending());
      clearRecoveryNotice();
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(refresh);
  const remove = (item: Transfer) =>
    Alert.alert(item.name, t.discardHint, [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.discardZip,
        style: 'destructive',
        onPress: () => {
          try {
            discard(item);
            refresh();
          } catch {
            setFailed(true);
          }
        },
      },
    ]);
  if (!items.length && !failed) return null;
  return (
    <View style={[st.card, { gap: 10 }]}>
      <Text style={st.updateTitle}>
        {t.transfers} · {items.length}
      </Text>
      {failed && <Flash kind="bad" text={t.storageError} />}
      {items.map(item => {
        const { org, id, tab, title } = item;
        const action = item.kind === 'download' ? t.restartZip : item.checking ? t.checkZip : t.resumeZip;
        return (
          <View key={item.key} style={{ gap: 6, borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }}>
            <Text style={st.label} numberOfLines={1}>
              {title} · {org}
            </Text>
            <Text style={st.hint} numberOfLines={2}>
              {item.name}
            </Text>
            {!!item.size && (
              <Text style={st.hint}>
                {fmtBytes(item.received)} / {fmtBytes(item.size)}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button
                small
                title={action}
                onPress={() => go({ name: 'Task', params: { org, id, tab, title } })}
                style={{ flexGrow: 1 }}
              />
              <Button small kind="ghost" title={t.discardZip} onPress={() => remove(item)} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function Me({
  account,
  me,
  signOut,
  onRequired,
}: {
  account: Account;
  me: Places['me'];
  signOut: () => void;
  onRequired: (u: Check) => void;
}) {
  const [push, setPush] = useState(pushEnabled);
  const [changingPush, setChangingPush] = useState(false);
  const changePush = async (value: boolean) => {
    setChangingPush(true);
    try {
      if (!(await setPushEnabled(value))) Alert.alert(t.notifications, t.pushPermission);
    } catch (error) {
      Alert.alert(t.error, error instanceof PushNotConfigured ? t.pushServerMissing : t.pushFailed);
    } finally {
      setPush(pushEnabled());
      setChangingPush(false);
    }
  };
  const [report, setReport] = useState(() => {
    try {
      return preference('diagnostics') === '1';
    } catch {
      return false;
    }
  });
  const reportLabel =
    lang === 'zh'
      ? '向平台发送页面错误类型（与账号关联）'
      : 'Send screen error types to the platform with my account ID';
  const [transferReport, setTransferReport] = useState(() => {
    try {
      return preference('transferDiagnostics') === '1';
    } catch {
      return false;
    }
  });
  const transferLabel =
    lang === 'zh'
      ? '同时报告传输错误类型（不含文件名或内容）'
      : 'Include transfer error types without file names or contents';
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);
  const [auto, setAuto] = useState<boolean | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const refresh = () => automaticUpdates().then(mode => setAuto(mode === 'unavailable' ? null : mode === 'on'));
    void refresh();
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, []);

  const look = useCallback(
    async (say: boolean) => {
      if (Platform.OS !== 'android') return;
      setChecking(true);
      try {
        const u = await checkUpdate(say ? 'manual' : 'automatic');
        if (u.update === 'required') {
          onRequired(u);
          return;
        }
        setCheck(u);
        if (say) {
          if (u.update === 'offer' && u.latest) offerUpdate(u.latest);
          else Alert.alert(t.upToDate);
        }
      } catch {
        if (say) Alert.alert(t.network);
      } finally {
        setChecking(false);
      }
    },
    [onRequired],
  );
  useEffect(() => {
    look(false);
  }, [look]);

  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 350;
  const row = (label: string, onPress: (() => void) | undefined, right?: React.ReactNode, last?: boolean) => (
    <Pressable
      style={({ pressed }) => [
        st.row,
        stacked && { flexDirection: 'column', alignItems: 'flex-start', gap: 6 },
        last && { borderBottomWidth: 0 },
        pressed && onPress && { backgroundColor: c.hover },
      ]}
      accessibilityRole={onPress ? 'button' : undefined}
      onPress={onPress}
      disabled={!onPress}
    >
      <Text style={st.label}>{label}</Text>
      {right ?? <Text style={st.chev}>›</Text>}
    </Pressable>
  );
  const rel = check && check.update !== 'none' ? check.latest : null;
  const roles =
    me?.roles ||
    account.roles
      .filter(r => r !== 'admin' || !account.roles.includes('superadmin'))
      .map(roleName)
      .join(' · ');
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
      <View style={[st.card, st.head]}>
        <Avatar
          id={me?.id || account.id}
          name={me?.name || account.name}
          initials={me?.initials}
          photo={me?.photo}
          size={56}
          ink
        />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.name}>{me?.name || account.name}</Text>
          <Text style={st.mail}>{me?.email || account.email}</Text>
          {!!roles && <Text style={st.roles}>{roles}</Text>}
        </View>
      </View>

      <PendingTransfers />
      <Text style={st.caption}>{t.reporting}</Text>
      <View style={st.group}>
        <View style={[st.row, !report && { borderBottomWidth: 0 }]}>
          <Text style={[st.label, { flex: 1 }]}>{reportLabel}</Text>
          <Switch
            value={report}
            accessibilityLabel={reportLabel}
            onValueChange={value => {
              try {
                savePreference('diagnostics', value ? '1' : '0');
                setReport(value);
              } catch {
                Alert.alert(t.storageError);
              }
            }}
          />
        </View>
        {report && (
          <View style={[st.row, { borderBottomWidth: 0 }]}>
            <Text style={[st.label, { flex: 1 }]}>{transferLabel}</Text>
            <Switch
              value={transferReport}
              accessibilityLabel={transferLabel}
              onValueChange={value => {
                try {
                  savePreference('transferDiagnostics', value ? '1' : '0');
                  setTransferReport(value);
                } catch {
                  Alert.alert(t.storageError);
                }
              }}
            />
          </View>
        )}
      </View>
      {!!rel && (
        <View style={[st.card, { borderLeftWidth: 3, borderLeftColor: c.act, gap: 6 }]}>
          <Text style={st.updateTitle}>
            {check?.update === 'required' ? t.updateRequired : t.updateAvailable} ·{' '}
            {fill(t.newVersion, { v: releaseLabel(rel) })}
          </Text>
          {!!notesOf(rel) && <Text style={st.updateNotes}>{notesOf(rel)}</Text>}
          <Text style={st.hint}>{t.apkHint}</Text>
          <Button
            title={`${t.downloadApk}${rel.size ? ` (${fmtBytes(rel.size)})` : ''}`}
            onPress={() => openDownload(rel).catch(() => Alert.alert(t.updateFailed, t.network))}
            style={{ marginTop: 6 }}
          />
        </View>
      )}
      {check?.update === 'required' && !rel && <Flash kind="warn" text={t.updateRequired} />}

      <Text style={st.caption}>{t.preferences}</Text>
      <View style={st.group}>
        {row(
          pushAvailable ? t.pushLabel : t.notifications,
          undefined,
          pushAvailable ? (
            changingPush ? (
              <ActivityIndicator accessibilityLabel={t.pushLabel} />
            ) : (
              <Switch accessibilityLabel={t.pushLabel} value={push} onValueChange={changePush} />
            )
          ) : (
            <Text style={[st.value, stacked && st.full]}>{t.pushUnavailable}</Text>
          ),
        )}
        {/* iPhone: updates come from the App Store / TestFlight, not from the platform */}
        {auto !== null && (
          <View style={st.row}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={st.label}>{t.autoUpdates}</Text>
              <Text style={st.hint}>{auto ? t.autoEnabled : t.autoHint}</Text>
            </View>
            <Switch
              value={auto}
              accessibilityLabel={t.autoUpdates}
              onValueChange={value => {
                setAutomaticUpdates(value)
                  .then(setAuto)
                  .catch(() => Alert.alert(t.updateFailed));
              }}
            />
          </View>
        )}
        {Platform.OS === 'android'
          ? row(
              t.checkUpdate,
              checking ? undefined : () => look(true),
              <View style={st.version}>
                <Text style={[st.value, { maxWidth: '100%' }]}>{checking ? '…' : installedVersion}</Text>
                <Icon name="chevron" color={c.muted} size={16} />
              </View>,
            )
          : row(t.version, undefined, <Text style={[st.value, stacked && st.full]}>{installedVersion}</Text>)}
        {row(
          t.server,
          undefined,
          <Text style={[st.value, stacked && st.full]} numberOfLines={2}>
            {currentSite().replace(/^https?:\/\//, '')}
          </Text>,
          true,
        )}
      </View>
      <Button
        kind="danger"
        title={w('ui.Shell.signOut')}
        onPress={() =>
          Alert.alert(t.signOutAsk, '', [
            { text: t.cancel, style: 'cancel' },
            { text: w('ui.Shell.signOut'), style: 'destructive', onPress: signOut },
          ])
        }
      />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: 24, lineHeight: 30, color: c.text },
  caption: { fontSize: fs.sm, color: c.muted, ...type(600), marginLeft: 4, marginTop: 6, marginBottom: -4 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontSize: fs.lg - 2, color: c.text, ...type(700) },
  mail: { fontSize: fs.sm, color: c.muted, ...type(400, true) },
  roles: { fontSize: fs.xs, color: c.text2, ...type(600) },
  group: { overflow: 'hidden', backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 12,
    minHeight: 58,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  label: { flexShrink: 1, lineHeight: 21, fontSize: fs.base, color: c.text, ...type(500) },
  value: { fontSize: fs.sm, color: c.muted, maxWidth: '55%', ...type(400, true) },
  chev: { fontSize: 22, color: c.muted },
  full: { maxWidth: '100%' },
  version: { flexDirection: 'row', gap: 5, alignItems: 'center', flexShrink: 1 },
  updateTitle: { fontSize: fs.md, color: c.text, ...type(700) },
  updateNotes: { fontSize: fs.base, color: c.text, lineHeight: 20, ...type(400) },
  hint: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
});
