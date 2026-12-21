// One row of a conversation (src/ui/screens/Chat.tsx): a day mark, a system card or a message bubble with its quote,
// reactions and translation. Rows are memoized and take only stable handlers, so typing in the composer or a new
// message elsewhere never redraws the whole list.
import { memo } from 'react';
import { Alert, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { authHeaders } from '../services/api';
import { systemLabel } from '../services/chat/directory';
import { currentSite } from '../services/config';
import { clock, fmtBytes } from '../services/format';
import { t, w } from '../services/i18n';
import { go, safePath, screenFor } from '../services/notify';
import { Avatar } from './components';
import { Forwarded, ReplyQuote, Reactions, Voice, type Reaction, type Reply } from './chatParts';
import { Icon } from './icons';
import { c, fs, r, type } from './theme';

export type MsgFile = { name: string; size: number; image: boolean; audio?: string; expired?: boolean };
export type Msg = {
  seq: number;
  from: string;
  fromName?: string;
  fromPhoto?: string;
  at: string;
  text: string;
  file: MsgFile | null;
  fileExpired?: boolean;
  editedAt?: string;
  shots?: string[];
  recalled?: boolean;
  original?: { text: string; file: { name: string } | null };
  system?: { kind: string; note?: string; url?: string };
  changeUntil?: string;
  reply?: Reply;
  forwarded?: { from: string; fromName: string };
  reactions?: Reaction[];
  voice?: { ms: number };
};
export type Pending = {
  cid: string;
  at: string;
  text: string;
  upload?: { uri: string; name: string; type: string; size: number };
  failed?: boolean;
  reply?: Reply;
  voice?: number;
};
export type Row =
  | { kind: 'day'; key: string; label: string }
  | { kind: 'sys'; key: string; m: Msg }
  | { kind: 'msg'; key: string; m?: Msg; p?: Pending; from: string; head: boolean; at: string };

/** What a row may do; the screen passes one object that never changes, whose calls reach its latest state */
export type RowHandlers = {
  actions: (m: Msg) => void;
  unsent: (p: Pending) => void;
  openFile: (m: Msg) => void;
  react: (m: Msg, emoji: string) => void;
  jump: (seq: number) => void;
};

/** May I still edit or recall this message (checked when it is pressed, so no clock has to redraw the list) */
export const canChange = (m: Msg, me: string) =>
  m.from === me && !!m.changeUntil && Date.parse(m.changeUntil) > Date.now() && !m.recalled;

const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] || '').toUpperCase();

