import { useState } from 'react';
import { Text, View } from 'react-native';
import { fmtClock } from '../../../services/format';
import { go } from '../../../services/notify';
import type { ItemFile, Version } from '../../../services/tasks/general';
import { FileRow, ImageViewer, isVideo, type Viewed, words } from '../../components';
import type { useFiles } from '../../hooks/useFiles';

const PICTURE = /\.(png|jpe?g|webp|gif)$/i;
export type Marks = Version['reviews'][number]['marks'];

const about = (m: ItemFile['media']) =>
  m
    ? [
        m.note,
        m.width && `${m.width}×${m.height}`,
        m.fps && `${Math.round(m.fps * 100) / 100} fps`,
        m.seconds && fmtClock(m.seconds),
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

/**
 * The files of a task or of a version of it (website areas/work/Viewer.tsx): a picture or a video is shown, anything else is
 * fetched. base: where they are on the site; marks: what the reviews say about a place in one of them
 */
export function ItemFiles({
  list,
  base,
  files,
  marks = [],
  marksAt = '',
}: {
  list: ItemFile[];
  base: string;
  files: ReturnType<typeof useFiles>;
  marks?: Marks;
  /** Where the drawn pictures of the marks are */
  marksAt?: string;
}) {
  const [picture, setPicture] = useState<Viewed | null>(null);
  return (
    <View>
      {list.map((f, i) => {
        const path = `${base}/${i}`;
        const play = isVideo(f.name);
        const look = PICTURE.test(f.name);
        const get = () => files.get(path, path, f.name, f.size);
        return (
          <View key={path}>
            <FileRow
              name={f.name}
              size={f.size}
              note={about(f.media)}
              play={play}
              look={look}
              job={files.job(path)}
              onPress={() => {
                if (play) go({ name: 'Video', params: { path: `${path}?open=1`, title: f.name } });
                else if (look) setPicture({ path: `${path}?open=1`, title: f.name });
                else get();
              }}
            />
            {marks
              .map((m, n) => ({ ...m, n }))
              .filter(m => m.file === i && (m.text || m.image))
              .map(m => (
                <Text
                  key={m.n}
                  selectable
                  style={[words.note, { paddingLeft: 30, paddingVertical: 4 }]}
                  onPress={
                    m.image && marksAt ? () => setPicture({ path: `${marksAt}/${m.image}`, title: m.text }) : undefined
                  }
                >
                  {m.t !== null && <Text style={words.who}>{fmtClock(m.t)} </Text>}
                  {m.text}
                  {!!m.image && !!marksAt && <Text style={{ textDecorationLine: 'underline' }}> ⤢</Text>}
                </Text>
              ))}
          </View>
        );
      })}
      <ImageViewer
        image={picture}
        onClose={() => setPicture(null)}
        onShare={() => {
          const at = list.findIndex((_, i) => picture?.path === `${base}/${i}?open=1`);
          setPicture(null);
          if (at >= 0) files.get(`${base}/${at}`, `${base}/${at}`, list[at].name, list[at].size);
        }}
      />
    </View>
  );
}
