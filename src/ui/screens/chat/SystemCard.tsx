import { Pressable, StyleSheet, Text, View } from 'react-native';
import { systemLabel } from '../../../services/chat/directory';
import type { Msg } from '../../../services/chat/messages';
import { clock } from '../../../services/format';
import { w } from '../../../services/i18n';
import { safePath } from '../../../services/notify';
import { openPath } from '../../components';
import { c, fs, r, type } from '../../theme';
import { ChatCard } from './ChatCard';

/** A delivery, a sign-off or a call, in the middle of the chat, with the way to its project */
export function SystemCard({ m, onLongPress }: { m: Msg; onLongPress?: () => void }) {
  const s = m.system;
  // a new post of the Projects page: the card says it all
  if (m.card)
    return (
      <Pressable onLongPress={onLongPress} accessible={false} style={st.system}>
        <ChatCard card={m.card} />
        <Text style={st.meta}>{clock(m.at)}</Text>
      </Pressable>
    );
  const path = safePath(s?.url);
  return (
    // One element to a screen reader, unless the link in it must be reached
    <Pressable onLongPress={onLongPress} accessible={!path} style={st.system}>
      <Text style={st.sysTitle}>{systemLabel(s?.kind || '')}</Text>
      {!!m.text && <Text style={st.sysText}>{m.text}</Text>}
      {!!s?.note && <Text style={st.sysNote}>{s.note}</Text>}
      <View style={st.sysFoot}>
        <Text style={st.meta}>{clock(m.at)}</Text>
        {!!path && (
          <Pressable onPress={() => openPath(path)} style={st.open} accessibilityRole="link">
            <Text style={st.sysLink}>{w('chat.Messages.openProject')} ↗</Text>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}

const st = StyleSheet.create({
  meta: { fontSize: fs.xs, color: c.faint, ...type(400, true) },
  system: {
    alignSelf: 'center',
    width: '88%',
    marginVertical: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
    alignItems: 'center',
    gap: 4,
  },
  sysTitle: { fontSize: fs.sm, color: c.text, ...type(700) },
  sysText: { fontSize: fs.sm, color: c.text2, textAlign: 'center', ...type(400) },
  sysNote: { fontSize: fs.sm, color: c.muted, textAlign: 'center', ...type(400) },
  sysFoot: { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 2 },
  open: { minHeight: 44, justifyContent: 'center' },
  sysLink: { fontSize: fs.xs, color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
