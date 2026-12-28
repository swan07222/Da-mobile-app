import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { clearRecoveryNotice } from '../../../services/background';
import { fmtBytes } from '../../../services/format';
import { t } from '../../../services/i18n';
import { jobs, onJobs } from '../../../services/jobs';
import { go } from '../../../services/notify';
import type { WorkPlace } from '../../../services/places';
import { checkZip, continueZip, sendZip, shotJobs } from '../../../services/tasks/jobs';
import { discard, pending, restore, type Transfer } from '../../../services/tasks/transfers';
import { Button, confirm, Flash } from '../../components';
import { c } from '../../theme';
import { st } from './parts';

/** The names of what is on its way: one text, so it is only read again when a job begins or ends */
const moving = () =>
  jobs()
    .filter(j => j.state !== 'over')
    .map(j => j.id)
    .join('\n');

/** It goes on at once: the bar over the tabs shows how. An upload whose copy is gone: its shot is opened, which says so */
function goOn(item: Transfer) {
  const { org, id, tab, title } = item;
  const task = { org, id, tab, title };
  const copy = item.kind === 'upload' && !item.checking ? restore(item) : null;
  if (item.kind === 'download') void continueZip(item);
  else if (item.checking) void checkZip(item);
  else if (copy) void sendZip(task, copy);
  else go({ name: 'Task', params: task });
}

/** Task ZIPs whose download or upload was cut off: go on with one, or throw it away */
export function PendingTransfers({ groups }: { groups: WorkPlace[] }) {
  const [items, setItems] = useState<Transfer[]>([]);
  const [failed, setFailed] = useState(false);
  const running = useSyncExternalStore(onJobs, moving);
  const refresh = useCallback(() => {
    try {
      setItems(pending());
      clearRecoveryNotice();
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useFocusEffect(refresh);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a job that began or ended changed the list
  useEffect(refresh, [running, refresh]);
  const remove = (item: Transfer) =>
    confirm(item.name, t.discardHint, {
      text: t.discardZip,
      destructive: true,
      onPress: () => {
        try {
          discard(item);
          refresh();
        } catch {
          setFailed(true);
        }
      },
    });
  // What is on its way now is in the bar over the tabs
  const names = running.split('\n');
  const waiting = items.filter(x => !names.includes(shotJobs(x.org, x.id) + (x.kind === 'upload' ? 'up' : 'zip')));
  if (!waiting.length && !failed) return null;
  return (
    <View style={[st.card, { gap: 10 }]}>
      <Text style={st.title}>
        {t.transfers} · {waiting.length}
      </Text>
      {failed && <Flash kind="bad" text={t.storageError} />}
      {waiting.map(item => {
        const action = item.kind === 'download' ? t.restartZip : item.checking ? t.checkZip : t.resumeZip;
        const group = groups.find(g => g.org === item.org)?.name;
        return (
          <View key={item.key} style={{ gap: 6, borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }}>
            <Text style={st.label} numberOfLines={1}>
              {[item.title, group].filter(Boolean).join(' · ')}
            </Text>
            <Text style={st.hint} numberOfLines={2}>
              {item.name}
            </Text>
            {!!item.size && (
              <Text style={st.hint}>
                {fmtBytes(item.received)} / {fmtBytes(item.size)}
              </Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button small title={action} onPress={() => goOn(item)} style={{ flexGrow: 1 }} />
              <Button small kind="ghost" title={t.discardZip} onPress={() => remove(item)} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
