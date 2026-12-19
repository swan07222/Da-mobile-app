// My page in the site's look (the Shell's account menu: photo, name, email, roles, sign out), phone notifications, app version and updates (from the platform: src/update.ts), sign out
import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Account, appVersion } from '../api';
import { currentSite } from '../config';
import { isMuted, registerDevice } from '../device';
import { fill, lang, t, w } from '../i18n';
import { checkUpdate, Check, openDownload, Release } from '../update';
import { fmtBytes } from '../format';
import { Places } from '../shared';
import { c, fs, r as radius, title as titleType, type } from '../theme';
import { Avatar, Button, Flash } from '../ui';

const ROLE_NAMES: Record<string, [string, string]> = {
  superadmin: ['超级管理员', 'Super admin'], admin: ['管理员', 'Admin'], dispatch: ['分配台', 'Dispatch'], review: ['检视', 'Review'],
  repair: ['修正者', 'Repairer'], tasker_online: ['作业员', 'Tasker'], tasker_offline: ['作业员（离线）', 'Tasker · offline'],
  deliverer: ['交付', 'Deliverer'], client: ['客户', 'Client'],
};
const roleName = (r: string) => (ROLE_NAMES[r] ? ROLE_NAMES[r][lang === 'zh' ? 0 : 1] : r);
const notesOf = (rel: Release) => ((lang === 'zh' ? rel.notes?.zh || rel.notes?.en : rel.notes?.en || rel.notes?.zh) || '').trim();

/** "Version 1.1.0" with what is new, and a button that opens the APK in the browser. A required update cannot be put off */
export function UpdatePrompt({ rel, required, onClose }: { rel: Release; required: boolean; onClose?: () => void }) {
  const notes = notesOf(rel);
  const run = async () => {
    try { await openDownload(rel); } catch { Alert.alert(t.updateFailed, t.network); }
    // a required update asks again when the person comes back without installing it
    if (required) setTimeout(() => UpdatePrompt({ rel, required, onClose }), 1500);
  };
  Alert.alert(required ? t.updateRequired : t.updateAvailable, `${fill(t.newVersion, { v: rel.version })}${rel.size ? ` · ${fmtBytes(rel.size)}` : ''}${notes ? `\n\n${notes}` : ''}\n\n${t.apkHint}`,
    required ? [{ text: t.downloadApk, onPress: run }] : [{ text: t.later, style: 'cancel', onPress: onClose }, { text: t.downloadApk, onPress: run }],
    { cancelable: !required });
  return null;
}

export default function Me({ account, me, signOut }: { account: Account; me: Places['me']; signOut: () => void }) {
  const [muted, setMuted] = useState(false);
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(false);

  const look = async (say: boolean) => {
    if (Platform.OS !== 'android') return;
    setChecking(true);
    try {
      const u = await checkUpdate();
      setCheck(u);
      if (say && (u.update === 'none' || !u.latest)) Alert.alert(t.upToDate);
    } catch { if (say) Alert.alert(t.network); }
    setChecking(false);
  };
  useEffect(() => { look(false); isMuted().then(setMuted); }, []);

  const row = (label: string, onPress: (() => void) | undefined, right?: React.ReactNode, last?: boolean) => (
    <Pressable style={({ pressed }) => [st.row, last && { borderBottomWidth: 0 }, pressed && onPress && { backgroundColor: c.hover }]} onPress={onPress} disabled={!onPress}>
      <Text style={st.label}>{label}</Text>{right ?? <Text style={st.chev}>›</Text>}
    </Pressable>
  );
  const rel = check && check.update !== 'none' ? check.latest : null;
  const roles = (me?.roles || account.roles.filter((r) => r !== 'admin' || !account.roles.includes('superadmin')).map(roleName).join(' · '));
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
      <Text style={[st.h1, titleType]}>{w('ui.Shell.myPage')}</Text>
      <View style={[st.card, st.head]}>
        <Avatar id={me?.id || account.id} name={me?.name || account.name} initials={me?.initials} photo={me?.photo} size={56} ink />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={st.name}>{me?.name || account.name}</Text>
          <Text style={st.mail}>{me?.email || account.email}</Text>
          {!!roles && <Text style={st.roles}>{roles}</Text>}
        </View>
      </View>

      {!!rel && (
        <View style={[st.card, { borderLeftWidth: 3, borderLeftColor: c.act, gap: 6 }]}>
          <Text style={st.updateTitle}>{check!.update === 'required' ? t.updateRequired : t.updateAvailable} · {fill(t.newVersion, { v: rel.version })}</Text>
          {!!notesOf(rel) && <Text style={st.updateNotes}>{notesOf(rel)}</Text>}
          <Text style={st.hint}>{t.apkHint}</Text>
          <Button title={`${t.downloadApk}${rel.size ? ` (${fmtBytes(rel.size)})` : ''}`} onPress={() => openDownload(rel).catch(() => Alert.alert(t.updateFailed, t.network))} style={{ marginTop: 6 }} />
        </View>
      )}
      {check?.update === 'required' && !rel && <Flash kind="warn" text={t.updateRequired} />}

      <View style={st.group}>
        {row(t.mute, undefined, <Switch value={muted} onValueChange={(v) => { setMuted(v); registerDevice(v); }} trackColor={{ true: c.act, false: c.line }} thumbColor={muted ? c.ink : '#fff'} />)}
        {/* iPhone: updates come from the App Store / TestFlight, not from the platform */}
        {Platform.OS === 'android'
          ? row(`${t.checkUpdate} (${t.version} ${appVersion})`, () => look(true), checking ? <Text style={st.chev}>…</Text> : undefined)
          : row(t.version, undefined, <Text style={st.value}>{appVersion}</Text>)}
        {row(t.server, undefined, <Text style={st.value} numberOfLines={1}>{currentSite().replace(/^https?:\/\//, '')}</Text>, true)}
      </View>
      <Button kind="danger" title={w('ui.Shell.signOut')}
        onPress={() => Alert.alert(t.signOutAsk, '', [{ text: t.cancel, style: 'cancel' }, { text: w('ui.Shell.signOut'), style: 'destructive', onPress: signOut }])} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: 24, lineHeight: 30, color: c.text },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontSize: fs.lg - 2, color: c.text, ...type(700) },
  mail: { fontSize: fs.sm, color: c.muted, ...type(400, true) },
  roles: { fontSize: fs.xs, color: c.text2, ...type(600) },
  group: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 52, borderBottomWidth: 1, borderBottomColor: c.subtle },
  label: { fontSize: fs.base + 1, color: c.text, ...type(500) },
  value: { fontSize: fs.sm, color: c.muted, maxWidth: '55%', ...type(400, true) },
  chev: { fontSize: 22, color: c.muted },
  updateTitle: { fontSize: fs.md, color: c.text, ...type(700) },
  updateNotes: { fontSize: fs.base, color: c.text, lineHeight: 20, ...type(400) },
  hint: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
});
