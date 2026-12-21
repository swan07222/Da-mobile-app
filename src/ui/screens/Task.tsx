// One shot, as its row on the website's workbench opens (website areas/workbench/Row.tsx, QuickUpload.tsx): the status, who is
// responsible, length and pay, the one main deadline, the next step, the reviewer's note with the marked frames and the
// appeal; the same actions (claim and download, deliverable, release, cancel review, abandon, final abandon and the ⋯ menu)
// and the upload of the finished ZIP with the site's own messages (resumable: src/upload.ts). Downloads come to the phone,
// then open or share (src/files.ts). Everything goes through the workbench's own addresses with the app's sign-in.
import { useHeaderHeight } from '@react-navigation/elements';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, errorText, postForm, request, sessionId, checkSession } from '../../services/api';
import { matches, type ExpectedFile, download, localFile, pruneKept, share } from '../../services/files';
import { beginTransfer, waitForForeground } from '../../services/background';
import { reportFailure } from '../../services/diagnostics';
import { fmtBytes, fmtTime } from '../../services/format';
import { t, w } from '../../services/i18n';
import type { WorkTab } from '../../services/notify';
import { c, fs, r as radius, type } from '../theme';
import { Button, Empty, Flash, Input, KeyboardScreen, menu as showMenu, type MenuItem, Progress } from '../components';
import { discard, lookup, prepare, record, restore, startDownload, type Transfer } from '../../services/transfers';
import { findRow, type RowData } from '../../services/tasks/workbench';
import { Stopped, uploadResult, pollReceipt } from '../../services/upload';
import {
  abandonText,
  Deadline,
  halfWhy,
  memberOf,
  MetaLine,
  NextStep,
  releaseFixText,
  releaseText,
  ReviewNote,
  SubLine,
  TitleLine,
  useNow,
} from '../work';

type Msg = { kind: 'ok' | 'bad' | 'warn'; text: string; detail?: string };

