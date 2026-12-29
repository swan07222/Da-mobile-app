import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import categories from '../../../../assets/emoji.json';
import { lang, w } from '../../../services/i18n';
import { Icon } from '../../components';
import { useMotion } from '../../components/Motion';
import { c, fs, r, type } from '../../theme';

export type Gif = { id: string; en: string; zh: string; gif: string; png: string };

export function pickerLabel(allowGif: boolean) {
  if (lang === 'zh') return allowGif ? '表情与动图' : '表情';
  return allowGif ? 'Emoji & GIFs' : 'Emoji';
}

export function GifPreview({ item }: { item: Gif }) {
  const motion = useMotion();
  const uri = motion ? 'data:image/gif;base64,' + item.gif : 'data:image/png;base64,' + item.png;
  return <Image accessible={false} source={{ uri }} style={st.picture} />;
}

function Tab({
  label,
  active,
  onPress,
  primary,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [st.tab, (pressed || active) && st.hover, active && primary && st.selected]}
    >
      <Text style={[st.label, !primary && st.small, !active && st.muted, active && primary && st.selectedText]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChatPicker({
  close,
  insert,
  attach,
}: {
  close: () => void;
  insert: (icon: string) => void;
  attach?: (gif: Gif) => void;
}) {
  const motion = useMotion();
  const [category, choose] = useState(0);
  const [animated, showGifs] = useState(false);
  const gifs: Gif[] = animated && attach ? require('../../../../assets/gifs.json') : [];
  return (
    <Modal transparent visible onRequestClose={close} animationType={motion ? 'fade' : 'none'}>
      <View style={st.backdrop}>
        <Pressable accessible={false} onPress={close} style={StyleSheet.absoluteFill} />
        <View style={st.panel} accessibilityViewIsModal>
          <View style={st.header}>
            <Text accessibilityRole="header" style={st.title}>
              {pickerLabel(!!attach)}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={w('common.close')}
              style={st.close}
              onPress={close}
            >
              <Icon name="x" size={19} color={c.text} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={st.body}>
            {attach && (
              <View style={st.tabs}>
                <Tab primary label={pickerLabel(false)} active={!animated} onPress={() => showGifs(false)} />
                <Tab primary label={lang === 'zh' ? '动图' : 'GIFs'} active={animated} onPress={() => showGifs(true)} />
              </View>
            )}
            {animated && attach ? (
              <View style={st.grid}>
                {gifs.map(item => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={item[lang]}
                    onPress={() => {
                      attach(item);
                      close();
                    }}
                    style={({ pressed }) => [st.tile, pressed && st.hover]}
                  >
                    <GifPreview item={item} />
                  </Pressable>
                ))}
              </View>
            ) : (
              <>
                <View style={st.groups}>
                  {categories.map((group, i) => (
                    <Tab key={group.en} label={group[lang]} active={category === i} onPress={() => choose(i)} />
                  ))}
                </View>
                <View style={st.grid}>
                  {categories[category].icons.map(icon => (
                    <Pressable
                      key={icon}
                      accessibilityRole="button"
                      accessibilityLabel={icon}
                      onPress={() => {
                        insert(icon);
                        close();
                      }}
                      style={({ pressed }) => [st.emoji, pressed && st.hover]}
                    >
                      <Text style={st.glyph}>{icon}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    padding: 12,
    backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  panel: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '94%',
    backgroundColor: c.surface,
    borderRadius: 16,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderColor: c.line,
  },
  title: { flex: 1, fontSize: fs.lg, color: c.text, ...type(700) },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 12, gap: 8 },
  tabs: { flexDirection: 'row', backgroundColor: c.subtle, padding: 4, borderRadius: 12 },
  groups: { flexDirection: 'row' },
  tab: { minHeight: 44, flex: 1, borderRadius: r, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: fs.sm, color: c.text, ...type(600) },
  small: { fontSize: fs.xs },
  muted: { color: c.muted },
  hover: { backgroundColor: c.hover },
  selected: { backgroundColor: c.act },
  selectedText: { color: c.actInk },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { width: '25%', padding: 4, borderRadius: r },
  picture: { width: '100%', aspectRatio: 1, borderRadius: r },
  emoji: { width: '16.6666%', minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  glyph: { fontSize: 26 },
});
