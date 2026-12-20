import React, { useEffect, useState } from 'react';
import { AppState, Pressable, Text } from 'react-native';
import { nextReminder, Reminder } from '../deadlines';
import { t, w } from '../i18n';
import * as live from '../live';
import type { WorkPlace } from '../shared';
import { c, type } from '../theme';
import { fmtTimeBj, leftText, loadWork, Mine, useNow } from '../work';

import { z } from 'zod';
import { api, ApiError } from '../api';

const time = z.number().nullable();
const clocksResponse = z.object({ mine: z.object({
  open: z.number(), max: z.number(), fixes: z.number(), halfPayAt: time, releaseAt: time, fixAt: time,
}).nullable() });
async function deadline(org: string) {
  try {
    return clocksResponse.parse(await api('/' + encodeURIComponent(org) + '/work/api/v1/deadlines')).mine;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return (await loadWork(org, 'todo')).mine;
    throw error;
  }
}
export default function DeadlineReminder({ groups, open }: { groups: WorkPlace[]; open: (r: Reminder) => void }) {
  const ids = JSON.stringify(groups.map(g => g.org));
  const [clocks, setClocks] = useState<Record<string, Mine | null>>({});
  const now = useNow();
  useEffect(() => {
    const orgs: string[] = JSON.parse(ids);
    let disposed = false;
    let revision = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      if (AppState.currentState !== 'active' || disposed) return;
      const ticket = ++revision;
      const next: Record<string, Mine | null> = {};
      for (const org of orgs) {
        if (disposed || revision !== ticket || AppState.currentState !== 'active') return;
        try { next[org] = await deadline(org); } catch { /* retry on next sync */ }
      }
      if (!disposed && ticket === revision) setClocks(next);
    };
    const soon = () => { clearTimeout(timer); timer = setTimeout(refresh, 1500); };
    const off = live.on('work', soon);
    const sub = AppState.addEventListener('change', s => { if (s === 'active') soon(); });
    const interval = setInterval(refresh, 5 * 60000);
    setClocks({});
    refresh();
    return () => { disposed = true; clearTimeout(timer); clearInterval(interval); sub.remove(); off(); };
  }, [ids]);
  const next = nextReminder(clocks, now);
  if (!next) return null;
  const key = { fixAt: 'myShotsFixes', releaseAt: 'myShotsReleaseAt', halfPayAt: 'myShotsFullPayAt' }[next.kind];
  const label = w('page.org-work.' + key, { n: clocks[next.org]?.fixes || 0, time: fmtTimeBj(next.at), left: leftText(next.at - now) });
  return (
    <Pressable accessibilityRole="button" onPress={() => open(next)}
      style={{ paddingHorizontal: 16, paddingVertical: 10, backgroundColor: c.warnSoft, borderBottomWidth: 1, borderColor: c.warnLine }}>
      <Text style={{ color: c.warn, ...type(700), fontSize: 13 }}>{t.dueSoon} · {groups.find(g => g.org === next.org)?.name}</Text>
      <Text style={{ color: c.text, ...type(500), fontSize: 14 }}>{label} →</Text>
    </Pressable>
  );
}
