// One brief (website pages/brief.tsx): its note, attachments (documents, demo videos, example results), my comments with the
// comment box, and the team's samples with their states and the upload. Briefs are published by dispatch on the website;
// leads only comment and send samples.
import { useHeaderHeight } from '@react-navigation/elements';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText, page } from '../../../services/api';
import type { Att, BriefPage } from '../../../services/briefs';
import { fmtTimeFull } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { Empty, Flash, KeyboardScreen, Pill } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { c, title as titleType } from '../../theme';
import { BriefComments } from './BriefComments';
import { BriefFile } from './BriefFile';
import { BriefSamples } from './BriefSamples';
import { type Act, type Message, noClient, Section, st as shared } from './parts';
import { useBriefFiles } from './useBriefFiles';

export default function Brief({ id }: { id: string }) {
  const [d, setD] = useState<BriefPage | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<Message | null>(null);
  const alive = useAlive();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const base = `/briefs/${encodeURIComponent(id)}`;

  const load = useCallback(async () => {
    try {
      setD((await page<BriefPage>(base)).props);
      setError('');
    } catch (e) {
      setError(errorText(e, t.network, t.error));
    }
  }, [base]);
  useEffect(() => {
    load();
  }, [load]);

  const acting = useRef(false);
  const act: Act = async (name, step) => {
    if (acting.current) return;
    acting.current = true;
    setBusy(name);
    setMsg(null);
    try {
      const ok = await step();
      if (alive.current) setMsg({ ok: true, text: ok });
      await load();
    } catch (e) {
      if (alive.current) setMsg({ ok: false, text: errorText(e, t.network, t.error) });
    } finally {
      acting.current = false;
      if (alive.current) setBusy('');
    }
  };
  const files = useBriefFiles(id, base, () => setMsg({ ok: false, text: t.network }));
  const { getting, getFile } = files;

  if (!d) return error ? <Empty title={error} action={t.retry} onAction={load} /> : <Empty busy />;
  const file = (kind: string, f: Att) => {
    const key = `${kind}-${f.idx}`;
    return (
      <BriefFile
        key={key}
        file={f}
        thumb={kind === 'demoVideos' ? `${base}/thumb/demoVideos/${f.idx}` : undefined}
        progress={getting?.key === key ? getting.p : undefined}
        onPress={() => !getting && getFile(kind, f)}
      />
    );
  };
  const list = (kind: string, rows: Att[]) =>
    rows.length ? rows.map(f => file(kind, f)) : <Text style={shared.empty}>{w('briefs.parts.none')}</Text>;
  return (
    <KeyboardScreen offset={headerHeight}>
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ gap: 6 }}>
          <Text accessibilityRole="header" style={[st.h1, titleType]}>
            {d.brief.title}
          </Text>
          <View style={shared.pills}>
            <Pill tone={d.open ? 'info' : 'closed'} text={d.open ? w('common.open2') : w('common.closed')} />
          </View>
          <Text style={shared.lead}>
            {w('common.client2')}
            {d.brief.client || noClient()}
            {d.team ? ` · ${w('page.brief.myTeam')}${d.team}` : ''}
          </Text>
          <Text style={shared.meta}>
            {w('page.brief.published')}
            {fmtTimeFull(d.brief.publishedAt)}
            {d.brief.feedbackUntil ? ` · ${w('common.due')}${d.brief.feedbackUntil}` : ''}
          </Text>
        </View>
        {!!msg && <Flash kind={msg.ok ? 'ok' : 'bad'} text={msg.text} />}
        {!!d.error && <Flash kind="bad" text={d.error} />}
        {!d.open && <Flash kind="bad" text={w('page.brief.thisBriefIsClosedOr')} />}
        {!!d.brief.note && (
          <View style={shared.card}>
            <Text selectable style={shared.note}>
              {d.brief.note}
            </Text>
          </View>
        )}

        <Section title={w('briefs.parts.attachments')} sub={w('briefs.parts.requirementsDemoVideosExampleResults')}>
          <Text style={shared.label}>{w('briefs.parts.requirementDocuments')}</Text>
          {list('docs', d.docs)}
          <Text style={[shared.label, { marginTop: 6 }]}>{w('briefs.parts.demoVideos')}</Text>
          {list('demoVideos', d.videos)}
          <Text style={[shared.label, { marginTop: 6 }]}>{w('briefs.parts.exampleResultFiles')}</Text>
          {list('demoResults', d.results)}
        </Section>

        <BriefComments d={d} base={base} busy={busy} act={act} />

        <BriefSamples d={d} base={base} busy={busy} act={act} setMsg={setMsg} files={files} />
      </ScrollView>
    </KeyboardScreen>
  );
}

const st = StyleSheet.create({
  h1: { fontSize: 24, lineHeight: 30, color: c.text },
});
