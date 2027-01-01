import { useEffect, useState } from 'react';
import { AppState, Pressable, Text } from 'react-native';
import { t, w } from '../../../services/i18n';
import * as live from '../../../services/live';
import type { WorkPlace } from '../../../services/places';
import { nextReminder, type Reminder } from '../../../services/tasks/deadlines';
import { fmtTimeBj, leftText } from '../../../services/tasks/words';
import { deadline, type Mine } from '../../../services/tasks/workbench';
import { useNow } from '../../hooks/useNow';
import { c, fs, type } from '../../theme';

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
        try {
          next[org] = await deadline(org);
        } catch {
          /* retry on next sync */
        }
      }
      if (!disposed && ticket === revision) setClocks(next);
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 1500);
    };
    const off = live.onShots(soon);
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') soon();
    });
    const interval = setInterval(refresh, 5 * 60000);
    setClocks({});
    refresh();
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearInterval(interval);
      sub.remove();
      off();
    };
  }, [ids]);
  const next = nextReminder(clocks, now);
  if (!next) return null;
  const key = {
    fixAt: 'page.org-work.myShotsFixes',
    releaseAt: 'page.org-work.myShotsReleaseAt',
    halfPayAt: 'page.org-work.myShotsFullPayAt',
  }[next.kind];
  const label = w(key, {
    n: clocks[next.org]?.fixes || 0,
    time: fmtTimeBj(next.at),
    left: leftText(next.at - now),
  });
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => open(next)}
      style={{
        paddingHorizontal: 16,
        paddingVertical: 10,
        backgroundColor: c.warnSoft,
        borderBottomWidth: 1,
        borderColor: c.warnLine,
      }}
    >
      <Text style={{ color: c.warn, ...type(700), fontSize: fs.sm }}>
        {t.dueSoon} · {groups.find(g => g.org === next.org)?.name}
      </Text>
      <Text style={{ color: c.text, ...type(500), fontSize: fs.sm }}>{label} →</Text>
    </Pressable>
  );
}
