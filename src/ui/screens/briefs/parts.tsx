import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import { c, fs, r as radius, type } from '../../theme';

export const noClient = () => w('briefs.parts.notFilled');

/** The result line of a brief: what was done, or why it was refused */
export type Message = { ok: boolean; text: string };
/** Runs one step of a brief at a time, says how it went (the text the step gives) and reads the brief again */
export type Act = (name: string, step: () => Promise<string>) => Promise<void>;

export function Section({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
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

export const st = StyleSheet.create({
  lead: { fontSize: fs.sm, color: c.muted, lineHeight: 20, ...type(400) },
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 16, gap: 9 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  time: { fontSize: fs.xs, color: c.faint, ...type(400, true) },
  meta: { fontSize: fs.xs, color: c.muted, lineHeight: 18, ...type(400) },
  empty: { fontSize: fs.sm, color: c.muted, ...type(400) },
  label: { fontSize: fs.sm, color: c.text2, ...type(600) },
  note: { fontSize: fs.base, color: c.text, lineHeight: 21, ...type(400) },
  item: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.subtle, gap: 4 },
  who: { fontSize: fs.sm, color: c.text, flexShrink: 1, ...type(700) },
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
  sectionSub: { fontSize: 13, lineHeight: 18, color: c.muted, ...type(400) },
});
