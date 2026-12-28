import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { fileErrorText } from '../../../services/fileErrors';
import { download, localFile } from '../../../services/files';
import { fmtClock } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Icon, tell } from '../../components';
import { c, fs, type } from '../../theme';

/** The length as the site says it: 8.6 s is 0:09 */
const lengthOf = (ms: number) => Math.round(ms / 1000);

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
    } catch (e) {
      if (!ctrl.signal.aborted) tell(fileErrorText(e));
    }
    loading.current = null;
    if (!ctrl.signal.aborted) setBusy(false);
  }

  if (uri) return <VoicePlayer uri={uri} ms={ms} mine={mine} />;
  const iconColor = mine ? c.actInk : c.onInk;
  return (
    <VoiceBar
      mine={mine}
      label={w('chat.Messages.play')}
      seconds={lengthOf(ms)}
      onPress={load}
      icon={
        busy ? <ActivityIndicator size="small" color={iconColor} /> : <Icon name="play" size={16} color={iconColor} />
      }
    />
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
  const total = ms / 1000 || s.duration;
  const pct = total ? Math.min(1, s.currentTime / total) : 0;

  return (
    <VoiceBar
      mine={mine}
      label={s.playing ? w('chat.Messages.pause') : w('chat.Messages.play')}
      seconds={s.playing || s.currentTime ? s.currentTime : lengthOf(total * 1000)}
      done={pct}
      onPress={() => (s.playing ? player.pause() : player.play())}
      icon={<Icon name={s.playing ? 'pause' : 'play'} size={16} color={mine ? c.actInk : c.onInk} />}
    />
  );
}

function VoiceBar({
  mine,
  label,
  seconds,
  done = 0,
  icon,
  onPress,
}: {
  mine: boolean;
  label: string;
  seconds: number;
  done?: number;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={st.voice} accessibilityRole="button" accessibilityLabel={label}>
      <View style={[st.play, mine && st.playMine]}>{icon}</View>
      <View style={[st.wave, mine && { backgroundColor: c.onInkLine }]}>
        <View style={[st.waveDone, { width: `${done * 100}%` }, mine && { backgroundColor: c.onInkAct }]} />
      </View>
      <Text style={[st.voiceTime, mine && { color: c.onInkMuted }]}>{fmtClock(seconds)}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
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
  wave: { flex: 1, height: 4, borderRadius: 2, backgroundColor: c.line, overflow: 'hidden' },
  waveDone: { height: 4, backgroundColor: c.ink },
  voiceTime: { fontSize: fs.xs, color: c.muted, minWidth: 38, textAlign: 'right', ...type(400, true) },
});