/** Group: who of the other members has read one's own message (names joined, so the memoised row keeps still) */
export type Readers = { count: number; total: number; names: string; waiting: string };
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
  if (item.kind === 'sys') return <SystemCard m={item.m} />;
  const { m, p } = item;
  const mine = item.from === me;
  const reply = m?.reply || p?.reply;
  return (
    <View>
      {item.head && (
        <View style={[st.head, mine && { justifyContent: 'flex-end' }]}>
          {!mine && (
            <Avatar
              id={item.from}
              name={m?.fromName || '?'}
              initials={(m?.fromName || '?').slice(0, 1).toUpperCase()}
              photo={m?.fromPhoto ? `${currentSite()}${m.fromPhoto}` : ''}
              size={22}
            />
          )}
          {!mine && <Text style={st.headName}>{m?.fromName}</Text>}
          <Text style={st.meta}>{clock(item.at)}</Text>
        </View>
      )}
      <View style={[st.row, mine ? { justifyContent: 'flex-end' } : { paddingLeft: 28 }]}>
        {m?.recalled ? (
          <View style={[st.bubble, st.recalled]}>
            <Text style={st.recalledText}>
              {mine ? w('chat.Messages.youRecalled') : w('chat.Messages.messageRecalled')}
            </Text>
            {!!m.original && !!(m.original.text || m.original.file) && (
              <Text style={st.meta}>
                {w('chat.Messages.originally')}: {m.original.text || m.original.file?.name}
              </Text>
            )}
          </View>
        ) : (
          <Pressable
            onLongPress={() => (m ? h.actions(m) : p && h.unsent(p))}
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
            {reply && <ReplyQuote q={reply} mine={mine} onPress={() => h.jump(reply.seq)} />}
            <Body m={m} p={p} mine={mine} conv={conv} />
            {(m?.editedAt || mine) && (
              <Text style={[st.meta, { textAlign: mine ? 'right' : 'left', marginTop: 2 }, mine && { color: c.work }]}>
                {m?.editedAt ? `${w('chat.Messages.edited')} ` : ''}
                {p && !p.failed ? w('chat.Messages.sending') : ''}
                {mine && m && readers ? (
                  <Text
                    style={[st.tick, readers.count > 0 && { color: c.act }]}
                    suppressHighlighting={false}
                    accessibilityRole="button"
                    accessibilityLabel={readersText(readers)}
                    onPress={() =>
                      Alert.alert(
                        readers.count
                          ? w('chat.Messages.readCount', { n: readers.count })
                          : w('chat.Messages.readByNone'),
                        readersText(readers),
                      )
                    }
                  >
                    {readers.total > 0 && readers.count === readers.total ? '✓✓' : '✓'}
                    {readers.count > 0 ? (
                      <Text style={st.readers}>
                        {' '}
                        {readers.count === readers.total
                          ? w('chat.Messages.readAll')
                          : w('chat.Messages.readCount', { n: readers.count })}
                      </Text>
                    ) : null}
                  </Text>
                ) : mine && m ? (
                  <Text
                    style={[st.tick, read && { color: c.act }]}
                    accessibilityLabel={read ? w('chat.Messages.read') : w('chat.Messages.sent')}
                  >
                    {read ? '✓✓' : '✓'}
                  </Text>
                ) : null}
              </Text>
            )}
            {p?.failed && (
              <Text style={[st.meta, { color: '#ff9ba0', marginTop: 2 }]}>{w('chat.Messages.notSentRetry')}</Text>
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

function SystemCard({ m }: { m: Msg }) {
  const s = m.system;
  const path = safePath(s?.url);
  const target = screenFor(path);
  return (
    <View style={st.system}>
      <Text style={st.sysTitle}>{systemLabel(s?.kind || '')}</Text>
      {!!m.text && <Text style={st.sysText}>{m.text}</Text>}
      {!!s?.note && <Text style={st.sysNote}>{s.note}</Text>}
      <View style={st.sysFoot}>
        <Text style={st.meta}>{clock(m.at)}</Text>
        {!!path && (
          <Pressable
            onPress={() =>
              target ? go(target) : Linking.openURL(currentSite() + path).catch(() => Alert.alert(t.error))
            }
          >
            <Text style={st.sysLink}>{w('chat.Messages.openProject')} ↗</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

/** What a bubble holds: a photo, a file card, the words */
function Body({ m, p, mine, conv }: { m?: Msg; p?: Pending; mine: boolean; conv: string }) {
  const fg = mine ? { color: c.onInk } : null;
  const text = m?.text ?? p?.text ?? '';
  const file = m?.file;
  const expired = Boolean(file && (file.expired || m?.fileExpired));
  return (
    <>
      {p?.upload && p.voice ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="mic" size={16} color={mine ? c.onInk : c.text} />
          <Text style={[st.text, fg]}>{w('chat.Messages.voiceMessage')}</Text>
        </View>
      ) : null}
      {p?.upload && !p.voice && (
        <View style={[st.file, mine && { borderColor: c.muted }]}>
          {extOf(p.upload.name) ? (
            <Text style={[st.fileExt, fg]}>{extOf(p.upload.name)}</Text>
          ) : (
            <Icon name="file" size={16} color={mine ? c.onInk : c.text2} />
          )}
          <Text style={[st.fileName, fg]} numberOfLines={1}>
            {p.upload.name}
          </Text>
          <Text style={st.fileSize}>{fmtBytes(p.upload.size)}</Text>
        </View>
      )}
      {file && expired && (
        <View style={[st.file, mine && { borderColor: c.muted }]}>
          <Text style={[st.fileName, fg]} numberOfLines={1}>
            {file.name}
          </Text>
          <Text style={st.fileSize}>{w('chat.Messages.fileExpired')}</Text>
        </View>
      )}
      {file && !expired && m?.voice && <Voice conv={conv} seq={m.seq} ms={m.voice.ms} mine={mine} />}
      {m && file && !expired && file.image && (
        <Image
          source={{ uri: `${currentSite()}/chat/files/${conv}/${m.seq}`, headers: authHeaders() }}
          style={st.image}
          resizeMode="cover"
          accessibilityLabel={file.name}
        />
      )}
      {file && !expired && !file.image && !m?.voice && (
        <View style={[st.file, mine && { borderColor: c.muted }]}>
          {extOf(file.name) ? (
            <Text style={[st.fileExt, fg]}>{extOf(file.name)}</Text>
          ) : (
            <Icon name="file" size={16} color={mine ? c.onInk : c.text2} />
          )}
          <Text style={[st.fileName, fg]} numberOfLines={1}>
            {file.name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={st.fileSize}>
              {fmtBytes(file.size)} · {w('chat.Messages.download')}
            </Text>
            <Icon name="download" size={13} color={c.faint} />
          </View>
        </View>
      )}
      {!!text && <Text style={[st.text, fg]}>{text}</Text>}
    </>
  );
}

const st = StyleSheet.create({
  day: { alignSelf: 'center', marginVertical: 12, padding: 4 },
  dayText: { color: c.muted, fontSize: fs.xs, ...type(400) },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12, marginBottom: 2 },
  headName: { flexShrink: 1, color: c.text2, fontSize: fs.xs, ...type(600) },
  row: { flexDirection: 'row', marginTop: 3 },
  bubble: {
    maxWidth: '78%',
    paddingHorizontal: 13,
    paddingTop: 10,
    paddingBottom: 8,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
  },
  mine: { backgroundColor: c.ink, borderColor: c.ink },
  photoBubble: { padding: 4 },
  recalled: { borderStyle: 'dashed', borderColor: c.lineStrong, backgroundColor: 'transparent' },
  recalledText: { fontStyle: 'italic', fontSize: fs.sm, color: c.muted, ...type(400) },
  text: { fontSize: fs.md - 1, color: c.text, lineHeight: 22, ...type(400) },
  meta: { fontSize: fs.xs, color: c.faint, ...type(400, true) },
  tick: { fontSize: fs.xs, color: c.work, letterSpacing: -2, ...type(700, true) },
  readers: { letterSpacing: 0, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  image: { width: 220, maxWidth: '100%', aspectRatio: 1, borderRadius: r, backgroundColor: c.hover },
  file: {
    minWidth: 180,
    marginBottom: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: c.lineStrong,
    borderRadius: r,
    gap: 1,
  },
  fileExt: { fontSize: fs.xs, color: c.text2, ...type(700, true) },
  fileName: { fontSize: fs.sm, color: c.text, ...type(600) },
  fileSize: { fontSize: fs.xs, color: c.faint, ...type(400) },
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
  sysLink: { fontSize: fs.xs, color: c.ink, textDecorationLine: 'underline', ...type(600) },
});
