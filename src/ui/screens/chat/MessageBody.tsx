import { StyleSheet, Text, View } from 'react-native';
import type { Msg, Pending } from '../../../services/chat/messages';
import { fmtBytes } from '../../../services/format';
import { w } from '../../../services/i18n';
import { Icon, SiteImage } from '../../components';
import { c, fs, r, type } from '../../theme';
import { Voice } from './Voice';

const extOf = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] || '').toUpperCase();

/** What a bubble holds: a photo, a file card, the words */
export function MessageBody({ m, p, mine, conv }: { m?: Msg; p?: Pending; mine: boolean; conv: string }) {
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
      {p?.upload && !p.voice && <FileCard file={p.upload} mine={mine} />}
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
          path={`/chat/files/${conv}/${m.seq}`}
          style={st.image}
          resizeMode="cover"
          accessibilityLabel={file.name}
        />
      )}
      {file && !expired && !file.image && !m?.voice && <FileCard file={file} mine={mine} downloadable />}
      {!!text && <Text style={[st.text, fg]}>{text}</Text>}
    </>
  );
}

/** A file's extension, name and size; downloadable: with the words for a tap */
function FileCard({
  file,
  mine,
  downloadable,
}: {
  file: { name: string; size: number };
  mine: boolean;
  downloadable?: boolean;
}) {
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
      {downloadable ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={[st.fileSize, mine && { color: c.onInkMuted }]}>
            {fmtBytes(file.size)} · {w('chat.Messages.download')}
          </Text>
          <Icon name="download" size={13} color={mine ? c.onInkMuted : c.faint} />
        </View>
      ) : (
        <Text style={[st.fileSize, mine && { color: c.onInkMuted }]}>{fmtBytes(file.size)}</Text>
      )}
    </View>
  );
}

const st = StyleSheet.create({
  text: { fontSize: fs.md, color: c.text, lineHeight: 23, ...type(400) },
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
