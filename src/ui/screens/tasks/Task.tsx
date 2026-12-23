// One shot, as its row on the website's workbench opens (website areas/workbench/Row.tsx, QuickUpload.tsx): the status, who is
// responsible, length and pay, the one main deadline, the next step, the reviewer's note with the marked frames and the
// appeal; the same actions (TaskActions.tsx) and the upload of the finished ZIP (UploadPanel.tsx). Everything goes through
// the workbench's own addresses with the app's sign-in.
import { useHeaderHeight } from '@react-navigation/elements';
import type { File } from 'expo-file-system';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText, postForm } from '../../../services/api';
import { localFile, pruneKept } from '../../../services/files';
import { t, w } from '../../../services/i18n';
import type { WorkTab } from '../../../services/notify';
import { lookup } from '../../../services/tasks/transfers';
import { halfWhy, memberOf, refusedText } from '../../../services/tasks/words';
import { findRow, type RowData } from '../../../services/tasks/workbench';
import { Button, Empty, Flash, KeyboardScreen } from '../../components';
import { useAlive } from '../../hooks/useAlive';
import { useNow } from '../../hooks/useNow';
import { c, fs, r as radius, type } from '../../theme';
import { Appeal } from './Appeal';
import { ReviewNote } from './ReviewNote';
import { Deadline, MetaLine, NextStep, SubLine, TitleLine } from './rowParts';
import { TaskActions } from './TaskActions';
import { UploadPanel } from './UploadPanel';
import { useJob } from './useJob';
import { useTaskDownload } from './useTaskDownload';
import { useTaskUpload } from './useTaskUpload';

