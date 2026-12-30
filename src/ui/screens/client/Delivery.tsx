// A general project as its client sees it (website pages/client-work.tsx): how far it is, what was delivered with its files,
// and the answer to each: accepting it or saying what should change. Sending files of their own stays on the site's page.
import { useState } from 'react';
import { Text, View } from 'react-native';
import {
  acceptAll,
  answerBy,
  answerDays,
  answerFor,
  type Delivered,
  type DeliveryPage,
  deliveryPath,
} from '../../../services/client';
import { dayOf, fmtDate } from '../../../services/format';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import { Button, confirm, Facts, FileRow, Flash, Input, Pager, PageScreen, Section, words } from '../../components';
import { useDraftText } from '../../hooks/useDraftText';
import { useFiles } from '../../hooks/useFiles';
import type { SitePage } from '../../hooks/usePageData';
import { useSitePage } from '../../hooks/useSitePage';
import { title as titleType } from '../../theme';
import { ItemFiles } from '../work/ItemFiles';
import { BodyAndLink } from '../work/parts';

export default function Delivery({ id, title }: { id: string; title: string }) {
  const [number, setNumber] = useState(1);
  const [open, setOpen] = useState(false);
  const of = useSitePage<DeliveryPage>(deliveryPath(id, number), number === 1 ? `client-work-${id}` : '');
  const name = of.d?.production.title || title;
  const files = useFiles(`client:${id}:`, name, { name: 'Delivery', params: { id, title: name } });
  return (
    <PageScreen of={of}>
      {d => {
        const n = d.counts;
        return (
          <>
            <View style={{ gap: 4 }}>
              <Text accessibilityRole="header" style={[words.h1, titleType]}>
                {name}
              </Text>
              {!!d.dueOn && (
                <Text style={words.lead}>{w('page.client-work.expected', { date: fmtDate(d.dueOn) })}</Text>
              )}
            </View>
            {!!d.error && <Flash kind="bad" text={d.error} />}
            {n && (
              <View style={words.card}>
                <Facts
                  of={(['total', 'done', 'delivered', 'accepted'] as const).map(k => [
                    w(`page.client-work.${k}`),
                    String(n[k]),
                  ])}
                />
              </View>
            )}
            <Text accessibilityRole="header" style={words.h2}>
              {w('page.client-work.toCheck')}
            </Text>
            {!!answerDays(d) && <Text style={words.lead}>{answerDays(d)}</Text>}
            {!d.delivered.length && <Text style={words.empty}>{w('page.client-work.nothing')}</Text>}
            {d.delivered.map(x => (
              <Section
                key={`${x.id}:${x.version}`}
                title={[x.code, x.title].filter(Boolean).join(' ')}
                sub={`${w('work.version', { n: x.version })} · ${dayOf(x.deliveredAt)}`}
              >
                <Result x={x} files={files} />
                {!!answerBy(x) && <Text style={words.lead}>{answerBy(x)}</Text>}
                {d.decides && <Answer d={d} x={x} of={of} />}
              </Section>
            ))}
            {d.decides && !!n && n.delivered > 1 && <AcceptAll d={d} count={n.delivered} of={of} />}
            <Pager of={d} go={setNumber} />
            {d.accepted.length > 0 && (
              <>
                <Button
                  kind="ghost"
                  small
                  title={w('page.client-work.acceptedList', { n: n?.accepted ?? d.accepted.length })}
                  onPress={() => setOpen(!open)}
                  style={{ alignSelf: 'flex-start' }}
                />
                {open &&
                  d.accepted.map(x => (
                    <Section key={x.id} title={[x.code, x.title].filter(Boolean).join(' ')}>
                      <Result x={x} files={files} />
                    </Section>
                  ))}
              </>
            )}
            {d.deliveries.length > 0 && (
              <Section title={w('page.client-work.deliveries', { n: d.deliveries.length })}>
                {d.deliveries.map(x => {
                  const path = `/client/work/delivery.zip?production=${encodeURIComponent(id)}&delivery=${encodeURIComponent(x.id)}`;
                  return (
                    <FileRow
                      key={x.id}
                      name={w('common.deliveryNo', { n: x.n })}
                      note={`${dayOf(x.at)} · ${w('common.nTasks', { n: x.tasks })} · ZIP`}
                      job={files.job(path)}
                      onPress={() => files.get(path, path, `${name}-${x.n}.zip`)}
                    />
                  );
                })}
              </Section>
            )}
            {d.decides && (
              <Button
                kind="ghost"
                icon="upload"
                title={w('page.client-work.send')}
                onPress={() => go({ name: 'Site', params: { path: `${deliveryPath(id)}#send-files`, title: name } })}
              />
            )}
          </>
        );
      }}
    </PageScreen>
  );
}

