import { Image, StyleSheet, Text, View } from 'react-native';
import { isGif, type largeOf } from '../../../services/chat/icons';
import { linkParts } from '../../../services/chat/links';
import { chatFile, type Msg, type Pending } from '../../../services/chat/messages';
import { fmtBytes } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Icon, openLink, Progress, SiteImage } from '../../components';
import { useJob } from '../../hooks/useJobs';
import { c, fs, r, type } from '../../theme';
import { ChatCard } from './ChatCard';
import { LargeGif, LargeIcon } from './Large';
import { ShotCards } from './ShotCards';
import { Voice } from './Voice';

const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] || '').toUpperCase();

/** What a bubble holds: a photo, a file card, shared shots, the words. onLongPress: the bubble's own, for what takes the touch from it */
export function MessageBody({
  m,
  p,
  mine,
  conv,
  large,
  onLongPress,
}: {
  m?: Msg;
  p?: Pending;
  mine: boolean;
  conv: string;
  /** Shown alone and large, without the bubble */
  large?: ReturnType<typeof largeOf>;
  onLongPress?: () => void;
}) {
  const fg = mine ? { color: c.onInk } : null;
  const text = m?.text ?? p?.text ?? '';
  const file = m?.file;
  const expired = Boolean(file && (file.expired || m?.fileExpired));
  const shots = m ? m.shots : p?.shots;
  if (large === 'icon') return <LargeIcon icon={text.trim()} />;
  if (large === 'gif')
    return m ? (
      <LargeGif path={`/chat/files/${conv}/${m.seq}`} name={file?.name ?? ''} />
    ) : (
      <LargeGif uri={p?.upload?.uri} name={p?.upload?.name ?? ''} />
    );
  return (
    <>
      {p?.upload && p.voice ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name="mic" size={16} color={mine ? c.onInk : c.text} />
          <Text style={[st.text, fg]}>{w('chat.Messages.voiceMessage')}</Text>
        </View>
      ) : null}
      {p?.upload && !p.voice && !p.upload.type.startsWith('image/') && <FileCard file={p.upload} mine={mine} />}
      {p?.upload?.type.startsWith('image/') && (
        <Image
          source={{ uri: p.upload.uri }}
          style={st.image}
          resizeMode="cover"
          accessible
          accessibilityLabel={p.upload.name}
        />
      )}
      {file && expired && (
        <View style={[st.file, mine && { borderColor: c.muted }]}>
          <Text style={[st.fileName, fg]} numberOfLines={1}>
            {file.name}
          </Text>
          <Text style={[st.fileSize, mine && { color: c.onInkMuted }]}>{w('chat.Messages.fileExpired')}</Text>
        </View>
      )}
      {file && !expired && m?.voice && <Voice conv={conv} seq={m.seq} ms={m.voice.ms} mine={mine} />}
      {m && file && !expired && file.image && (
        <SiteImage
          // the small copy; an older site answers with the photo itself, and a tap opens that. (That of a GIF would not move)
          path={`/chat/files/${conv}/${m.seq}${isGif(file.name) ? '' : '?thumb=1'}`}
          style={st.image}
          resizeMode="cover"
          accessibilityLabel={file.name}
        />
      )}
      {file && !expired && !file.image && !m?.voice && (
        <FileCard file={file} mine={mine} job={chatFile(conv, m?.seq ?? 0)} />
      )}
      {!!shots?.length && <ShotCards ids={shots} onLongPress={onLongPress} />}
      {!!m?.card && <ChatCard card={m.card} />}
      {!!text && (
        <Text style={[st.text, fg]}>
          {linkParts(text).map((part, i) =>
            part.link ? (
              <Text
                // biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never move
                key={i}
                accessibilityRole="link"
                style={[st.link, mine && { color: c.onInkAct }]}
                onPress={() => openLink(part.text)}
                onLongPress={onLongPress}
              >
                {part.text}
              </Text>
            ) : (
              part.text
            ),
          )}
        </Text>
      )}
    </>
  );
}

/** A file's extension, name and size. job: that of fetching it, for one that can be: how far it is, why it failed, or the words for a tap */
function FileCard({ file, mine, job: id = '' }: { file: { name: string; size: number }; mine: boolean; job?: string }) {
  const job = useJob(id);
  const failed = job?.state === 'over' ? job.message?.text : '';
  const quiet = [st.fileSize, mine && { color: c.onInkMuted }];
  const fg = mine ? { color: c.onInk } : null;
  const ext = extOf(file.name);
  return (
    <View style={[st.file, mine && { borderColor: c.muted }]}>
      {ext ? (
        <Text style={[st.fileExt, fg]}>{ext}</Text>
      ) : (
        <Icon name="file" size={16} color={mine ? c.onInk : c.text2} />
      )}
      <Text style={[st.fileName, fg]} numberOfLines={1}>
        {file.name}
      </Text>
      {job && job.state !== 'over' ? (
        <View style={{ gap: 4, marginTop: 4 }}>
          <Progress pct={job.pct} warn={!!job.retryIn} />
          <Text style={quiet}>
            {job.pct}% · {fmtBytes(file.size)}
          </Text>
        </View>
      ) : failed ? (
        <Text style={[st.fileSize, { color: mine ? c.onInkBad : c.bad }]}>{failed}</Text>
      ) : id ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={quiet}>
            {fmtBytes(file.size)} · {w('chat.Messages.download')}
          </Text>
          <Icon name="download" size={13} color={mine ? c.onInkMuted : c.faint} />
        </View>
      ) : (
        <Text style={quiet}>{fmtBytes(file.size)}</Text>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  text: { fontSize: fs.md, color: c.text, lineHeight: 23, ...type(400) },
  link: { color: c.ink, textDecorationLine: 'underline', ...type(600) },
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
});
