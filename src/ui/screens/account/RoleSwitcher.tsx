// Under the person's name, with two or more roles: which one the app shows (services/views.ts)
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../../../services/i18n';
import type { ViewState } from '../../app/useView';
import { Badge } from '../../components';
import { c, fs, r, type } from '../../theme';

export function RoleSwitcher({ choices, choose }: Pick<ViewState, 'choices' | 'choose'>) {
  if (!choices.length) return null;
  return (
    <View style={st.row} accessibilityRole="radiogroup" accessibilityLabel={t.viewAs}>
      {choices.map(x => (
        <Pressable
          key={x.view}
          onPress={() => choose(x.view)}
          accessibilityRole="radio"
          accessibilityState={{ checked: x.on }}
          accessibilityLabel={x.waiting ? `${t.views[x.view]}, ${x.waiting}` : t.views[x.view]}
          style={({ pressed }) => [st.choice, x.on && st.on, pressed && !x.on && { backgroundColor: c.hover }]}
        >
          <Text style={[st.text, x.on && st.textOn]}>{t.views[x.view]}</Text>
          {!!x.waiting && <Badge n={x.waiting} kind="grey" />}
        </Pressable>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: r,
    borderWidth: 1,
    borderColor: c.line,
  },
  on: { backgroundColor: c.subtle, borderColor: c.act },
  text: { fontSize: fs.sm, color: c.text2, ...type(600) },
  textOn: { color: c.ink, ...type(800) },
});
