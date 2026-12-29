// The messages of a chat (Chat.tsx), newest at the bottom, and what stands there when nothing was written yet. Memoized: typing
// in the message box changes the screen's state with every letter, and none of it is shown here.
import { memo, type RefObject, useCallback, useRef, useState } from 'react';
import {
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { Readers, Row } from '../../../services/chat/messages';
import { t, w } from '../../../services/i18n';
import { Button, Icon } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { c, fs, type } from '../../theme';
import { ChatRow, type RowHandlers } from './ChatRow';
import { QuickReplies } from './QuickReplies';

const VIEWED = { itemVisiblePercentThreshold: 50, minimumViewTime: 250 };
/** Read back so far that the newest message is out of sight (the list stands on its head: 0 is its end) */
const AWAY = 320;
/** Nothing moves under someone who reads back; at the end the list follows what arrives */
const HOLD = { minIndexForVisible: 0, autoscrollToTopThreshold: 60 };

/** The newest message of somebody else */
const newestOf = (rows: Row[], me: string) => {
  const row = rows.find(x => x.kind === 'sys' || (x.kind === 'msg' && x.m && x.from !== me));
  return (row && row.kind !== 'day' && row.m?.seq) || 0;
};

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
  /** Nobody writes here */
  readOnly?: boolean;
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
  readOnly,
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
  const [away, setAway] = useState(false);
  const newest = newestOf(rows, me);
  // The newest one when the person began to read back: what is newer is news to them
  const known = useRef(0);
  if (!away) known.current = newest;
  const scrolled = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setAway(e.nativeEvent.contentOffset.y > AWAY);
  }, []);
  const news = away && newest > known.current;
  return (
    <View style={{ flex: 1 }}>
      <FlatList
        keyboardShouldPersistTaps="handled"
        onScroll={scrolled}
        scrollEventThrottle={100}
        maintainVisibleContentPosition={HOLD}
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
          // more: the newest ones were deleted, those before them are on their way.
          // A plain View: the list turns this element itself the right way up, through its style
          more || readOnly ? undefined : (
            <View style={st.hello}>
              <Text style={st.helloTitle}>{w('chat.Messages.sayHello', { name: title })}</Text>
              <Text style={st.helloText}>{w('chat.Messages.helloHint')}</Text>
              <View style={st.chips}>
                <QuickReplies items={replies.slice(0, 3)} pick={addReply} />
              </View>
            </View>
          )
        }
        renderItem={renderItem}
      />
      {away && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={news ? t.newMessages : t.toNewest}
          onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
          style={({ pressed }) => [st.down, news && st.downNews, pressed && { opacity: 0.8 }]}
        >
          {news && <Text style={st.downText}>{t.newMessages}</Text>}
          <View style={{ transform: [{ rotate: '90deg' }] }}>
            <Icon name="chevron" size={20} color={news ? c.actInk : c.text2} />
          </View>
        </Pressable>
      )}
    </View>
  );
});

const st = StyleSheet.create({
  hello: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  helloTitle: { fontSize: fs.md, color: c.text, textAlign: 'center', ...type(700) },
  helloText: { fontSize: fs.sm, color: c.muted, marginTop: 6, textAlign: 'center', ...type(400) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, justifyContent: 'center' },
  down: {
    position: 'absolute',
    right: 14,
    bottom: 12,
    minWidth: 44,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 22,
    backgroundColor: c.surface,
    elevation: 3,
  },
  downNews: { backgroundColor: c.act, borderColor: c.act },
  downText: { fontSize: fs.sm, color: c.actInk, ...type(600) },
});
