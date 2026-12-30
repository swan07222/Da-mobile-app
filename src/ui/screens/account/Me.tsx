// My page in the site's look (the Shell's account menu: photo, name, email, roles, sign out), unfinished transfers, links to
// pay, plan, guides and the site's other pages, phone notifications, app version and updates (services/update.ts)
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { Account } from '../../../services/api';
import { lang, t, w } from '../../../services/i18n';
import type { Places } from '../../../services/places';
import type { Check } from '../../../services/update';
import type { ViewState } from '../../app/useView';
import { Avatar, Button } from '../../components';
import { c, fs, type } from '../../theme';
import { AppUpdate } from './AppUpdate';
import { askSignOut } from './askSignOut';
import { CubeDrawing } from './CubeDrawing';
import { Features } from './Features';
import { Links } from './Links';
import { PendingTransfers } from './PendingTransfers';
import { Preferences } from './Preferences';
import { st as shared } from './parts';
import { Reporting } from './Reporting';
import { RoleSwitcher } from './RoleSwitcher';
import { ZipSpace } from './ZipSpace';
import { shownAccount } from '../../../services/format';

const ROLE_NAMES: Record<string, [string, string]> = {
  superadmin: ['超级管理员', 'Super admin'],
  admin: ['管理员', 'Admin'],
  review: ['检视', 'Review'],
  tasker_online: ['作业员', 'Tasker'],
  tasker_offline: ['作业员（离线）', 'Tasker · offline'],
  client: ['客户', 'Client'],
};
const roleName = (r: string) => (ROLE_NAMES[r] ? ROLE_NAMES[r][lang === 'zh' ? 0 : 1] : r);

export default function Me({
  account,
  places,
  role,
  waiting,
  signOut,
  onRequired,
}: {
  account: Account;
  places: Places | null;
  role: ViewState;
  /** Join requests and invitations */
  waiting: number;
  signOut: () => void;
  onRequired: (u: Check) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 350;
  const me = places?.me;
  const roles =
    me?.roles ||
    account.roles
      .filter(r => r !== 'admin' || !account.roles.includes('superadmin'))
      .map(roleName)
      .join(' · ');
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
      <View style={[shared.card, st.head]}>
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
          <Text style={st.mail}>{shownAccount(me?.email || account.email)}</Text>
          {!role.choices.length && !!roles && <Text style={st.roles}>{roles}</Text>}
        </View>
        {!stacked && (
          <View pointerEvents="none" accessible={false} style={{ width: 78, height: 62 }}>
            <CubeDrawing />
          </View>
        )}
      </View>

      <RoleSwitcher choices={role.choices} choose={role.choose} />

      <Features account={account} view={role.view} places={role.places} waiting={waiting} />

      <PendingTransfers groups={places?.work ?? []} />
      <ZipSpace />
      <Links places={role.places} />
      <AppUpdate stacked={stacked} onRequired={onRequired} />
      <Text style={st.caption}>{t.preferences}</Text>
      <Preferences stacked={stacked} />
      <Text style={st.caption}>{t.reporting}</Text>
      <Reporting />
      <Button kind="danger" title={w('ui.Shell.signOut')} onPress={() => askSignOut(signOut)} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  caption: { fontSize: fs.base, color: c.ink, ...type(700), marginLeft: 4, marginTop: 6, marginBottom: -4 },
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
});
