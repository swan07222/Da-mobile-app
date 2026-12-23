// The message box (website areas/chat/Composer.tsx): what is being answered or edited, quick replies, attach, and hold to
// record a voice message when the box is empty.
import { useEffect, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Reply } from '../../../services/chat/messages';
import { lang, t, w } from '../../../services/i18n';
import { Icon } from '../../components';
import { useKeyboardOpen } from '../../hooks/useKeyboardOpen';
import { c, fs, r, type } from '../../theme';
import { ChatPicker, type Gif, GifPreview, pickerLabel } from './ChatPicker';
import { QuickReplies } from './QuickReplies';
import { replyIcon, replyLine } from './Quote';
import { Recorder } from './Recorder';

const MAX = 4000;
const WARN = 3600;

export function Composer({
  text,
  setText,
  gif,
  setGif,
  replying,
  cancelReply,
  editing,
  cancelEdit,
  replies,
  focused,
  attach,
  submit,
  sendVoice,
}: {
  text: string;
  gif: Gif | null;
  setGif: (value: Gif | null) => void;
  setText: (text: string) => void;
  replying: Reply | null;
  cancelReply: () => void;
  editing: boolean;
  cancelEdit: () => void;
  replies: string[];
  focused: boolean;
  attach: () => void;
  submit: () => void;
  sendVoice: (uri: string, ms: number) => void;
}) {
  const [picking, setPicking] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const caret = useRef<{ start: number; end: number } | null>(null);
  const allowGif = !editing && !gif;
  function insert(icon: string) {
    const { start, end } = caret.current ?? { start: text.length, end: text.length };
    const value = text.slice(0, start) + icon + text.slice(end);
    if (value.length > MAX) {
      Alert.alert(lang === 'zh' ? '消息不能超过 4000 个字符' : 'Messages can contain up to 4,000 characters');
      return;
    }
    const pos = Math.min(start, text.length) + icon.length;
    setText(value);
    caret.current = { start: pos, end: pos };
    requestAnimationFrame(() => input.current?.setSelection(pos, pos));
  }
  const [showReplies, setShowReplies] = useState(false);
  const [recording, setRecording] = useState(false);
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOpen();

  // Recording keeps the composer mounted; close quick replies so a chip cannot replace the hidden draft mid-hold.
  useEffect(() => {
    if (recording) setShowReplies(false);
  }, [recording]);

  const send = () => {
    if (!editing) setShowReplies(false);
    submit();
  };
  const replySymbol = replying && replyIcon(replying);
  const left = MAX - text.length;
  return (
    <>
      {picking && <ChatPicker insert={insert} attach={allowGif ? setGif : undefined} close={() => setPicking(false)} />}
      {gif && (
        <View style={st.replyBar}>
          <View style={{ width: 54 }}>
            <GifPreview item={gif} />
          </View>
          <Text style={[st.replyText, { flex: 1 }]}>{gif[lang]} · GIF</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={lang === 'zh' ? '移除动图' : 'Remove GIF'}
            style={st.icon}
            onPress={() => setGif(null)}
          >
            <Icon name="x" size={18} color={c.muted} />
          </Pressable>
        </View>
      )}
      {replying && !editing && (
        <View style={st.replyBar}>
          <View style={{ flex: 1 }}>
            <Text style={st.replyTo} numberOfLines={1}>
              {w('chat.Messages.replyingTo', { name: replying.fromName })}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {replySymbol && <Icon name={replySymbol} size={13} color={c.muted} />}
              <Text style={st.replyText} numberOfLines={1}>
                {replyLine(replying)}
              </Text>
            </View>
          </View>
          <Pressable onPress={cancelReply} hitSlop={8} accessibilityLabel={w('chat.Composer.cancelReply')}>
            <Icon name="x" size={18} color={c.muted} />
          </Pressable>
        </View>
      )}
      {editing && (
        <View style={st.editBar}>
          <Text style={st.editText}>{w('chat.Composer.editingMessage')}</Text>
          <Pressable onPress={cancelEdit} hitSlop={8}>
            <Text style={st.editCancel}>{t.cancel}</Text>
          </Pressable>
        </View>
      )}
      {showReplies && replies.length > 0 && (
        <ScrollView
          horizontal
          style={st.replies}
          contentContainerStyle={{ gap: 6, padding: 8 }}
          keyboardShouldPersistTaps="handled"
        >
          <QuickReplies
            items={replies}
            pick={x => {
              setText(x);
              setShowReplies(false);
            }}
          />
        </ScrollView>
      )}
      {left <= MAX - WARN && (
        <Text style={[st.left, left < 0 && { color: c.bad }]}>{w('chat.Composer.charsLeft', { n: left })}</Text>
      )}
      <View style={[st.compose, { paddingBottom: 12 + (keyboard ? 0 : insets.bottom) }]}>
        <View collapsable={false} style={st.composeRow}>
          {/* Keep the focused input mounted so the keyboard cannot move the mic mid-hold. */}
          <View
            collapsable={false}
            style={[st.composeRow, { flex: 1 }, recording && { opacity: 0 }]}
            pointerEvents={recording ? 'none' : 'auto'}
            accessibilityElementsHidden={recording}
            importantForAccessibility={recording ? 'no-hide-descendants' : 'auto'}
          >
            {allowGif && (
              <Pressable
                accessibilityRole="button"
                onPress={attach}
                style={st.icon}
                accessibilityLabel={w('chat.Composer.attach')}
              >
                <Icon name="clip" size={22} color={c.text2} />
              </Pressable>
            )}
            {!editing && replies.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowReplies(v => !v)}
                style={[st.icon, showReplies && { backgroundColor: c.hover }]}
                accessibilityLabel={w('chat.Composer.quickReplies')}
              >
                <Icon name="quick" size={22} color={c.text2} />
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={pickerLabel(allowGif)}
              onPress={() => {
                Keyboard.dismiss();
                setShowReplies(false);
                setPicking(true);
              }}
              style={st.icon}
            >
              <Icon name="smile" size={22} color={c.text2} />
            </Pressable>
            <TextInput
              ref={input}
              onSelectionChange={e => {
                caret.current = e.nativeEvent.selection;
              }}
              cursorColor={c.ink}
              selectionColor={c.act}
              selectionHandleColor={c.ink}
              accessibilityLabel={w('chat.Composer.writeAMessage')}
              style={st.input}
              value={text}
              onChangeText={v => {
                if (!recording) setText(v);
              }}
              placeholder={w('chat.Composer.writeAMessage')}
              placeholderTextColor={c.faint}
              multiline
              maxLength={MAX}
            />
          </View>
          {recording || (!editing && !gif && !text.trim()) ? (
            <Recorder focused={focused} onDone={sendVoice} onRecording={setRecording} />
          ) : (
            <Pressable
              onPress={send}
              accessibilityRole="button"
              accessibilityLabel={editing ? w('chat.Composer.save') : w('chat.Composer.send')}
              style={({ pressed }) => [
                st.send,
                pressed && { backgroundColor: c.actHover },
                !gif && !text.trim() && { opacity: 0.45 },
              ]}
              disabled={!gif && !text.trim()}
            >
              <Icon name={editing ? 'check' : 'send'} size={22} color={c.actInk} />
            </Pressable>
          )}
        </View>
      </View>
    </>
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
  replyText: { fontSize: fs.sm, color: c.muted, ...type(400) },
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
  replies: { flexGrow: 0, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  left: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    backgroundColor: c.surface,
    fontSize: fs.xs,
    color: c.warn,
    textAlign: 'right',
    ...type(400),
  },
  compose: {
    paddingHorizontal: 10,
    paddingTop: 10,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: 9,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    fontSize: fs.md,
    color: c.text,
    backgroundColor: c.subtle,
    ...type(400),
  },
  send: {
    height: 44,
    width: 44,
    borderRadius: r,
    backgroundColor: c.act,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
