import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { c, fs, r as radius, type } from '../theme';

/** A panel with its name and a line under it (the site's .br-section) */
export function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <View style={st.section}>
      <View style={st.sectionHead}>
        <Text accessibilityRole="header" style={st.sectionTitle}>
          {title}
        </Text>
        {!!sub && <Text style={st.sectionSub}>{sub}</Text>}
      </View>
      <View style={{ padding: 14, gap: 10 }}>{children}</View>
    </View>
  );
}

/** What is known of a thing, each with its name before it; those without a value are left out */
export function Facts({ of }: { of: (readonly [name: string, value: string | false | null, bad?: boolean])[] }) {
  return (
    <View style={{ gap: 6 }}>
      {of.map(([name, value, bad]) =>
        value ? (
          <View key={name} style={st.fact}>
            <Text style={st.factName}>{name}</Text>
            <Text selectable style={[st.factValue, bad && { color: c.bad }]}>
              {value}
            </Text>
          </View>
        ) : null,
      )}
    </View>
  );
}

/** Text with "# " headings and "- " lists, as admins write it on the site (website ui/MarkedText.tsx) */
export function MarkedText({ text }: { text: string }) {
  return (
    <View style={{ gap: 6 }}>
      {text
        .split(/\r?\n/)
        .filter(line => line.trim())
        .map((line, i) => {
          const head = /^#{1,3}\s+(.+)$/.exec(line);
          const item = /^\s*[-*•]\s+(.+)$/.exec(line);
          return (
            <Text
              // biome-ignore lint/suspicious/noArrayIndexKey: lines of a text have only their place
              key={i}
              selectable
              accessibilityRole={head ? 'header' : undefined}
              style={[words.note, head && st.markedHead, !!item && { paddingLeft: 12 }]}
            >
              {head ? head[1] : item ? `•  ${item[1]}` : line}
            </Text>
          );
        })}
    </View>
  );
}

/** The kinds of text and the frames screens are made of */
export const words = StyleSheet.create({
  h1: { fontSize: fs.xl, lineHeight: 34, color: c.text },
  h2: { fontSize: fs.md, lineHeight: 22, color: c.text, marginTop: 6, ...type(700) },
  lead: { fontSize: fs.sm, color: c.muted, lineHeight: 20, ...type(400) },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16, gap: 9 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  time: { fontSize: fs.xs, color: c.faint, ...type(400, true) },
  meta: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
  empty: { fontSize: fs.sm, color: c.muted, lineHeight: 20, ...type(400) },
  label: { fontSize: fs.sm, color: c.text2, ...type(600) },
  note: { fontSize: fs.base, color: c.text, lineHeight: 22, ...type(400) },
  item: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.subtle, gap: 4 },
  who: { fontSize: fs.sm, color: c.text, flexShrink: 1, ...type(700) },
  // a shot's picture in a list (always on black, like every video)
  picture: {
    width: 112,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#0a0a0a',
    overflow: 'hidden',
  },
});

const st = StyleSheet.create({
  section: {
    overflow: 'hidden',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius,
  },
  sectionHead: {
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    backgroundColor: c.subtle,
  },
  sectionTitle: { fontSize: fs.md, color: c.text, ...type(700) },
  sectionSub: { fontSize: fs.sm, lineHeight: 20, color: c.muted, ...type(400) },
  fact: { flexDirection: 'row', gap: 10 },
  factName: { width: '34%', fontSize: fs.sm, lineHeight: 20, color: c.muted, ...type(400) },
  factValue: { flex: 1, fontSize: fs.sm, lineHeight: 20, color: c.text, ...type(600) },
  markedHead: { fontSize: fs.md, lineHeight: 23, marginTop: 6, ...type(700) },
});
