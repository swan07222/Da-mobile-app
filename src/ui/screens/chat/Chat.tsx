// One conversation as the website shows it (website areas/chat/Messages.tsx): days marked, messages grouped by sender, mine in
// ink with ✓ / ✓✓ when read, others white; delivery and sign-off cards in the middle; files as cards and photos inline; edit
// and recall within the server's time; reply, forward, reactions and voice messages; and (the app's own) translation on a long
// press. The messages come from useConversation.ts, the box below them is Composer.tsx. Attachments are downloaded with the
// sign-in, then shared to the app that opens them (services/files.ts).
import { useHeaderHeight } from '@react-navigation/elements';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { ApiError, api, errorText, post } from '../../../services/api';
import {
  canChange,
  type Msg,
  type Pending,
  quoteOf,
  type ReadMark,
  type Reply,
  type Row,
  readersBy,
  rowsOf,
} from '../../../services/chat/messages';
import { appendFile, discardUpload, download, localFile, share } from '../../../services/files';
import { lang, t, w } from '../../../services/i18n';
import { Button, confirm, Empty, Icon, KeyboardScreen, type MenuItem, menu } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { c, fs, type } from '../../theme';
import { ChatRow, type RowHandlers } from './ChatRow';
import { Composer } from './Composer';
import { ForwardPicker } from './ForwardPicker';
import { GroupInfo } from './GroupInfo';
import { pickAttachment } from './pickAttachment';
import { QuickReplies } from './QuickReplies';
import { replyLine } from './Quote';
import { ReactBar } from './Reactions';
import { useConversation } from './useConversation';

const MAX_FILE = 50 * 1024 * 1024;
const VIEWED = { itemVisiblePercentThreshold: 50, minimumViewTime: 250 };

type Nav = { setOptions: (o: object) => void; goBack: () => void };

