import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type Conv, peerOf } from '../../../services/chat/directory';
import { shortTime } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Avatar, Badge, Icon } from '../../components';
import { c, fs, type } from '../../theme';
import { previewOf } from './conversationData';

/** One chat in the list; memoized, so typing in the search box redraws only the rows that change */
export const ConversationRow = memo(function ConversationRow({
  cv,
  me,
  tag,
  draft,
  failed,
  pinned,
  stacked,
  open,
  menu,
}: {
  cv: Conv;
  me: string;
  tag: string;
  /** Typed here and not sent yet */
  draft?: string;
  /** My last message that was not sent; '' for a voice message */
  failed?: string;
  pinned: boolean;
  stacked: boolean;
  open: (cv: Conv) => void;
  menu: (cv: Conv) => void;
}) {
  const unsent = failed !== undefined;
  const mine = unsent ? failed || w('chat.Messages.voiceMessage') : draft;
  const pre = mine ? { text: mine.split('\n')[0] } : previewOf(cv.last, me);
  const mark = unsent ? t.notSent : draft ? t.draft : '';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open(cv)}
      onLongPress={() => menu(cv)}
      style={({ pressed }) => [
        st.item,
        pinned && { backgroundColor: c.subtle },
        pressed && { backgroundColor: c.hover },
      ]}
    >
      <Avatar
        id={peerOf(cv, me) || cv.id}
        name={cv.title}
        initials={cv.initials}
        photo={cv.photo}
        size={46}
        online={Boolean(cv.online)}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={st.itemTop}>
          <Text style={[st.itemTitle, cv.unread > 0 && type(700)]} numberOfLines={1}>
            {cv.title}
          </Text>
          {!!tag && !stacked && (
            <Text style={st.role} numberOfLines={1}>
              {tag}
            </Text>
          )}
          {pinned && <Icon name="pin" size={13} color={c.muted} />}
          <Text style={st.time}>{cv.last ? shortTime(cv.last.at) : ''}</Text>
        </View>
        {!!tag && stacked && <Text style={st.small}>{tag}</Text>}
        <View style={st.itemTop}>
          {'icon' in pre && pre.icon && <Icon name={pre.icon} size={14} color={c.muted} />}
          <Text
            style={[
              st.preview,
              cv.unread > 0 && { color: c.text },
              pre.none && { color: c.faint, fontStyle: 'italic' },
            ]}
            numberOfLines={stacked ? 2 : 1}
          >
            {!!mark && <Text style={{ color: unsent ? c.bad : c.warn, fontStyle: 'normal' }}>{mark} · </Text>}
            {pre.text}
          </Text>
          <Badge n={cv.unread} />
        </View>
      </View>
    </Pressable>
  );
});

const st = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.line,
  },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  itemTitle: { flex: 1, fontSize: fs.md, color: c.text, ...type(600) },
  role: {
    maxWidth: '30%',
    paddingVertical: 2,
    paddingHorizontal: 6,
    backgroundColor: c.bg,
    borderRadius: 5,
    color: c.muted,
    fontSize: fs.xs,
    lineHeight: 16,
    ...type(400),
  },
  time: { color: c.faint, fontSize: fs.xs, ...type(400, true) },
  preview: { flex: 1, color: c.muted, fontSize: fs.sm, marginTop: 5, ...type(400) },
  small: { color: c.muted, fontSize: fs.xs, ...type(400) },
});
