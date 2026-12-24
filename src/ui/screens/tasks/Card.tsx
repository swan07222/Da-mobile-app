import type React from 'react';
import { StyleSheet, View } from 'react-native';
import { c, r as radius } from '../../theme';

/** A box on the shot's screen; accent: the color of its left border */
export const Card = ({ accent, children }: { accent?: string; children: React.ReactNode }) => (
  <View style={[st.card, !!accent && { borderLeftWidth: 3, borderLeftColor: accent }]}>{children}</View>
);

const st = StyleSheet.create({
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 14, gap: 10 },
});