/** Everything that waits, accepted at once: below the results, and the question names what is accepted */
function AcceptAll({ d, count, of }: { d: DeliveryPage; count: number; of: SitePage<DeliveryPage> }) {
  const more = count - d.delivered.length;
  const names = d.delivered.map(x => x.code || x.title).join(', ');
  const rest = more > 0 ? w('page.client-work.acceptAllMore', { n: more }) : '';
  return (
    <Button
      kind="ghost"
      title={w('page.client-work.acceptAll', { n: count })}
      busy={of.busy === 'all'}
      disabled={!!of.busy}
      onPress={() =>
        confirm('', [w('page.client-work.acceptAllSure', { n: count }), names, rest].filter(Boolean).join('\n\n'), {
          text: w('page.client-work.accept'),
          onPress: () => void of.act('all', () => acceptAll(d)),
        })
      }
    />
  );
}

/** What was delivered: its text, link and files */
function Result({ x, files }: { x: Delivered; files: ReturnType<typeof useFiles> }) {
  if (x.filesRemovedAt)
    return <Text style={words.lead}>{w('work.filesRemoved', { date: dayOf(x.filesRemovedAt) })}</Text>;
  return (
    <>
      <BodyAndLink body={x.body} link={x.link} />
      <ItemFiles list={x.files} base={`/client/work/${encodeURIComponent(x.id)}/file`} files={files} />
    </>
  );
}

function Answer({ d, x, of }: { d: DeliveryPage; x: Delivered; of: SitePage<DeliveryPage> }) {
  const note = useDraftText(`client-work:${x.id}:${x.version}`);
  const [open, setOpen] = useState(!!note.text);
  const { limit } = d;
  const used = limit !== null && x.asked >= limit;
  return (
    <View style={{ gap: 8 }}>
      <Button
        title={w('page.client-work.accept')}
        busy={of.busy === `yes:${x.id}`}
        disabled={!!of.busy}
        onPress={() =>
          confirm('', w('page.client-work.acceptSure', { code: x.code }), {
            text: w('page.client-work.accept'),
            onPress: () => void of.act(`yes:${x.id}`, () => answerFor(d, x)),
          })
        }
      />
      {used && <Text style={words.lead}>{w('page.client-work.noMore', { n: limit })}</Text>}
      {!used && !open && (
        <Button
          kind="ghost"
          title={w('page.client-work.change') + (limit === null ? '' : ` (${x.asked}/${limit})`)}
          onPress={() => setOpen(true)}
        />
      )}
      {!used && open && (
        <>
          <Input
            multiline
            maxLength={2000}
            value={note.text}
            onChangeText={note.change}
            placeholder={w('page.client-work.what')}
            style={{ minHeight: 84 }}
          />
          <View style={words.pills}>
            <Button
              small
              title={w('page.client-work.change')}
              disabled={!note.text.trim() || !!of.busy}
              busy={of.busy === `no:${x.id}`}
              onPress={() =>
                void of.act(`no:${x.id}`, async () => {
                  const said = await answerFor(d, x, note.text.trim());
                  note.sent();
                  return said;
                })
              }
            />
            <Button small kind="ghost" title={t.cancel} onPress={() => setOpen(false)} />
          </View>
        </>
      )}
    </View>
  );
}
