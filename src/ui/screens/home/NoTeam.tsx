// A new account has no team yet, so no work: says so and leads to Teams, where one is searched and asked to join.
import { useEffect } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { type Account, me } from '../../../services/api';
import { t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import type { Places } from '../../../services/places';
import { Button } from '../../components';
import { c, fs, r, type } from '../../theme';

const TASKER = /^(tasker_online|tasker_offline)$/;

/** No team and no work anywhere; admins, reviewers and clients need no team. Unknown until the menu has been read */
export const needsTeam = (a: Account, p: Places | null) =>
  !!p &&
  !a.teamId &&
  a.roles.every(role => TASKER.test(role)) &&
  !(p.work.length || p.offline.length || p.projects.length || p.client);

export default function NoTeam({ onAccount }: { onAccount: (a: Account) => void }) {
  // The account the app holds is from its start: a leader may have accepted since, which gives a team, a role and a work group
  useEffect(() => {
    let active = true;
    const check = () =>
      me()
        .then(a => active && onAccount(a))
        .catch(() => {});
    void check();
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') void check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [onAccount]);
  return (
    <View style={st.card}>
      <Text style={st.title}>{t.noTeamTitle}</Text>
      <Text style={st.text}>{t.noTeamText}</Text>
      <Button title={t.noTeamOpen} onPress={() => go({ name: 'Teams' })} />
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: c.surface, borderRadius: r, borderWidth: 1, borderColor: c.line, margin: 12, padding: 14 },
  title: { fontSize: fs.md, color: c.text, marginBottom: 4, ...type(700) },
  text: { fontSize: fs.sm, color: c.text2, lineHeight: 20, marginBottom: 10, ...type(400) },
});
