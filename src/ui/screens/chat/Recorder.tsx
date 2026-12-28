import {
  getRecordingPermissionsAsync,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { useEffect, useMemo, useState } from 'react';
import { AppState, Linking, StyleSheet, Text, View } from 'react-native';
import { type HoldState, microphonePermission, voiceHold } from '../../../services/chat/voiceHold';
import { discardUpload } from '../../../services/files';
import { fmtClock } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { showHint } from '../../../services/platform/notifications';
import { confirm, Icon, tell } from '../../components';
import { c, fs, r, type } from '../../theme';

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
        error: reason => {
          if (reason === 'blocked')
            confirm(t.micOff, '', { text: t.openSettings, onPress: () => void Linking.openSettings() });
          else
            tell(reason === 'denied' ? t.micDenied : reason === 'short' ? w('chat.Composer.voiceTooShort') : t.error);
        },
        discard: discardUpload,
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
        accessibilityLabel={state ? t.sendVoice : t.holdVoice}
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
          <Icon name={cancelling ? 'x' : 'mic'} size={22} color={state && !cancelling ? c.actInk : c.onInk} />
        </View>
      </View>
    </>
  );
}

const st = StyleSheet.create({
  mic: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: r,
    borderWidth: 1,
    borderColor: c.ink,
    backgroundColor: c.ink,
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
});
