import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert } from 'react-native';
import { api, errorText, post } from '../../../services/api';
import { deleteMessage } from '../../../services/chat/deleted';
import { systemLabel } from '../../../services/chat/directory';
import { chatError } from '../../../services/chat/errors';
import { canChange, type Msg } from '../../../services/chat/messages';
import { lang, t, w } from '../../../services/i18n';
import { confirm, type MenuItem, menu, tell } from '../../components';
import { replyLine } from './Quote';
import type { useConversation } from './useConversation';

/**
 * What a long press on a message offers, and the two pickers it opens (reactBar, forwardPicker: what those components take).
 * box: answers a message, or edits one, in the message box
 */
export function useMessageActions(
  id: string,
  me: string,
  change: ReturnType<typeof useConversation>['change'],
  box: { reply: (m: Msg) => void; edit: (m: Msg) => void },
  readOnly = false,
) {
  const pathOf = (m: Msg) => `/chat/api/c/${id}/messages/${m.seq}`;
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [reacting, setReacting] = useState<Msg | null>(null);
  const [forwarding, setForwarding] = useState<Msg | null>(null);

  const react = (m: Msg, emoji: string) => change(() => post(`${pathOf(m)}/react`, { emoji }));
  async function forward(m: Msg, to: string[]) {
    try {
      await api(`${pathOf(m)}/forward`, { method: 'POST', body: JSON.stringify({ to }) });
      Alert.alert(t.forwarded);
    } catch (e) {
      tell(chatError(e));
      throw e;
    }
  }
  async function translate(m: Msg) {
    const show = (text: string) => setTranslations(v => ({ ...v, [m.seq]: text }));
    show(t.translating);
    try {
      const d = await post<{ text: string }>(`${pathOf(m)}/translate`, {
        to: lang === 'zh' && !/[㐀-鿿]/.test(m.text) ? 'zh' : undefined,
      });
      show(d.text);
    } catch (e) {
      setTranslations(({ [m.seq]: _, ...rest }) => rest);
      Alert.alert(t.translateFail, errorText(e, t.network, ''));
    }
  }
  const recall = (m: Msg) =>
    confirm(w('chat.Messages.recallQ'), '', {
      text: w('chat.Messages.recall'),
      destructive: true,
      onPress: () => change(() => post(`${pathOf(m)}/recall`)),
    });
  /** Leaves nothing behind, also not for the others; unlike a recall it has no time limit */
  const remove = (m: Msg) =>
    confirm('', t.deleteAsk, {
      text: w('common.delete'),
      destructive: true,
      onPress: () => {
        deleteMessage(id, m.seq).catch(e => tell(chatError(e)));
      },
    });
  /** What is done with the words, the photo or the file of a message */
  function contentActions(m: Msg) {
    const changeable = canChange(m, me);
    const items: MenuItem[] = [];
    items.push({ text: w('chat.Messages.reply'), onPress: () => box.reply(m) });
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
    if (changeable && m.text && !m.file) items.push({ text: w('chat.Messages.edit'), onPress: () => box.edit(m) });
    if (changeable) items.push({ text: w('chat.Messages.recall'), destructive: true, onPress: () => recall(m) });
    return items;
  }
  function lineOf(m: Msg) {
    if (m.system) return systemLabel(m.system.kind);
    if (!m.text && !m.file && m.shots?.length) return w('chat.ChatList.shot');
    return replyLine({
      text: m.text.slice(0, 80),
      file: m.file?.name || '',
      voice: Boolean(m.voice),
      image: m.file?.image,
    });
  }
  function actions(m: Msg) {
    // in a read-only channel the words may still be copied and translated
    const items = m.system
      ? []
      : contentActions(m).filter(x => !readOnly || x.text === t.copy || x.text === t.translate);
    if (m.mayDelete) items.push({ text: w('common.delete'), destructive: true, onPress: () => remove(m) });
    menu(w('chat.Messages.messageActions'), lineOf(m), items, t.cancel);
  }

  return {
    actions,
    react,
    translations,
    reactBar: {
      visible: !!reacting,
      onClose: () => setReacting(null),
      onPick: (emoji: string) => {
        if (reacting) void react(reacting, emoji);
      },
    },
    forwardPicker: {
      visible: !!forwarding,
      onClose: () => setForwarding(null),
      onSend: (to: string[]) => (forwarding ? forward(forwarding, to) : Promise.resolve()),
    },
  };
}
