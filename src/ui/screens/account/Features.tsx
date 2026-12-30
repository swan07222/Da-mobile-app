// Under the person's name: what the role shown is there for (reviewing, its teams), announcements, teams, trials and the Projects
// page
import { View } from 'react-native';
import type { Account } from '../../../services/api';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import type { Places } from '../../../services/places';
import { clientOnly, type View as RoleView } from '../../../services/views';
import { LinkRow, openPage, st } from './parts';

export function Features({
  account,
  view,
  places,
  waiting,
}: {
  account: Account;
  view: RoleView | '';
  places: Places | null;
  waiting: number;
}) {
  // clients have no team and no trials, and a reviewer's are in their other roles, but for an invitation to answer
  const studio = view !== 'client' && view !== 'review' && !clientOnly(account);
  const announcements = places?.announcements ?? null;
  return (
    <View style={st.group}>
      {places?.pages.map(x => (
        <LinkRow key={x.href} label={x.name} waiting={x.badge} onPress={() => openPage(x)} />
      ))}
      {(studio || waiting > 0) && (
        <LinkRow label={t.teams.title} waiting={waiting} onPress={() => go({ name: 'Teams' })} />
      )}
      {studio && <LinkRow label={t.trials.title} onPress={() => go({ name: 'Trials' })} />}
      {announcements !== null && (
        <LinkRow
          label={w('ui.Bell.announcements')}
          waiting={announcements}
          onPress={() => go({ name: 'Announcements' })}
        />
      )}
      <LinkRow label={t.hall.title} last onPress={() => go({ name: 'Projects' })} />
    </View>
  );
}
