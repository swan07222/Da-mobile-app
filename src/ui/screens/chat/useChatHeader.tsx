import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import { Icon } from '../../components';
import { c, fs, type } from '../../theme';
import type { GroupConv } from './GroupInfo';

export type Nav = { setOptions: (o: object) => void; goBack: () => void };

/**
 * The chat's name in the header and a button beside it: a group's members, or what can be done in a chat of two (openMenu; null:
 * nothing). openInfo, openMenu: ones that stay the same
 */
export function useChatHeader(
  navigation: Nav | undefined,
  title: string,
  group: GroupConv | null,
  openInfo: () => void,
  openMenu: (() => void) | null,
) {
  // a chat opened by a notification does not know its name yet
  useEffect(() => {
    if (title && !group) navigation?.setOptions({ title });
  }, [title, group, navigation]);
  useEffect(() => {
    if (group || !navigation) return;
    navigation.setOptions({
      headerRight: openMenu
        ? () => (
            <Pressable
              onPress={openMenu}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={w('common.moreActions')}
              style={{ paddingHorizontal: 6 }}
            >
              <Icon name="more" size={22} color={c.text} />
            </Pressable>
          )
        : undefined,
    });
  }, [group, navigation, openMenu]);
  // a group: its name (it can be changed) and a button for its members in the header
  useEffect(() => {
    if (!group || !navigation) return;
    navigation.setOptions({
      title: group.title,
      headerRight: () => (
        <Pressable
          onPress={openInfo}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={w('chat.dialogs.groupInfo')}
          style={{ paddingHorizontal: 6 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="users" size={20} color={c.text} />
            <Text style={{ fontSize: fs.sm, color: c.text, ...type(600) }}>{group.members.length}</Text>
          </View>
        </Pressable>
      ),
    });
  }, [group, navigation, openInfo]);
}
