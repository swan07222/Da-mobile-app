import type React from 'react';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fmtClock, fmtTime } from '../../../services/format';
import { w } from '../../../services/i18n';
import { noteText } from '../../../services/tasks/words';
import type { RowData } from '../../../services/tasks/workbench';
import { ImageViewer, SiteImage, type Viewed } from '../../components';
import { c, fs, r as radius, type } from '../../theme';

/** The reviewer's note: red box for a shot sent back, grey for a passed one with words (Row.tsx ReviewNote, without the appeal) */
export function ReviewNote({ r, base, children }: { r: RowData; base: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState<Viewed | null>(null);
  const v = r.review;
  if (!v) return null;
  const marks = v.marks.length > 0 && (
    <View style={{ marginTop: 8, gap: 8 }}>
      <Text style={st.small}>{w('workbench.Row.markedFramesClickAnImage', { n: v.marks.length })}</Text>
      {v.marks.map(m => {
        const path = `${base}/marks/${encodeURIComponent(m.id)}`;
        const title = fmtClock(m.t) + (m.note ? ` · ${m.note}` : '');
        return (
          <Pressable
            key={m.id}
            accessibilityRole="imagebutton"
            accessibilityLabel={title}
            onPress={() => setOpen({ path, title })}
          >
            <SiteImage path={path} style={st.mark} resizeMode="contain" />
            <Text style={st.small}>{title}</Text>
          </Pressable>
        );
      })}
      <ImageViewer image={open} onClose={() => setOpen(null)} />
    </View>
  );
  if (r.state === 'approved' || r.state === 'final') {
    if (!v.note.length && !v.marks.length) return null;
    return (
      <View style={[st.note, { backgroundColor: c.okSoft, borderColor: c.okLine }]}>
        <Text style={st.noteHead}>
          <Text style={type(700)}>{w('workbench.Row.reviewerNote')}</Text> · {v.by} · {fmtTime(v.at)}
        </Text>
        {v.note.length > 0 && (
          <Text selectable style={st.noteText}>
            {noteText(v.note)}
          </Text>
        )}
        {marks}
      </View>
    );
  }
  return (
    <View style={[st.note, { backgroundColor: c.badSoft, borderColor: c.badLine }]}>
      <Text style={[st.noteHead, { color: c.bad }]}>
        <Text style={type(700)}>{v.team ? w('workbench.Row.teamReviewerNote') : w('workbench.Row.reviewerNote')}</Text>{' '}
        · {fmtTime(v.at)}
        {v.reasons ? ` · ${v.reasons}` : ''}
      </Text>
      {!!v.marks[0] && (
        <Text style={st.noteText}>
          <Text style={type(700)}>{w('workbench.Row.firstIssueAt', { time: fmtClock(v.marks[0].t) })}</Text>
          {v.marks[0].note ? ` · ${v.marks[0].note}` : ''}
        </Text>
      )}
      <Text selectable style={st.noteText}>
        {v.note.length ? noteText(v.note) : w('workbench.Row.noReasonGivenContactThe')}
      </Text>
      {marks}
      {v.upheld && (
        <>
          <Text style={[st.noteText, { marginTop: 8 }]}>
            <Text style={type(700)}>{w('workbench.Row.secondCheckRejectionKept')}</Text> · {fmtTime(v.upheld.at)}
          </Text>
          <Text selectable style={st.noteText}>
            {noteText(v.upheld.note)}
          </Text>
        </>
      )}
      {children}
    </View>
  );
}

const st = StyleSheet.create({
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  note: { borderWidth: 1, borderRadius: radius, padding: 12, gap: 4 },
  noteHead: { fontSize: fs.sm, color: c.text, ...type(400) },
  noteText: { fontSize: fs.sm, color: c.text, lineHeight: 20, ...type(400) },
  mark: { width: '100%', height: 190, backgroundColor: '#000', borderRadius: radius },
});
