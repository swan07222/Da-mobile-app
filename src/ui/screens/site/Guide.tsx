// What to know about a project before working on it (website pages/documents.tsx): the guide the admins wrote, how its tasks go,
// its documents, and the confirmation that one has read them, which the first task waits for. Writing them stays on the site.
import { Text, View } from 'react-native';
import { postForm } from '../../../services/api';
import { fmtCnyMinor, fmtDate, fmtMinute } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { type Terms, termLines } from '../../../services/tasks/general';
import { Button, FileRow, Flash, MarkedText, openPath, PageScreen, Pill, Section, words } from '../../components';
import { useFiles } from '../../hooks/useFiles';
import type { SitePage } from '../../hooks/usePageData';
import { useSitePage } from '../../hooks/useSitePage';
import { title as titleType } from '../../theme';

type Doc = {
  id: string;
  title: string;
  kind: string;
  mustRead: boolean;
  readAt: string;
  versions: { version: number; name: string; size: number; note: string; at: string }[];
  /** For admins, who follow it and are not asked themselves */
  follow: object | null;
};
type GuidePage = {
  production: { id: string; title: string };
  error: string;
  about: { type: string; startOn: string; dueOn: string };
  docs: Doc[];
  terms: Terms | null;
  /** A white-model project without a guide of its own: the site's built-in one, a long page with pictures */
  whiteModel: boolean;
  guide: { text: string; at: string; tutorials: string[] };
  guideAsks?: { read: boolean; asked: boolean } | null;
  videos: { id: string; title: string }[];
  news: { id: string; title: string; at: string }[];
};
const KINDS = ['rules', 'source', 'example', 'avoid', 'tool', 'other'];

export default function Guide({ id }: { id: string }) {
  const path = `/documents?production=${encodeURIComponent(id)}`;
  const of = useSitePage<GuidePage>(path, `guide-${id}`);
  const title = of.d?.production.title ?? t.guide;
  const files = useFiles(`guide:${id}:`, title, { name: 'Guide', params: { id, title: t.guide } });
  return (
    <PageScreen of={of}>
      {d => {
        const { about, guide, guideAsks } = d;
        const videos = d.videos.filter(v => guide.tutorials.includes(v.id));
        const kinds = KINDS.map(kind => ({ kind, list: d.docs.filter(x => x.kind === kind && x.versions.length) }));
        const facts = [
          about.type,
          about.startOn && w('page.documents.startOn', { day: about.startOn }),
          about.dueOn && w('page.documents.dueOn', { day: fmtDate(about.dueOn) }),
        ].filter(Boolean);
        const nothing = !guide.text && !d.whiteModel && !d.docs.length;
        return (
          <>
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" style={[words.h1, titleType]}>
                {d.production.title}
              </Text>
              {facts.length > 0 && <Text style={words.lead}>{facts.join(' · ')}</Text>}
            </View>
            {!!d.error && <Flash kind="bad" text={d.error} />}
            {nothing && <Text style={words.empty}>{w('page.documents.notWritten')}</Text>}
            {(!!guide.text || d.whiteModel || videos.length > 0) && (
              <Section title={w('page.documents.guide')}>
                {!!guide.text && <MarkedText text={guide.text} />}
                {d.whiteModel && (
                  <Button
                    kind="ghost"
                    icon="file"
                    title={t.fullGuide}
                    onPress={() => go({ name: 'Site', params: { path, title: t.guide } })}
                  />
                )}
                {videos.length > 0 && <Text style={words.label}>{w('page.documents.tutorials')}</Text>}
                {videos.map(v => (
                  <FileRow
                    key={v.id}
                    name={v.title}
                    play
                    onPress={() =>
                      go({
                        name: 'Video',
                        params: { path: `/tutorials/${encodeURIComponent(v.id)}/video`, title: v.title },
                      })
                    }
                  />
                ))}
                {guideAsks?.read && <Pill tone="ok" text={w('page.documents.youRead')} />}
                {guideAsks?.asked && !guideAsks.read && (
                  <Button
                    title={w('page.documents.confirmGuide')}
                    busy={of.busy === 'guide'}
                    onPress={() =>
                      void of.act('guide', async () => {
                        await postForm('/documents/guide/read', { production: id, at: guide.at });
                        return w('page.documents.said.read');
                      })
                    }
                  />
                )}
              </Section>
            )}
            {d.terms && (
              <Section title={w('page.documents.howWorks')}>
                {termLines(d.terms, fmtCnyMinor).map(line => (
                  <Text key={line} style={words.note}>
                    • {line}
                  </Text>
                ))}
              </Section>
            )}
            {kinds
              .filter(k => k.list.length)
              .map(k => (
                <Section key={k.kind} title={w(`page.documents.kind.${k.kind}`)}>
                  {k.list.map(x => (
                    <Document key={x.id} doc={x} of={of} files={files} />
                  ))}
                </Section>
              ))}
            {d.news.length > 0 && (
              <Section title={w('page.documents.news')}>
                {d.news.map(n => (
                  <Text key={n.id} style={words.note} onPress={() => openPath('/notices')}>
                    {n.title} <Text style={words.time}>{fmtMinute(n.at)}</Text>
                  </Text>
                ))}
              </Section>
            )}
          </>
        );
      }}
    </PageScreen>
  );
}

/** The newest version of a document, and the button that says it was read */
function Document({ doc: x, of, files }: { doc: Doc; of: SitePage<GuidePage>; files: ReturnType<typeof useFiles> }) {
  const [now] = x.versions;
  const path = `/documents/${encodeURIComponent(x.id)}/file?v=${now.version}`;
  return (
    <View style={words.item}>
      <Text style={words.who}>{x.title}</Text>
      <FileRow
        name={now.name}
        size={now.size}
        note={`${w('page.documents.version', { n: now.version })} · ${fmtMinute(now.at)}`}
        job={files.job(path)}
        onPress={() => files.get(path, path, now.name, now.size)}
      />
      {!!now.note && (
        <Text style={words.meta}>
          {w('page.documents.changed')} {now.note}
        </Text>
      )}
      {x.mustRead && !!x.readAt && <Pill tone="ok" text={w('page.documents.youRead')} />}
      {x.mustRead && !x.readAt && !x.follow && (
        <Button
          small
          title={w('page.documents.confirmRead')}
          busy={of.busy === x.id}
          onPress={() =>
            void of.act(x.id, async () => {
              await postForm(`/documents/${encodeURIComponent(x.id)}/read`, { version: String(now.version) });
              return w('page.documents.said.read');
            })
          }
          style={{ alignSelf: 'flex-start' }}
        />
      )}
    </View>
  );
}
