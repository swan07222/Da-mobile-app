// My page in the site's look (the Shell's account menu: photo, name, email, roles, sign out), unfinished transfers, phone
// notifications, app version and updates (from the platform: services/update.ts)
import type React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { type Account, installedVersion } from '../../../services/api';
import { currentSite } from '../../../services/config';
import { onPushChange, PushNotConfigured, pushAvailable, pushEnabled, setPushEnabled } from '../../../services/device';
import { fmtBytes } from '../../../services/format';
import { fill, lang, t, w } from '../../../services/i18n';
import type { Places } from '../../../services/places';
import { automaticUpdates, type Check, checkUpdate, releaseLabel, setAutomaticUpdates } from '../../../services/update';
import { Avatar, Button, confirm, Flash, Icon } from '../../components';
import { c, fs, r as radius, type } from '../../theme';
import { CubeDrawing } from './CubeDrawing';
import { PendingTransfers } from './PendingTransfers';
import { Reporting } from './Reporting';
import { downloadUpdate, notesOf, offerUpdate } from './updates';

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
  useEffect(() => onPushChange(() => setPush(pushEnabled())), []);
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
  const [check, setCheck] = useState<Check | null>(null);
  const [result, setResult] = useState<'current' | 'failed' | null>(null);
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
      setResult(null);
      try {
        const u = await checkUpdate(say ? 'manual' : 'automatic');
        if (u.update === 'required') {
          onRequired(u);
          return;
        }
        setCheck(u);
        if (say) {
          if (u.update === 'offer' && u.latest) offerUpdate(u.latest);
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
        {!stacked && (
          <View pointerEvents="none" accessible={false} style={{ width: 78, height: 62 }}>
            <CubeDrawing />
          </View>
        )}
      </View>

      <PendingTransfers />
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
            onPress={() => downloadUpdate(rel)}
            style={{ marginTop: 6 }}
          />
        </View>
      )}
      {check?.update === 'required' && !rel && <Flash kind="warn" text={t.updateRequired} />}

      <View style={st.card}>
        <View style={[st.update, stacked && { alignItems: 'stretch', flexDirection: 'column' }]}>
          <View style={{ flexShrink: 1, gap: 4 }}>
            <Text style={st.updateTitle}>{t.appName}</Text>
            <Text style={st.version}>
              {t.version} {installedVersion}
            </Text>
          </View>
          {Platform.OS === 'android' && (
            <Button
              small
              kind="ink"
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
      <Text style={st.caption}>{t.preferences}</Text>
      <View style={st.group}>
        {row(
          pushAvailable ? t.pushLabel : t.notifications,
          undefined,
          pushAvailable ? (
            changingPush ? (
              <ActivityIndicator accessibilityLabel={t.pushLabel} />
            ) : (
              <Switch
                trackColor={{ false: c.line, true: c.act }}
                thumbColor={c.ink}
                accessibilityLabel={t.pushLabel}
                value={push}
                onValueChange={changePush}
              />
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
              trackColor={{ false: c.line, true: c.act }}
              thumbColor={c.ink}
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

        {row(
          t.server,
          undefined,
          <Text style={[st.value, stacked && st.full]} numberOfLines={2}>
            {currentSite().replace(/^https?:\/\//, '')}
          </Text>,
          true,
        )}
      </View>
      <Text style={st.caption}>{t.reporting}</Text>
      <Reporting />
      <Button
        kind="danger"
        title={w('ui.Shell.signOut')}
        onPress={() => confirm(t.signOutAsk, '', { text: w('ui.Shell.signOut'), destructive: true, onPress: signOut })}
      />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  caption: { fontSize: fs.base, color: c.ink, ...type(700), marginLeft: 4, marginTop: 6, marginBottom: -4 },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontSize: fs.lg, color: c.text, ...type(700) },
  mail: { fontSize: fs.sm, color: c.muted, ...type(400, true) },
  roles: {
    alignSelf: 'flex-start',
    backgroundColor: c.bg,
    borderRadius: 4,
    marginTop: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    fontSize: fs.xs,
    color: c.text2,
    ...type(600),
  },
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
  version: { fontSize: 13, color: c.muted, ...type(500) },
  updateTitle: { fontSize: fs.md, color: c.text, ...type(700) },
  updateNotes: { fontSize: fs.base, color: c.text, lineHeight: 20, ...type(400) },
  hint: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
});
