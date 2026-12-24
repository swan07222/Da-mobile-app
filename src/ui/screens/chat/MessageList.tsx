// The messages of a chat (Chat.tsx), newest at the bottom, and what stands there when nothing was written yet. Memoized: typing
// in the message box changes the screen's state with every letter, and none of it is shown here.
import { memo, type RefObject, useCallback } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import type { Readers, Row } from '../../../services/chat/messages';
import { w } from '../../../services/i18n';
import { Button } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { c, fs, type } from '../../theme';
import { ChatRow, type RowHandlers } from './ChatRow';
import { QuickReplies } from './QuickReplies';

const VIEWED = { itemVisiblePercentThreshold: 50, minimumViewTime: 250 };

/** Every function here must stay the same between renders, or the list is drawn again with each letter typed */
type Props = {
  list: RefObject<FlatList<Row> | null>;
  rows: Row[];
  me: string;
  conv: string;
  title: string;
  h: RowHandlers;
  /** How far the other person has read */
  peerRead: number;
  /** Group: who read a message */
  readersOf: ((seq: number) => Readers) | null;
  translations: Record<number, string>;
  more: boolean;
  loadOlder: () => void;
  viewed: (info: { viewableItems: { item: Row }[] }) => void;
  replies: string[];
  addReply: (text: string) => void;
};

export const MessageList = memo(function MessageList({
  list,
  rows,
  me,
  conv,
  title,
  h,
  peerRead,
  readersOf,
  translations,
  more,
  loadOlder,
  viewed,
  replies,
  addReply,
}: Props) {
  const alive = useAlive();
  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      const m = item.kind === 'msg' ? item.m : undefined;
      return (
        <ChatRow
          item={item}
          me={me}
          conv={conv}
          h={h}
          read={!!m && m.from === me && peerRead >= m.seq}
          readers={m && m.from === me && readersOf ? readersOf(m.seq) : undefined}
          translation={m ? translations[m.seq] : undefined}
        />
      );
    },
    [me, conv, h, peerRead, readersOf, translations],
  );
  return (
    <FlatList
      viewabilityConfig={VIEWED}
      onViewableItemsChanged={viewed}
      ref={list}
      inverted
      data={rows}
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        // Not drawn yet: go near it, then to it once it has a place.
        list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        setTimeout(() => {
          if (alive.current) list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false });
        }, 120);
      }}
      keyExtractor={x => x.key}
      contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, flexGrow: 1 }}
      onEndReached={loadOlder}
      ListFooterComponent={
        more ? (
          <Button
            kind="ghost"
            small
            title={w('chat.Messages.loadEarlierMessages')}
            onPress={loadOlder}
            style={{ alignSelf: 'center', marginBottom: 8 }}
          />
        ) : undefined
      }
      ListEmptyComponent={
        // A plain View: the list turns this element itself the right way up, through its style
        <View style={st.hello}>
          <Text style={st.helloTitle}>{w('chat.Messages.sayHello', { name: title })}</Text>
          <Text style={st.helloText}>{w('chat.Messages.helloHint')}</Text>
          <View style={st.chips}>
            <QuickReplies items={replies.slice(0, 3)} pick={addReply} />
          </View>
        </View>
      }
      renderItem={renderItem}
    />
  );
});

const st = StyleSheet.create({
  hello: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  helloTitle: { fontSize: fs.md, color: c.text, textAlign: 'center', ...type(700) },
  helloText: { fontSize: fs.sm, color: c.muted, marginTop: 6, textAlign: 'center', ...type(400) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, justifyContent: 'center' },
});
