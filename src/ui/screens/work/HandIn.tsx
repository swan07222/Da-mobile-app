import * as DocumentPicker from 'expo-document-picker';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { discardUpload, sizeOf } from '../../../services/files';
import { fmtBytes } from '../../../services/format';
import { fill, t, w } from '../../../services/i18n';
import { forgetJob, type Message } from '../../../services/jobs';
import { handIn, handInDraft, handInJob, type HandIn as Rules, ruleLines } from '../../../services/tasks/general';
import type { Pick } from '../../../services/tasks/upload';
import { Button, Flash, Icon, Input, JobLine, Said, Section, words } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { useDraftText } from '../../hooks/useDraftText';
import { useJobs } from '../../hooks/useJobs';
import { c, fs, type } from '../../theme';

const same = (a: Pick, b: Pick) => a.name === b.name && a.size === b.size && a.modified === b.modified;

const drop = (files: Pick[]) => {
  for (const x of files) discardUpload(x.uri);
};

/**
 * The project's rules for a hand-in, the files for it and what goes with them (website pages/work-item.tsx HandInBox). The
 * hand-in goes on when the task is left. version: the last one handed in, 0 for none; done: it arrived, and what is said of it
 */
export function HandIn({
  id,
  name,
  version,
  rules,
  done,
}: {
  id: string;
  name: string;
  version: number;
  rules: Rules;
  done: (message: Message) => void;
}) {
  const note = useDraftText(handInDraft(id, 'note'));
  const body = useDraftText(handInDraft(id, 'body'));
  const link = useDraftText(handInDraft(id, 'link'));
  const [chosen, setChosen] = useState<Pick[] | null>(null);
  const [error, setError] = useState('');
  const alive = useAlive();
  const job = useJobs(handInJob(id))[0];
  const running = !!job && job.state !== 'over';
  // one that did not go through still has its files
  const picks = chosen ?? job?.picks ?? [];
  // Files that were picked and never sent go with the screen; the ones that are sent are the job's
  const loose = useRef<string[]>([]);
  useEffect(() => () => loose.current.forEach(discardUpload), []);
  const arrived = job?.state === 'over' && job.message?.kind === 'ok' ? job : null;
  useEffect(() => {
    if (!arrived?.message) return;
    forgetJob(arrived.id);
    done(arrived.message);
  }, [arrived, done]);

  if (!rules.may && !running)
    return (
      <Section title={w('page.work-item.handIn')}>
        <Text style={words.empty}>{rules.why}</Text>
      </Section>
    );

  async function choose() {
    const r = await DocumentPicker.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: rules.max > 1,
    }).catch(() => null);
    const got = (r?.assets ?? []).map(a => ({
      uri: a.uri,
      name: a.name,
      size: a.size || sizeOf(a.uri),
      modified: a.lastModified || 0,
    }));
    if (!alive.current) return drop(got);
    if (!r) return setError(t.storageError);
    if (!got.length) return;
    const wrong = got.find(
      x => rules.types.length && !rules.types.includes(x.name.split('.').pop()?.toLowerCase() || ''),
    );
    const large = got.find(x => rules.maxMB && x.size > rules.maxMB * 1024 * 1024);
    if (wrong || large) {
      drop(got);
      return setError(
        `${(wrong || large)?.name}: ${wrong ? w('page.work-item.rule.types', { types: rules.types.join(', ') }) : w('page.work-item.rule.size', { n: rules.maxMB })}`,
      );
    }
    setError('');
    loose.current.push(...got.map(x => x.uri));
    // one file asked for: the new one takes the old one's place
    setChosen(rules.max > 1 ? [...picks.filter(p => !got.some(x => same(x, p))), ...got] : got);
  }
  function send() {
    const { sent } = note;
    loose.current = [];
    setChosen(null);
    setError('');
    void handIn({ id, name, version }, picks, { note: note.text, body: body.text, link: link.text.trim() }, () => {
      sent();
      body.sent();
      link.sent();
    });
  }
  const few = picks.length < rules.min;
  const many = picks.length > rules.max;
  const lines = ruleLines(rules);

  return (
    <Section title={w(version ? 'page.work-item.handInAgain' : 'page.work-item.handIn')}>
      {lines.map(line => (
        <Text key={line} style={words.lead}>
          • {line}
        </Text>
      ))}
      {!!error && <Flash kind="bad" text={error} />}
      {job?.state === 'over' && !chosen && <Said message={job.message} />}
      {running ? (
        <JobLine job={job} />
      ) : (
        <>
          {picks.map(p => (
            <View key={p.uri} style={st.pick}>
              <Icon name="file" size={18} color={c.muted} />
              <Text style={st.name} numberOfLines={2}>
                {p.name}
              </Text>
              <Text style={words.meta}>{fmtBytes(p.size)}</Text>
              <Pressable
                onPress={() => setChosen(picks.filter(x => x !== p))}
                accessibilityRole="button"
                accessibilityLabel={fill(t.removeAttachment, { name: p.name })}
                style={st.remove}
              >
                <Icon name="x" size={18} color={c.muted} />
              </Pressable>
            </View>
          ))}
          {rules.max > 0 && (
            <Button
              kind="ghost"
              icon="upload"
              title={w('work.upload.choose')}
              onPress={() => void choose()}
              style={{ alignSelf: 'flex-start' }}
            />
          )}
          {rules.text && (
            <>
              <Text style={words.label}>{w('page.work-item.text')}</Text>
              <Input
                multiline
                maxLength={50000}
                value={body.text}
                onChangeText={body.change}
                accessibilityLabel={w('page.work-item.text')}
                style={{ minHeight: 140 }}
              />
            </>
          )}
          {rules.link && (
            <>
              <Text style={words.label}>{w('page.work-item.link')}</Text>
              <Input
                value={link.text}
                onChangeText={link.change}
                maxLength={2000}
                placeholder="https://"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
            </>
          )}
          <Text style={words.label}>{w('page.work-item.noteToReviewer')}</Text>
          <Input
            multiline
            maxLength={2000}
            value={note.text}
            onChangeText={note.change}
            accessibilityLabel={w('page.work-item.noteToReviewer')}
            style={{ minHeight: 64 }}
          />
          {(many || (few && picks.length > 0)) && (
            <Text style={[words.meta, { color: c.bad }]}>
              {w('page.work-item.rule.files', { min: rules.min, max: rules.max })}
            </Text>
          )}
          <Button title={w('page.work-item.submit')} disabled={few || many} onPress={send} />
        </>
      )}
    </Section>
  );
}

const st = StyleSheet.create({
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 1, borderBottomColor: c.subtle },
  name: { flex: 1, fontSize: fs.sm, color: c.text, ...type(600) },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
