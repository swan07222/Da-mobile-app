import { useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import own from '../../../../assets/emoji.json';
import { type Gif, gifUri, keepIcon, loadArt, recentIcons } from '../../../services/chat/art';
import { codeOf } from '../../../services/chat/icons';
import { lang, w } from '../../../services/i18n';
import { useMotion } from '../../components/Motion';
import { c, fs, r, type } from '../../theme';
import { useArt } from './useArt';

const HEIGHT = 300;
const ICON = 46;
const GIF = 88;
const PAD = 8;

/**
 * Icons and GIFs below the message box, in the keyboard's place. An icon goes into the text and the picker stays; a GIF is sent
 * at once. sendGif: none while a message is edited. Until the site's list is there the icons are the app's own few.
 */
export function ChatPicker({
  close,
  insert,
  sendGif,
}: {
  close: () => void;
  insert: (icon: string) => void;
  sendGif?: (gif: Gif, v: string) => void;
}) {
  const { pack, failed } = useArt();
  const motion = useMotion();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // As it was when the picker opened: the icons do not move while they are pressed
  const [recent] = useState(recentIcons);
  const [tab, setTab] = useState<number | 'gif' | 'recent'>(recent.length ? 'recent' : 0);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);
  /** Each icon's name, and the icon each picture shows */
  const { names, shows } = useMemo(() => {
    const all = pack?.groups.flatMap(g => g.icons) ?? [];
    return {
      names: new Map(all.map(([icon, zh, en]) => [icon, lang === 'zh' ? zh : en])),
      shows: new Map(all.map(([icon]) => [codeOf(icon), icon])),
    };
  }, [pack]);
  const groups = pack
    ? pack.groups.map(g => ({ name: g[lang], icons: g.icons.map(([icon]) => icon) }))
    : own.map(g => ({ name: g[lang], icons: g.icons }));
  const at = tab === 'gif' && !sendGif ? 0 : tab;
  const icons = at === 'gif' ? [] : at === 'recent' ? recent : (groups[at] ?? groups[0]).icons;
  const room = width - 2 * PAD;
  const columns = Math.max(1, Math.floor(room / (at === 'gif' ? GIF : ICON)));
  const wide = { width: room / columns };
  const pill = (key: typeof tab, name: string) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityState={{ selected: at === key }}
      onPress={() => setTab(key)}
      style={({ pressed }) => [st.tab, (pressed || at === key) && { backgroundColor: c.hover }]}
    >
      <Text style={[st.name, at === key && st.on]}>{name}</Text>
    </Pressable>
  );
  const note = failed ? (
    <View style={st.note}>
      <Text style={st.noteText}>{w('chat.ChatPicker.failed')}</Text>
      <Pressable accessibilityRole="button" onPress={() => void loadArt(true)} style={st.again}>
        <Text style={st.againText}>{w('chat.ChatPicker.retry')}</Text>
      </Pressable>
    </View>
  ) : pack ? null : (
    <View style={st.note}>
      <Text style={st.noteText}>{w('chat.ChatPicker.loading')}</Text>
    </View>
  );
  return (
    <View style={[st.panel, { height: HEIGHT + insets.bottom, paddingBottom: insets.bottom }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={st.tabs}
        contentContainerStyle={st.tabsIn}
        accessibilityLabel={w('chat.ChatPicker.title')}
      >
        {sendGif && pill('gif', 'GIF')}
        {recent.length > 0 && pill('recent', w('chat.ChatPicker.recent'))}
        {groups.map((g, i) => pill(i, g.name))}
      </ScrollView>
      {note}
      {at === 'gif' && sendGif ? (
        <FlatList
          key={`gif${columns}`}
          data={pack?.gifs}
          numColumns={columns}
          keyExtractor={g => g.id}
          contentContainerStyle={st.list}
          initialNumToRender={4}
          windowSize={3}
          renderItem={({ item }) => {
            const still = motion ? undefined : shows.get(item.id);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={item[lang]}
                onPress={() => pack && sendGif(item, pack.v)}
                style={({ pressed }) => [st.gif, wide, pressed && { backgroundColor: c.hover }]}
              >
                {still ? (
                  <Text style={st.still}>{still}</Text>
                ) : (
                  <Image source={{ uri: gifUri(item.id, pack?.v ?? '') }} style={st.picture} />
                )}
              </Pressable>
            );
          }}
        />
      ) : (
        <FlatList
          key={`${at}${columns}`}
          data={icons}
          numColumns={columns}
          keyExtractor={icon => icon}
          contentContainerStyle={st.list}
          initialNumToRender={7}
          windowSize={5}
          getItemLayout={(_, index) => ({ length: ICON, offset: ICON * index, index })}
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={names.get(item) || item}
              onPress={() => {
                keepIcon(item);
                insert(item);
              }}
              style={({ pressed }) => [st.icon, wide, pressed && { backgroundColor: c.hover }]}
            >
              <Text style={st.glyph} allowFontScaling={false}>
                {item}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  panel: { backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  tabs: { flexGrow: 0 },
  tabsIn: { gap: 4, paddingHorizontal: PAD, paddingVertical: 4 },
  tab: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: r },
  name: { fontSize: fs.sm, color: c.text2, ...type(400) },
  on: { color: c.ink, ...type(700) },
  note: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  noteText: { fontSize: fs.sm, color: c.muted, ...type(400) },
  again: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  againText: { fontSize: fs.sm, color: c.ink, textDecorationLine: 'underline', ...type(600) },
  list: { paddingHorizontal: PAD, paddingBottom: PAD },
  icon: { height: ICON, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  glyph: { fontSize: 28 },
  gif: { height: GIF, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  picture: { width: 76, height: 76, borderRadius: r },
  still: { fontSize: 52 },
});
