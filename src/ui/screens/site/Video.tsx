import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useVideoPlayer, type VideoSource, VideoView } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authHeaders, errorText, freshToken, refusal } from '../../../services/api';
import { momentOf } from '../../../services/client';
import { currentSite } from '../../../services/config';
import { fileErrorText } from '../../../services/fileErrors';
import { t } from '../../../services/i18n';
import type { Stack } from '../../../services/notify';
import { connected } from '../../../services/online';
import { Button, FileRow, isVideo } from '../../components';
import { useFiles } from '../../hooks/useFiles';
import { c, fs, type } from '../../theme';

/**
 * A video: one of the site's (path), played as it arrives, with a way to keep it; or one that is on the phone (uri). The player
 * asks for its parts with the access token, which lasts minutes: when it stops for that, it goes on from there with a new one.
 */
export default function Video({
  path,
  uri,
  title,
  remark,
  navigation,
}: Stack['Video'] & { navigation: Pick<NativeStackNavigationProp<Stack>, 'popTo'> }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [reason, setReason] = useState('');
  const insets = useSafeAreaInsets();
  const player = useVideoPlayer(null);
  const token = useRef('');
  const turn = useRef(0);

  const start = useCallback(
    async (at = 0) => {
      const mine = ++turn.current;
      setState('loading');
      try {
        let source: VideoSource = { uri };
        if (path) {
          await freshToken();
          const headers = authHeaders();
          token.current = headers.Authorization;
          source = { uri: currentSite() + path, headers };
        }
        if (mine !== turn.current) return;
        await player.replaceAsync(source);
        if (mine !== turn.current) return;
        if (at) player.currentTime = at;
        player.play();
      } catch (e) {
        if (mine !== turn.current) return;
        setReason(errorText(e, t.network, t.videoFailed));
        setState('failed');
      }
    },
    [path, uri, player],
  );
  useEffect(() => {
    void start();
    return () => {
      turn.current++;
    };
  }, [start]);

  useEffect(() => {
    /** The player says only that it stopped: the site is asked why */
    async function failed() {
      const mine = turn.current;
      const at = player.currentTime;
      if (path) {
        await freshToken().catch(() => {});
        if (mine !== turn.current) return;
        if (authHeaders().Authorization !== token.current) return start(at);
        const why = await refusal(path, 0);
        if (mine !== turn.current) return;
        setReason(why.status ? fileErrorText(why) : connected() ? t.videoFailed : t.network);
      } else setReason(t.videoFailed);
      setState('failed');
    }
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status === 'readyToPlay') setState('ready');
      else if (status === 'error') void failed();
    });
    return () => sub.remove();
  }, [player, path, start]);

  return (
    <View style={[st.back, { paddingBottom: insets.bottom }]}>
      {state === 'failed' ? (
        <View style={st.center}>
          <Text style={st.reason}>{reason}</Text>
          <Button kind="ghost" title={t.retry} icon="retry" onPress={() => void start()} />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls />
          {state === 'loading' && (
            <ActivityIndicator size="large" color="#fff" style={StyleSheet.absoluteFill} pointerEvents="none" />
          )}
        </View>
      )}
      {remark && state === 'ready' && (
        <Button
          kind="ghost"
          icon="pencil"
          title={t.changeHere}
          onPress={() => {
            player.pause();
            const at = { shot: remark.shot, seconds: momentOf(player.currentTime, remark.duration) };
            navigation.popTo('Package', { id: remark.project, title: remark.title, at });
          }}
          style={st.remark}
        />
      )}
      {!!path && <Keep path={path} title={title} />}
    </View>
  );
}

/** The video itself, to keep or to hand to another app */
function Keep({ path, title }: { path: string; title: string }) {
  const files = useFiles('video:', '', { name: 'Video', params: { path, title } });
  const name = isVideo(title) ? title : `${title}.mp4`;
  return (
    <View style={st.keep}>
      <FileRow name={name} job={files.job(path)} onPress={() => files.get(path, path, name)} />
    </View>
  );
}

// Always on black, in light and dark alike
const st = StyleSheet.create({
  back: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 32 },
  reason: { color: '#fff', fontSize: fs.base, lineHeight: 22, textAlign: 'center', ...type(400) },
  remark: { margin: 12 },
  keep: { paddingHorizontal: 16, backgroundColor: c.surface },
});
