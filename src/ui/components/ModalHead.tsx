import { Pressable, StyleSheet, Text, View } from 'react-native';
import { w } from '../../services/i18n';
import { c, fs, title as heading } from '../theme';
import { Icon } from './Icon';

/** The title and close button at the top of a full-screen dialog */
export function ModalHead({ title, close }: { title: string; close: () => void }) {
  return (
    <View style={st.head}>
      <Text style={st.title}>{title}</Text>
      <Pressable onPress={close} style={st.close} accessibilityRole="button" accessibilityLabel={w('common.close')}>
        <Icon name="x" size={22} color={c.text2} />
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 4,
    minHeight: 60,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
  },
  title: { flex: 1, fontSize: fs.lg, color: c.text, ...heading },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
