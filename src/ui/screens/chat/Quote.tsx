// The quote of what a reply answers and "Forwarded from", drawn as the website does (areas/chat/Messages.tsx)
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Reply } from '../../../services/chat/messages';
import { w } from '../../../services/i18n';
import { Icon, type IconName } from '../../components';
import { c, fs, type } from '../../theme';

type Quoted = Pick<Reply, 'text' | 'file' | 'voice' | 'image'>;

/** What a quote says when the message quoted has no words: its file, a photo or a voice message */
export const replyLine = (q: Quoted) =>
  q.text || (q.voice ? w('chat.Messages.voiceMessage') : q.image ? w('chat.Messages.photo') : q.file || '');
/** The icon before a quote with no words */
export const replyIcon = (q: Quoted): IconName | null =>
  q.text ? null : q.voice ? 'mic' : q.image ? 'image' : q.file ? 'clip' : null;

/** The message a reply answers, at the top of the bubble; a tap goes to it. onLongPress: the bubble's own, whose touch this takes */
export function ReplyQuote({
  q,
  mine,
  onPress,
  onLongPress,
}: {
  q: Reply;
  mine: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
}) {
  const icon = replyIcon(q);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={[st.quote, mine && st.quoteMine]}
      accessibilityRole="button"
    >
      <Text style={[st.quoteName, mine && { color: c.onInk }]} numberOfLines={1}>
        {q.fromName}
      </Text>
      <View style={st.quoteRow}>
        {icon && <Icon name={icon} size={14} color={mine ? c.onInkMuted : c.muted} />}
        <Text style={[st.quoteText, mine && { color: c.onInkMuted }, q.gone && st.quoteGone]} numberOfLines={2}>
          {replyLine(q)}
        </Text>
      </View>
    </Pressable>
  );
}

export function Forwarded({ name, mine }: { name: string; mine: boolean }) {
  return (
    <View style={st.quoteRow}>
      <Icon name="forward" size={13} color={mine ? c.onInkMuted : c.muted} />
      <Text style={[st.forwarded, mine && { color: c.onInkMuted }]} numberOfLines={1}>
        {w('chat.Messages.forwardedFrom', { name })}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  quoteRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  quote: {
    marginBottom: 5,
    paddingLeft: 8,
    paddingVertical: 2,
    borderLeftWidth: 3,
    borderLeftColor: c.act,
    backgroundColor: c.subtle,
    borderRadius: 2,
  },
  quoteMine: { borderLeftColor: c.onInkAct, backgroundColor: c.inkSoft },
  quoteName: { fontSize: fs.xs, color: c.text, ...type(700) },
  quoteText: { flexShrink: 1, fontSize: fs.sm, color: c.muted, ...type(400) },
  quoteGone: { fontStyle: 'italic' },
  forwarded: { flexShrink: 1, marginBottom: 3, fontSize: fs.xs, fontStyle: 'italic', color: c.muted, ...type(400) },
});