export default function Task({ org, id, tab: firstTab }: { org: string; id: string; tab: WorkTab }) {
  const [row, setRow] = useState<RowData | null>(null);
  const [tab, setTab] = useState(firstTab);
  const [error, setError] = useState('');
  const [gone, setGone] = useState(false);
  const [local, setLocal] = useState<File | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const alive = useAlive();
  const now = useNow();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const { lock, busy, msg, say, act } = useJob(alive);
  const base = `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(id)}`;
  const taskRef = { org, id, tab, title: row?.code || row?.name || id };

  const taskFile = useCallback(
    (item: RowData) =>
      localFile(
        ['tasks', org, id, item.state, String(item.sub?.version || ''), item.sub?.sha || ''],
        item.zip || `${item.pkg}.zip`,
        true,
      ),
    [org, id],
  );
  // ZIPs of earlier versions or states of this shot are never offered again: free their space.
  const tidy = useCallback(
    (current: File | null) => {
      try {
        pruneKept(['tasks', org, id], current);
      } catch {
        /* best effort */
      }
    },
    [org, id],
  );
  const load = useCallback(async () => {
    try {
      const found = await findRow(org, id, tab);
      if (!alive.current) return;
      if (!found) {
        setGone(true);
        tidy(null);
        return;
      }
      setGone(false);
      setRow(found.row);
      setTab(found.tab);
      setError('');
      const f = taskFile(found.row);
      setLocal(f.exists ? f : null);
      tidy(f);
    } catch (e) {
      if (alive.current) setError(errorText(e, t.network, t.error));
    }
  }, [org, id, tab, taskFile, tidy, alive]);

  const download = useTaskDownload({
    taskRef,
    base,
    row,
    taskFile,
    lock,
    alive,
    say,
    onGone: () => setGone(true),
    onSaved: setLocal,
    onOpened: load,
  });
  const upload = useTaskUpload({ taskRef, lock, alive, onChecked: load });
  const openTask = useEffectEvent(() => {
    void load();
    try {
      if (upload.recall()) setReplaceOpen(true);
      if (lookup(taskRef, 'download')) say({ kind: 'warn', text: t.pendingZip });
    } catch {
      say({ kind: 'bad', text: t.storageError });
    }
  });

  useEffect(() => {
    openTask();
  }, []);

  /** A workbench form (claim, withdraw, appeal): the site's answer (?msg / ?err) shown at the top, the shot read again */
  const form = (name: string, path: string, fields: Record<string, string>) =>
    act(name, async () => {
      const res = await postForm(`${path}${path.includes('?') ? '&' : '?'}tab=${tab}`, fields);
      say({ kind: 'ok', text: res.ok || t.submitted });
      await load();
    });

  if (!row) {
    if (gone)
      return (
        <Empty
          title={w('workbench.Row.thisTaskIsNoLonger')}
          text={w('workbench.Row.theDispatcherRemovedItOr')}
          action={w('common.refresh')}
          onAction={load}
        />
      );
    return error ? <Empty title={error} action={t.retry} onAction={load} /> : <Empty busy />;
  }
  const r = row;

  const { up, upMsg, saved } = upload;
  const open = r.state === 'todo' || r.state === 'fix';
  const canUpload = r.state !== 'approved' && r.state !== 'final' && !r.trialOf;
  const zipName = r.zip || `${r.pkg}.zip`;
  const appeal = r.canAppeal && (
    <Appeal busy={busy === 'appeal'} send={reason => form('appeal', `${base}/appeal`, { reason })} />
  );
  const panel = <UploadPanel r={r} zipName={zipName} upload={upload} />;

  return (
    <KeyboardScreen offset={headerHeight}>
      <ScrollView
        style={{ backgroundColor: c.bg }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        {!!msg && <Flash kind={msg.kind} text={msg.text} />}
        <View
          style={[
            st.card,
            {
              borderLeftWidth: 3,
              borderLeftColor: r.state === 'fix' ? c.red : r.state === 'todo' ? c.lineStrong : c.ink,
            },
          ]}
        >
          <TitleLine r={r} now={now} />
          <MetaLine r={r} />
          {r.halfPay && r.payMinor !== null && !r.test && !!halfWhy(r) && <Text style={st.small}>{halfWhy(r)}</Text>}
          {r.state === 'fix' && (
            <ReviewNote r={r} base={base}>
              {appeal}
            </ReviewNote>
          )}
          <Deadline r={r} now={now} />
          <NextStep r={r} now={now} />
          {r.state !== 'fix' && (
            <ReviewNote r={r} base={base}>
              {appeal}
            </ReviewNote>
          )}
          <SubLine r={r} />
          {!!r.refused && (
            <Flash
              kind="bad"
              text={refusedText(r)}
              detail={r.refused.text ? `${w('workbench.QuickUpload.details')}: ${r.refused.text}` : undefined}
            />
          )}
        </View>

        <TaskActions r={r} base={base} zipName={zipName} local={local} busy={busy} download={download} form={form} />

        {!!upMsg && !saved && (!canUpload || (r.state === 'review' && !replaceOpen) || r.claim === 'other') && (
          <Flash kind={upMsg.kind} text={upMsg.text} detail={upMsg.detail} />
        )}
        {saved?.checking && (!canUpload || r.claim === 'other') && (
          <View style={st.card}>
            <Button title={t.checkZip} busy={!!up} onPress={() => upload.checkResult(saved)} />
            {!!upMsg && <Flash kind={upMsg.kind} text={upMsg.text} detail={upMsg.detail} />}
          </View>
        )}
        {canUpload && (
          <View style={st.card}>
            {r.claim === 'other' ? (
              <Text style={st.taken}>
                {w('workbench.Row.takenByOnlyTheyCan', { name: memberOf(r) }).replace(/<\/?strong>/g, '')}
              </Text>
            ) : r.state === 'review' ? (
              <>
                <Pressable onPress={() => setReplaceOpen(v => !v)}>
                  <Text style={st.summaryLink}>
                    {replaceOpen ? '▾' : '▸'} {w('workbench.Row.foundAMistakeUploadA')}
                  </Text>
                </Pressable>
                {replaceOpen && panel}
              </>
            ) : (
              <>
                {open && r.claim === 'none' && (
                  <Text style={st.upnote}>{w('workbench.Row.startingTheUploadClaimsThis')}</Text>
                )}
                {panel}
              </>
            )}
          </View>
        )}
      </ScrollView>
    </KeyboardScreen>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: c.surface, borderWidth: 1, borderColor: c.line, borderRadius: radius, padding: 14, gap: 10 },
  small: { fontSize: fs.xs, color: c.muted, lineHeight: 17, ...type(400) },
  taken: { fontSize: fs.sm, color: c.text2, lineHeight: 20, ...type(400) },
  upnote: { fontSize: fs.sm, color: c.text2, ...type(400) },
  summaryLink: { fontSize: fs.sm, color: c.ink, ...type(600) },
});
