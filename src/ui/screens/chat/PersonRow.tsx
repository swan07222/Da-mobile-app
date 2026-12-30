import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Person } from '../../../services/chat/directory';
import { w } from '../../../services/i18n';
import { Avatar, Checkbox } from '../../components';
import { c, fs, type } from '../../theme';

/** A person to write to. picked: one of several to tick, ticked or not */
export function PersonRow({
  p,
  lead,
  busy,
  picked,
  onPress,
}: {
  p: Person;
  lead: boolean;
  busy?: boolean;
  picked?: boolean;
  onPress: () => void;
}) {
  const about = [lead ? w('chat.dialogs.teamLeader') : '', p.roles, p.group].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={picked === undefined ? 'button' : 'checkbox'}
      accessibilityState={picked === undefined ? { busy } : { checked: picked }}
      style={({ pressed }) => [st.item, pressed && { backgroundColor: c.hover }]}
    >
      <Avatar id={p.id} name={p.name} initials={p.initials} photo={p.photo} size={36} online={p.online} />
      <View style={{ flex: 1 }}>
        <Text style={st.name} numberOfLines={1}>
          {p.name}
        </Text>
        {!!about && (
          <Text style={st.about} numberOfLines={1}>
            {about}
          </Text>
        )}
      </View>
      {busy && <ActivityIndicator color={c.ink} size="small" />}
      {picked !== undefined && <Checkbox on={picked} />}
    </Pressable>
  );
}

const st = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  name: { fontSize: fs.md, color: c.text, ...type(600) },
  about: { color: c.muted, fontSize: fs.xs, ...type(400) },
});
