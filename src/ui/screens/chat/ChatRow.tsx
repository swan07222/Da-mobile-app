// One row of a conversation (Chat.tsx): a day mark, a system card or a message bubble with its quote, reactions and
// translation. Rows are memoized and take only stable handlers, so typing in the composer or a new message elsewhere never
// redraws the whole list.
import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { largeOf } from '../../../services/chat/icons';
import type { Msg, Pending, Reader, Readers, Row } from '../../../services/chat/messages';
import { clock, zoneNote } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Avatar, Sheet } from '../../components';
import { c, fs, r, type } from '../../theme';
import { MessageBody } from './MessageBody';
import { Forwarded, ReplyQuote } from './Quote';
import { Reactions } from './Reactions';
import { SystemCard } from './SystemCard';

/** What a row may do; the screen passes one object that never changes, whose calls reach its latest state */
export type RowHandlers = {
  actions: (m: Msg) => void;
  unsent: (p: Pending) => void;
  openFile: (m: Msg) => void;
  react: (m: Msg, emoji: string) => void;
  jump: (seq: number) => void;
};

type Props = {
  item: Row;
  me: string;
  conv: string;
  read: boolean;
  readers?: Readers;
  translation?: string;
  h: RowHandlers;
};

export const ChatRow = memo(function ChatRow({ item, me, conv, read, readers, translation, h }: Props) {
  const [who, setWho] = useState(false);
  if (item.kind === 'day')
    return (
      <View style={st.day}>
        <Text style={st.dayText}>{[item.label, zoneNote()].filter(Boolean).join(' · ')}</Text>
      </View>
    );
  if (item.kind === 'sys')
    return <SystemCard m={item.m} onLongPress={item.m.mayDelete ? () => h.actions(item.m) : undefined} />;
  const { m, p } = item;
  const mine = item.from === me;
  const reply = m?.reply || p?.reply;
  const large = largeOf(m, p);
  const actions = () => (m ? h.actions(m) : p && h.unsent(p));
  return (
    <View>
      {item.head && (
        <View style={[st.head, mine && { justifyContent: 'flex-end' }]}>
          {!mine && (
            <Avatar
              id={item.from}
              name={m?.fromName || '?'}
              initials={(m?.fromName || '?').slice(0, 1).toUpperCase()}
              photo={m?.fromPhoto}
              size={22}
            />
          )}
          {!mine && <Text style={st.headName}>{m?.fromName}</Text>}
          <Text style={st.meta}>{clock(item.at)}</Text>
        </View>
      )}
      <View style={[st.row, mine ? { justifyContent: 'flex-end' } : { paddingLeft: 28 }]}>
        <Pressable
          onLongPress={actions}
          onPress={() =>
            p?.failed ? h.unsent(p) : m?.file && !m.voice && !m.file.expired && !m.fileExpired ? h.openFile(m) : null
          }
          style={[
            st.bubble,
            mine && st.mine,
            m?.file?.image && !m.file.expired && !m.text && !m.reply && !m.forwarded && st.photoBubble,
            large && st.bare,
            large && mine && { alignItems: 'flex-end' },
          ]}
        >
          {!!m?.forwarded && <Forwarded name={m.forwarded.fromName} mine={mine} />}
          {reply && <ReplyQuote q={reply} mine={mine} onPress={() => h.jump(reply.seq)} onLongPress={actions} />}
          <MessageBody m={m} p={p} mine={mine} conv={conv} large={large} onLongPress={actions} />
          {(m?.editedAt || mine) && (
            <Text
              style={[
                st.meta,
                { textAlign: mine ? 'right' : 'left', marginTop: 2 },
                mine && !large && { color: c.onInkMeta },
              ]}
            >
              {m?.editedAt ? `${w('chat.Messages.edited')} ` : ''}
              {p && !p.failed ? w('chat.Messages.sending') : ''}
              {mine && m ? <ReadTick read={read} readers={readers} plain={!!large} onWho={() => setWho(true)} /> : null}
            </Text>
          )}
          {p?.failed && (
            <Text style={[st.meta, { color: large ? c.bad : c.onInkBad, marginTop: 2 }]}>
              {w('chat.Messages.notSentRetry')}
            </Text>
          )}
        </Pressable>
      </View>
      {!!m && !!m.reactions?.length && (
        <View style={mine ? null : { paddingLeft: 28 }}>
          <Reactions list={m.reactions} mine={mine} onToggle={e => h.react(m, e)} />
        </View>
      )}
      {!!m && !!translation && (
        <View style={[st.row, mine ? { justifyContent: 'flex-end' } : { paddingLeft: 28 }]}>
          <Text style={st.tr}>{translation}</Text>
        </View>
      )}
      {who && !!readers && <ReadersSheet people={readers.people} onClose={() => setWho(false)} />}
    </View>
  );
});

