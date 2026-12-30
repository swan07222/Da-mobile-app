import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { c, fs, r, type } from '../theme';
import { Badge } from './Labels';

/** Filter chips: a 1px line; the chosen one ink with white words. n: a total; waiting: how much waits for the person there */
export function Chips<K extends string>({
  items,
  value,
  onChange,
  style,
}: {
  items: { key: K; label: string; n?: number; waiting?: number }[];
  value: K;
  onChange: (k: K) => void;
  style?: ViewStyle;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[{ gap: 6, paddingHorizontal: 16, paddingVertical: 10 }, style]}
      style={{ flexGrow: 0 }}
    >
      {items.map(x => {
        const on = x.key === value;
        return (
          <Pressable
            key={x.key}
            onPress={() => onChange(x.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            style={({ pressed }) => [s.chip, on && s.chipOn, pressed && !on && { backgroundColor: c.hover }]}
          >
            <Text style={[s.chipText, on && { color: c.onInk }]}>
              {x.label}
              {x.n ? ` ${x.n}` : ''}
            </Text>
            {!!x.waiting && <Badge n={x.waiting} />}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * Section tabs (.wk-tab / .sec-tab): the words with a total; the open one ink with a line under it. waits: the count is work
 * waiting for the person (Needs fix with shots in it)
 */
export function Tabs<K extends string>({
  items,
  value,
  onChange,
}: {
  items: { key: K; label: string; n?: number; waits?: boolean }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const bar = useRef<ScrollViewInstance>(null);
  const positions = useRef(new Map<K, number>());
  const reveal = () =>
    bar.current?.scrollTo({ x: Math.max(0, (positions.current.get(value) || 0) - 24), animated: false });
  useEffect(reveal, [value]);
  return (
    <View style={s.tabsWrap}>
      <ScrollView
        ref={bar}
        onContentSizeChange={reveal}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 8 }}
      >
        {items.map(x => {
          const on = x.key === value;
          return (
            <Pressable
              key={x.key}
              onLayout={e => {
                positions.current.set(x.key, e.nativeEvent.layout.x);
                if (on) reveal();
              }}
              onPress={() => onChange(x.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              style={[s.tab, on && s.tabOn]}
            >
              <Text style={[s.tabText, on && { color: c.ink }]}>{x.label}</Text>
              {x.waits ? (
                <Badge n={x.n ?? 0} />
              ) : (
                x.n !== undefined && (
                  <View style={s.count}>
                    <Text style={s.countText}>{x.n}</Text>
                  </View>
                )
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  chip: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipOn: { backgroundColor: c.ink, borderColor: c.ink },
  chipText: { fontSize: fs.sm, color: c.text2, ...type(600) },
  tabsWrap: { backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    minHeight: 46,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabOn: { borderBottomColor: c.blue },
  tabText: { fontSize: fs.base, color: c.muted, ...type(600) },
  count: {
    minWidth: 20,
    minHeight: 20,
    paddingHorizontal: 6,
    borderRadius: r,
    backgroundColor: c.hover,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: { fontSize: fs.xs, color: c.text2, ...type(600, true) },
});
