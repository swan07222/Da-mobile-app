// One task of a general project (website pages/work-item.tsx): what to do and its files, handing it in, its versions with
// their reviews, and the talk about it. What admins change stays on the site's own page.
import { Text, View } from 'react-native';
import { dayOf, fmtMinute } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import {
  type AgreePage,
  backOf,
  type ItemPage,
  itemName,
  itemPath,
  itemStep,
  nextTask,
  type Version,
  whyBack,
} from '../../../services/tasks/general';
import { fmtTimeBj } from '../../../services/tasks/words';
import { Button, confirm, Facts, FileRow, Flash, PageScreen, Pill, Section, words } from '../../components';
import { useFiles } from '../../hooks/useFiles';
import { useSitePage } from '../../hooks/useSitePage';
import { title as titleType } from '../../theme';
import { HandIn } from './HandIn';
import { ItemFiles } from './ItemFiles';
import { Agree, BodyAndLink, dueText, goNext, ProjectNotes, payText, Status, takeText } from './parts';
import { Talk } from './Talk';

/** said: what the step that led here did */
export default function Item({ id, title, said }: { id: string; title: string; said?: string }) {
  const base = itemPath(id);
  const of = useSitePage<ItemPage | AgreePage>(base, `item-${id}`, said);
  const name = of.d && !('terms' in of.d) ? itemName(of.d.item) : title;
  const files = useFiles(`item:${id}:file:`, name, { name: 'Item', params: { id, title: name } });

  return (
    <PageScreen of={of}>
      {d => {
        if ('terms' in d) return <Agree d={d} of={of} />;
        const i = d.item;
        const running = i.status === 'doing' || i.status === 'returned';
        const back = whyBack(d);
        // its reason: the version and the history below do not repeat it
        const said = backOf(d)?.note ?? '';
        const free = i.status === 'todo' && !!d.may?.work && d.take === 'open';
        const claim = () => void of.act('claim', () => itemStep(id, 'claim'));
        return (
          <>
            <View style={{ gap: 6 }}>
              <Text accessibilityRole="header" style={[words.h1, titleType]}>
                {i.code}
              </Text>
              {!!i.title && <Text style={words.note}>{i.title}</Text>}
              <View style={words.pills}>
                <Status of={i.status} />
                {i.priority > 0 && <Pill tone="warn" text={w('work.urgent')} />}
              </View>
            </View>
            <ProjectNotes of={d} />
            {!!i.filesRemovedAt && (
              <Flash kind="warn" text={w('work.filesRemoved', { date: dayOf(i.filesRemovedAt) })} />
            )}
            {!!back && <Flash kind="bad" text={back} />}
            {d.stopped && <Flash kind="warn" text={w('page.work-item.stopped')} />}
            {i.status === 'todo' && !!d.lateFrom && (
              <Flash kind="warn" text={w('page.work-item.hadBefore', { at: fmtMinute(d.lateFrom) })} />
            )}
            {!!d.reviewUrl && (
              <Button
                title={w('common.review')}
                // (having decided, the page goes on to the next one)
                onPress={() => go({ name: 'Site', params: { path: d.reviewUrl || '', title: w('common.review') } })}
              />
            )}
            {d.own && i.status === 'submitted' && (
              <Button
                title={w('page.work.next')}
                busy={of.busy === 'next'}
                onPress={() =>
                  void of.act('next', async () => {
                    goNext(await nextTask(d.production.id, id), true);
                    return '';
                  })
                }
              />
            )}
            {free && (
              <Button
                title={takeText(i, d.workHours)}
                busy={of.busy === 'claim'}
                onPress={() =>
                  d.noPrice === 'missing'
                    ? confirm('', w('work.claimUnpriced'), { text: w('page.work.claim'), onPress: claim })
                    : claim()
                }
              />
            )}
            <View style={words.card}>
              <Facts
                of={[
                  [
                    w('work.due'),
                    i.passed
                      ? w(d.workHours ? 'page.work-item.datePassed' : 'page.work-item.datePassedFree', {
                          at: fmtTimeBj(i.due),
                          n: d.workHours || 0,
                        })
                      : i.due
                        ? dueText(i)
                        : !!d.workHours && i.status === 'todo' && w('page.work-item.hoursAfter', { n: d.workHours }),
                    i.late,
                  ],
                  [w('work.pay'), (i.pay !== null || !!d.noPrice) && payText(i.pay, d.noPrice === 'none')],
                  [w('work.person'), i.worker + (i.worker && i.helper ? ` + ${i.helper} (${i.helperPct}%)` : '')],
                  [w('work.batch'), d.batch?.name ?? ''],
                  [w('work.amount'), i.amount === null ? '' : String(i.amount)],
                  [w('work.difficulty'), i.difficulty > 0 && `${i.difficulty} / 5`],
                  [w('work.after'), i.after],
                  ...i.fields.map(f => [f.name, f.value] as const),
                ]}
              />
            </View>
            <Section title={w('page.work-item.what')}>
              <Text selectable style={i.note ? words.note : words.empty}>
                {i.note || w('page.work-item.noNote')}
              </Text>
              {!i.filesRemovedAt && <ItemFiles list={i.files} base={`${base}/file/source`} files={files} />}
              {d.docs.map(x => {
                const path = `/documents/${encodeURIComponent(x.id)}/file?v=${x.version}`;
                return (
                  <FileRow
                    key={x.id}
                    name={x.title}
                    note={w(`page.documents.kind.${x.kind}`)}
                    job={files.job(path)}
                    onPress={() => files.get(path, path, x.title)}
                  />
                );
              })}
              <Button
                kind="ghost"
                small
                icon="file"
                title={t.guide}
                onPress={() => go({ name: 'Guide', params: { id: d.production.id, title: t.guide } })}
                style={{ alignSelf: 'flex-start' }}
              />
            </Section>
            {d.handIn && (d.handIn.may || running) && (
              <HandIn
                id={id}
                name={name}
                version={d.versions[0]?.version ?? 0}
                rules={d.handIn}
                done={message => {
                  of.say(message);
                  void of.reload();
                }}
              />
            )}
            {d.versions.map(v => (
              <VersionBox
                key={v.version}
                v={v}
                base={base}
                files={files}
                gone={!!i.filesRemovedAt}
                said={v === d.versions[0] ? said : ''}
              />
            ))}
            {(d.own || d.may?.staff) && <Talk d={d} of={of} running={running} said={said} />}
            {d.may?.manage && (
              <Button
                kind="ghost"
                title={t.manageOnSite}
                onPress={() => go({ name: 'Site', params: { path: base, title: name } })}
              />
            )}
          </>
        );
      }}
    </PageScreen>
  );
}

