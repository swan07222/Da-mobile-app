import type React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { w } from '../../../services/i18n';
import { c, fs, r as radius, type } from '../../theme';

export const noClient = () => w('briefs.parts.notFilled');

export function Section({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <View style={st.section}>
      <View style={st.sectionHead}>
        <Text style={st.sectionTitle}>
          {title} <Text style={st.sectionSub}>{sub}</Text>
        </Text>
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
  section: {
    overflow: 'hidden',
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius,
  },
  sectionHead: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.line,
    backgroundColor: c.subtle,
  },
  sectionTitle: { fontSize: fs.base, color: c.text, ...type(700) },
  sectionSub: { fontSize: fs.xs, color: c.muted, ...type(400) },
});
