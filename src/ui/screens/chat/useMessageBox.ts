// The state behind the message box (Composer.tsx): the draft and what it answers or edits, and everything that goes from
// here to the chat: words, photos and files (shown first, then sent) and voice messages, and the ones that were not sent.
import * as Crypto from 'expo-crypto';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { post } from '../../../services/api';
import { type Gif, gifFile } from '../../../services/chat/art';
import {
  type Compose,
  draftOf,
  endEdit,
  insertAt,
  leaveGone,
  startEdit,
  startReply,
  takeBack,
} from '../../../services/chat/compose';
import { type Msg, type Pending, quoteOf } from '../../../services/chat/messages';
import { discardUpload, sizeOf } from '../../../services/files';
import { fill, t, w } from '../../../services/i18n';
import { confirm, type MenuItem, menu, tell } from '../../components';
import { CameraOff, pickAttachments, type Source, type Upload } from './pickAttachment';
import type { useConversation } from './useConversation';
import { useDraft, useOutbox } from './useOutbox';
import { fits, useSend } from './useSend';

/** How many photos and files go at once */
const MAX_STAGED = 9;

/** toNewest: shows the end of the chat, where a new message appears; about: the shot the chat was opened for */
export function useMessageBox(
  id: string,
  conversation: ReturnType<typeof useConversation>,
  toNewest: () => void,
  about?: string,
) {
  const { merge, change, reload, visible, goneMessages } = conversation;
  const { box, saved, pending, discard } = useOutbox(id, merge);
  // Chosen and not sent yet. Left behind with the chat: their copies go
  const [staged, setStaged] = useState<Upload[]>([]);
  const left = useRef<Upload[]>([]);
  left.current = staged;
  useEffect(
    () => () => {
      for (const x of left.current) discardUpload(x.uri);
    },
    [],
  );
  const [compose, setCompose] = useState<Compose>({
    text: saved.draft,
    editing: null,
    replying: saved.reply ?? null,
    shot: about ?? saved.shot ?? null,
  });
  const { text, editing, replying, shot } = compose;
  useEffect(() => setCompose(b => leaveGone(b, goneMessages)), [goneMessages]);
  const setText = useCallback((v: string) => setCompose(b => ({ ...b, text: v })), []);
  const cancelReply = () => setCompose(b => ({ ...b, replying: null }));
  /** A quick reply chosen in an empty chat goes after the draft, unless it would become too long */
  const addReply = useCallback(
    (v: string) => setCompose(b => ({ ...b, text: insertAt(b.text, v, null, true)?.text ?? b.text })),
    [],
  );
  useDraft(box, draftOf(compose), replying, shot);
  const send = useSend(box, reload);

  /**
   * Sends something new, one message after the other; the first is the answer to the quoted message if there is one, and the
   * last carries the shot, as it carries the words
   */
  function answer(...messages: Partial<Pending>[]) {
    let before: Promise<void> | undefined;
    messages.forEach((over, i) => {
      before = send(
        {
          cid: Crypto.randomUUID(),
          at: new Date().toISOString(),
          text: '',
          ...over,
          ...(replying && !i ? { reply: replying } : {}),
          ...(shot && i === messages.length - 1 ? { shots: [shot] } : {}),
        },
        before,
      );
    });
    setCompose(b => ({ ...b, replying: null, shot: null }));
    // written while reading older messages: show it, or it looks as if it had not been sent
    toNewest();
  }
  async function submit() {
    const v = text.trim();
    if (!v && ((!shot && !staged.length) || editing)) return;
    if (editing) {
      if (!(await change(() => post(`/chat/api/c/${id}/messages/${editing.seq}/edit`, { text: v })))) return;
      setCompose(b => (b.editing?.seq === editing.seq ? endEdit(b) : b));
      return;
    }
    setText('');
    setStaged([]);
    // the words stand under the last photo
    if (staged.length) answer(...staged.map((x, i) => ({ upload: x, text: i === staged.length - 1 ? v : '' })));
    else answer({ text: v });
    box.saveDraft('');
  }
  /** Sent at once with the message it answers; what is typed and what is chosen beside it stays */
  async function sendGif(gif: Gif, v: string) {
    try {
      const upload = await gifFile(gif, v);
      if (!fits(upload)) return;
      const message = { cid: Crypto.randomUUID(), at: new Date().toISOString(), text: '', upload };
      void send(replying ? { ...message, reply: replying } : message);
      setCompose(b => (b.replying === replying ? { ...b, replying: null } : b));
      toNewest();
    } catch {
      if (visible.current) tell(w('chat.ChatPicker.failed'));
    }
  }
  function sendVoice(uri: string, ms: number) {
    if (!visible.current || AppState.currentState !== 'active') return discardUpload(uri);
    const upload = { uri, name: `voice-${Date.now()}.m4a`, type: 'audio/mp4', size: sizeOf(uri) };
    if (!fits(upload, ms)) return discardUpload(uri);
    answer({ upload, voice: ms });
  }
  function attach(source: Source) {
    pickAndShow(source).catch(e => {
      if (!visible.current) return;
      if (e instanceof CameraOff)
        confirm(t.cameraOff, '', { text: t.openSettings, onPress: () => void Linking.openSettings() });
      else tell(t.error);
    });
  }
  async function pickAndShow(source: Source) {
    const room = MAX_STAGED - staged.length;
    if (room < 1) return tell(fill(t.photosMax, { n: MAX_STAGED }));
    const picked = await pickAttachments(source, room);
    // some phones' pickers know no limit
    const taken = visible.current ? picked.slice(0, room).filter(x => fits(x)) : [];
    for (const x of picked) if (!taken.includes(x)) discardUpload(x.uri);
    if (visible.current && picked.length > room) tell(fill(t.photosMax, { n: MAX_STAGED }));
    if (taken.length) setStaged(old => [...old, ...taken]);
  }
  function unstage(x: Upload) {
    discardUpload(x.uri);
    setStaged(old => old.filter(y => y !== x));
  }
  /** more: what else the box offers there */
  function attachMenu(more: MenuItem[]) {
    menu(
      w('chat.Composer.attachAFileOrImage'),
      undefined,
      [
        { text: t.camera, onPress: () => attach('camera') },
        { text: t.photo, onPress: () => attach('photo') },
        { text: t.file, onPress: () => attach('file') },
        ...more,
      ],
      t.cancel,
    );
  }
  /** What can be done with a message that was not sent */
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
                  if (discard(p)) setCompose(b => takeBack(b, p));
                },
              },
            ]),
        {
          text: w('chat.Messages.discard'),
          destructive: true,
          onPress: () => discard(p),
        },
      ],
      t.cancel,
    );
  }

  return {
    pending,
    unsent,
    addReply,
    reply: (m: Msg) => setCompose(b => startReply(b, quoteOf(m))),
    edit: (m: Msg) => setCompose(b => startEdit(b, m)),
    /** What Composer.tsx takes */
    composer: {
      text,
      setText,
      sendGif: editing ? undefined : sendGif,
      staged: editing ? [] : staged,
      unstage,
      replying: editing ? null : replying,
      cancelReply,
      shot: editing ? null : shot,
      dropShot: () => setCompose(b => ({ ...b, shot: null })),
      editing: !!editing,
      cancelEdit: () => setCompose(endEdit),
      attach: attachMenu,
      submit,
      sendVoice,
    },
  };
}
