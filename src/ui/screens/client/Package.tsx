// A task package as its client sees it (website areas/delivery/ClientProject.tsx): the delivery, its shots to watch, and the
// answer: signing it off or asking for changes (Changes.tsx).
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  changesOf,
  countsText,
  deliveryNotes,
  mayDecide,
  type Project,
  type ProjectPage,
  partOf,
  projectPath,
  type Shot,
  signedText,
  signOff,
  signOffQuestion,
  stageText,
  versionText,
} from '../../../services/client';
import { dayOf, fmtClock, fmtMinute } from '../../../services/format';
import { w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import {
  Button,
  confirm,
  FileRow,
  Icon,
  PageScreen,
  Pill,
  Progress,
  Section,
  SiteImage,
  type Tone,
  words,
} from '../../components';
import { useFiles } from '../../hooks/useFiles';
import type { SitePage } from '../../hooks/usePageData';
import { useSitePage } from '../../hooks/useSitePage';
import { c, fs, title as titleType, type } from '../../theme';
import { Changes } from './Changes';
import { useRemarks } from './useRemarks';

/** at: a moment of a shot the client wants something changed at, taken from its player (screens/site/Video.tsx) */
export default function Package({
  id,
  title,
  at,
}: {
  id: string;
  title: string;
  at?: { shot: string; seconds: number };
}) {
  const of = useSitePage<ProjectPage>(projectPath(id), `client-${id}`);
  return <PageScreen of={of}>{({ project }) => <Body p={project} of={of} title={title} at={at} />}</PageScreen>;
}

function Body({
  p,
  of,
  title,
  at,
}: {
  p: Project;
  of: SitePage<ProjectPage>;
  title: string;
  at?: { shot: string; seconds: number };
}) {
  const d = p.delivery;
  const deciding = mayDecide(p);
  const remarks = useRemarks(p.id, d?.version || '');
  const part = partOf(p);
  const facts = [
    p.productionTitle,
    w('common.nShots', { n: p.total }),
    p.deadline && w('common.due') + dayOf(p.deadline),
  ];
  return (
    <>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={[words.h1, titleType]}>
          {p.title || title}
        </Text>
        <Text style={words.lead}>{facts.filter(Boolean).join(' · ')}</Text>
        <Text style={words.lead}>{countsText(p)}</Text>
        <View style={st.bar}>
          <View style={{ flex: 1 }}>
            <Progress pct={p.pct} />
          </View>
          <Text style={st.pct}>{p.pct}%</Text>
        </View>
      </View>
      <Section title={w('delivery.ClientProject.delivery')}>
        <Pill tone={deciding && p.decision !== 'changes' ? 'act' : 'info'} text={stageText(p.stage, p.signedPartial)} />
        {d && (
          <Text style={words.note}>
            {w('delivery.ClientProject.version')} {versionText(d)} · {w('delivery.ClientProject.released')}{' '}
            {fmtMinute(d.at)}
            {d.partial && w('delivery.ClientProject.partial')}
          </Text>
        )}
        {deliveryNotes(p).map(note => (
          <Text key={note} style={words.lead}>
            {note}
          </Text>
        ))}
        {d &&
          changesOf(d).map(line => (
            <Text key={line} style={words.meta}>
              {line}
            </Text>
          ))}
        {d && !d.removedAt && <Downloads p={p} d={d} />}
      </Section>
      {deciding && !d?.updating && (
        <Button
          title={part ? w('delivery.ClientProject.signOffPartial', part) : w('delivery.ClientProject.signOffDelivery')}
          busy={of.busy === 'approved'}
          disabled={!!of.busy}
          onPress={() =>
            confirm('', signOffQuestion(p, remarks.unsent), {
              text: w('delivery.ClientProject.signOffDelivery'),
              onPress: () =>
                void of
                  .act('approved', () => signOff(p))
                  .then(done => {
                    if (done) remarks.clear();
                  }),
            })
          }
        />
      )}
      {deciding && <Changes p={p} of={of} remarks={remarks} at={at} />}
      <Section title={w('common.shots')}>
        {p.shots.map(s => (
          <ShotRow key={s.id} p={p} s={s} mark={deciding && s.released} />
        ))}
      </Section>
      {p.history.length > 0 && <History of={p.history} />}
    </>
  );
}

/** The package, and what is packed apart from it: its size is said, and it is fetched only when asked for */
function Downloads({ p, d }: { p: Project; d: NonNullable<Project['delivery']> }) {
  const files = useFiles(`client:${p.id}:`, p.title, { name: 'Package', params: { id: p.id, title: p.title } });
  const base = `${projectPath(p.id)}/delivery`;
  const list: [path: string, name: string, label: string, size?: number][] = [
    [base, `${p.title}.zip`, w('delivery.ClientProject.downloadDelivery'), d.size],
  ];
  if (d.unfinished !== null)
    list.push([
      `${base}/unfinished`,
      `${p.title}-unfinished.zip`,
      w('delivery.ClientProject.unfinishedShotsSource', { unfinished: d.unfinished }),
    ]);
  if (d.abandoned)
    list.push([
      `${base}/abandoned`,
      `${p.title}-abandoned.zip`,
      w('delivery.ClientProject.shotsWeCouldNotFinish', { abandonedCount: d.abandoned.length }),
    ]);
  return (
    <View>
      {list.map(([path, name, label, size]) => (
        <FileRow
          key={path}
          name={label}
          size={size}
          job={files.job(path)}
          onPress={() => files.get(path, path, name, size)}
        />
      ))}
    </View>
  );
}

const STATES: Record<Shot['state'], [Tone, string]> = {
  'not-started': ['closed', 'delivery.ClientProject.notStarted'],
  progress: ['info', 'common.inProgress'],
  review: ['review', 'common.inReview'],
  approved: ['pass', 'common.approved2'],
  abandoned: ['bad', 'delivery.ClientProject.couldNotBeFinished'],
};
/** A shot of the package: a tap plays what was delivered. mark: a remark may be made about it, from its player */
function ShotRow({ p, s, mark }: { p: Project; s: Shot; mark: boolean }) {
  const base = `${projectPath(p.id)}/shots/${encodeURIComponent(s.id)}`;
  const plays = !!p.delivery && s.preview;
  const [tone, text] = STATES[s.state];
  const [hidden, setHidden] = useState(false);
  return (
    <Pressable
      disabled={!plays}
      accessibilityRole="button"
      accessibilityLabel={`${plays ? `${w('delivery.ClientProject.playReleasedShot')} ` : ''}${s.code}, ${w(text)}`}
      onPress={() =>
        go({
          name: 'Video',
          params: {
            path: `${base}/preview?version=${encodeURIComponent(p.delivery?.version || '')}`,
            title: `${s.code} · ${s.file}`,
            remark: mark ? { project: p.id, title: p.title, shot: s.id, duration: s.duration } : undefined,
          },
        })
      }
      style={({ pressed }) => [st.shot, pressed && { opacity: 0.6 }]}
    >
      <View style={st.picture}>
        {s.thumb && !hidden && (
          <SiteImage
            path={`${base}/thumb`}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onFail={() => setHidden(true)}
          />
        )}
        {plays && <Icon name="play" size={20} color="#fff" />}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={words.who} numberOfLines={1}>
          {s.code}
          {!!s.duration && <Text style={words.time}> {fmtClock(s.duration)}</Text>}
        </Text>
        <Text style={words.meta} numberOfLines={1}>
          {s.file}
        </Text>
        <Pill tone={tone} text={w(text)} />
      </View>
    </Pressable>
  );
}

function History({ of }: { of: Project['history'] }) {
  return (
    <Section title={w('delivery.ClientProject.signOffHistory')}>
      {of.map(h => (
        <View key={h.at} style={words.item}>
          <View style={words.pills}>
            <Pill
              tone={h.status === 'approved' ? 'pass' : 'warn'}
              text={
                h.status !== 'approved'
                  ? w('delivery.ClientProject.changesRequested')
                  : h.partial
                    ? signedText(h.partial)
                    : w('delivery.ClientProject.signedOff')
              }
            />
            <Text style={words.time}>{fmtMinute(h.at)}</Text>
          </View>
          <Text style={words.meta}>
            {[!!h.versionNo && `${w('delivery.ClientProject.version')} #${h.versionNo}`, h.by]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {h.auto && <Text style={words.meta}>{w('delivery.ClientProject.autoSignedOffNote')}</Text>}
          {!!h.note && (
            <Text selectable style={words.note}>
              {h.note}
            </Text>
          )}
          {h.reply && (
            <Text selectable style={words.note}>
              <Text style={words.who}>{w('delivery.ClientProject.ourReply')} </Text>
              {h.reply.note}
            </Text>
          )}
        </View>
      ))}
    </Section>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pct: { fontSize: fs.xs, color: c.text2, ...type(700, true) },
  shot: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  // (always on black, like every video)
  picture: {
    width: 112,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    backgroundColor: '#0a0a0a',
    overflow: 'hidden',
  },
});
