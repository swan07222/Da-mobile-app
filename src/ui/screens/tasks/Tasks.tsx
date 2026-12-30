// The Tasks tab: the workbench of each work group (website pages/org-work.tsx) and the tasks of each general project
// (pages/work.tsx, screens/work/Items.tsx), and offline work (Offline.tsx). With more than one, a row of chips picks it, as the site's menu lists them.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { t } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { otherPlace, type Project, type WorkPlace } from '../../../services/places';
import type { RowData } from '../../../services/tasks/workbench';
import { Chips } from '../../components';
import { c } from '../../theme';
import { Items } from '../work/Items';
import { Offline } from './Offline';
import { Workbench } from './Workbench';

type Asked = { org?: string; work?: WorkTab; project?: string };
/** A group and a project may have the same id */
const groupKey = (org: string) => `g:${org}`;
const offlineKey = (org: string) => `o:${org}`;
const projectKey = (id: string) => `p:${id}`;

export default function Tasks({
  places,
  offline,
  projects,
  request,
  onPick,
  open,
}: {
  places: WorkPlace[];
  offline: WorkPlace[];
  projects: Project[];
  /** What a notification or reminder asked for: a new object each time */
  request?: Asked;
  /** Another one was picked by hand */
  onPick: () => void;
  open: (org: string, r: RowData, tab: WorkTab) => void;
}) {
  const all = [
    ...places.map(p => ({ key: groupKey(p.org), label: p.name, n: p.badge })),
    ...offline.map(p => ({
      key: offlineKey(p.org),
      label: offline.length > 1 && p.name ? `${t.offlineWork} · ${p.name}` : t.offlineWork,
      n: p.badge,
    })),
    ...projects.map(p => ({ key: projectKey(p.id), label: p.name, n: p.badge, free: true })),
  ];
  const asked = request?.project
    ? projectKey(request.project)
    : request?.org
      ? places.some(p => p.org === request.org)
        ? groupKey(request.org)
        : offlineKey(request.org)
      : '';
  const wanted = all.some(x => x.key === asked) ? asked : '';
  const [picked, setPicked] = useState(wanted);
  useEffect(() => {
    if (request && wanted) setPicked(wanted);
  }, [request, wanted]);
  // Nothing picked: the first with something to do. Decided once, or it would change under the reader as the counts do
  const first = useRef('');
  if (!all.some(x => x.key === first.current)) first.current = (all.find(x => x.n > 0) ?? all[0])?.key ?? '';
  const key = all.some(x => x.key === picked) ? picked : first.current;
  const group = places.find(p => groupKey(p.org) === key);
  const away = offline.find(p => offlineKey(p.org) === key);
  const project = projects.find(p => projectKey(p.id) === key);
  const pick = (next: string) => {
    onPick();
    setPicked(next);
  };
  // Where there is something to do when nothing is here
  const other = otherPlace(all, key);
  return (
    <View style={{ flex: 1 }}>
      {all.length > 1 && (
        <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <Chips items={all.map(x => ({ key: x.key, label: x.label, waiting: x.n }))} value={key} onChange={pick} />
        </View>
      )}
      {group && (
        <Workbench
          key={key}
          org={group.org}
          named={all.length <= 1}
          request={request}
          open={(r, tab) => open(group.org, r, tab)}
          other={other && { name: other.label, n: other.n, go: () => pick(other.key) }}
        />
      )}
      {away && <Offline key={key} place={away} />}
      {project && <Items key={key} project={project} named={all.length === 1} />}
    </View>
  );
}
