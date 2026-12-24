// The workbench (website pages/org-work.tsx). With more than one work group (the site's menu lists a workbench per group), a
// row of chips picks the group.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { WorkTab } from '../../../services/notify';
import type { WorkPlace } from '../../../services/places';
import type { RowData } from '../../../services/tasks/workbench';
import { Chips } from '../../components';
import { c } from '../../theme';
import { Workbench } from './Workbench';

export default function Tasks({
  places,
  request,
  onOrg,
  open,
}: {
  places: WorkPlace[];
  /** The group and list a notification or reminder asked for: a new object each time */
  request?: { org?: string; work?: WorkTab };
  /** Another group was picked by hand */
  onOrg: () => void;
  open: (org: string, r: RowData, tab: WorkTab) => void;
}) {
  const startOrg = request?.org;
  const [org, setOrg] = useState(startOrg && places.some(p => p.org === startOrg) ? startOrg : places[0]?.org || '');
  useEffect(() => {
    if (!places.some(p => p.org === org) && places[0]) setOrg(places[0].org);
  }, [places, org]);
  const requestedOrg = places.find(p => p.org === startOrg)?.org;
  useEffect(() => {
    if (request && requestedOrg) setOrg(requestedOrg);
  }, [request, requestedOrg]);
  const pick = (next: string) => {
    onOrg();
    setOrg(next);
  };
  return (
    <View style={{ flex: 1 }}>
      {places.length > 1 && (
        <View style={{ backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <Chips items={places.map(p => ({ key: p.org, label: p.name, n: p.badge }))} value={org} onChange={pick} />
        </View>
      )}
      {!!org && <Workbench key={org} org={org} request={request} open={(r, tab) => open(org, r, tab)} />}
    </View>
  );
}
