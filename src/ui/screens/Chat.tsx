// One conversation as the website shows it (website areas/chat/Messages.tsx, Composer.tsx): days marked, messages grouped by
// sender (a new head after 5 minutes), mine in ink with ✓ / ✓✓ when read, others white; delivery and sign-off cards in the
// middle; files as cards and photos inline; edit and recall within the server's time; a word to start with when it is empty;
// quick replies; reply, forward, reactions and voice messages as on the site and the desktop app (src/chatParts.tsx); and
// (the app's own) translation on a long press. Attachments are downloaded with the sign-in, then shared
// to the app that opens them (src/files.ts).
import { useIsFocused } from '@react-navigation/native';
import { useHeaderHeight } from '@react-navigation/elements';
import * as Clipboard from 'expo-clipboard';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api, ApiError, errorText, post } from '../../services/api';
import { appendFile, discardUpload, download, localFile, share } from '../../services/files';
import { dayKey, dayLabel } from '../../services/format';
import { lang, t, w } from '../../services/i18n';
import * as live from '../../services/live';
import { c, fs, r, type } from '../theme';
import { Button, Empty, KeyboardScreen, menu, type MenuItem } from '../components';
import { ForwardPicker, ReactBar, Recorder, replyIcon, replyLine, type Reply } from '../chatParts';
import { canChange, ChatRow, type Msg, type Pending, type Readers, type Row, type RowHandlers } from '../chatRow';
import { GroupInfo, type GroupConv } from './GroupInfo';
import { catchUp, mergeMessages, parsePage } from '../../services/chatSync';
import { Icon } from '../icons';

/** What a reply snapshot looks like before the server sends it back */
const quoteOf = (m: Msg): Reply => ({
  seq: m.seq,
  from: m.from,
  fromName: m.fromName || '',
  text: m.text.slice(0, 200),
  file: m.file?.name || '',
  voice: Boolean(m.voice),
  image: Boolean(m.file?.image),
});

const GROUP_MS = 5 * 60000;
const MAX = 4000;
const WARN = 3600;
/** A photo's name with the extension of what it is now (an iPhone's IMG_1.HEIC comes as a JPEG) */
const photoName = (name: string | null | undefined, mime: string) => {
  const ext = mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : mime === 'image/webp' ? 'webp' : 'jpg';
  const stem = String(name || '').replace(/\.[a-z0-9]{1,5}$/i, '') || `photo-${Date.now()}`;
  return `${stem}.${ext}`;
};

/** Is the keyboard open (the composer then sits on it, without the room kept for the phone's home bar) */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const subs = [
      Keyboard.addListener('keyboardDidShow', () => setOpen(true)),
      Keyboard.addListener('keyboardDidHide', () => setOpen(false)),
    ];
    return () =>
      subs.forEach(x => {
        x.remove();
      });
  }, []);
  return open;
}

type Nav = { setOptions: (o: object) => void; goBack: () => void };

