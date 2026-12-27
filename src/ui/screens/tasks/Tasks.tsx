// The Tasks tab: the workbench of each work group (website pages/org-work.tsx) and the tasks of each general project
// (pages/work.tsx, screens/work/Items.tsx). With more than one, a row of chips picks it, as the site's menu lists them.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { WorkTab } from '../../../services/notify';
import type { Project, WorkPlace } from '../../../services/places';
import type { RowData } from '../../../services/tasks/workbench';
import { Chips } from '../../components';
import { c } from '../../theme';
import { Items } from '../work/Items';
import { Workbench } from './Workbench';

type Asked = { org?: string; work?: WorkTab; project?: string };
/** A group and a project may have the same id */
const groupKey = (org: string) => `g:${org}`;
const projectKey = (id: string) => `p:${id}`;

export default function Tasks({
  places,
  projects,
  request,
  onPick,
  open,
}: {
  places: WorkPlace[];
  projects: Project[];
  /** What a notification or reminder asked for: a new object each time */
  request?: Asked;
  /** Another one was picked by hand */
  onPick: () => void;
  open: (org: string, r: RowData, tab: WorkTab) => void;
}) {
  const all = [
    ...places.map(p => ({ key: groupKey(p.org), label: p.name, n: p.badge })),
    ...projects.map(p => ({ key: projectKey(p.id), label: p.name, n: p.badge })),
  ];
  const asked = request?.project ? projectKey(request.project) : request?.org ? groupKey(request.org) : '';
  const wanted = all.some(x => x.key === asked) ? asked : '';
  const [picked, setPicked] = useState(wanted);
  useEffect(() => {
    if (request && wanted) setPicked(wanted);
  }, [request, wanted]);
  const key = all.some(x => x.key === picked) ? picked : all[0]?.key;
  const group = places.find(p => groupKey(p.org) === key);
  const project = projects.find(p => projectKey(p.id) === key);
  const pick = (next: string) => {
    onPick();
    setPicked(next);
  };
  return (
    <View style={{ flex: 1 }}>
      {all.length > 1 && (
        <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <Chips items={all} value={key} onChange={pick} />
        </View>
      )}
      {group && <Workbench key={key} org={group.org} request={request} open={(r, tab) => open(group.org, r, tab)} />}
      {project && <Items key={key} project={project} named={all.length === 1} />}
    </View>
  );
}
