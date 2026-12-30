// What is about the app rather than the person's work: its version and updates, language and notifications, what it may report,
// privacy, and signing out. Opened from the Me tab.
import { ScrollView, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { t, w } from '../../../services/i18n';
import type { Check } from '../../../services/update';
import { Button } from '../../components';
import { c, fs, type } from '../../theme';
import { AppUpdate } from './AppUpdate';
import { askSignOut } from './askSignOut';
import { Preferences } from './Preferences';
import { Reporting } from './Reporting';

export function Settings({ signOut, onRequired }: { signOut: () => void; onRequired: (u: Check) => void }) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 350;
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 + insets.bottom }}
    >
      <AppUpdate version stacked={stacked} onRequired={onRequired} />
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
});