export default function Chat({ id, me, navigation }: { id: string; me: string; navigation?: Nav }) {
  const conversation = useConversation(id);
  const { msgs, more, state, gone, peerRead, readBy, group, focused, visible, merge, loadOlder } = conversation;
  const path = `/chat/api/c/${id}`;
  const [pending, setPending] = useState<Pending[]>([]);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ seq: number; saved: string } | null>(null);
  const [replies, setReplies] = useState<string[]>([]);
  const [tr, setTr] = useState<Record<number, string>>({});
  const [replying, setReplying] = useState<Reply | null>(null);
  const [reacting, setReacting] = useState<Msg | null>(null);
  const [forwarding, setForwarding] = useState<Msg | null>(null);
  const [info, setInfo] = useState(false);
  const list = useRef<FlatList<Row>>(null);
  const headerHeight = useHeaderHeight();
  useEffect(() => {
    if (!focused) return;
    api<{ replies: string[] }>('/chat/api/quick-replies').then(
      d => setReplies(d.replies || []),
      () => {},
    );
  }, [focused]);

  // a group: its name (it can be changed) and a button for its members in the header
  useEffect(() => {
    if (!group || !navigation) return;
    navigation.setOptions({
      title: group.title,
      headerRight: () => (
        <Pressable
          onPress={() => setInfo(true)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={w('chat.dialogs.groupInfo')}
          style={{ paddingHorizontal: 6 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Icon name="users" size={20} color={c.text} />
            <Text style={{ fontSize: fs.sm, color: c.text, ...type(600) }}>{group.members.length}</Text>
          </View>
        </Pressable>
      ),
    });
  }, [group, navigation]);

  // An in-flight upload can finish after navigation. Only failed uploads need a retry copy.
  const retries = useRef(new Set<string>());
  const downloads = useRef(new Set<AbortController>());
  const alive = useAlive();
  useEffect(() => {
    const files = retries.current;
    const active = downloads.current;
    return () => {
      files.forEach(discardUpload);
      files.clear();
      for (const ctrl of active) ctrl.abort();
    };
  }, []);

  async function send(p: Pending) {
    if (p.upload) retries.current.delete(p.upload.uri);
    setPending(old => [...old.filter(x => x.cid !== p.cid), { ...p, failed: false }]);
    try {
      let body: FormData | string;
      if (p.upload) {
        const f = new FormData();
        appendFile(f, 'file', { uri: p.upload.uri, name: p.upload.name, type: p.upload.type });
        f.append('cid', p.cid);
        if (p.reply) f.append('replyTo', String(p.reply.seq));
        if (p.voice) f.append('voice', String(p.voice));
        body = f;
      } else body = JSON.stringify({ text: p.text, cid: p.cid, ...(p.reply ? { replyTo: p.reply.seq } : {}) });
      const d = await api<{ message: Msg }>(`${path}/messages`, {
        method: 'POST',
        body,
        timeoutMs: p.upload ? 600000 : 20000,
      });
      discardUpload(p.upload?.uri);
      dropPending(p);
      merge([d.message]);
    } catch (e) {
      if (!alive.current) return discardUpload(p.upload?.uri);
      if (p.upload) retries.current.add(p.upload.uri);
      if (e instanceof ApiError && e.status === 413) Alert.alert(w('chat.store.fileTooLargeMax50'));
      else if (e instanceof ApiError && e.status === 429) Alert.alert(w('chat.store.youAreSendingTooFast'));
      setPending(old => old.map(x => (x.cid === p.cid ? { ...x, failed: true } : x)));
    }
  }
  /** Sends something new, as the answer to the quoted message if there is one */
  function answer(over: Partial<Pending>) {
    void send({
      cid: Crypto.randomUUID(),
      at: new Date().toISOString(),
      text: '',
      ...over,
      ...(replying ? { reply: replying } : {}),
    });
    setReplying(null);
  }
  const change = async (step: () => Promise<{ message: Msg }>) => {
    try {
      merge([(await step()).message]);
      return true;
    } catch (e) {
      Alert.alert(errorText(e, t.network));
      return false;
    }
  };

  async function submit() {
    const v = text.trim();
    if (!v) return;
    if (editing) {
      if (!(await change(() => post(`${path}/messages/${editing.seq}/edit`, { text: v })))) return;
      setText(editing.saved);
      setEditing(null);
      return;
    }
    setText('');
    answer({ text: v });
  }
  function sendVoice(uri: string, ms: number) {
    if (!visible.current || AppState.currentState !== 'active') return discardUpload(uri);
    answer({ upload: { uri, name: `voice-${Date.now()}.m4a`, type: 'audio/mp4', size: 0 }, voice: ms });
  }
  const react = (m: Msg, emoji: string) => change(() => post(`${path}/messages/${m.seq}/react`, { emoji }));
  async function forward(m: Msg, to: string[]) {
    try {
      await api(`${path}/messages/${m.seq}/forward`, { method: 'POST', body: JSON.stringify({ to }) });
      Alert.alert(w('chat.Messages.forwarded'));
    } catch (e) {
      Alert.alert(errorText(e, t.network));
      throw e;
    }
  }
  /** a tap on a quote: the message it answers, if it is loaded */
  function jump(seq: number) {
    const i = rows.findIndex(x => x.kind === 'msg' && x.m?.seq === seq);
    if (i >= 0) list.current?.scrollToIndex({ index: i, viewPosition: 0.5, animated: true });
  }
  function attach(kind: 'photo' | 'file') {
    pickAndSend(kind).catch(() => {
      if (visible.current) Alert.alert(t.error);
    });
  }
  async function pickAndSend(kind: 'photo' | 'file') {
    const pick = await pickAttachment(kind);
    if (!pick || !visible.current) return discardUpload(pick?.uri);
    if (pick.size > MAX_FILE) {
      discardUpload(pick.uri);
      Alert.alert(w('chat.store.fileIsTooLarge', { name: pick.name }));
      return;
    }
    answer({ upload: pick });
  }
  function attachMenu() {
    menu(
      w('chat.Composer.attachAFileOrImage'),
      undefined,
      [
        { text: t.photo, onPress: () => attach('photo') },
        { text: t.file, onPress: () => attach('file') },
      ],
      t.cancel,
    );
  }

  async function translate(m: Msg) {
    setTr(v => ({ ...v, [m.seq]: t.translating }));
    try {
      const d = await post<{ text: string }>(`${path}/messages/${m.seq}/translate`, {
        to: lang === 'zh' && !/[㐀-鿿]/.test(m.text) ? 'zh' : undefined,
      });
      setTr(v => ({ ...v, [m.seq]: d.text }));
    } catch {
      setTr(v => ({ ...v, [m.seq]: t.translateFail }));
    }
  }
  async function openFile(m: Msg) {
    if (!m.file) return;
    const ctrl = new AbortController();
    downloads.current.add(ctrl);
    try {
      const target = localFile(['chat', id, String(m.seq)], `${m.seq}-${m.file.name}`);
      const f = await download(`/chat/files/${id}/${m.seq}`, target, undefined, ctrl.signal);
      if (ctrl.signal.aborted) return;
      await share(f, m.file.name);
    } catch {
      if (!ctrl.signal.aborted) Alert.alert(t.network);
    } finally {
      downloads.current.delete(ctrl);
    }
  }
  const recall = (m: Msg) =>
    confirm(w('chat.Messages.recallQ'), '', {
      text: w('chat.Messages.recall'),
      destructive: true,
      onPress: () => change(() => post(`${path}/messages/${m.seq}/recall`)),
    });
  function actions(m: Msg) {
    if (m.recalled) return;
    const changeable = canChange(m, me);
    const items: MenuItem[] = [];
    items.push({
      text: w('chat.Messages.reply'),
      onPress: () => {
        setEditing(null);
        setReplying(quoteOf(m));
      },
    });
    items.push({ text: w('chat.Messages.react'), onPress: () => setReacting(m) });
    if (m.text)
      items.push({
        text: t.copy,
        onPress: () => {
          Clipboard.setStringAsync(m.text).catch(() => {});
        },
      });
    if (m.text) items.push({ text: t.translate, onPress: () => translate(m) });
    if (!m.file?.expired && !m.fileExpired)
      items.push({ text: w('chat.Messages.forward'), onPress: () => setForwarding(m) });
    if (changeable && m.text && !m.file)
      items.push({
        text: w('chat.Messages.edit'),
        onPress: () => {
          setReplying(null);
          setEditing({ seq: m.seq, saved: text });
          setText(m.text);
        },
      });
    if (changeable) items.push({ text: w('chat.Messages.recall'), destructive: true, onPress: () => recall(m) });
    menu(
      w('chat.Messages.messageActions'),
      replyLine({ text: m.text.slice(0, 80), file: m.file?.name || '', voice: Boolean(m.voice), image: m.file?.image }),
      items,
      t.cancel,
    );
  }
  function dropPending(p: Pending) {
    setPending(old => old.filter(x => x.cid !== p.cid));
  }
  function unsent(p: Pending) {
    menu(
      w('chat.Messages.notSentRetry'),
      p.text.slice(0, 80) || p.upload?.name || '',
      [
        { text: t.retry, onPress: () => send(p) },
        ...(p.upload
          ? []
          : [
              {
                text: w('chat.Messages.edit'),
                onPress: () => {
                  dropPending(p);
                  setText(p.text);
                  if (p.reply) setReplying(p.reply);
                },
              },
            ]),
        {
          text: w('chat.Messages.discard'),
          destructive: true,
          onPress: () => {
            if (p.upload) {
              retries.current.delete(p.upload.uri);
              discardUpload(p.upload.uri);
            }
            dropPending(p);
          },
        },
      ],
      t.cancel,
    );
  }

  const rows = useMemo(() => rowsOf(msgs, pending, me), [msgs, pending, me]);

  // Rows get one handler object for the screen's life; its calls reach this render's functions.
  const latest = useRef<RowHandlers>({ actions, unsent, openFile, react, jump });
  useLayoutEffect(() => {
    latest.current = { actions, unsent, openFile, react, jump };
  });
  const handlers = useMemo<RowHandlers>(
    () => ({
      actions: m => latest.current.actions(m),
      unsent: p => latest.current.unsent(p),
      openFile: m => latest.current.openFile(m),
      react: (m, emoji) => latest.current.react(m, emoji),
      jump: seq => latest.current.jump(seq),
    }),
    [],
  );
  // Group: who read each of my messages, kept per message so an unchanged row keeps the same object
  // a poll brings new objects even when nothing changed: compare what they say, so the rows keep still
  const readKey = readBy ? JSON.stringify([readBy, (group?.members || []).map(x => [x.id, x.name])]) : '';
  const readersOf = useMemo(() => {
    if (!readKey) return null;
    const [marks, people] = JSON.parse(readKey) as [ReadMark[], [string, string][]];

    return readersBy(marks, new Map(people));
  }, [readKey]);

  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      const m = item.kind === 'msg' ? item.m : undefined;
      return (
        <ChatRow
          item={item}
          me={me}
          conv={id}
          h={handlers}
          read={!!m && m.from === me && peerRead >= m.seq}
          readers={m && m.from === me && readersOf ? readersOf(m.seq) : undefined}
          translation={m ? tr[m.seq] : undefined}
        />
      );
    },
    [me, id, handlers, peerRead, readersOf, tr],
  );

  if (state === 'loading') return <Empty busy />;
  if (state === 'failed' && !msgs.length)
    return <Empty title={gone || t.network} action={gone ? undefined : t.retry} onAction={conversation.retry} />;

  return (
    <KeyboardScreen style={{ backgroundColor: c.bg }} offset={headerHeight}>
      <FlatList
        viewabilityConfig={VIEWED}
        onViewableItemsChanged={conversation.viewed}
        ref={list}
        inverted
        data={rows}
        onScrollToIndexFailed={() => {}}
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
          <View style={st.hello}>
            <Text style={st.helloTitle}>{w('chat.Messages.sayHello', { name: conversation.title })}</Text>
            <Text style={st.helloText}>{w('chat.Messages.helloHint')}</Text>
            <View style={st.chips}>
              <QuickReplies items={replies.slice(0, 3)} pick={setText} />
            </View>
          </View>
        }
        renderItem={renderItem}
      />

      <Composer
        text={text}
        setText={setText}
        replying={editing ? null : replying}
        cancelReply={() => setReplying(null)}
        editing={!!editing}
        cancelEdit={() => {
          setText(editing?.saved || '');
          setEditing(null);
        }}
        replies={replies}
        focused={focused}
        attach={attachMenu}
        submit={submit}
        sendVoice={sendVoice}
      />

      <ReactBar visible={!!reacting} onClose={() => setReacting(null)} onPick={e => reacting && react(reacting, e)} />
      {group && (
        <GroupInfo
          conv={group}
          me={me}
          visible={info}
          onClose={() => setInfo(false)}
          onChanged={conversation.reload}
          onLeft={() => {
            setInfo(false);
            navigation?.goBack();
          }}
        />
      )}
      <ForwardPicker
        from={id}
        visible={!!forwarding}
        onClose={() => setForwarding(null)}
        onSend={to => (forwarding ? forward(forwarding, to) : Promise.resolve())}
      />
    </KeyboardScreen>
  );
}

const st = StyleSheet.create({
  hello: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  helloTitle: { fontSize: fs.md, color: c.text, textAlign: 'center', ...type(700) },
  helloText: { fontSize: fs.sm, color: c.muted, marginTop: 6, textAlign: 'center', ...type(400) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12, justifyContent: 'center' },
});
