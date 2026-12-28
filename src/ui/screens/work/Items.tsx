// A general project's tasks in the Tasks tab (website pages/work.tsx): one's own with the ones free to take below them, the
// finished ones, and all of them for whoever runs the project. Delivering stays on the site's own page.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import type { Project } from '../../../services/places';
import {
  type AgreePage,
  type Item,
  type ItemsPage,
  itemName,
  itemStep,
  itemsPath,
  nextTask,
} from '../../../services/tasks/general';
import { Button, Chips, confirm, openPath, Pager, PageScreen, Pill, words } from '../../components';
import { useSitePage } from '../../hooks/useSitePage';
import { c, fs, r as radius, type } from '../../theme';
import { Agree, dueText, goNext, ProjectNotes, payText, Status, takeText } from './parts';

/** named: no chip above says which project this is */
export function Items({ project, named }: { project: Project; named: boolean }) {
  const [view, setView] = useState('mine');
  // each list keeps its own copy, its page and its place
  return <List key={view} project={project} named={named} view={view} onView={setView} />;
}

function List({
  project,
  named,
  view,
  onView,
}: {
  project: Project;
  named: boolean;
  view: string;
  onView: (v: string) => void;
}) {
  const [page, setPage] = useState(1);
  const [free, setFree] = useState(1);
  const first = page === 1 && free === 1;
  const of = useSitePage<ItemsPage | AgreePage>(
    itemsPath(project.id, view, page, free),
    first ? `items-${project.id}-${view}` : '',
  );
  const open = (i: Item, said?: string) => go({ name: 'Item', params: { id: i.id, title: itemName(i), said } });
  const guide = () => openPath(`/documents?production=${encodeURIComponent(project.id)}`);

  function take(i: Item, d: ItemsPage) {
    const claim = async () => {
      let said = '';
      const done = await of.act(i.id, async () => {
        said = await itemStep(i.id, 'claim');
        return '';
      });
      if (done) open(i, said);
    };
    if (i.pay === null && d.seesPay && !d.noPay)
      confirm('', w('work.claimUnpriced'), { text: w('page.work.claim'), onPress: () => void claim() });
    else void claim();
  }

  return (
    <PageScreen of={of}>
      {d => {
        const name = named && (
          <Text accessibilityRole="header" style={words.h2}>
            {project.name}
          </Text>
        );
        if ('terms' in d)
          return (
            <>
              {name}
              <Agree d={d} of={of} />
            </>
          );
        // delivering is a page of the site (a ZIP of everything, links for the client)
        const views = d.views.filter(v => v !== 'deliver');
        return (
          <>
            {name}
            <ProjectNotes of={d} />
            <View style={st.actions}>
              {d.view === 'mine' && (
                <Button
                  small
                  title={w('page.work.next')}
                  busy={of.busy === 'next'}
                  onPress={() =>
                    void of.act('next', async () => {
                      goNext(await nextTask(project.id));
                      return '';
                    })
                  }
                />
              )}
              <Button small kind="ghost" icon="file" title={t.guide} onPress={guide} />
              {d.views.includes('deliver') && (
                <Button
                  small
                  kind="ghost"
                  title={w('page.work.view.deliver')}
                  onPress={() => openPath(`/work/deliver?production=${encodeURIComponent(project.id)}`)}
                />
              )}
            </View>
            {views.length > 1 && (
              <Chips
                items={views.map(v => ({ key: v, label: w(`page.work.view.${v}`) }))}
                value={d.view}
                onChange={onView}
                style={{ paddingHorizontal: 0, paddingVertical: 0 }}
              />
            )}
            {d.items.length ? (
              <Rows items={d.items} d={d} open={open} />
            ) : (
              <Text style={words.empty}>{w(`page.work.none.${d.view}`)}</Text>
            )}
            <Pager of={d} go={setPage} />
            {d.free && (
              <>
                <Text accessibilityRole="header" style={words.h2}>
                  {w('page.work.free')} {d.free.total}
                </Text>
                {d.free.items.length ? (
                  <Rows items={d.free.items} d={d} open={open} take={take} busy={of.busy} />
                ) : (
                  <Text style={words.empty}>{w('page.work.none.open')}</Text>
                )}
                <Pager of={d.free} go={setFree} />
              </>
            )}
          </>
        );
      }}
    </PageScreen>
  );
}

function Rows({
  items,
  d,
  open,
  take,
  busy,
}: {
  items: Item[];
  d: ItemsPage;
  open: (i: Item) => void;
  take?: (i: Item, d: ItemsPage) => void;
  busy?: string;
}) {
  return (
    <View style={st.list}>
      {items.map(i => {
        const due = dueText(i);
        const facts = [
          take && !due ? '' : due && `${w('work.due')} ${due}`,
          d.seesPay && payText(i.pay, d.noPay),
          d.may?.staff && i.worker,
        ];
        return (
          <View key={i.id} style={st.row}>
            <Pressable
              accessibilityRole="button"
              onPress={() => open(i)}
              style={({ pressed }) => [st.open, pressed && { backgroundColor: c.hover }]}
            >
              <Text style={st.name} numberOfLines={2}>
                {itemName(i)}
              </Text>
              <View style={words.pills}>
                {!take && <Status of={i.status} />}
                {i.priority > 0 && <Pill tone="warn" text={w('work.urgent')} />}
                {i.asked.map(a => (
                  <Pill key={a} tone={a === 'stopped' ? 'bad' : 'warn'} text={w(`work.asked.${a}`)} />
                ))}
                {i.round > 1 && <Text style={words.meta}>{w('work.round', { n: i.round })}</Text>}
              </View>
              {facts.some(Boolean) && (
                <Text style={[words.meta, i.late && { color: c.bad }]}>{facts.filter(Boolean).join(' · ')}</Text>
              )}
            </Pressable>
            {take && (
              <Button
                small
                title={takeText(i, d.workHours)}
                busy={busy === i.id}
                disabled={!!busy}
                onPress={() => take(i, d)}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 12,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius,
    backgroundColor: c.surface,
  },
  open: { flex: 1, minHeight: 48, gap: 5, padding: 12, borderRadius: radius },
  name: { fontSize: fs.base, lineHeight: 21, color: c.text, ...type(600) },
});
