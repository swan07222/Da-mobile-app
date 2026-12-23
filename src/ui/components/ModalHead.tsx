import { Pressable, StyleSheet, Text, View } from 'react-native';
import { w } from '../../services/i18n';
import { c, fs, type } from '../theme';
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
    minHeight: 56,
  },
  title: { flex: 1, fontSize: fs.md, color: c.text, ...type(700) },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
