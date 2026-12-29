// Teams, trials and the Projects page, under the person's name. The role view shown decides which are listed
import { View } from 'react-native';
import type { Account } from '../../../services/api';
import { t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import type { View as RoleView } from '../../../services/views';
import { LinkRow, st } from './parts';

export function Features({ account, view, waiting }: { account: Account; view: RoleView | ''; waiting: number }) {
  // clients have no team and no trials
  const studio = view !== 'client' && !(account.roles.length > 0 && account.roles.every(r => r === 'client'));
  return (
    <View style={st.group}>
      {studio && (
        <LinkRow label={t.teams.title} note={waiting ? String(waiting) : ''} onPress={() => go({ name: 'Teams' })} />
      )}
      {studio && view !== 'review' && <LinkRow label={t.trials.title} onPress={() => go({ name: 'Trials' })} />}
      <LinkRow label={t.hall.title} last onPress={() => go({ name: 'Projects' })} />
    </View>
  );
}