export default function Chat({ id, me, navigation }: { id: string; me: string; navigation?: Nav }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [gone, setGone] = useState('');
  const [peerRead, setPeerRead] = useState(0);
  // Group: how far each other member has read; they read message s when from < s <= read (from: where they joined or cleared)
  const [readBy, setReadBy] = useState<{ id: string; read: number; from: number }[] | null>(null);
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<{ seq: number; saved: string } | null>(null);
  const [replies, setReplies] = useState<string[]>([]);
  const [showReplies, setShowReplies] = useState(false);
  const [tr, setTr] = useState<Record<number, string>>({});
  const [replying, setReplying] = useState<Reply | null>(null);
  const [recording, setRecording] = useState(false);
  const [reacting, setReacting] = useState<Msg | null>(null);
  const [forwarding, setForwarding] = useState<Msg | null>(null);
  const [group, setGroup] = useState<GroupConv | null>(null);
  const [info, setInfo] = useState(false);
  const list = useRef<FlatList<Row>>(null);
  const focused = useIsFocused();
  const visible = useRef(false);
  const last = useRef(0);
  const older = useRef(false);
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardOpen();
  // Recording keeps the composer mounted; close quick replies so a chip cannot replace the hidden draft mid-hold.
  useEffect(() => {
    if (recording) setShowReplies(false);
  }, [recording]);

  const merge = useCallback((list: Msg[]) => {
    if (list.length) setMsgs(old => mergeMessages(old, list));
  }, []);

  const sync = useRef({ busy: false, again: false, reload: false, bounded: false, seen: 0, ack: 0, posting: false });
  const acknowledge = useCallback(async () => {
    const s = sync.current;
    if (s.posting || !s.bounded) return;
    s.posting = true;
    try {
      while (visible.current && AppState.currentState === 'active' && s.seen > s.ack && s.seen <= last.current) {
        const through = s.seen;
        await post('/chat/api/c/' + id + '/read', { readThroughSeq: through });
        s.ack = through;
      }
    } catch {
      /* retry on the next view or sync */
    } finally {
      s.posting = false;
    }
  }, [id]);
  const viewConfig = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 250 });
  const viewed = useCallback(
    ({ viewableItems }: { viewableItems: { item: Row }[] }) => {
      sync.current.seen = Math.max(0, ...viewableItems.map(({ item }) => (item.kind === 'day' ? 0 : item.m?.seq || 0)));
      void acknowledge();
    },
    [acknowledge],
  );
  const load = useCallback(
    async (q = '') => {
      const s = sync.current;
      const history = q.startsWith('?before');
      const fetchPage = (query: string) => api<unknown>('/chat/api/c/' + id + '/messages' + query);
      if (!history) {
        s.reload ||= !q && !!last.current;
        if (s.busy) {
          s.again = true;
          return;
        }
        s.busy = true;
      }
      try {
        if (history) {
          const data = parsePage(await fetchPage(q));
          merge(data.messages as Msg[]);
          setMore(data.hasMore);
          return;
        }
        const show = (data: ReturnType<typeof parsePage>) => {
          const conv = data.conversation as GroupConv & {
            peerRead?: number;
            type?: string;
            boundedReads?: boolean;
            readBy?: { id: string; read: number; from: number }[];
          };
          merge(data.messages as Msg[]);
          setPeerRead(Number(conv.peerRead) || 0);
          setReadBy(conv.type === 'group' && Array.isArray(conv.readBy) ? conv.readBy : null);
          setTitle(conv.title || '');
          setGroup(conv.type === 'group' ? conv : null);
          s.bounded = conv.boundedReads === true;
          setState('ready');
        };
        do {
          s.again = false;
          await catchUp(last.current, fetchPage, (data, cursor) => {
            if (!last.current) setMore(data.hasMore);
            last.current = cursor;
            show(data);
            void acknowledge();
          });
          if (s.reload) {
            s.reload = false;
            show(parsePage(await fetchPage('')));
          }
        } while (s.again && visible.current);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 403))
          setGone(w('chat.store.thisConversationIsGoneOr'));
        setState(state => (state === 'loading' ? 'failed' : state));
      } finally {
        if (!history) s.busy = false;
      }
    },
    [id, acknowledge, merge],
  );
  const refresh = useCallback(
    async (seq: number) => {
      try {
        const d = await api<{ message: Msg }>(`/chat/api/c/${id}/messages/${seq}`);
        merge([d.message]);
      } catch {
        /* the next load shows it */
      }
    },
    [id, merge],
  );
  const loadNew = useCallback(() => load('new'), [load]);
  // Reconcile older edits and recalls after a connection gap.
  const reloadAll = useCallback(() => load(''), [load]);

  useEffect(() => {
    if (!focused) return;
    visible.current = true;
    load();
    api<{ replies: string[] }>('/chat/api/quick-replies').then(
      d => setReplies(d.replies || []),
      () => {},
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const offChat = live.on('chat', d => {
      if (d?.id && d.id !== id) return;
      // one message changed (edited, recalled, a reaction): that one again
      if (d?.change && Number.isSafeInteger(Number(d.seq)) && Number(d.seq) > 0) {
        refresh(Number(d.seq));
        return;
      }
      clearTimeout(timer);
      // The incremental response includes peerRead even when there are no messages.
      timer = setTimeout(loadNew, 200);
    });
    const offOpen = live.onResync(reloadAll);
    return () => {
      visible.current = false;
      offChat();
      offOpen();
      clearTimeout(timer);
    };
  }, [id, focused, load, loadNew, refresh, reloadAll]);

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
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    const files = retries.current;
    return () => {
      mounted.current = false;
      files.forEach(discardUpload);
      files.clear();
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
      const d = await api<{ message: Msg }>(`/chat/api/c/${id}/messages`, {
        method: 'POST',
        body,
        timeoutMs: p.upload ? 600000 : 20000,
      });
      discardUpload(p.upload?.uri);
      setPending(old => old.filter(x => x.cid !== p.cid));
      merge([d.message]);
    } catch (e) {
      if (!mounted.current) return discardUpload(p.upload?.uri);
      if (p.upload) retries.current.add(p.upload.uri);
      if (e instanceof ApiError && e.status === 413) Alert.alert(w('chat.store.fileTooLargeMax50'));
      else if (e instanceof ApiError && e.status === 429) Alert.alert(w('chat.store.youAreSendingTooFast'));
      setPending(old => old.map(x => (x.cid === p.cid ? { ...x, failed: true } : x)));
    }
  }
  const draft = (over: Partial<Pending>): Pending => ({
    cid: Crypto.randomUUID(),
    at: new Date().toISOString(),
    text: '',
    ...over,
  });

  async function submit() {
    const v = text.trim();
    if (!v) return;
    if (editing) {
      const seq = editing.seq;
      try {
        const d = await post<{ message: Msg }>(`/chat/api/c/${id}/messages/${seq}/edit`, { text: v });
        merge([d.message]);
        setText(editing.saved);
        setEditing(null);
      } catch (e) {
        Alert.alert(errorText(e, t.network));
      }
      return;
    }
    setText('');
    setShowReplies(false);
    send(draft({ text: v, ...(replying ? { reply: replying } : {}) }));
    setReplying(null);
  }
  function sendVoice(uri: string, ms: number) {
    if (!visible.current || AppState.currentState !== 'active') return discardUpload(uri);
    send(
      draft({
        upload: { uri, name: `voice-${Date.now()}.m4a`, type: 'audio/mp4', size: 0 },
        voice: ms,
        ...(replying ? { reply: replying } : {}),
      }),
    );
    setReplying(null);
  }
  async function react(m: Msg, emoji: string) {
    try {
      const d = await post<{ message: Msg }>(`/chat/api/c/${id}/messages/${m.seq}/react`, { emoji });
      merge([d.message]);
    } catch (e) {
      Alert.alert(errorText(e, t.network));
    }
  }
  async function forward(m: Msg, to: string[]) {
    try {
      await api(`/chat/api/c/${id}/messages/${m.seq}/forward`, { method: 'POST', body: JSON.stringify({ to }) });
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
    pickAttachment(kind).catch(() => {
      if (visible.current) Alert.alert(t.error);
    });
  }
  async function pickAttachment(kind: 'photo' | 'file') {
    let pick: Pending['upload'] | null = null;
    if (kind === 'photo') {
      // iPhone photos are HEIC, which browsers (and the website's chat) cannot show: asked for as JPEG
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      const a = res.canceled ? null : res.assets[0];
      if (a) {
        const mime =
          a.mimeType && a.mimeType !== 'image/heic' && a.mimeType !== 'image/heif' ? a.mimeType : 'image/jpeg';
        pick = { uri: a.uri, name: photoName(a.fileName, mime), type: mime, size: a.fileSize || 0 };
      }
    } else {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      const a = res.canceled ? null : res.assets[0];
      if (a) pick = { uri: a.uri, name: a.name, type: a.mimeType || 'application/octet-stream', size: a.size || 0 };
    }
    if (!pick || !visible.current) return discardUpload(pick?.uri);
    if (pick.size > 50 * 1024 * 1024) {
      discardUpload(pick.uri);
      Alert.alert(w('chat.store.fileIsTooLarge', { name: pick.name }));
      return;
    }
    send(draft({ upload: pick, ...(replying ? { reply: replying } : {}) }));
    setReplying(null);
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
      const d = await post<{ text: string }>(`/chat/api/c/${id}/messages/${m.seq}/translate`, {
        to: lang === 'zh' && !/[㐀-鿿]/.test(m.text) ? 'zh' : undefined,
      });
      setTr(v => ({ ...v, [m.seq]: d.text }));
    } catch {
      setTr(v => ({ ...v, [m.seq]: t.translateFail }));
    }
  }
  const downloads = useRef(new Set<AbortController>());
  useEffect(() => {
    const active = downloads.current;
    return () => {
      for (const ctrl of active) ctrl.abort();
    };
  }, []);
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
  function recall(m: Msg) {
    Alert.alert(w('chat.Messages.recallQ'), '', [
      { text: t.cancel, style: 'cancel' },
      {
        text: w('chat.Messages.recall'),
        style: 'destructive',
        onPress: async () => {
          try {
            const d = await post<{ message: Msg }>(`/chat/api/c/${id}/messages/${m.seq}/recall`);
            merge([d.message]);
          } catch (e) {
            Alert.alert(errorText(e, t.network));
          }
        },
      },
    ]);
  }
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
                  setPending(old => old.filter(x => x.cid !== p.cid));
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
            setPending(old => old.filter(x => x.cid !== p.cid));
          },
        },
      ],
      t.cancel,
    );
  }

  // what is shown, oldest first: day marks, sender heads, system cards; then turned over for the inverted list
  const rows = useMemo(() => {
    const out: Row[] = [];
    let day = '';
    let from = '';
    let at = 0;
    let system = false;
    const items: { m?: Msg; p?: Pending; from: string; at: string; key: string }[] = [
      ...msgs.map(m => ({ m, from: m.from, at: m.at, key: `m${m.seq}` })),
      ...pending.map(p => ({ p, from: me, at: p.at, key: `p${p.cid}` })),
    ];
    for (const it of items) {
      const time = new Date(it.at).getTime();
      const k = dayKey(time);
      const newDay = k !== day;
      if (newDay) out.push({ kind: 'day', key: `d${k}`, label: dayLabel(it.at) });
      const isSystem = Boolean(it.m?.system) || it.from === 'system';
      const head = newDay || isSystem || system || from !== it.from || time - at >= GROUP_MS;
      day = k;
      from = it.from;
      at = time;
      system = isSystem;
      if (isSystem && it.m) out.push({ kind: 'sys', key: it.key, m: it.m });
      else out.push({ kind: 'msg', key: it.key, m: it.m, p: it.p, from: it.from, head, at: it.at });
    }
    return out.reverse();
  }, [msgs, pending, me]);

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
    const [marks, people] = JSON.parse(readKey) as [{ id: string; read: number; from: number }[], [string, string][]];
    const nameOf = new Map(people);
    const cache = new Map<number, Readers>();
    return (seq: number): Readers => {
      const hit = cache.get(seq);
      if (hit) return hit;
      const done = marks.filter(x => x.from < seq && x.read >= seq);
      const rest = marks.filter(x => x.from < seq && x.read < seq);
      const names = (list: typeof marks) => list.map(x => nameOf.get(x.id) || '?').join(', ');
      const out = { count: done.length, total: done.length + rest.length, names: names(done), waiting: names(rest) };
      cache.set(seq, out);
      return out;
    };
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
    return (
      <Empty
        title={gone || t.network}
        action={gone ? undefined : t.retry}
        onAction={() => {
          setState('loading');
          load();
        }}
      />
    );

  const replySymbol = replying && replyIcon(replying);
  const left = MAX - text.length;
  return (
    <KeyboardScreen style={{ backgroundColor: c.bg }} offset={headerHeight}>
      <FlatList
        viewabilityConfig={viewConfig.current}
        onViewableItemsChanged={viewed}
        ref={list}
        inverted
        data={rows}
        onScrollToIndexFailed={() => {}}
        keyExtractor={x => x.key}
        contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 10, flexGrow: 1 }}
        onEndReached={() => {
          if (!more || !msgs[0] || older.current) return;
          older.current = true;
          load(`?before=${msgs[0].seq}`).finally(() => {
            older.current = false;
          });
        }}
        ListFooterComponent={
          more ? (
            <Button
              kind="ghost"
              small
              title={w('chat.Messages.loadEarlierMessages')}
              onPress={() => msgs[0] && load(`?before=${msgs[0].seq}`)}
              style={{ alignSelf: 'center', marginBottom: 8 }}
            />
          ) : undefined
        }
        ListEmptyComponent={
          <View style={st.hello}>
            <Text style={st.helloTitle}>{w('chat.Messages.sayHello', { name: title })}</Text>
            <Text style={st.helloText}>{w('chat.Messages.helloHint')}</Text>
            <View style={st.chips}>
              {replies.slice(0, 3).map(x => (
                <Pressable
                  key={x}
                  onPress={() => setText(x)}
                  style={({ pressed }) => [st.chip, pressed && { backgroundColor: c.hover }]}
                >
                  <Text style={st.chipText}>{x}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        renderItem={renderItem}
      />
      {replying && !editing && (
        <View style={st.replyBar}>
          <View style={{ flex: 1 }}>
            <Text style={st.replyTo} numberOfLines={1}>
              {w('chat.Messages.replyingTo', { name: replying.fromName })}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              {replySymbol && <Icon name={replySymbol} size={13} color={c.muted} />}
              <Text style={st.replyText} numberOfLines={1}>
                {replyLine(replying)}
              </Text>
            </View>
          </View>
          <Pressable onPress={() => setReplying(null)} hitSlop={8} accessibilityLabel={w('chat.Composer.cancelReply')}>
            <Icon name="x" size={18} color={c.muted} />
          </Pressable>
        </View>
      )}
      {editing && (
        <View style={st.editBar}>
          <Text style={st.editText}>{w('chat.Composer.editingMessage')}</Text>
          <Pressable
            onPress={() => {
              setText(editing.saved);
              setEditing(null);
            }}
            hitSlop={8}
          >
            <Text style={st.editCancel}>{t.cancel}</Text>
          </Pressable>
        </View>
      )}
      {showReplies && replies.length > 0 && (
        <ScrollView
          horizontal
          style={st.replies}
          contentContainerStyle={{ gap: 6, padding: 8 }}
          keyboardShouldPersistTaps="handled"
        >
          {replies.map(x => (
            <Pressable
              key={x}
              onPress={() => {
                setText(x);
                setShowReplies(false);
              }}
              style={({ pressed }) => [st.chip, pressed && { backgroundColor: c.hover }]}
            >
              <Text style={st.chipText} numberOfLines={1}>
                {x}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}
      {left <= MAX - WARN && (
        <Text style={[st.left, left < 0 && { color: c.bad }]}>{w('chat.Composer.charsLeft', { n: left })}</Text>
      )}
      <View style={[st.compose, { paddingBottom: 12 + (keyboard ? 0 : insets.bottom) }]}>
        <View collapsable={false} style={st.composeRow}>
          {/* Keep the focused input mounted so the keyboard cannot move the mic mid-hold. */}
          <View
            collapsable={false}
            style={[st.composeRow, { flex: 1 }, recording && { opacity: 0 }]}
            pointerEvents={recording ? 'none' : 'auto'}
            accessibilityElementsHidden={recording}
            importantForAccessibility={recording ? 'no-hide-descendants' : 'auto'}
          >
            {!editing && (
              <Pressable
                accessibilityRole="button"
                onPress={attachMenu}
                style={st.icon}
                accessibilityLabel={w('chat.Composer.attach')}
              >
                <Icon name="clip" size={22} color={c.text2} />
              </Pressable>
            )}
            {!editing && replies.length > 0 && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowReplies(v => !v)}
                style={[st.icon, showReplies && { backgroundColor: c.hover }]}
                accessibilityLabel={w('chat.Composer.quickReplies')}
              >
                <Icon name="chat" size={22} color={c.text2} />
              </Pressable>
            )}
            <TextInput
              accessibilityLabel={w('chat.Composer.writeAMessage')}
              style={st.input}
              value={text}
              onChangeText={v => {
                if (!recording) setText(v);
              }}
              placeholder={w('chat.Composer.writeAMessage')}
              placeholderTextColor={c.faint}
              multiline
              maxLength={MAX}
            />
          </View>
          {recording || (!editing && !text.trim()) ? (
            <Recorder focused={focused} onDone={sendVoice} onRecording={setRecording} />
          ) : (
            <Pressable
              onPress={submit}
              accessibilityRole="button"
              accessibilityLabel={editing ? w('chat.Composer.save') : w('chat.Composer.send')}
              style={({ pressed }) => [
                st.send,
                pressed && { backgroundColor: c.actHover },
                !text.trim() && { opacity: 0.45 },
              ]}
              disabled={!text.trim()}
            >
              <Icon name={editing ? 'check' : 'send'} size={22} color={c.actInk} />
            </Pressable>
          )}
        </View>
      </View>
      <ReactBar visible={!!reacting} onClose={() => setReacting(null)} onPick={e => reacting && react(reacting, e)} />
      {group && (
        <GroupInfo
          conv={group}
          me={me}
          visible={info}
          onClose={() => setInfo(false)}
          onChanged={() => load('')}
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
  chip: {
    maxWidth: 260,
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: r,
    backgroundColor: c.surface,
  },
  chipText: { fontSize: fs.sm, color: c.text2, ...type(400) },
  replyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.line,
    borderLeftWidth: 3,
    borderLeftColor: c.act,
  },
  replyTo: { fontSize: fs.xs, color: c.text, ...type(700) },
  replyText: { fontSize: fs.sm, color: c.muted, ...type(400) },
  replyX: { fontSize: 16, color: c.muted, padding: 4 },
  editBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: c.act,
  },
  editText: { fontSize: fs.sm, color: c.actInk, ...type(600) },
  editCancel: { fontSize: fs.sm, color: c.actInk, textDecorationLine: 'underline', ...type(600) },
  replies: { flexGrow: 0, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line },
  left: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    backgroundColor: c.surface,
    fontSize: fs.xs,
    color: c.warn,
    textAlign: 'right',
    ...type(400),
  },
  compose: {
    paddingHorizontal: 10,
    paddingTop: 10,
    backgroundColor: c.surface,
    borderTopWidth: 1,
    borderTopColor: c.line,
  },
  composeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: r },
  iconText: { fontSize: 18 },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    paddingHorizontal: 12,
    paddingTop: 9,
    paddingBottom: 9,
    borderWidth: 1,
    borderColor: c.lineStrong,
    borderRadius: r,
    fontSize: fs.md,
    color: c.text,
    backgroundColor: c.subtle,
    ...type(400),
  },
  send: {
    height: 44,
    width: 44,
    borderRadius: r,
    backgroundColor: c.act,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
