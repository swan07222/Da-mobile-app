// The bars above the message box (Composer.tsx): the chosen GIF, photos and files, the message being answered, and that one is being edited
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Reply } from '../../../services/chat/messages';
import { shotOf, wantShots, watchShots } from '../../../services/chat/shots';
import { fmtBytes } from '../../../services/format';
import { fill, lang, t, w } from '../../../services/i18n';
import { Icon } from '../../components';
import { c, fs, r, type } from '../../theme';
import { type Gif, GifPreview } from './ChatPicker';
import type { Upload } from './pickAttachment';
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

/** The shot the next message is about */
export function ShotBar({ id, remove }: { id: string; remove: () => void }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const stop = watchShots(() => redraw(n => n + 1));
    wantShots([id]);
    return stop;
  }, [id]);
  const shot = shotOf(id);
  const code = shot?.code ?? '';
  return (
    <View style={st.replyBar}>
      <Icon name="tasks" size={18} color={c.text2} />
      <View style={{ flex: 1 }}>
        <Text style={st.replyTo} numberOfLines={1}>
          {code || w('chat.ChatList.shot')}
        </Text>
        {!!shot && (
          <Text style={st.replyText} numberOfLines={1}>
            {[shot.projectTitle, shot.label].filter(Boolean).join(' · ')}
          </Text>
        )}
      </View>
      <Pressable
        onPress={remove}
        style={st.icon}
        accessibilityRole="button"
        accessibilityLabel={w('chat.Composer.removeShot', { code })}
      >
        <Icon name="x" size={18} color={c.muted} />
      </Pressable>
    </View>
  );
}

/** What goes with the next tap on send, each with a way to leave it out */
export function StagedBar({ staged, remove }: { staged: Upload[]; remove: (x: Upload) => void }) {
  return (
    <View style={st.staged}>
      {staged.length > 1 && <Text style={st.count}>{fill(t.chosen, { n: staged.length })}</Text>}
      <ScrollView
        horizontal
        contentContainerStyle={{ gap: 8, paddingHorizontal: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        {staged.map(x => (
          <View key={x.uri}>
            {x.type.startsWith('image/') ? (
              <Image source={{ uri: x.uri }} style={st.photo} accessible accessibilityLabel={x.name} />
            ) : (
              <View style={st.file}>
                <Icon name="file" size={18} color={c.text2} />
                <Text style={st.fileName} numberOfLines={2}>
                  {x.name}
                </Text>
                <Text style={st.fileSize}>{fmtBytes(x.size)}</Text>
              </View>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={fill(t.removeAttachment, { name: x.name })}
              style={st.remove}
              onPress={() => remove(x)}
            >
              <View style={st.removeDot}>
                <Icon name="x" size={14} color="#fff" />
              </View>
            </Pressable>
          </View>
        ))}
      </ScrollView>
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
      <Pressable
        onPress={cancel}
        style={st.icon}
        accessibilityRole="button"
        accessibilityLabel={w('chat.Composer.cancelReply')}
      >
        <Icon name="x" size={18} color={c.muted} />
      </Pressable>
    </View>
  );
}

export function EditBar({ cancel }: { cancel: () => void }) {
  return (
    <View style={st.editBar}>
      <Text style={st.editText}>{w('chat.Composer.editingMessage')}</Text>
      <Pressable onPress={cancel} style={st.editBtn} accessibilityRole="button">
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
    backgroundColor: c.act,
  },
  editBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  staged: { paddingVertical: 8, gap: 6, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  count: { paddingHorizontal: 16, fontSize: fs.xs, color: c.muted, ...type(400) },
  photo: { width: 88, height: 88, borderRadius: r, backgroundColor: c.hover },
  file: {
    width: 132,
    height: 88,
    padding: 8,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: c.lineStrong,
    borderRadius: r,
  },
  fileName: { fontSize: fs.xs, color: c.text, ...type(600) },
  fileSize: { fontSize: fs.xs, color: c.muted, ...type(400) },
  remove: { position: 'absolute', top: 0, right: 0, width: 44, height: 44, alignItems: 'flex-end', padding: 4 },
  removeDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.65)',
  },
  editText: { fontSize: fs.sm, color: c.actInk, ...type(600) },
  editCancel: { fontSize: fs.sm, color: c.actInk, textDecorationLine: 'underline', ...type(600) },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: r },
});