export default function Task({ org, id, tab: firstTab }: { org: string; id: string; tab: WorkTab }) {
  const [row, setRow] = useState<RowData | null>(null);
  const [tab, setTab] = useState(firstTab);
  const [error, setError] = useState('');
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<Msg | null>(null);
  const [dl, setDl] = useState<{ name: string; pct: number } | null>(null);
  const [local, setLocal] = useState<File | null>(null);
  const [pick, setPick] = useState<{ uri: string; name: string; size: number; modified: number } | null>(null);
  const [saved, setSaved] = useState<Transfer | null>(null);
  const downloading = useRef<AbortController | null>(null);
  const taskRef = { org, id, tab, title: row?.code || row?.name || id };
  const [up, setUp] = useState<{ pct: number } | null>(null);
  const [upMsg, setUpMsg] = useState<Msg | null>(null);
  const [appeal, setAppeal] = useState('');
  const [appealOpen, setAppealOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const [finalReason, setFinalReason] = useState('');
  const stop = useRef<AbortController | null>(null);
  const checking = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const now = useNow();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop.current?.abort();
      downloading.current?.abort();
      checking.current?.abort();
    };
  }, []);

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
  }, [org, id, tab, taskFile, tidy]);
  const openTask = useEffectEvent(() => {
    void load();
    try {
      const upload = lookup(taskRef, 'upload');
      if (upload) {
        setSaved(upload);
        setReplaceOpen(true);
        const copy = restore(upload);
        if (copy) setPick(copy);
        if (!copy && !upload.checking) setUpMsg({ kind: 'warn', text: t.missingZip });
        else if (upload.received && !upload.checking)
          setUpMsg({
            kind: 'warn',
            text: w('workbench.QuickUpload.resuming', {
              done: fmtBytes(upload.received),
              total: fmtBytes(upload.size),
            }),
          });
      }
      if (lookup(taskRef, 'download')) say({ kind: 'warn', text: t.pendingZip });
    } catch {
      say({ kind: 'bad', text: t.storageError });
    }
  });
  useEffect(() => {
    openTask();
  }, []);

  const base = `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(id)}`;
  const say = (m: Msg | null) => {
    if (alive.current) setMsg(m);
  };

  const acting = useRef(false);
  async function act(name: string, step: () => Promise<void>) {
    if (acting.current || stop.current || downloading.current) return;
    acting.current = true;
    setBusy(name);
    say(null);
    try {
      await step();
    } catch (e) {
      say({ kind: 'bad', text: errorText(e, t.network, t.error) });
    } finally {
      acting.current = false;
      if (alive.current) setBusy('');
    }
  }
  const ask = (text: string, ok: string, danger: boolean, then: () => void) =>
    Alert.alert('', text, [
      { text: t.cancel, style: 'cancel' },
      { text: ok, style: danger ? 'destructive' : 'default', onPress: then },
    ]);
  /** A workbench form (claim, withdraw, appeal): the site's answer (?msg / ?err) shown at the top, the shot read again */
  const form = (name: string, path: string, fields: Record<string, string>) =>
    act(name, async () => {
      const res = await postForm(`${path}${path.includes('?') ? '&' : '?'}tab=${tab}`, fields);
      say({ kind: 'ok', text: res.ok || t.submitted });
      await load();
    });

  /** A download of the shot (task ZIP, deliverable, comparison…): checked first like the site (can-download), then shared */
  async function fetchFile(path: string, name: string, task: boolean, cached?: File) {
    say(null);
    const session = sessionId();
    if (downloading.current || acting.current || stop.current) return;
    const ctrl = new AbortController();
    downloading.current = ctrl;
    const expected: ExpectedFile = {};
    let lease: Awaited<ReturnType<typeof beginTransfer>> | undefined;
    setDl({ name, pct: 0 });
    try {
      if (task) {
        // the same check the website makes first: may this person download it now (it takes the shot when nobody has it)
        const can = await request(`${base}/can-download.json`, { signal: ctrl.signal });
        const b = await can.json().catch(() => ({}));
        checkSession(session);
        if (!can.ok || b.ok !== true) {
          if (b.gone) setGone(true);
          throw new Error(typeof b.error === 'string' ? b.error : w('page.org-work.downloadNotPossible'));
        }
        if (b.exact) expected.size = b.size;
        if (b.sha256) expected.sha256 = b.sha256;
        if (cached?.exists && row?.claim === 'mine' && (await matches(cached, expected))) {
          checkSession(session);
          if (ctrl.signal.aborted) return;
          if ((await waitForForeground(ctrl.signal)) && alive.current) {
            checkSession(session);
            await share(cached, name);
          }
          if (alive.current) setDl(null);
          return;
        }
      }
      if (!alive.current) return;
      const target = task && row ? taskFile(row) : localFile(['tasks', org, id, path], name);
      const entry = task ? startDownload(taskRef, name) : null;
      lease = await beginTransfer(ctrl, false, task);
      checkSession(session);
      let lastPercent = 0;
      const f = await download(
        `${base}/${path}`,
        target,
        p => {
          if (!alive.current) return;
          const pct = Math.floor(p * 100);
          if (lastPercent === pct) return;
          lastPercent = pct;
          lease?.progress(pct);
          setDl({ name, pct });
        },
        ctrl.signal,
        expected,
      );
      checkSession(session);
      if (entry) discard(entry);
      lease.finish();
      if (!alive.current) return;
      if (task) setLocal(f);
      setDl(null);
      if (!(await waitForForeground(ctrl.signal)) || !alive.current) return;
      checkSession(session);
      if (task) load();
      await share(f, name);
    } catch (e) {
      if (ctrl.signal.aborted) {
        if (task) say({ kind: 'warn', text: t.pendingZip });
        return;
      }
      reportFailure('download', e, session);
      say({
        kind: 'bad',
        text:
          e instanceof Error && e.message && !(e instanceof ApiError)
            ? e.message
            : errorText(e, t.network, w('page.org-work.downloadFailedTryAgain')),
      });
    } finally {
      lease?.finish(true);
      downloading.current = null;
      if (alive.current) setDl(null);
    }
  }

  async function choose() {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream', '*/*'],
      copyToCacheDirectory: true,
    }).catch(() => null);
    if (!alive.current) return;
    if (!res) {
      setUpMsg({ kind: 'bad', text: t.storageError });
      return;
    }
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    if (!/\.zip$/i.test(a.name)) {
      setUpMsg({ kind: 'bad', text: w('workbench.QuickUpload.notAZipFile', { name: a.name }) });
      return;
    }
    setUpMsg(null);
    setPick({ uri: a.uri, name: a.name, size: a.size || 0, modified: a.lastModified || 0 });
  }

  async function send() {
    if (!pick || up || stop.current || acting.current || downloading.current || saved?.checking) return;
    const ctrl = new AbortController();
    stop.current = ctrl;
    setUpMsg(null);
    setUp({ pct: 0 });
    let done = 0;
    const total = pick.size || 1;
    let staged = false;
    let lease: Awaited<ReturnType<typeof beginTransfer>> | undefined;
    const session = sessionId();
    try {
      lease = await beginTransfer(ctrl, true);
      checkSession(session);
      const entry = await prepare(taskRef, pick);
      checkSession(session);
      const copy = restore(entry);
      if (!copy) throw new Error('Missing copy');
      staged = true;
      if (pick.uri.startsWith(Paths.cache.uri)) {
        try {
          new File(pick.uri).delete();
        } catch {
          /* original picker cache */
        }
      }
      if (!alive.current) return;
      setSaved(entry);
      setPick(copy);
      const end = await uploadResult(
        org,
        id,
        copy,
        ctrl.signal,
        p => {
          if (!alive.current) return;
          done = p.received;
          if (done !== entry.received) {
            entry.received = done;
            record(entry);
          }
          const pct = p.total ? Math.min(100, Math.floor((p.received / p.total) * 100)) : 0;
          lease?.progress(pct);
          setUp({ pct });
          if (p.retryIn) setUpMsg({ kind: 'warn', text: w('workbench.QuickUpload.droppedWaiting', { s: p.retryIn }) });
          else if (p.resumedFrom)
            setUpMsg({
              kind: 'ok',
              text: w('workbench.QuickUpload.resuming', { done: fmtBytes(p.resumedFrom), total: fmtBytes(p.total) }),
            });
          else setUpMsg(m => (m?.kind === 'warn' ? null : m));
        },
        uploadId => {
          // Persist the receipt before /finish so a lost reply cannot cause a second submission.
          const receipt = { ...entry, checking: uploadId };
          record(receipt);
          setSaved(receipt);
        },
      );
      lease.finish();
      if ((await waitForForeground(ctrl.signal)) && alive.current) {
        checkSession(session);
        await checkResult({ ...entry, checking: end.id }, end);
      }
    } catch (e) {
      if (!(e instanceof Stopped)) reportFailure('upload', e, session);
      const http = (status: number) => w('workbench.QuickUpload.uploadFailedHttp', { status });
      const text = !staged
        ? t.storageError
        : e instanceof Stopped
          ? w('workbench.QuickUpload.cancelledResume')
          : e instanceof ApiError
            ? (e.message !== e.code ? e.message : '') ||
              (e.status === 401
                ? w('workbench.QuickUpload.signInAgain')
                : e.status
                  ? http(e.status)
                  : w('workbench.QuickUpload.connectionLostResume', { pct: Math.floor((done / total) * 100) }))
            : w('workbench.QuickUpload.theConnectionDroppedTryAgain');
      if (alive.current) setUpMsg({ kind: e instanceof Stopped ? 'warn' : 'bad', text });
    } finally {
      lease?.finish(staged);
      stop.current = null;
      if (alive.current) setUp(null);
    }
  }

  async function checkResult(entry: Transfer, initial?: { state: string; ok?: boolean; text?: string }) {
    if (!entry.checking || checking.current) return;
    const ctrl = new AbortController();
    checking.current = ctrl;
    const session = sessionId();
    setUp({ pct: 100 });
    setUpMsg({ kind: 'ok', text: w('workbench.QuickUpload.receivedChecking') });
    try {
      const result = await pollReceipt(org, id, entry.checking, ctrl.signal, initial);
      if (!alive.current || ctrl.signal.aborted) return;
      checkSession(session);
      if (result.state === 'receiving') {
        const pending = { ...entry, checking: undefined };
        record(pending);
        setSaved(pending);
        setUpMsg({ kind: 'warn', text: w('workbench.QuickUpload.cancelledResume') });
        return;
      }
      if (result.state === 'queued' || result.state === 'checking') return;
      if (!['done', 'failed', 'refused'].includes(result.state)) throw new Error('Unknown upload state');
      const passed = result.state === 'done' && result.ok;
      setUpMsg({
        kind: passed ? 'ok' : 'bad',
        text: passed ? w('workbench.QuickUpload.uploadPassedPlain') : w('workbench.QuickUpload.uploadRefusedPlain'),
        detail: result.text,
      });
      if (result.state === 'failed') {
        const retry = { ...entry, checking: undefined };
        record(retry);
        setSaved(retry);
      } else {
        discard(entry);
        setSaved(null);
        setPick(null);
      }
      load();
    } catch (e) {
      if (ctrl.signal.aborted) return;
      reportFailure('receipt', e, session);
      if (alive.current) setUpMsg({ kind: 'warn', text: errorText(e, t.network, t.error) });
    } finally {
      checking.current = null;
      if (alive.current) setUp(null);
    }
  }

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
  const submission = r.sub;
  const open = r.state === 'todo' || r.state === 'fix';
  const canUpload = r.state !== 'approved' && r.state !== 'final' && !r.trialOf;
  const take = r.claim === 'none';
  const canRelease = open && r.claim === 'mine';
  const zipName = r.zip || `${r.pkg}.zip`;

  const appealBox = r.canAppeal && (
    <View style={{ marginTop: 10 }}>
      <Pressable onPress={() => setAppealOpen(v => !v)}>
        <Text style={st.summaryLink}>
          {appealOpen ? '▾' : '▸'} {w('workbench.Row.disagreeAskAnotherReviewerTo')}
        </Text>
      </Pressable>
      {appealOpen && (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Text style={st.small}>{w('workbench.Row.appealPausesClock')}</Text>
          <Input
            multiline
            maxLength={500}
            value={appeal}
            onChangeText={setAppeal}
            placeholder={w('workbench.Row.whyYouDisagreeEG')}
            accessibilityLabel={w('workbench.Row.whyYouDisagree')}
          />
          <Button
            kind="ghost"
            title={w('workbench.Row.askForASecondCheck')}
            busy={busy === 'appeal'}
            disabled={!appeal.trim()}
            onPress={() => form('appeal', `${base}/appeal`, { reason: appeal.trim() }).then(() => setAppeal(''))}
            style={{ alignSelf: 'flex-start' }}
          />
          <Text style={st.small}>{w('workbench.Row.oncePerVersionYouCan')}</Text>
        </View>
      )}
    </View>
  );

  // the ⋯ menu of the row
  const menu: MenuItem[] = [];
  if (submission?.mine && r.state === 'fix')
    menu.push({ text: w('workbench.Row.myLastUpload'), onPress: () => fetchFile('result', submission.name, false) });
  if (submission?.comparison && r.state !== 'fix') {
    menu.push({
      text: 'comparison.mp4',
      onPress: () => fetchFile('comparison', `${r.code || r.id}-comparison.mp4`, false),
    });
    if (submission.mine)
      menu.push({ text: '.sha256', onPress: () => fetchFile('sha256', `${submission.name}.sha256`, false) });
  }
  if (canRelease && r.state !== 'todo')
    menu.push({
      text: w('workbench.Row.release'),
      onPress: () =>
        ask(releaseFixText(r), w('workbench.Row.release'), false, () =>
          form('release', `${base}/claim`, { action: 'release' }),
        ),
    });

  const upload = (
    <View style={{ gap: 8 }}>
      {saved?.checking && <Button title={t.checkZip} busy={!!up} onPress={() => checkResult(saved)} />}
      {!saved?.checking && (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={choose}
            disabled={!!up}
            style={({ pressed }) => [st.pick, pick && { borderColor: c.ink }, pressed && { backgroundColor: c.hover }]}
          >
            <Text style={st.pickBtn}>{w('workbench.QuickUpload.choosePack')}</Text>
            <Text style={st.pickName} numberOfLines={1}>
              {pick ? `${pick.name} · ${fmtBytes(pick.size)}` : w('workbench.QuickUpload.notChosen')}
            </Text>
          </Pressable>
          <Button
            title={
              saved && pick && saved.name === pick.name && saved.received > 0
                ? t.resumeZip
                : r.state !== 'todo'
                  ? w('workbench.QuickUpload.submitFix')
                  : w('workbench.QuickUpload.submit')
            }
            disabled={!pick || !!up}
            onPress={send}
          />
          {!pick && !up && <Text style={st.small}>{w('workbench.QuickUpload.chooseThePackFirst')}</Text>}
        </>
      )}
      {up && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Progress pct={up.pct} />
            </View>
            <Text style={st.pct}>{up.pct}%</Text>
          </View>
          {up.pct < 100 && (
            <Button
              kind="danger"
              small
              title={t.stop}
              onPress={() => stop.current?.abort()}
              style={{ alignSelf: 'flex-start' }}
            />
          )}
        </View>
      )}
      {!!upMsg && (
        <Flash
          kind={upMsg.kind}
          text={upMsg.text}
          detail={upMsg.detail ? `${w('workbench.QuickUpload.details')}: ${upMsg.detail}` : undefined}
        />
      )}
      <Text style={st.small}>
        {w('workbench.QuickUpload.onlyTheZipIsChecked')} <Text style={st.codeText}>{zipName}</Text>
        {w('workbench.QuickUpload.packItYourselfAndCheckIt')} {w('workbench.QuickUpload.resumeHint')}
      </Text>
    </View>
  );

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
              {appealBox}
            </ReviewNote>
          )}
          <Deadline r={r} now={now} />
          <NextStep r={r} now={now} />
          {r.state !== 'fix' && (
            <ReviewNote r={r} base={base}>
              {appealBox}
            </ReviewNote>
          )}
          <SubLine r={r} />
          {!!r.refused && (
            <Flash
              kind="bad"
              text={w(r.state === 'review' ? 'workbench.Row.replacementRefusedAt' : 'workbench.Row.uploadRefusedAt', {
                time: fmtTime(r.refused.at),
              })}
              detail={r.refused.text ? `${w('workbench.QuickUpload.details')}: ${r.refused.text}` : undefined}
            />
          )}
        </View>

        {/* the actions: one main one, then the others (Row.tsx Actions) */}
        <View style={st.card}>
          {dl && (
            <View style={{ gap: 6 }}>
              <Text style={st.small} numberOfLines={1}>
                {t.downloading} {dl.name}
              </Text>
              <Progress pct={dl.pct} />
              <Button kind="ghost" small title={t.stop} onPress={() => downloading.current?.abort()} />
            </View>
          )}
          {open && r.claim === 'other' && (
            <>
              <Text style={st.locked}>{w('workbench.Row.isResponsible', { name: memberOf(r) })}</Text>
              {!!r.rejected && (
                <Button
                  kind="ghost"
                  title={w('workbench.Row.downloadRejectedUpload')}
                  disabled={!!dl}
                  onPress={() => fetchFile('repair-download', r.rejected, false)}
                />
              )}
            </>
          )}
          {open && r.claim !== 'other' && !r.trialOf && (
            <>
              {local && !take && (
                <Button
                  kind="ghost"
                  title={`${t.openZip} · ${zipName}`}
                  disabled={!!dl}
                  onPress={() => fetchFile('download', zipName, true, local)}
                />
              )}
              <Button
                kind={take ? 'primary' : 'ghost'}
                disabled={!!dl}
                title={
                  take
                    ? w('workbench.Row.claimDownload')
                    : r.rejected
                      ? w('workbench.Row.downloadRejectedUpload')
                      : r.state === 'fix'
                        ? w('workbench.Row.starterZip')
                        : w('common.download')
                }
                onPress={() => fetchFile('download', zipName, true)}
              />
              {take && <Text style={st.small}>{w('workbench.Row.downloadingMakesYouResponsibleFor')}</Text>}
            </>
          )}
          {submission?.mine && r.state !== 'fix' && (
            <Button
              kind="ghost"
              title={w('workbench.Row.deliverable')}
              disabled={!!dl}
              onPress={() => fetchFile('result', submission.name, false)}
            />
          )}
          {canRelease && r.state === 'todo' && (
            <Button
              kind="ghost"
              title={w('workbench.Row.release')}
              busy={busy === 'release'}
              onPress={() =>
                ask(releaseText(r), w('workbench.Row.release'), false, () =>
                  form('release', `${base}/claim`, { action: 'release' }),
                )
              }
            />
          )}
          {r.state === 'review' && !!r.withdraw && (
            <>
              <Button
                kind="ghost"
                title={w('workbench.Row.cancelReview')}
                disabled={r.withdraw === 'locked'}
                busy={busy === 'withdraw'}
                onPress={() =>
                  ask(w('workbench.Row.cancelReviewConfirm'), w('workbench.Row.withdrawUpload'), false, () =>
                    form('withdraw', `${base}/withdraw`, { submission: r.withdrawId || '' }),
                  )
                }
              />
              {r.withdraw === 'locked' && <Text style={st.small}>{w('workbench.Row.cancelReviewLocked')}</Text>}
            </>
          )}
          {r.canAbandon && (
            <Button
              kind="danger"
              title={w('workbench.Row.abandon')}
              busy={busy === 'abandon'}
              onPress={() =>
                ask(abandonText(r), w('workbench.Row.abandon'), true, () =>
                  form('abandon', `${base}/claim`, { action: 'abandon' }),
                )
              }
            />
          )}
          {r.canFinalAbandon && (
            <View style={{ gap: 8 }}>
              <Button
                kind="danger"
                title={`${w('common.finalAbandon')} ${finalOpen ? '▴' : '▾'}`}
                onPress={() => setFinalOpen(v => !v)}
              />
              {finalOpen && (
                <View style={st.finalBox}>
                  <Text style={st.label}>{w('workbench.Row.reasonForFinalAbandon')}</Text>
                  <Input multiline maxLength={300} value={finalReason} onChangeText={setFinalReason} />
                  <Text style={st.small}>{w('workbench.Row.clientReadsReason')}</Text>
                  <Button
                    kind="danger"
                    title={w('workbench.Row.moveToFinalAbandonBox')}
                    disabled={!finalReason.trim()}
                    busy={busy === 'final'}
                    onPress={() =>
                      ask(w('workbench.Row.finalAbandonConfirm'), w('workbench.Row.moveToFinalAbandonBox'), true, () =>
                        form('final', `${base}/claim`, { action: 'final-abandon', reason: finalReason.trim() }),
                      )
                    }
                  />
                </View>
              )}
            </View>
          )}
          {menu.length > 0 && (
            <Button
              kind="ghost"
              small
              title={`⋯ ${w('common.moreActions')}`}
              style={{ alignSelf: 'flex-start' }}
              onPress={() => showMenu(w('common.moreActions'), undefined, menu, t.cancel)}
            />
          )}
        </View>

        {!!upMsg && !saved && (!canUpload || (r.state === 'review' && !replaceOpen) || r.claim === 'other') && (
          <Flash kind={upMsg.kind} text={upMsg.text} detail={upMsg.detail} />
        )}
        {saved?.checking && (!canUpload || r.claim === 'other') && (
          <View style={st.card}>
            <Button title={t.checkZip} busy={!!up} onPress={() => checkResult(saved)} />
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
                {replaceOpen && upload}
              </>
            ) : (
              <>
                {open && take && <Text style={st.upnote}>{w('workbench.Row.startingTheUploadClaimsThis')}</Text>}
                {upload}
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
  label: { fontSize: fs.sm, color: c.text2, ...type(600) },
  locked: { fontSize: fs.sm, color: c.muted, ...type(600) },
  taken: { fontSize: fs.sm, color: c.text2, lineHeight: 20, ...type(400) },
  upnote: { fontSize: fs.sm, color: c.text2, ...type(400) },
  summaryLink: { fontSize: fs.sm, color: c.ink, ...type(600) },
  pick: {
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.lineStrong,
    borderRadius: radius,
    paddingHorizontal: 12,
    backgroundColor: c.subtle,
  },
  pickBtn: { maxWidth: '55%', fontSize: fs.sm, color: c.ink, ...type(600) },
  pickName: { flex: 1, fontSize: fs.sm, color: c.muted, ...type(400) },
  pct: { fontSize: fs.xs, color: c.text2, ...type(600, true) },
  codeText: { color: c.text, ...type(600, true) },
  finalBox: {
    gap: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: c.badLine,
    backgroundColor: c.badSoft,
    borderRadius: radius,
  },
});
