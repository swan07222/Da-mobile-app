// The parts of a chat message the website and the desktop app draw the same way (website areas/chat/Messages.tsx): the
// quote of what a reply answers, "Forwarded from", the reaction chips under a bubble, a voice message's player; and the
// phone's own recorder bar, reaction bar and forward picker.
import {
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from 'expo-audio';
import { File } from 'expo-file-system';
import { type HoldState, microphonePermission, voiceHold } from '../services/chat/voiceHold';
import { useMemo, useEffect, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Modal, Pressable, StyleSheet, Text, View, ActivityIndicator } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../services/api';
import { currentSite } from '../services/config';
import { download, localFile } from '../services/files';
import { fmtClock } from '../services/format';
import { t, w } from '../services/i18n';
import { showHint } from '../services/platform/notifications';
import { c, fs, r, type } from './theme';
import { Avatar } from './components';
import { Icon, type IconName } from './icons';

/** The server's reactions (GET /chat/api/reactions answers the same list) */
export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '👌', '🎉'];

export type Reply = {
  seq: number;
  from: string;
  fromName: string;
  text: string;
  file: string;
  voice?: boolean;
  image?: boolean;
};
export type Reaction = { emoji: string; count: number; mine: boolean; names: string[] };

/** What a quote says when the message quoted has no words: its file, a photo or a voice message */
export const replyLine = (q: { text: string; file: string; voice?: boolean; image?: boolean }) =>
  q.text || (q.voice ? w('chat.Messages.voiceMessage') : q.image ? w('chat.Messages.photo') : q.file || '');
/** The icon before a quote with no words */
export const replyIcon = (q: { text: string; file: string; voice?: boolean; image?: boolean }): IconName | null =>
  q.text ? null : q.voice ? 'mic' : q.image ? 'image' : q.file ? 'clip' : null;

/** The message a reply answers, at the top of the bubble; a tap goes to it */
export function ReplyQuote({ q, mine, onPress }: { q: Reply; mine: boolean; onPress?: () => void }) {
  const icon = replyIcon(q);
  return (
    <Pressable onPress={onPress} style={[st.quote, mine && st.quoteMine]} accessibilityRole="button">
      <Text style={[st.quoteName, mine && { color: c.onInk }]} numberOfLines={1}>
        {q.fromName}
      </Text>
      <View style={st.quoteRow}>
        {icon && <Icon name={icon} size={14} color={mine ? '#c9c9c6' : c.muted} />}
        <Text style={[st.quoteText, mine && { color: '#c9c9c6' }]} numberOfLines={2}>
          {replyLine(q)}
        </Text>
      </View>
    </Pressable>
  );
}

export function Forwarded({ name, mine }: { name: string; mine: boolean }) {
  return (
    <View style={st.quoteRow}>
      <Icon name="forward" size={13} color={mine ? '#c9c9c6' : c.muted} />
      <Text style={[st.forwarded, mine && { color: '#c9c9c6' }]} numberOfLines={1}>
        {w('chat.Messages.forwardedFrom', { name })}
      </Text>
    </View>
  );
}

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
          accessibilityLabel={w('chat.Messages.reactedBy', { names: x.names.join(', '), emoji: x.emoji })}
          style={({ pressed }) => [st.reaction, x.mine && st.reactionMine, pressed && { opacity: 0.6 }]}
        >
          <Text style={st.reactionText}>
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
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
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

/**
 * A voice message: play / pause, how far, how long. Fetched once with the sign-in and played from the phone (an
 * encrypted file comes without byte ranges, which the iPhone's player wants for anything it streams).
 */
export function Voice({ conv, seq, ms, mine }: { conv: string; seq: number; ms: number; mine: boolean }) {
  const [uri, setUri] = useState('');
  const [busy, setBusy] = useState(false);
  const loading = useRef<AbortController | null>(null);
  useEffect(() => () => loading.current?.abort(), []);
  async function load() {
    if (loading.current) return;
    const ctrl = new AbortController();
    loading.current = ctrl;
    setBusy(true);
    try {
      const target = localFile(['chat', conv, String(seq)], `${seq}-voice.audio`);
      const f = await download(`/chat/files/${conv}/${seq}`, target, undefined, ctrl.signal);
      setUri(f.uri);
    } catch {
      if (!ctrl.signal.aborted) Alert.alert(t.network);
    }
    loading.current = null;
    if (!ctrl.signal.aborted) setBusy(false);
  }
  return uri ? (
    <VoicePlayer uri={uri} ms={ms} mine={mine} />
  ) : (
    <Pressable onPress={load} style={st.voice} accessibilityRole="button" accessibilityLabel={w('chat.Messages.play')}>
      <View style={[st.play, mine && st.playMine]}>
        {busy ? (
          <ActivityIndicator size="small" color={mine ? c.ink : c.onInk} />
        ) : (
          <Icon name="play" size={16} color={mine ? c.ink : c.onInk} />
        )}
      </View>
      <View style={[st.wave, mine && { backgroundColor: '#55565a' }]} />
      <Text style={[st.voiceTime, mine && { color: '#c9c9c6' }]}>{fmtClock(ms / 1000)}</Text>
    </Pressable>
  );
}
function VoicePlayer({ uri, ms, mine }: { uri: string; ms: number; mine: boolean }) {
  const player = useAudioPlayer(uri);
  const s = useAudioPlayerStatus(player);
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    player.play();
  }, [player]);
  useEffect(() => {
    if (s.didJustFinish) {
      player.pause();
      player.seekTo(0).catch(() => {});
    }
  }, [s.didJustFinish, player]);
  const total = s.duration || ms / 1000;
  const pct = total ? Math.min(1, s.currentTime / total) : 0;
  return (
    <Pressable
      onPress={() => (s.playing ? player.pause() : player.play())}
      style={st.voice}
      accessibilityRole="button"
      accessibilityLabel={s.playing ? w('chat.Messages.pause') : w('chat.Messages.play')}
    >
      <View style={[st.play, mine && st.playMine]}>
        <Icon name={s.playing ? 'pause' : 'play'} size={16} color={mine ? c.ink : c.onInk} />
      </View>
      <View style={[st.wave, mine && { backgroundColor: '#55565a' }]}>
        <View style={[st.waveDone, { width: `${pct * 100}%` }, mine && { backgroundColor: c.act }]} />
      </View>
      <Text style={[st.voiceTime, mine && { color: '#c9c9c6' }]}>
        {fmtClock(s.playing || s.currentTime ? s.currentTime : total)}
      </Text>
    </Pressable>
  );
}

