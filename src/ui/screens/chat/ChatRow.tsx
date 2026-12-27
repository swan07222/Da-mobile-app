// One row of a conversation (Chat.tsx): a day mark, a system card or a message bubble with its quote, reactions and
// translation. Rows are memoized and take only stable handlers, so typing in the composer or a new message elsewhere never
// redraws the whole list.
import { memo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Msg, Pending, Readers, Row } from '../../../services/chat/messages';
import { clock } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Avatar } from '../../components';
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

/** The names behind a group message's read count (a phone has no hover: a tap shows them) */
function readersText(r: Readers) {
  return [
    r.count ? w('chat.Messages.readBy', { names: r.names }) : w('chat.Messages.readByNone'),
    r.waiting ? w('chat.Messages.notReadBy', { names: r.waiting }) : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export const ChatRow = memo(function ChatRow({ item, me, conv, read, readers, translation, h }: Props) {
  if (item.kind === 'day')
    return (
      <View style={st.day}>
        <Text style={st.dayText}>{item.label}</Text>
      </View>
    );
  if (item.kind === 'sys')
    return <SystemCard m={item.m} onLongPress={item.m.mayDelete ? () => h.actions(item.m) : undefined} />;
  const { m, p } = item;
  const mine = item.from === me;
  const reply = m?.reply || p?.reply;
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
        {m?.recalled ? (
          <Pressable onLongPress={m.mayDelete ? actions : undefined} style={[st.bubble, st.recalled]}>
            <Text style={st.recalledText}>
              {mine ? w('chat.Messages.youRecalled') : w('chat.Messages.messageRecalled')}
            </Text>
            {!!m.original && !!(m.original.text || m.original.file) && (
              <Text style={st.meta}>
                {w('chat.Messages.originally')}: {m.original.text || m.original.file?.name}
              </Text>
            )}
          </Pressable>
        ) : (
          <Pressable
            onLongPress={actions}
            onPress={() =>
              p?.failed ? h.unsent(p) : m?.file && !m.voice && !m.file.expired && !m.fileExpired ? h.openFile(m) : null
            }
            style={[
              st.bubble,
              mine && st.mine,
              m?.file?.image && !m.file.expired && !m.text && !m.reply && !m.forwarded && st.photoBubble,
            ]}
          >
            {!!m?.forwarded && <Forwarded name={m.forwarded.fromName} mine={mine} />}
            {reply && <ReplyQuote q={reply} mine={mine} onPress={() => h.jump(reply.seq)} onLongPress={actions} />}
            <MessageBody m={m} p={p} mine={mine} conv={conv} onLongPress={actions} />
            {(m?.editedAt || mine) && (
              <Text style={[st.meta, { textAlign: mine ? 'right' : 'left', marginTop: 2 }, mine && { color: c.work }]}>
                {m?.editedAt ? `${w('chat.Messages.edited')} ` : ''}
                {p && !p.failed ? w('chat.Messages.sending') : ''}
                {mine && m ? <ReadTick read={read} readers={readers} /> : null}
              </Text>
            )}
            {p?.failed && (
              <Text style={[st.meta, { color: c.onInkBad, marginTop: 2 }]}>{w('chat.Messages.notSentRetry')}</Text>
            )}
          </Pressable>
        )}
      </View>
      {!!m && !m.recalled && !!m.reactions?.length && (
        <View style={mine ? null : { paddingLeft: 28 }}>
          <Reactions list={m.reactions} mine={mine} onToggle={e => h.react(m, e)} />
        </View>
      )}
      {!!m && !!translation && (
        <View style={[st.row, mine ? { justifyContent: 'flex-end' } : { paddingLeft: 28 }]}>
          <Text style={st.tr}>{translation}</Text>
        </View>
      )}
    </View>
  );
});

/** ✓ sent, ✓✓ read; in a group with how many read it, and a tap says who */
function ReadTick({ read, readers }: { read: boolean; readers?: Readers }) {
  if (!readers)
    return (
      <Text
        style={[st.tick, read && { color: c.onInkAct }]}
        accessibilityLabel={read ? w('chat.Messages.read') : w('chat.Messages.sent')}
      >
        {read ? '✓✓' : '✓'}
      </Text>
    );
  const { count, total } = readers;
  const all = count === total;
  return (
    <Text
      style={[st.tick, count > 0 && { color: c.onInkAct }]}
      suppressHighlighting={false}
      accessibilityRole="button"
      accessibilityLabel={readersText(readers)}
      onPress={() =>
        Alert.alert(
          count ? w('chat.Messages.readCount', { n: count }) : w('chat.Messages.readByNone'),
          readersText(readers),
        )
      }
    >
      {total > 0 && all ? '✓✓' : '✓'}
      {count > 0 ? (
        <Text style={st.readers}> {all ? w('chat.Messages.readAll') : w('chat.Messages.readCount', { n: count })}</Text>
      ) : null}
    </Text>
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
  recalled: { borderStyle: 'dashed', borderColor: c.lineStrong, backgroundColor: 'transparent' },
  recalledText: { fontStyle: 'italic', fontSize: fs.sm, color: c.muted, ...type(400) },
  meta: { fontSize: fs.xs, color: c.faint, ...type(400, true) },
  tick: { fontSize: fs.xs, color: c.work, letterSpacing: -2, ...type(700, true) },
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
