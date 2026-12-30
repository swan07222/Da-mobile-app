// One brief (website pages/brief.tsx): its note, attachments (documents, demo videos, example results), my comments with the
// comment box, and the team's samples with their states and the upload. Briefs are published by admins on the website;
// leads only comment and send samples.
import { useCallback } from 'react';
import { Text, View } from 'react-native';
import type { Att, BriefPage } from '../../../services/briefs';
import { fmtDate, fmtMinute } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { FileRow, Flash, isVideo, PageScreen, Pill, Section, words as shared } from '../../components';
import { useFiles } from '../../hooks/useFiles';
import { useSitePage } from '../../hooks/useSitePage';
import { title as titleType } from '../../theme';
import { BriefComments } from './BriefComments';
import { BriefSamples } from './BriefSamples';
import { noClient } from './parts';

export default function Brief({ id }: { id: string }) {
  const base = `/briefs/${encodeURIComponent(id)}`;
  const of = useSitePage<BriefPage>(base, `brief-${id}`, '', 'brief');
  const title = of.d?.brief.title ?? t.briefsTab;
  const files = useFiles(`brief:${id}:`, title, { name: 'Brief', params: { id, title } });
  const { reload: read } = of;
  const reload = useCallback(() => void read(), [read]);

  /** A demo video plays at once (its screen can keep it); everything else is fetched and then offered */
  const file = (kind: string, f: Att) => {
    const key = `${kind}-${f.idx}`;
    const path = `${base}/file/${kind}/${f.idx}`;
    const play = kind === 'demoVideos' && isVideo(f.name);
    return (
      <FileRow
        key={key}
        name={f.name}
        size={f.size}
        play={play}
        thumb={play ? `${base}/thumb/demoVideos/${f.idx}` : undefined}
        job={files.job(key)}
        onPress={() =>
          play ? go({ name: 'Video', params: { path, title: f.name } }) : files.get(key, `${path}?dl=1`, f.name, f.size)
        }
      />
    );
  };
  const list = (kind: string, rows: Att[]) =>
    rows.length ? rows.map(f => file(kind, f)) : <Text style={shared.empty}>{w('briefs.parts.none')}</Text>;
  return (
    <PageScreen of={of}>
      {d => (
        <>
          <View style={{ gap: 6 }}>
            <Text accessibilityRole="header" style={[shared.h1, titleType]}>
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
              {fmtMinute(d.brief.publishedAt)}
              {d.brief.feedbackUntil ? ` · ${w('common.due')}${fmtDate(d.brief.feedbackUntil)}` : ''}
            </Text>
          </View>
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

          <BriefComments d={d} base={base} busy={of.busy} act={of.act} />

          <BriefSamples d={d} base={base} files={files} reload={reload} />
        </>
      )}
    </PageScreen>
  );
}
