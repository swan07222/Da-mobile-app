// The message box (website areas/chat/Composer.tsx): what is being answered or edited, quick replies, attach, and hold to
// record a voice message when the box is empty.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Gif } from '../../../services/chat/art';
import { insertAt, MAX_TEXT } from '../../../services/chat/compose';
import type { Reply } from '../../../services/chat/messages';
import { lang, w } from '../../../services/i18n';
import { Icon, type MenuItem, tell, typing } from '../../components';
import { useKeyboardOpen } from '../../hooks/useKeyboardOpen';
import { c, fs, r, type } from '../../theme';
import { ChatPicker } from './ChatPicker';
import { EditBar, ReplyBar, ShotBar, StagedBar } from './ComposerBars';
import type { Upload } from './pickAttachment';
import { QuickReplies } from './QuickReplies';
import { Recorder } from './Recorder';

const WARN = 3600;

export function Composer({
  text,
  setText,
  sendGif,
  staged,
  unstage,
  replying,
  cancelReply,
  shot,
  dropShot,
  editing,
  cancelEdit,
  replies,
  focused,
  attach,
  submit,
  sendVoice,
}: {
  text: string;
  /** None while a message is edited */
  sendGif?: (gif: Gif, v: string) => void;
  /** Photos and files chosen, not sent yet */
  staged: Upload[];
  unstage: (upload: Upload) => void;
  setText: (text: string) => void;
  replying: Reply | null;
  cancelReply: () => void;
  /** The shot the message is about */
  shot: string | null;
  dropShot: () => void;
  editing: boolean;
  cancelEdit: () => void;
  replies: string[];
  focused: boolean;
  /** Opens the menu of what can be attached, with these at its end */
  attach: (more: MenuItem[]) => void;
  submit: () => void;
  sendVoice: (uri: string, ms: number) => void;
}) {
  const [picking, setPicking] = useState(false);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const caret = useRef<{ start: number; end: number } | null>(null);
  const something = !!shot || staged.length > 0 || !!text.trim();
  function insert(piece: string, apart = false) {
    const next = insertAt(text, piece, caret.current, apart);
    if (!next) {
      tell(lang === 'zh' ? '消息不能超过 4000 个字符' : 'Messages can contain up to 4,000 characters');
      return;
    }
    const pos = next.caret;
    setText(next.text);
    caret.current = { start: pos, end: pos };
    requestAnimationFrame(() => input.current?.setSelection(pos, pos));
  }
  const [showReplies, setShowReplies] = useState(false);
  const [recording, setRecording] = useState(false);
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOpen();

  // Recording keeps the composer mounted; close quick replies so a chip cannot replace the hidden draft mid-hold.
  useEffect(() => {
    if (!recording) return;
    setShowReplies(false);
    setPicking(false);
  }, [recording]);
  // The keyboard takes the picker's place, and the picker the keyboard's
  useEffect(() => {
    if (keyboard) setPicking(false);
  }, [keyboard]);
  const closePicker = useCallback(() => setPicking(false), []);
  const pickerShown = picking && !keyboard;

  const send = () => {
    if (!editing) setShowReplies(false);
    submit();
  };
  const left = MAX_TEXT - text.length;
  return (
    <>
      {staged.length > 0 && <StagedBar staged={staged} remove={unstage} />}
      {shot && <ShotBar id={shot} remove={dropShot} />}
      {replying && !editing && <ReplyBar replying={replying} cancel={cancelReply} />}
      {editing && <EditBar cancel={cancelEdit} />}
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
              insert(x, true);
              setShowReplies(false);
            }}
          />
        </ScrollView>
      )}
      {left <= MAX_TEXT - WARN && (
        <Text style={[st.left, left < 0 && { color: c.bad }]}>{w('chat.Composer.charsLeft', { n: left })}</Text>
      )}
      <View style={[st.compose, { paddingBottom: 12 + (keyboard || pickerShown ? 0 : insets.bottom) }]}>
        <View collapsable={false} style={st.composeRow}>
          {/* Keep the focused input mounted so the keyboard cannot move the mic mid-hold. */}
          <View
            collapsable={false}
            style={[st.composeRow, { flex: 1 }, recording && { opacity: 0 }]}
            pointerEvents={recording ? 'none' : 'auto'}
            accessibilityElementsHidden={recording}
            importantForAccessibility={recording ? 'no-hide-descendants' : 'auto'}
          >
            {!editing && (
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  attach(
                    replies.length
                      ? [{ text: w('chat.Composer.quickReplies'), onPress: () => setShowReplies(v => !v) }]
                      : [],
                  )
                }
                style={st.icon}
                accessibilityLabel={w('chat.Composer.attach')}
              >
                <Icon name="clip" size={22} color={c.text2} />
              </Pressable>
            )}
            <TextInput
              ref={input}
              onSelectionChange={e => {
                caret.current = e.nativeEvent.selection;
              }}
              {...typing}
              accessibilityLabel={w('chat.Composer.writeAMessage')}
              style={st.input}
              value={text}
              onChangeText={v => {
                if (!recording) setText(v);
              }}
              placeholder={w('chat.Composer.writeAMessage')}
              placeholderTextColor={c.faint}
              multiline
              maxLength={MAX_TEXT}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={w('chat.ChatPicker.title')}
              accessibilityState={{ expanded: picking }}
              onPress={() => {
                setShowReplies(false);
                setPicking(!picking);
                if (picking) input.current?.focus();
                else Keyboard.dismiss();
              }}
              style={[st.smile, picking && { backgroundColor: c.hover }]}
            >
              <Icon name="smile" size={22} color={c.text2} />
            </Pressable>
          </View>
          {recording || (!editing && !something) ? (
            <Recorder focused={focused} onDone={sendVoice} onRecording={setRecording} />
          ) : (
            <Pressable
              onPress={send}
              accessibilityRole="button"
              accessibilityLabel={editing ? w('chat.Composer.save') : w('chat.Composer.send')}
              style={({ pressed }) => [
                st.send,
                pressed && { backgroundColor: c.actHover },
                !something && { opacity: 0.45 },
              ]}
              disabled={!something}
            >
              <Icon name={editing ? 'check' : 'send'} size={22} color={c.actInk} />
            </Pressable>
          )}
        </View>
      </View>
      {pickerShown && (
        <ChatPicker
          insert={insert}
          sendGif={
            sendGif &&
            ((gif, v) => {
              setPicking(false);
              sendGif(gif, v);
            })
          }
          close={closePicker}
        />
      )}
    </>
  );
}

const st = StyleSheet.create({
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
  // in the box's own corner, so the words have the width
  smile: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: r,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    paddingLeft: 12,
    paddingRight: 44,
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
