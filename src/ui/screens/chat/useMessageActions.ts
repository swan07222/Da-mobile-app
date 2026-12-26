import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Alert } from 'react-native';
import { api, errorText, post } from '../../../services/api';
import { canChange, type Msg } from '../../../services/chat/messages';
import { lang, t, w } from '../../../services/i18n';
import { confirm, type MenuItem, menu } from '../../components';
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
) {
  const pathOf = (m: Msg) => `/chat/api/c/${id}/messages/${m.seq}`;
  const [translations, setTranslations] = useState<Record<number, string>>({});
  const [reacting, setReacting] = useState<Msg | null>(null);
  const [forwarding, setForwarding] = useState<Msg | null>(null);

  const react = (m: Msg, emoji: string) => change(() => post(`${pathOf(m)}/react`, { emoji }));
  async function forward(m: Msg, to: string[]) {
    try {
      await api(`${pathOf(m)}/forward`, { method: 'POST', body: JSON.stringify({ to }) });
      Alert.alert(w('chat.Messages.forwarded'));
    } catch (e) {
      Alert.alert(errorText(e, t.network));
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
  function actions(m: Msg) {
    if (m.recalled) return;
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
    menu(
      w('chat.Messages.messageActions'),
      !m.text && !m.file && m.shots?.length
        ? w('chat.ChatList.shot')
        : replyLine({
            text: m.text.slice(0, 80),
            file: m.file?.name || '',
            voice: Boolean(m.voice),
            image: m.file?.image,
          }),
      items,
      t.cancel,
    );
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
