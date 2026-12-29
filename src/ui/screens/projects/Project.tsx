// One post: requirements and attachments, answering it, and, for who posted it (or an admin), the answers, edit and close
import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { ANSWERS, type Answer, hallStep, loadPost, type PostDetail } from '../../../services/features';
import { fill, t } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Button, confirm, Facts, FileRow, Input, PageScreen, Pill, Section, words } from '../../components';
import { useFiles } from '../../hooks/useFiles';
import type { SitePage } from '../../hooks/usePageData';
import { useRemote } from '../../hooks/useRemote';
import { direct } from '../chat/conversationData';
import { stateOf } from './Projects';

export default function Project({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const load = useCallback(() => loadPost(id), [id]);
  const of = useRemote(load);
  return <PageScreen of={of}>{d => <Body d={d} of={of} onDeleted={onDeleted} />}</PageScreen>;
}

function Body({ d, of, onDeleted }: { d: PostDetail; of: SitePage<PostDetail>; onDeleted: () => void }) {
  const { act, busy } = of;
  const [note, setNote] = useState(d.myAnswer?.note ?? '');
  const files = useFiles(`hall:${d.id}:`, d.title, { name: 'Project', params: { id: d.id, title: d.title } });
  const answer = (value: Answer) =>
    void act(value, () => hallStep(d.id, 'answer', { answer: value, note: value === 'question' ? note.trim() : '' }));
  const ask = (step: 'close' | 'delete') =>
    confirm('', step === 'close' ? t.hall.closeAsk : t.hall.deleteAsk, {
      text: step === 'close' ? t.hall.close : t.hall.delete,
      destructive: true,
      onPress: () =>
        void act(step, async () => {
          const text = await hallStep(d.id, step);
          // before the post is read again: it is gone, which would show as an error
          if (step === 'delete') onDeleted();
          return text;
        }),
    });
  const message = (person: string, name: string) =>
    void act(`chat${person}`, async () => {
      go({ name: 'Chat', params: { id: await direct(person), title: name } });
      return '';
    });
  return (
    <>
      <View style={words.card}>
        <Text selectable style={words.h1}>
          {d.title}
        </Text>
        <View style={words.pills}>
          <Pill {...stateOf(d)} />
        </View>
        <Facts
          of={[
            [t.hall.type, t.hall.kinds[d.kind]],
            [t.hall.replyBy, d.replyBy],
            [t.hall.budget, d.budget],
            [t.hall.poster, [d.poster, d.client].filter(Boolean).join(' · ')],
          ]}
        />
      </View>
      <Section title={t.hall.requirements}>
        <Text selectable style={words.note}>
          {d.requirements ?? d.excerpt}
        </Text>
        {!d.full && <Text style={words.empty}>{t.hall.teamOnly}</Text>}
      </Section>
      {!!d.files?.length && (
        <Section title={t.hall.files}>
          {d.files.map(f => (
            <FileRow
              key={f.id}
              name={f.name}
              size={f.size}
              job={files.job(f.id)}
              onPress={() => files.get(f.id, f.url, f.name, f.size)}
            />
          ))}
        </Section>
      )}
      {!!d.myAnswer && <Text style={words.lead}>{fill(t.hall.myAnswer, { answer: t.hall[d.myAnswer.answer] })}</Text>}
      {d.canAnswer && (
        <View style={words.card}>
          <Input placeholder={t.hall.questionNote} value={note} onChangeText={setNote} multiline maxLength={500} />
          {ANSWERS.map(value => (
            <Button
              key={value}
              kind={d.myAnswer?.answer === value ? 'ink' : 'ghost'}
              title={t.hall[value]}
              busy={busy === value}
              onPress={() => answer(value)}
            />
          ))}
        </View>
      )}
      {!!d.answers?.length && (
        <Section title={`${t.hall.answers} (${d.answers.length})`}>
          {d.answers.map(a => (
            <View key={`${a.name}${a.at}`} style={words.item}>
              <Text style={words.who}>{`${a.name} · ${t.hall[a.answer]}`}</Text>
              {!!a.note && <Text style={words.note}>{a.note}</Text>}
              {!!a.chatWith && (
                <Button
                  small
                  kind="ghost"
                  title={t.hall.chat}
                  busy={busy === `chat${a.chatWith}`}
                  onPress={() => message(a.chatWith, a.name)}
                />
              )}
            </View>
          ))}
        </Section>
      )}
      {d.canEdit && (
        <Button kind="ghost" title={t.hall.edit} onPress={() => go({ name: 'ProjectEdit', params: { id: d.id } })} />
      )}
      {d.canClose && <Button kind="ghost" title={t.hall.close} busy={busy === 'close'} onPress={() => ask('close')} />}
      {d.canDelete && (
        <Button kind="danger" title={t.hall.delete} busy={busy === 'delete'} onPress={() => ask('delete')} />
      )}
    </>
  );
}
