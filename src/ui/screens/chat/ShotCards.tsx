import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type Shot, shotOf, wantShots, watchShots } from '../../../services/chat/shots';
import { t, w } from '../../../services/i18n';
import { openPath, SiteImage } from '../../components';
import { c, fs, r, type } from '../../theme';

/** The shots shared in a message (website areas/chat/Shots.tsx ShotCard): picture, code, project and status; a tap opens one */
export function ShotCards({ ids, onLongPress }: { ids: string[]; onLongPress?: () => void }) {
  const [, redraw] = useState(0);
  const key = ids.join();
  useEffect(() => {
    const stop = watchShots(() => redraw(n => n + 1));
    wantShots(key.split(','));
    return stop;
  }, [key]);
  return (
    <View style={{ gap: 6, marginBottom: 4 }}>
      {ids.map(id => (
        <ShotCard key={id} shot={shotOf(id)} again={() => wantShots([id])} onLongPress={onLongPress} />
      ))}
    </View>
  );
}

function ShotCard({
  shot,
  again,
  onLongPress,
}: {
  shot: Shot | null | undefined;
  again: () => void;
  onLongPress?: () => void;
}) {
  if (!shot)
    return (
      <Pressable style={st.card} onPress={shot === undefined ? again : undefined} onLongPress={onLongPress}>
        <Text style={st.small}>{shot === null ? t.shotHidden : `${w('chat.ChatList.shot')} …`}</Text>
      </Pressable>
    );
  return (
    <Pressable
      style={({ pressed }) => [st.card, pressed && { backgroundColor: c.hover }]}
      onPress={() => openPath(shot.url)}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${shot.code}, ${shot.projectTitle}, ${shot.label}`}
    >
      {!!shot.thumbnail && <SiteImage path={shot.thumbnail} style={st.thumb} resizeMode="cover" />}
      <View style={{ flex: 1 }}>
        <Text style={st.code} numberOfLines={1}>
          {shot.code}
        </Text>
        <Text style={st.small} numberOfLines={1}>
          {shot.projectTitle}
        </Text>
        <Text style={[st.small, shot.status === 'rejected' && { color: c.bad }]}>{shot.label}</Text>
      </View>
    </Pressable>
  );
}

// Its own card colours, so it reads the same in my bubble and in others'
const st = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 200,
    minHeight: 48,
    padding: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
  },
  thumb: { width: 72, height: 44, borderRadius: 4, backgroundColor: c.hover },
  code: { fontSize: fs.sm, color: c.text, ...type(700, true) },
  small: { fontSize: fs.xs, color: c.muted, ...type(400) },
});