/** A version that was handed in, with what its reviews said */
function VersionBox({
  v,
  base,
  files,
  gone,
  said,
}: {
  v: Version;
  base: string;
  files: ReturnType<typeof useFiles>;
  gone: boolean;
  /** The reason already at the top of the task */
  said: string;
}) {
  return (
    <Section
      title={w('work.version', { n: v.version })}
      sub={[v.by, fmtMinute(v.at), v.late && w('work.late')].filter(Boolean).join(' · ')}
    >
      {v.reviews.map(r => {
        const why = [...r.reasons, r.note].filter(Boolean).join(' · ');
        return (
          <Flash
            key={`${r.round}:${r.at}`}
            kind={r.ok ? 'ok' : 'bad'}
            text={[
              [w(r.ok ? 'work.reviewApproved' : 'common.needsFix'), r.by, fmtMinute(r.at)].filter(Boolean).join(' · '),
              !r.ok && r === v.reviews.at(-1) && why === said ? '' : why,
            ]
              .filter(Boolean)
              .join('\n')}
          />
        );
      })}
      {!!v.note && (
        <Text selectable style={words.note}>
          {v.note}
        </Text>
      )}
      <BodyAndLink body={v.body} link={v.link} />
      {v.warnings.map(x => (
        <Text key={x} style={words.lead}>
          • {x}
        </Text>
      ))}
      {!gone && (
        <ItemFiles
          list={v.files}
          base={`${base}/file/v${v.version}`}
          files={files}
          marks={v.reviews.flatMap(r => r.marks)}
          marksAt={`${base}/marks`}
        />
      )}
    </Section>
  );
}
