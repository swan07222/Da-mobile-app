import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { api } from '../../../services/api';
import { c, fs, r, type } from '../../theme';

/** The platform's ready answers, asked again each time the chat comes into view */
export function useQuickReplies(focused: boolean) {
  const [replies, setReplies] = useState<string[]>([]);
  useEffect(() => {
    if (!focused) return;
    api<{ replies: string[] }>('/chat/api/quick-replies').then(
      d => setReplies(d.replies || []),
      () => {},
    );
  }, [focused]);
  return replies;
}

/** The platform's ready answers, one press puts one in the message box */
export const QuickReplies = ({ items, pick }: { items: string[]; pick: (text: string) => void }) =>
  items.map(x => (
    <Pressable
      key={x}
      accessibilityRole="button"
      onPress={() => pick(x)}
      style={({ pressed }) => [st.chip, pressed && { backgroundColor: c.hover }]}
    >
      <Text style={st.chipText} numberOfLines={1}>
        {x}
      </Text>
    </Pressable>
  ));

const st = StyleSheet.create({
  chip: {
    maxWidth: 260,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
  },
  chipText: { fontSize: fs.sm, color: c.text2, ...type(400) },
});
