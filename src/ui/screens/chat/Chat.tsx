// One conversation as the website shows it (website areas/chat/Messages.tsx): days marked, messages grouped by sender, mine in
// ink with ✓ / ✓✓ when read, others white; delivery and sign-off cards in the middle; files as cards and photos inline; edit
// and recall within the server's time; reply, forward, reactions and voice messages; and (the app's own) translation and
// deletion for everyone on a long press. This screen only puts the parts together: the messages come from useConversation.ts and are drawn by MessageList.tsx,
// the box below them is Composer.tsx with useMessageBox.ts behind it, and a long press goes to useMessageActions.ts.
import { useHeaderHeight } from '@react-navigation/elements';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type FlatList, Text } from 'react-native';
import { type Msg, type Row, rowsOf } from '../../../services/chat/messages';
import { t } from '../../../services/i18n';
import { Empty, ImageViewer, KeyboardScreen, words } from '../../components';
import { c } from '../../theme';
import { Composer } from './Composer';
import { ForwardPicker } from './ForwardPicker';
import { GroupInfo } from './GroupInfo';
import { MessageList } from './MessageList';
import { useQuickReplies } from './QuickReplies';
import { ReactBar } from './Reactions';
import { type Nav, useChatHeader } from './useChatHeader';
import { useConversation } from './useConversation';
import { useInvite } from './useInvite';
import { useLeftGroup } from './useLeftGroup';
import { useMessageActions } from './useMessageActions';
import { useMessageBox } from './useMessageBox';
import { useOpenFile } from './useOpenFile';
import { useRowHandlers } from './useRowHandlers';

/** seq: the message whose file was fetched, shown when the chat opens; shot: the shot the person wants to ask about */
export default function Chat({
  id,
  seq,
  shot,
  me,
  navigation,
}: {
  id: string;
  seq?: number;
  shot?: string;
  me: string;
  navigation?: Nav;
}) {
  const conversation = useConversation(id, me, seq);
  const { msgs, goneMessages, state, finding, gone, title, group, peer, board, focused } = conversation;
  const list = useRef<FlatList<Row>>(null);
  const box = useMessageBox(id, conversation, () => list.current?.scrollToOffset({ offset: 0, animated: false }), shot);
  const replies = useQuickReplies(focused);
  const [info, setInfo] = useState(false);
  const openInfo = useCallback(() => setInfo(true), []);
  useChatHeader(navigation, title, group, openInfo, useInvite(peer, title));
  const left = useLeftGroup(id, group?.title || title, focused, navigation);
  const fetchFile = useOpenFile(id, group?.title || title);
  const [photo, setPhoto] = useState<Msg | null>(null);
  const openFile = (m: Msg) => (m.file?.image ? setPhoto(m) : fetchFile(m));
  const { actions, react, translations, reactBar, forwardPicker } = useMessageActions(
    id,
    me,
    conversation.change,
    box,
    board,
  );
  const headerHeight = useHeaderHeight();

  const rows = useMemo(() => rowsOf(msgs, box.pending, me, goneMessages), [msgs, box.pending, me, goneMessages]);
  /** a tap on a quote: the message it answers, if it is loaded */
  function jump(to: number, animated = true) {
    const i = rows.findIndex(x => x.kind !== 'day' && x.m?.seq === to);
    if (i >= 0) list.current?.scrollToIndex({ index: i, viewPosition: 0.5, animated });
  }
  // Once, when the list first stands there: later pages must not move the person back to it.
  const shown = useRef(false);
  useEffect(() => {
    if (!seq || finding || shown.current || !list.current) return;
    shown.current = true;
    jump(seq, false);
  });
  const handlers = useRowHandlers({ actions, unsent: box.unsent, openFile, react, jump });

  if (left !== null) return left ? <Empty title={left} /> : <Empty busy />;
  if (state === 'loading') return <Empty busy />;
  if (gone) return <Empty title={gone} />;
  if (state === 'failed' && !msgs.length)
    return <Empty title={conversation.why} action={t.retry} onAction={conversation.retry} />;
  if (finding) return <Empty busy />;

  return (
    <KeyboardScreen style={{ backgroundColor: c.bg }} offset={headerHeight}>
      <MessageList
        list={list}
        rows={rows}
        me={me}
        conv={id}
        title={title}
        h={handlers}
        peerRead={conversation.peerRead}
        readersOf={conversation.readersOf}
        translations={translations}
        more={conversation.more}
        loadOlder={conversation.loadOlder}
        viewed={conversation.viewed}
        replies={replies}
        addReply={box.addReply}
        readOnly={board}
      />
      {board ? (
        <Text style={[words.meta, { textAlign: 'center', padding: 14 }]}>{t.readOnlyChannel}</Text>
      ) : (
        <Composer {...box.composer} replies={replies} focused={focused} />
      )}

      <ReactBar {...reactBar} />
      {group && (
        <GroupInfo conv={group} me={me} visible={info} onClose={() => setInfo(false)} onChanged={conversation.reload} />
      )}
      <ForwardPicker from={id} me={me} {...forwardPicker} />
      <ImageViewer
        image={
          photo?.file && !goneMessages.has(photo.seq)
            ? { path: `/chat/files/${id}/${photo.seq}`, title: photo.file.name }
            : null
        }
        onClose={() => setPhoto(null)}
        onShare={() => photo && fetchFile(photo)}
      />
    </KeyboardScreen>
  );
}