/** ✓ sent, ✓✓ read; in a group with how many read it, and a tap says who. plain: on the chat's background, not in the bubble */
function ReadTick({
  read,
  readers,
  plain,
  onWho,
}: {
  read: boolean;
  readers?: Readers;
  plain: boolean;
  onWho: () => void;
}) {
  const tick = (seen: boolean) => [
    st.tick,
    plain && { color: c.muted },
    seen && { color: plain ? c.blue : c.onInkAct },
  ];
  if (!readers)
    return (
      <Text style={tick(read)} accessibilityLabel={read ? w('chat.Messages.read') : w('chat.Messages.sent')}>
        {read ? '✓✓' : '✓'}
      </Text>
    );
  if (!readers.count)
    return (
      <Text style={tick(false)} accessibilityLabel={w('chat.Messages.readByNone')}>
        ✓
      </Text>
    );
  const all = readers.count === readers.total;
  return (
    <Text
      style={tick(true)}
      suppressHighlighting={false}
      accessibilityRole="button"
      accessibilityLabel={w('chat.Messages.readBy', { names: readers.people.map(x => x.name).join(', ') })}
      onPress={onWho}
    >
      {all ? '✓✓' : '✓'}
      <Text style={st.readers}>
        {' '}
        {all ? w('chat.Messages.readAll') : w('chat.Messages.readCount', { n: readers.count })}
      </Text>
    </Text>
  );
}

/** Who has read a group message. Beside the bubble, never inside its Text: Android lays a Modal in a Text out as part of the line */
function ReadersSheet({ people, onClose }: { people: Reader[]; onClose: () => void }) {
  return (
    <Sheet open title={w('chat.Messages.readCount', { n: people.length })} cancel={w('common.close')} onClose={onClose}>
      {people.map(x => (
        <View key={x.id} style={st.reader}>
          <Avatar id={x.id} name={x.name} photo={x.photo} size={36} />
          <Text style={st.readerName} numberOfLines={1}>
            {x.name}
          </Text>
        </View>
      ))}
    </Sheet>
  );
}

const st = StyleSheet.create({
  day: {
    alignSelf: 'center',
    marginVertical: 12,
    paddingVertical: 4,
    paddingHorizontal: 12,
    backgroundColor: c.hover,
    borderRadius: 12,
  },
  dayText: { color: c.muted, fontSize: fs.xs, ...type(400) },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 14, marginBottom: 3 },
  headName: { flexShrink: 1, color: c.text2, fontSize: fs.xs, ...type(600) },
  row: { flexDirection: 'row', marginTop: 3 },
  bubble: {
    maxWidth: '78%',
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 14,
    borderTopLeftRadius: 4,
    backgroundColor: c.surface,
  },
  mine: { backgroundColor: c.ink, borderColor: c.ink, borderTopLeftRadius: 14, borderTopRightRadius: 4 },
  photoBubble: { padding: 4 },
  bare: { paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, borderWidth: 0, backgroundColor: 'transparent' },
  meta: { fontSize: fs.xs, color: c.faint, ...type(400, true) },
  tick: { fontSize: fs.xs, color: c.onInkMeta, letterSpacing: -2, ...type(700, true) },
  reader: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 20 },
  readerName: { flex: 1, color: c.text, fontSize: fs.md, ...type(500) },
  readers: { letterSpacing: 0, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  tr: {
    maxWidth: '78%',
    marginTop: 3,
    padding: 8,
    fontSize: fs.base,
    color: c.text,
    backgroundColor: c.subtle,
    borderWidth: 1,
    borderColor: c.line,
    borderStyle: 'dashed',
    borderRadius: r,
    ...type(400),
  },
});
