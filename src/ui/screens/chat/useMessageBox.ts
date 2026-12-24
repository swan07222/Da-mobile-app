// The state behind the message box (Composer.tsx): the draft and what it answers or edits, a chosen GIF, and everything that
// goes from here to the chat: words, photos, files and voice messages, and the ones that were not sent.
import * as Crypto from 'expo-crypto';
import { useCallback, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { post } from '../../../services/api';
import {
  type Compose,
  draftOf,
  endEdit,
  insertAt,
  startEdit,
  startReply,
  takeBack,
} from '../../../services/chat/compose';
import { type Msg, type Pending, quoteOf } from '../../../services/chat/messages';
import { discardUpload, localFile, sizeOf } from '../../../services/files';
import { t, w } from '../../../services/i18n';
import { menu } from '../../components';
import type { Gif } from './ChatPicker';
import { pickAttachment } from './pickAttachment';
import type { useConversation } from './useConversation';
import { useDraft, useOutbox } from './useOutbox';
import { fits, useSend } from './useSend';

/** toNewest: shows the end of the chat, where a new message appears */
export function useMessageBox(id: string, conversation: ReturnType<typeof useConversation>, toNewest: () => void) {
  const { merge, change, reload, visible } = conversation;
  const { box, saved, pending, discard } = useOutbox(id, merge);
  const [gif, setGif] = useState<Gif | null>(null);
  const [compose, setCompose] = useState<Compose>({
    text: saved.draft,
    editing: null,
    replying: saved.reply ?? null,
  });
  const { text, editing, replying } = compose;
  const setText = useCallback((v: string) => setCompose(b => ({ ...b, text: v })), []);
  const cancelReply = () => setCompose(b => ({ ...b, replying: null }));
  /** A quick reply chosen in an empty chat goes after the draft, unless it would become too long */
  const addReply = useCallback(
    (v: string) => setCompose(b => ({ ...b, text: insertAt(b.text, v, null, true)?.text ?? b.text })),
    [],
  );
  useDraft(box, draftOf(compose), replying);
  const send = useSend(box, reload);

  /** Sends something new, as the answer to the quoted message if there is one */
  function answer(over: Partial<Pending>) {
    void send({
      cid: Crypto.randomUUID(),
      at: new Date().toISOString(),
      text: '',
      ...over,
      ...(replying ? { reply: replying } : {}),
    });
    cancelReply();
    // written while reading older messages: show it, or it looks as if it had not been sent
    toNewest();
  }
  async function submit() {
    const v = text.trim();
    if (!v && (!gif || editing)) return;
    if (editing) {
      if (!(await change(() => post(`/chat/api/c/${id}/messages/${editing.seq}/edit`, { text: v })))) return;
      setCompose(b => (b.editing?.seq === editing.seq ? endEdit(b) : b));
      return;
    }
    let upload: Pending['upload'];
    if (gif) {
      try {
        const name = gif.id + '.gif';
        const file = localFile(['chat-gifs'], name);
        file.writeSync(gif.gif, { encoding: 'base64' });
        upload = { uri: file.uri, name, type: 'image/gif', size: file.size };
      } catch {
        Alert.alert(t.error);
        return;
      }
      if (!fits(upload)) return;
    }
    setText('');
    setGif(null);
    answer({ text: v, upload });
    box.saveDraft('');
  }
  function sendVoice(uri: string, ms: number) {
    if (!visible.current || AppState.currentState !== 'active') return discardUpload(uri);
    const upload = { uri, name: `voice-${Date.now()}.m4a`, type: 'audio/mp4', size: sizeOf(uri) };
    if (!fits(upload, ms)) return discardUpload(uri);
    answer({ upload, voice: ms });
  }
  function attach(kind: 'photo' | 'file') {
    pickAndSend(kind).catch(() => {
      if (visible.current) Alert.alert(t.error);
    });
  }
  async function pickAndSend(kind: 'photo' | 'file') {
    const pick = await pickAttachment(kind);
    if (!pick || !visible.current) return discardUpload(pick?.uri);
    if (!fits(pick)) return discardUpload(pick.uri);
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
                  discard(p);
                  setCompose(b => takeBack(b, p));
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
      gif: editing ? null : gif,
      setGif,
      replying: editing ? null : replying,
      cancelReply,
      editing: !!editing,
      cancelEdit: () => setCompose(endEdit),
      attach: attachMenu,
      submit,
      sendVoice,
    },
  };
}