/** Keep the microphone mounted for the entire gesture, including audio setup. */
export function Recorder({
  focused,
  onDone,
  onRecording,
}: {
  focused: boolean;
  onDone: (uri: string, ms: number) => void;
  onRecording: (active: boolean) => void;
}) {
  const rec = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [state, setState] = useState<HoldState | null>(null);
  const hold = useMemo(
    () =>
      voiceHold(rec, {
        permission: () => microphonePermission(getRecordingPermissionsAsync, requestRecordingPermissionsAsync),
        prompted: () => showHint(t.voiceGranted),
        audioMode: enabled => setAudioModeAsync({ allowsRecording: enabled, playsInSilentMode: true }),
        display: next => {
          setState(next);
          onRecording(!!next);
        },
        error: reason =>
          Alert.alert(
            reason === 'denied'
              ? w('chat.Composer.micDenied')
              : reason === 'short'
                ? w('chat.Composer.voiceTooShort')
                : t.error,
          ),
        discard: uri => {
          try {
            new File(uri).delete();
          } catch {
            /* Temporary recording already removed. */
          }
        },
      }),
    [rec, onRecording],
  );

  useEffect(() => {
    if (!focused) {
      hold.cancel();
      return;
    }
    const sub = AppState.addEventListener('change', s => {
      if (s !== 'active') hold.cancel();
    });
    return () => {
      sub.remove();
      hold.cancel();
    };
  }, [focused, hold]);

  function start(y: number) {
    if (!focused || AppState.currentState !== 'active') return;
    void hold.press(y, onDone);
  }
  const cancelling = state?.cancelling;
  return (
    <>
      {state && (
        <View style={[st.recBar, cancelling && { backgroundColor: c.badSoft }]} pointerEvents="none">
          {state.ready && (
            <>
              <View style={st.recDot} />
              <Text style={st.recTime}>{fmtClock(state.ms / 1000)}</Text>
            </>
          )}
          <Text style={[st.recHint, cancelling && { color: c.bad }]} accessibilityLiveRegion="polite">
            {cancelling ? t.releaseCancel : state.ready ? t.releaseVoice : t.voiceStarting}
          </Text>
        </View>
      )}
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={state ? w('chat.Composer.sendVoice') : t.holdVoice}
        accessibilityActions={
          state
            ? [{ name: 'activate' }, { name: 'cancel', label: w('chat.Composer.cancelVoice') }]
            : [{ name: 'activate' }]
        }
        onAccessibilityAction={({ nativeEvent }) => {
          if (nativeEvent.actionName === 'cancel') hold.cancel();
          else if (nativeEvent.actionName === 'activate') {
            if (state) hold.release();
            else start(0);
          }
        }}
        onAccessibilityEscape={hold.cancel}
        hitSlop={6}
        onStartShouldSetResponderCapture={() => focused}
        onResponderGrant={e => {
          start(e.nativeEvent.pageY);
          return true;
        }}
        onResponderTerminationRequest={() => false}
        onResponderStart={e => {
          if (e.nativeEvent.touches.length > 1) hold.cancel();
        }}
        onResponderMove={e => hold.move(e.nativeEvent.pageY)}
        onResponderRelease={e => hold.release(e.nativeEvent.pageY)}
        onResponderTerminate={hold.cancel}
        style={[
          st.mic,
          state && { backgroundColor: c.act, borderColor: c.act },
          cancelling && { backgroundColor: c.bad, borderColor: c.bad },
        ]}
      >
        <View pointerEvents="none">
          <Icon name={cancelling ? 'x' : 'mic'} size={22} color={cancelling ? c.onInk : c.ink} />
        </View>
      </View>
    </>
  );
}
type Conv = { id: string; type: string; title: string; initials: string; photo: string };
/** Forward a message: pick up to 10 chats (not project channels) */
export function ForwardPicker({
  from,
  visible,
  onClose,
  onSend,
}: {
  from: string;
  visible: boolean;
  onClose: () => void;
  onSend: (ids: string[]) => Promise<void>;
}) {
  const [list, setList] = useState<Conv[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!visible) return;
    setPicked([]);
    api<{ conversations: Conv[] }>('/chat/api/conversations').then(
      d => setList(d.conversations.filter(x => x.type !== 'project' && x.id !== from)),
      () => setList([]),
    );
  }, [visible, from]);
  const tick = (id: string) =>
    setPicked(x => (x.includes(id) ? x.filter(y => y !== id) : x.length >= 10 ? x : [...x, id]));
  async function go() {
    setBusy(true);
    try {
      await onSend(picked);
      onClose();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Pressable style={st.back} onPress={onClose}>
        <Pressable style={[st.sheet, { paddingBottom: 10 + insets.bottom }]} onPress={() => {}}>
          <Text style={st.sheetTitle}>{w('chat.Messages.forwardTo')}</Text>
          <Text style={st.sheetHint}>{w('chat.Messages.forwardPick')}</Text>
          <FlatList
            data={list || []}
            keyExtractor={x => x.id}
            style={{ maxHeight: 380 }}
            ListEmptyComponent={
              <Text style={[st.sheetHint, { padding: 16 }]}>{list ? w('chat.Messages.noChats') : '…'}</Text>
            }
            renderItem={({ item }) => {
              const on = picked.includes(item.id);
              return (
                <Pressable
                  onPress={() => tick(item.id)}
                  style={({ pressed }) => [st.pick, pressed && { backgroundColor: c.hover }]}
                  accessibilityState={{ checked: on }}
                >
                  <View style={[st.box, on && st.boxOn]}>{on && <Icon name="check" size={14} color={c.onInk} />}</View>
                  <Avatar
                    id={item.id}
                    name={item.title}
                    initials={item.initials}
                    photo={item.photo ? `${currentSite()}${item.photo}` : ''}
                    size={32}
                  />
                  <Text style={st.pickName} numberOfLines={1}>
                    {item.title}
                  </Text>
                </Pressable>
              );
            }}
          />
          <View style={st.sheetFoot}>
            <Pressable onPress={onClose} style={st.footBtn}>
              <Text style={st.footCancel}>{t.cancel}</Text>
            </Pressable>
            <Pressable
              onPress={go}
              disabled={!picked.length || busy}
              style={[st.footBtn, st.footGo, (!picked.length || busy) && { opacity: 0.45 }]}
            >
              <Text style={st.footGoText}>
                {w('chat.Messages.forward')}
                {picked.length ? ` (${picked.length})` : ''}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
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
  quoteMine: { backgroundColor: '#1e1f22' },
  quoteName: { fontSize: fs.xs, color: c.text, ...type(700) },
  quoteText: { fontSize: fs.sm, color: c.muted, ...type(400) },
  forwarded: { marginBottom: 3, fontSize: fs.xs, fontStyle: 'italic', color: c.muted, ...type(400) },
  reactions: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 3 },
  reaction: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 26,
    paddingHorizontal: 7,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 13,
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
  voice: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 190, paddingVertical: 2 },
  play: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.ink,
  },
  playMine: { backgroundColor: c.act },
  playIcon: { color: c.onInk, fontSize: 13, ...type(700) },
  wave: { flex: 1, height: 4, borderRadius: 2, backgroundColor: c.line, overflow: 'hidden' },
  waveDone: { height: 4, backgroundColor: c.ink },
  voiceTime: { fontSize: fs.xs, color: c.muted, minWidth: 38, textAlign: 'right', ...type(400, true) },
  mic: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: r,
    borderWidth: 1,
    borderColor: c.lineStrong,
  },
  recBar: {
    position: 'absolute',
    left: 0,
    right: 50,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: r,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: c.subtle,
  },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.bad },
  recTime: { fontSize: fs.md - 1, color: c.text, ...type(600, true) },
  recHint: { flex: 1, fontSize: fs.sm, color: c.muted, ...type(400) },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 10, borderTopRightRadius: 10, paddingTop: 14 },
  sheetTitle: { paddingHorizontal: 16, fontSize: fs.md, color: c.text, ...type(700) },
  sheetHint: { paddingHorizontal: 16, marginTop: 2, marginBottom: 6, fontSize: fs.xs, color: c.muted, ...type(400) },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: c.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: c.ink, borderColor: c.ink },
  boxTick: { color: c.onInk, fontSize: 13, ...type(700) },
  pickName: { flex: 1, fontSize: fs.base, color: c.text, ...type(400) },
  sheetFoot: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  footBtn: { height: 40, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  footCancel: { fontSize: fs.sm, color: c.muted, ...type(600) },
  footGo: { backgroundColor: c.act },
  footGoText: { fontSize: fs.sm, color: c.actInk, ...type(600) },
});
