// Offline work in the Tasks tab: the shots of a work group and how they stand. Taking, downloading and handing in work with ZIPs
// of many shots at once, on the site's own page, which opens in the app.
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { t, w } from '../../../services/i18n';
import { go } from '../../../services/notify';
import type { WorkPlace } from '../../../services/places';
import {
  OFFLINE_TABS,
  type OfflinePage,
  type OfflineTab,
  offlineClock,
  offlineFacts,
  offlinePath,
  offlineRows,
  offlineShotPath,
  offlineWhy,
  seeAll,
} from '../../../services/tasks/offline';
import { tabName } from '../../../services/tasks/words';
import { Button, Chips, PageScreen, words } from '../../components';
import { useNow } from '../../hooks/useNow';
import { useSitePage } from '../../hooks/useSitePage';
import { c, fs, r as radius, type } from '../../theme';

/** With more shots than this, the rest is on the site's page */
const SHOWN = 30;

export function Offline({ place }: { place: WorkPlace }) {
  const { org } = place;
  const of = useSitePage<OfflinePage>(offlinePath(org), `offline-${org}`);
  const [picked, setPicked] = useState<OfflineTab | null>(null);
  const now = useNow();
  const open = (path: string) => go({ name: 'Site', params: { path, title: t.offlineWork } });
  return (
    <PageScreen of={of}>
      {d => {
        const tab = picked ?? (d.counts.fix > 0 ? 'fix' : 'todo');
        const rows = offlineRows(d, tab);
        const none = tab === 'todo' || tab === 'fix' ? t.offlineNone : w('page.org-work.noTasksMatch');
        return (
          <>
            <Text accessibilityRole="header" style={words.h2}>
              {t.offlineWork} · {d.org.name}
            </Text>
            <Text style={words.lead}>{t.offlineLead}</Text>
            <Button icon="download" title={t.offlineOpen} onPress={() => open(offlinePath(org))} />
            <Chips
              items={OFFLINE_TABS.map(key => ({ key, label: tabName(key), n: d.counts[key] }))}
              value={tab}
              onChange={setPicked}
              style={{ paddingHorizontal: 0, paddingVertical: 0 }}
            />
            {!rows.length && <Text style={words.empty}>{none}</Text>}
            {rows.slice(0, SHOWN).map(r => {
              const clock = offlineClock(r, now);
              const why = offlineWhy(r, d.reasons);
              return (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  onPress={() => open(offlineShotPath(org, r))}
                  style={({ pressed }) => [
                    st.row,
                    r.state === 'fix' && { borderLeftColor: c.red },
                    pressed && { backgroundColor: c.hover },
                  ]}
                >
                  <Text style={st.name}>{r.file || r.code}</Text>
                  <Text style={words.meta}>{[r.file && r.code, offlineFacts(r)].filter(Boolean).join(' · ')}</Text>
                  {!!clock && <Text style={words.meta}>{clock}</Text>}
                  {!!why && <Text style={st.why}>{why}</Text>}
                </Pressable>
              );
            })}
            {rows.length > SHOWN && (
              <Button kind="ghost" title={seeAll(rows.length)} onPress={() => open(`${offlinePath(org)}?tab=${tab}`)} />
            )}
          </>
        );
      }}
    </PageScreen>
  );
}

const st = StyleSheet.create({
  row: {
    minHeight: 48,
    gap: 4,
    padding: 12,
    borderWidth: 1,
    borderLeftWidth: 4,
    borderColor: c.line,
    borderLeftColor: c.lineStrong,
    borderRadius: radius,
    backgroundColor: c.surface,
  },
  name: { fontSize: fs.base, lineHeight: 20, color: c.text, ...type(700) },
  why: { fontSize: fs.sm, lineHeight: 19, color: c.bad, ...type(400) },
});
