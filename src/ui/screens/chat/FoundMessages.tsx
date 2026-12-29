import { Pressable, StyleSheet, Text, View } from 'react-native';
import { shortTime } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Button } from '../../components';
import { c, fs, type } from '../../theme';
import type { useSearch } from './useSearch';

/** The messages a search in the chat list found, below the chats whose names match */
export function FoundMessages({
  found,
  open,
}: {
  found: ReturnType<typeof useSearch>;
  open: (cv: { id: string; title: string; seq?: number }) => void;
}) {
  return (
    <View>
      <Text style={st.secHead}>{w('chat.ChatList.section.messages')}</Text>
      {found.busy && !found.results.length && <Text style={st.none}>{w('chat.ChatList.searching')}</Text>}
      {!found.busy && found.failed && (
        <Text style={st.none}>{found.limited ? w('chat.store.tooManySearches') : w('chat.ChatList.searchFailed')}</Text>
      )}
      {!found.busy && !found.failed && !!found.q && !found.results.length && (
        <Text style={st.none}>{w('chat.ChatList.noMessagesMatch')}</Text>
      )}
      {found.results.map(x => (
        <Pressable
          key={`${x.conversation}:${x.seq}`}
          onPress={() => open({ id: x.conversation, title: x.title, seq: x.seq })}
          style={({ pressed }) => [st.found, pressed && { backgroundColor: c.hover }]}
        >
          <View style={st.itemTop}>
            <Text style={[st.itemTitle, { flex: 0, flexShrink: 1 }]} numberOfLines={1}>
              {x.title}
            </Text>
            <Text style={st.small} numberOfLines={1}>
              {x.fromName}
            </Text>
            <View style={{ flex: 1 }} />
            <Text style={st.time}>{shortTime(x.at)}</Text>
          </View>
          <Snippet text={x.snippet} q={found.q} />
        </Pressable>
      ))}
      {found.more && (
        <Button
          kind="ghost"
          small
          title={w('chat.ChatList.moreResults')}
          onPress={found.loadMore}
          style={{ alignSelf: 'center', marginTop: 8 }}
        />
      )}
    </View>
  );
}

function Snippet({ text, q }: { text: string; q: string }) {
  const at = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  return (
    <Text style={st.snippet} numberOfLines={2}>
      {at < 0 ? (
        text
      ) : (
        <>
          {text.slice(0, at)}
          <Text style={st.mark}>{text.slice(at, at + q.length)}</Text>
          {text.slice(at + q.length)}
        </>
      )}
    </Text>
  );
}

const st = StyleSheet.create({
  secHead: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 7,
    color: c.muted,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    ...type(650),
  },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
  none: { paddingHorizontal: 16, paddingVertical: 8, color: c.muted, fontSize: fs.sm, ...type(400) },
  found: { paddingHorizontal: 16, paddingVertical: 8, gap: 2 },
  snippet: { color: c.text2, fontSize: fs.sm, ...type(400) },
  mark: { backgroundColor: c.workLine, color: c.text },
});
