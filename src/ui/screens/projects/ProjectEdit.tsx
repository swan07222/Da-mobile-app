// Posting a project, or editing one: title, type, requirements, reply deadline, budget and attachments
import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { errorText } from '../../../services/api';
import {
  dayFrom,
  KINDS,
  loadPost,
  MAX_FILES,
  type PickedFile,
  type PostDetail,
  type PostFields,
  postProblem,
  savePost,
} from '../../../services/features';
import { discardUpload, sizeOf } from '../../../services/files';
import { t } from '../../../services/i18n';
import { Button, Chips, Empty, Field, Flash, KeyboardScreen, words } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { c } from '../../theme';

const blank = (): PostFields => ({ title: '', kind: '3d', requirements: '', replyBy: dayFrom(14), budget: '' });

export default function ProjectEdit({ id, saved }: { id: string; saved: (id: string, title: string) => void }) {
  const [old, setOld] = useState<PostDetail | null>(null);
  const [fields, setFields] = useState<PostFields>(blank);
  const [add, setAdd] = useState<PickedFile[]>([]);
  const [remove, setRemove] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState('');
  const [attempt, setAttempt] = useState(0);
  const alive = useAlive();
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt is a reason to ask again
  useEffect(() => {
    if (!id) return;
    setFailed('');
    loadPost(id).then(
      p => {
        if (!alive.current) return;
        setOld(p);
        setFields({
          title: p.title,
          kind: p.kind,
          requirements: p.requirements ?? '',
          replyBy: p.replyBy,
          budget: p.budget,
        });
      },
      e => alive.current && setFailed(errorText(e, t.network, t.serverError)),
    );
  }, [id, attempt, alive]);
  if (id && !old)
    return failed ? <Empty title={failed} action={t.retry} onAction={() => setAttempt(n => n + 1)} /> : <Empty busy />;
  const set = (part: Partial<PostFields>) => setFields(f => ({ ...f, ...part }));
  const kept = (old?.files ?? []).filter(f => !remove.includes(f.id));
  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: true });
    if (res.canceled || !alive.current) return;
    setAdd(list => [
      ...list,
      ...res.assets.map(a => ({
        uri: a.uri,
        name: a.name,
        type: a.mimeType || 'application/octet-stream',
        size: a.size || sizeOf(a.uri),
      })),
    ]);
  };
  const send = async () => {
    const wrong = postProblem(fields, kept.length + add.length, old?.replyBy);
    if (wrong) return setError(t.hall.wrong[wrong]);
    setBusy(true);
    setError('');
    try {
      const done = await savePost(id, fields, add, remove);
      for (const f of add) discardUpload(f.uri);
      if (alive.current) saved(done.post.id, done.post.title);
    } catch (e) {
      if (alive.current) setError(errorText(e, t.network, t.serverError));
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  return (
    <KeyboardScreen>
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <Field label={t.hall.name} value={fields.title} onChangeText={title => set({ title })} maxLength={120} />
        <Text style={words.label}>{t.hall.type}</Text>
        <Chips
          items={KINDS.map(key => ({ key, label: t.hall.kinds[key] }))}
          value={fields.kind}
          onChange={kind => set({ kind })}
          style={{ paddingHorizontal: 0 }}
        />
        <Field
          label={t.hall.requirements}
          value={fields.requirements}
          onChangeText={requirements => set({ requirements })}
          multiline
          maxLength={10000}
        />
        <Field
          label={t.hall.replyBy}
          hint={t.hall.dateHint}
          value={fields.replyBy}
          onChangeText={replyBy => set({ replyBy })}
          keyboardType="numbers-and-punctuation"
          maxLength={10}
        />
        <Field label={t.hall.budget} value={fields.budget} onChangeText={budget => set({ budget })} maxLength={100} />
        <View style={{ gap: 8, marginBottom: 16 }}>
          <Text style={words.label}>{t.hall.files}</Text>
          {kept.map(f => (
            <View key={f.id} style={words.item}>
              <Text style={words.note}>{f.name}</Text>
              <Button small kind="link" title={t.hall.remove} onPress={() => setRemove(r => [...r, f.id])} />
            </View>
          ))}
          {add.map((f, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the same file may be picked twice
            <View key={`${f.uri}${i}`} style={words.item}>
              <Text style={words.note}>{f.name}</Text>
              <Button
                small
                kind="link"
                title={t.hall.remove}
                onPress={() => setAdd(list => list.filter((_, n) => n !== i))}
              />
            </View>
          ))}
          <Button
            kind="ghost"
            icon="clip"
            title={t.hall.addFiles}
            disabled={kept.length + add.length >= MAX_FILES}
            onPress={() => void pick()}
          />
        </View>
        <Flash kind="bad" text={error} />
        <Button title={id ? t.hall.save : t.hall.publish} busy={busy} onPress={() => void send()} />
      </ScrollView>
    </KeyboardScreen>
  );
}
