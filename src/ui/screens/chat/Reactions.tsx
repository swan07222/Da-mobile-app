import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Reaction } from '../../../services/chat/messages';
import { t, w } from '../../../services/i18n';
import { useMotion } from '../../components/Motion';
import { c, fs, type } from '../../theme';

/** The server's reactions (GET /chat/api/reactions answers the same list) */
const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '👌', '🎉'];

/** Reaction chips under a bubble: a tap on one adds or takes back one's own; a long press says who */
export function Reactions({
  list,
  mine,
  onToggle,
}: {
  list: Reaction[];
  mine: boolean;
  onToggle: (emoji: string) => void;
}) {
  if (!list.length) return null;
  return (
    <View style={[st.reactions, mine && { justifyContent: 'flex-end' }]}>
      {list.map(x => (
        <Pressable
          key={x.emoji}
          onPress={() => onToggle(x.emoji)}
          onLongPress={() => Alert.alert(x.emoji, x.names.join('\n'))}
          accessibilityRole="button"
          accessibilityState={{ selected: x.mine }}
          hitSlop={{ top: 4, bottom: 4 }}
          accessibilityLabel={w('chat.Messages.reactedBy', { names: x.names.join(', '), emoji: x.emoji })}
          style={({ pressed }) => [st.reaction, x.mine && st.reactionMine, pressed && { opacity: 0.6 }]}
        >
          <Text style={[st.reactionText, x.mine && { color: c.actInk }]}>
            {x.emoji}
            {x.count > 1 ? ` ${x.count}` : ''}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** The row of reactions offered on a long press (above the actions sheet) */
export function ReactBar({
  visible,
  onPick,
  onClose,
}: {
  visible: boolean;
  onPick: (emoji: string) => void;
  onClose: () => void;
}) {
  const motion = useMotion();
  return (
    <Modal
      visible={visible}
      transparent
      animationType={motion ? 'fade' : 'none'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={st.back} onPress={onClose} accessibilityLabel={t.cancel}>
        <View style={st.reactBar}>
          {REACTIONS.map(e => (
            <Pressable
              key={e}
              onPress={() => {
                onClose();
                onPick(e);
              }}
              style={({ pressed }) => [st.reactPick, pressed && { backgroundColor: c.hover }]}
              accessibilityRole="button"
              accessibilityLabel={e}
            >
              <Text style={{ fontSize: 26 }}>{e}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  reaction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 44,
    minHeight: 36,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 18,
    backgroundColor: c.surface,
  },
  reactionMine: { borderColor: c.ink, backgroundColor: c.act },
  reactionText: { fontSize: fs.sm, color: c.text, ...type(600, true) },
  back: { flex: 1, backgroundColor: 'rgba(10,10,10,0.35)', justifyContent: 'flex-end' },
  reactBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: '60%',
    padding: 6,
    gap: 2,
    borderRadius: 26,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
  },
  reactPick: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
});
