// The bars above the message box (Composer.tsx): the chosen GIF, the message being answered, and that one is being edited
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Reply } from '../../../services/chat/messages';
import { lang, t, w } from '../../../services/i18n';
import { Icon } from '../../components';
import { c, fs, r, type } from '../../theme';
import { type Gif, GifPreview } from './ChatPicker';
import { replyIcon, replyLine } from './Quote';

export function GifBar({ gif, remove }: { gif: Gif; remove: () => void }) {
  return (
    <View style={st.replyBar}>
      <View style={{ width: 54 }}>
        <GifPreview item={gif} />
      </View>
      <Text style={[st.replyText, { flex: 1 }]}>{gif[lang]} · GIF</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={lang === 'zh' ? '移除动图' : 'Remove GIF'}
        style={st.icon}
        onPress={remove}
      >
        <Icon name="x" size={18} color={c.muted} />
      </Pressable>
    </View>
  );
}

export function ReplyBar({ replying, cancel }: { replying: Reply; cancel: () => void }) {
  const symbol = replyIcon(replying);
  return (
    <View style={st.replyBar}>
      <View style={{ flex: 1 }}>
        <Text style={st.replyTo} numberOfLines={1}>
          {w('chat.Messages.replyingTo', { name: replying.fromName })}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {symbol && <Icon name={symbol} size={13} color={c.muted} />}
          <Text style={st.replyText} numberOfLines={1}>
            {replyLine(replying)}
          </Text>
        </View>
      </View>
      <Pressable onPress={cancel} hitSlop={8} accessibilityLabel={w('chat.Composer.cancelReply')}>
        <Icon name="x" size={18} color={c.muted} />
      </Pressable>
    </View>
  );
}

export function EditBar({ cancel }: { cancel: () => void }) {
  return (
    <View style={st.editBar}>
      <Text style={st.editText}>{w('chat.Composer.editingMessage')}</Text>
      <Pressable onPress={cancel} hitSlop={8}>
        <Text style={st.editCancel}>{t.cancel}</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.line,
    borderLeftWidth: 3,
    borderLeftColor: c.act,
  },
  replyTo: { fontSize: fs.xs, color: c.text, ...type(700) },
  replyText: { flexShrink: 1, fontSize: fs.sm, color: c.muted, ...type(400) },
  editBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: c.act,
  },
  editText: { fontSize: fs.sm, color: c.actInk, ...type(600) },
  editCancel: { fontSize: fs.sm, color: c.actInk, textDecorationLine: 'underline', ...type(600) },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: r },
});
