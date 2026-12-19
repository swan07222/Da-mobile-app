// One shot, as its row on the website's workbench opens (website areas/workbench/Row.tsx, QuickUpload.tsx): the status, who is
// responsible, length and pay, the one main deadline, the next step, the reviewer's note with the marked frames and the
// appeal; the same actions (claim and download, deliverable, release, cancel review, abandon, final abandon and the ⋯ menu)
// and the upload of the finished ZIP with the site's own messages (resumable: src/upload.ts). Downloads come to the phone,
// then open or share (src/files.ts). Everything goes through the workbench's own addresses with the app's sign-in.
import { useHeaderHeight } from '@react-navigation/elements';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, errorText, postForm, request } from '../api';
import { download, localFile, share } from '../files';
import { fmtBytes, fmtTime } from '../format';
import { t, w } from '../i18n';
import { WorkTab } from '../notify';
import { c, fs, r as radius, type } from '../theme';
import { Button, Empty, Flash, Input, KeyboardScreen, menu as showMenu, MenuItem, Progress } from '../ui';
import { Stopped, uploadResult, uploadState } from '../upload';
import { abandonText, Deadline, halfWhy, loadWork, memberOf, MetaLine, NextStep, releaseFixText, releaseText, ReviewNote, RowData, SubLine, TAB_ORDER, TitleLine, useNow } from '../work';

/** The shot's row as the workbench shows it now: in the tab it was in, else in another (it may have moved on) */
async function findRow(org: string, id: string, tab: WorkTab): Promise<{ row: RowData; tab: WorkTab } | null> {
  for (const which of [tab, ...TAB_ORDER.filter((x) => x !== tab)]) {
    try {
      const d = await loadWork(org, which, `?find=${encodeURIComponent(id)}`);
      const row = d.rows.find((r) => r.id === id);
      if (row) return { row, tab: which };
    } catch (e) {
      if (which === tab) throw e;
    }
  }
  return null;
}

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
  const [up, setUp] = useState<{ pct: number } | null>(null);
  const [upMsg, setUpMsg] = useState<Msg | null>(null);
  const [appeal, setAppeal] = useState('');
  const [appealOpen, setAppealOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [finalOpen, setFinalOpen] = useState(false);
  const [finalReason, setFinalReason] = useState('');
  const stop = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const now = useNow();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  useEffect(() => () => { alive.current = false; stop.current?.abort(); }, []);

  const load = useCallback(async () => {
    try {
      const found = await findRow(org, id, tab);
      if (!alive.current) return;
      if (!found) { setGone(true); return; }
      setGone(false);
      setRow(found.row);
      setTab(found.tab);
      setError('');
      const f = localFile(`tasks/${org}`, found.row.zip || `${found.row.pkg}.zip`, true);
      setLocal(f.exists ? f : null);
    } catch (e) {
      if (alive.current) setError(errorText(e, t.network, t.error));
    }
  }, [org, id, tab]);
  useEffect(() => { load(); }, []);

  const base = `/${encodeURIComponent(org)}/work/tasks/${encodeURIComponent(id)}`;
  const say = (m: Msg | null) => { if (alive.current) setMsg(m); };

  async function act(name: string, step: () => Promise<void>) {
    setBusy(name);
    say(null);
    try { await step(); } catch (e) { say({ kind: 'bad', text: errorText(e, t.network, t.error) }); }
    if (alive.current) setBusy('');
  }
  const ask = (text: string, ok: string, danger: boolean, then: () => void) => Alert.alert('', text, [
    { text: t.cancel, style: 'cancel' }, { text: ok, style: danger ? 'destructive' : 'default', onPress: then },
  ]);
  /** A workbench form (claim, withdraw, appeal): the site's answer (?msg / ?err) shown at the top, the shot read again */
  const form = (name: string, path: string, fields: Record<string, string>) => act(name, async () => {
    const res = await postForm(`${path}${path.includes('?') ? '&' : '?'}tab=${tab}`, fields);
    say({ kind: 'ok', text: res.ok || t.submitted });
    await load();
  });

  /** A download of the shot (task ZIP, deliverable, comparison…): checked first like the site (can-download), then shared */
  async function fetchFile(path: string, name: string, task: boolean) {
    say(null);
    setDl({ name, pct: 0 });
    try {
      if (task) {
        // the same check the website makes first: may this person download it now (it takes the shot when nobody has it)
        const can = await request(`${base}/can-download.json`);
        const b = await can.json().catch(() => ({}));
        if (!can.ok || b.ok === false) {
          if (b.gone) setGone(true);
          throw new Error(typeof b.error === 'string' ? b.error : w('page.org-work.downloadNotPossible'));
        }
      }
      const f = await download(`${base}/${path}`, localFile(`tasks/${org}`, name, task), (p) => alive.current && setDl({ name, pct: Math.floor(p * 100) }));
      if (!alive.current) return;
      if (task) { setLocal(f); load(); }
      setDl(null);
      await share(f, name);
    } catch (e: any) {
      say({ kind: 'bad', text: e instanceof Error && e.message && !(e instanceof ApiError) ? e.message : errorText(e, t.network, w('page.org-work.downloadFailedTryAgain')) });
    }
    if (alive.current) setDl(null);
  }

  async function choose() {
    const res = await DocumentPicker.getDocumentAsync({ type: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream', '*/*'], copyToCacheDirectory: true });
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    if (!/\.zip$/i.test(a.name)) { setUpMsg({ kind: 'bad', text: w('workbench.QuickUpload.notAZipFile', { name: a.name }) }); return; }
    setUpMsg(null);
    setPick({ uri: a.uri, name: a.name, size: a.size || 0, modified: a.lastModified || 0 });
  }

  async function send() {
    if (!pick || up) return;
    const ctrl = new AbortController();
    stop.current = ctrl;
    setUpMsg(null);
    setUp({ pct: 0 });
    let done = 0;
    let sent = false;
    const total = pick.size || 1;
    try {
      const end = await uploadResult(org, id, pick, ctrl.signal, (p) => {
        if (!alive.current) return;
        done = p.received;
        setUp({ pct: p.total ? Math.min(99, Math.floor((p.received / p.total) * 100)) : 0 });
        if (p.retryIn) setUpMsg({ kind: 'warn', text: w('workbench.QuickUpload.droppedWaiting', { s: p.retryIn }) });
        else if (p.resumedFrom) setUpMsg({ kind: 'ok', text: w('workbench.QuickUpload.resuming', { done: fmtBytes(p.resumedFrom), total: fmtBytes(p.total) }) });
        else setUpMsg((m) => (m?.kind === 'warn' ? null : m));
      });
      // only waiting for or in its check, or done and passed, is good; the check runs on the server: asked again while open
      let state: { state: string; ok?: boolean; text?: string } = end;
      sent = true;
      if (alive.current) { setUp({ pct: 100 }); setUpMsg({ kind: 'ok', text: w('workbench.QuickUpload.receivedChecking') }); setPick(null); }
      for (let i = 0; i < 120 && alive.current && (state.state === 'queued' || state.state === 'checking'); i++) {
        await new Promise((res) => setTimeout(res, 5000));
        try { state = await uploadState(org, id, end.id); } catch { /* asked again */ }
      }
      const waiting = state.state === 'queued' || state.state === 'checking';
      const good = waiting || (state.state === 'done' && Boolean(state.ok));
      const said = waiting ? w('workbench.QuickUpload.receivedChecking') : good ? w('workbench.QuickUpload.uploadPassedPlain') : w('workbench.QuickUpload.uploadRefusedPlain');
      if (alive.current) setUpMsg({ kind: good ? 'ok' : 'bad', text: said, detail: waiting ? '' : state.text || '' });
      load();
    } catch (e) {
      const http = (status: number) => w('workbench.QuickUpload.uploadFailedHttp', { status });
      const text = e instanceof Stopped ? w('workbench.QuickUpload.cancelledResume')
        : e instanceof ApiError ? ((e.message !== e.code ? e.message : '') || (e.status === 401 ? w('workbench.QuickUpload.signInAgain') : e.status ? http(e.status)
          : w('workbench.QuickUpload.connectionLostResume', { pct: Math.floor((done / total) * 100) })))
          : w('workbench.QuickUpload.theConnectionDroppedTryAgain');
      if (alive.current) setUpMsg({ kind: e instanceof Stopped ? 'warn' : 'bad', text });
    } finally {
      stop.current = null;
      if (alive.current) setUp(null);
      // the picker's copy in the app's cache is not needed once it went up; after a stop or a failure it is kept, so
      // Submit again carries on from the last piece (Android: …/cache/…, iPhone: …/Library/Caches/…)
      if (sent) { try { const f = new File(pick.uri); if (f.exists && pick.uri.startsWith(Paths.cache.uri)) f.delete(); } catch { /* left for the phone to clear */ } }
    }
  }

  if (!row) {
    if (gone) return <Empty title={w('workbench.Row.thisTaskIsNoLonger')} text={w('workbench.Row.theDispatcherRemovedItOr')} action={w('common.refresh')} onAction={load} />;
    return error ? <Empty title={error} action={t.retry} onAction={load} /> : <Empty busy />;
  }
  const r = row;
  const open = r.state === 'todo' || r.state === 'fix';
  const canUpload = r.state !== 'approved' && r.state !== 'final' && !r.trialOf;
  const take = r.claim === 'none';
  const canRelease = open && r.claim === 'mine';
  const zipName = r.zip || `${r.pkg}.zip`;

  const appealBox = r.canAppeal && (
    <View style={{ marginTop: 10 }}>
      <Pressable onPress={() => setAppealOpen((v) => !v)}><Text style={st.summaryLink}>{appealOpen ? '▾' : '▸'} {w('workbench.Row.disagreeAskAnotherReviewerTo')}</Text></Pressable>
      {appealOpen && (
        <View style={{ gap: 8, marginTop: 8 }}>
          <Text style={st.small}>{w('workbench.Row.appealPausesClock')}</Text>
          <Input multiline maxLength={500} value={appeal} onChangeText={setAppeal} placeholder={w('workbench.Row.whyYouDisagreeEG')} accessibilityLabel={w('workbench.Row.whyYouDisagree')} />
          <Button kind="ghost" title={w('workbench.Row.askForASecondCheck')} busy={busy === 'appeal'} disabled={!appeal.trim()}
            onPress={() => form('appeal', `${base}/appeal`, { reason: appeal.trim() }).then(() => setAppeal(''))} style={{ alignSelf: 'flex-start' }} />
          <Text style={st.small}>{w('workbench.Row.oncePerVersionYouCan')}</Text>
        </View>
      )}
    </View>
  );

  // the ⋯ menu of the row
  const menu: MenuItem[] = [];
  if (r.sub?.mine && r.state === 'fix') menu.push({ text: w('workbench.Row.myLastUpload'), onPress: () => fetchFile('result', r.sub!.name, false) });
  if (r.sub?.comparison && r.state !== 'fix') {
    menu.push({ text: 'comparison.mp4', onPress: () => fetchFile('comparison', `${r.code || r.id}-comparison.mp4`, false) });
    if (r.sub.mine) menu.push({ text: '.sha256', onPress: () => fetchFile('sha256', `${r.sub!.name}.sha256`, false) });
  }
  if (canRelease && r.state !== 'todo') menu.push({ text: w('workbench.Row.release'), onPress: () => ask(releaseFixText(r), w('workbench.Row.release'), false, () => form('release', `${base}/claim`, { action: 'release' })) });

  const upload = (
    <View style={{ gap: 8 }}>
      <Pressable onPress={choose} disabled={!!up} style={({ pressed }) => [st.pick, pick && { borderColor: c.ink }, pressed && { backgroundColor: c.hover }]}>
        <Text style={st.pickBtn}>{w('workbench.QuickUpload.choosePack')}</Text>
        <Text style={st.pickName} numberOfLines={1}>{pick ? `${pick.name} · ${fmtBytes(pick.size)}` : w('workbench.QuickUpload.notChosen')}</Text>
      </Pressable>
      <Button title={r.state !== 'todo' ? w('workbench.QuickUpload.submitFix') : w('workbench.QuickUpload.submit')} disabled={!pick || !!up} onPress={send} />
      {!pick && !up && <Text style={st.small}>{w('workbench.QuickUpload.chooseThePackFirst')}</Text>}
      {up && (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}><Progress pct={up.pct} /></View>
            <Text style={st.pct}>{up.pct}%</Text>
          </View>
          {up.pct < 100 && <Button kind="danger" small title={t.stop} onPress={() => stop.current?.abort()} style={{ alignSelf: 'flex-start' }} />}
        </View>
      )}
      {!!upMsg && <Flash kind={upMsg.kind} text={upMsg.text} detail={upMsg.detail ? `${w('workbench.QuickUpload.details')}: ${upMsg.detail}` : undefined} />}
      <Text style={st.small}>{w('workbench.QuickUpload.onlyTheZipIsChecked')} <Text style={st.codeText}>{zipName}</Text>{w('workbench.QuickUpload.packItYourselfAndCheckIt')} {w('workbench.QuickUpload.resumeHint')}</Text>
    </View>
  );

  return (
    <KeyboardScreen offset={headerHeight}>
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom, gap: 12 }} keyboardShouldPersistTaps="handled">
      {!!msg && <Flash kind={msg.kind} text={msg.text} />}
      <View style={[st.card, { borderLeftWidth: 3, borderLeftColor: r.state === 'fix' ? c.red : r.state === 'todo' ? c.lineStrong : c.ink }]}>
        <TitleLine r={r} now={now} />
        <MetaLine r={r} />
        {r.halfPay && r.payMinor !== null && !r.test && !!halfWhy(r) && <Text style={st.small}>{halfWhy(r)}</Text>}
        {r.state === 'fix' && <ReviewNote r={r} base={base}>{appealBox}</ReviewNote>}
        <Deadline r={r} now={now} />
        <NextStep r={r} now={now} />
        {r.state !== 'fix' && <ReviewNote r={r} base={base}>{appealBox}</ReviewNote>}
        <SubLine r={r} />
        {!!r.refused && (
          <Flash kind="bad" text={w(r.state === 'review' ? 'workbench.Row.replacementRefusedAt' : 'workbench.Row.uploadRefusedAt', { time: fmtTime(r.refused.at) })}
            detail={r.refused.text ? `${w('workbench.QuickUpload.details')}: ${r.refused.text}` : undefined} />
        )}
      </View>

      {/* the actions: one main one, then the others (Row.tsx Actions) */}
      <View style={st.card}>
        {dl && (
          <View style={{ gap: 6 }}>
            <Text style={st.small} numberOfLines={1}>{t.downloading} {dl.name}</Text>
            <Progress pct={dl.pct} />
          </View>
        )}
        {open && r.claim === 'other' && (
          <>
            <Text style={st.locked}>{w('workbench.Row.isResponsible', { name: memberOf(r) })}</Text>
            {!!r.rejected && <Button kind="ghost" title={w('workbench.Row.downloadRejectedUpload')} disabled={!!dl} onPress={() => fetchFile('repair-download', r.rejected, false)} />}
          </>
        )}
        {open && r.claim !== 'other' && !r.trialOf && (
          <>
            {local && !take && <Button kind="ghost" title={`${t.openZip} · ${zipName}`} onPress={() => share(local, zipName).catch(() => say({ kind: 'bad', text: t.error }))} />}
            <Button kind={take ? 'primary' : 'ghost'} disabled={!!dl}
              title={take ? w('workbench.Row.claimDownload') : r.rejected ? w('workbench.Row.downloadRejectedUpload') : r.state === 'fix' ? w('workbench.Row.starterZip') : w('common.download')}
              onPress={() => fetchFile('download', zipName, true)} />
            {take && <Text style={st.small}>{w('workbench.Row.downloadingMakesYouResponsibleFor')}</Text>}
          </>
        )}
        {r.sub?.mine && r.state !== 'fix' && <Button kind="ghost" title={w('workbench.Row.deliverable')} disabled={!!dl} onPress={() => fetchFile('result', r.sub!.name, false)} />}
        {canRelease && r.state === 'todo' && (
          <Button kind="ghost" title={w('workbench.Row.release')} busy={busy === 'release'} onPress={() => ask(releaseText(r), w('workbench.Row.release'), false, () => form('release', `${base}/claim`, { action: 'release' }))} />
        )}
        {r.state === 'review' && !!r.withdraw && (
          <>
            <Button kind="ghost" title={w('workbench.Row.cancelReview')} disabled={r.withdraw === 'locked'} busy={busy === 'withdraw'}
              onPress={() => ask(w('workbench.Row.cancelReviewConfirm'), w('workbench.Row.withdrawUpload'), false, () => form('withdraw', `${base}/withdraw`, { submission: r.withdrawId || '' }))} />
            {r.withdraw === 'locked' && <Text style={st.small}>{w('workbench.Row.cancelReviewLocked')}</Text>}
          </>
        )}
        {r.canAbandon && (
          <Button kind="danger" title={w('workbench.Row.abandon')} busy={busy === 'abandon'} onPress={() => ask(abandonText(r), w('workbench.Row.abandon'), true, () => form('abandon', `${base}/claim`, { action: 'abandon' }))} />
        )}
        {r.canFinalAbandon && (
          <View style={{ gap: 8 }}>
            <Button kind="danger" title={`${w('common.finalAbandon')} ${finalOpen ? '▴' : '▾'}`} onPress={() => setFinalOpen((v) => !v)} />
            {finalOpen && (
              <View style={st.finalBox}>
                <Text style={st.label}>{w('workbench.Row.reasonForFinalAbandon')}</Text>
                <Input multiline maxLength={300} value={finalReason} onChangeText={setFinalReason} />
                <Text style={st.small}>{w('workbench.Row.clientReadsReason')}</Text>
                <Button kind="danger" title={w('workbench.Row.moveToFinalAbandonBox')} disabled={!finalReason.trim()} busy={busy === 'final'}
                  onPress={() => ask(w('workbench.Row.finalAbandonConfirm'), w('workbench.Row.moveToFinalAbandonBox'), true, () => form('final', `${base}/claim`, { action: 'final-abandon', reason: finalReason.trim() }))} />
              </View>
            )}
          </View>
        )}
        {menu.length > 0 && (
          <Button kind="ghost" small title={`⋯ ${w('common.moreActions')}`} style={{ alignSelf: 'flex-start' }}
            onPress={() => showMenu(w('common.moreActions'), undefined, menu, t.cancel)} />
        )}
      </View>

      {canUpload && (
        <View style={st.card}>
          {r.claim === 'other' ? (
            <Text style={st.taken}>{w('workbench.Row.takenByOnlyTheyCan', { name: memberOf(r) }).replace(/<\/?strong>/g, '')}</Text>
          ) : r.state === 'review' ? (
            <>
              <Pressable onPress={() => setReplaceOpen((v) => !v)}><Text style={st.summaryLink}>{replaceOpen ? '▾' : '▸'} {w('workbench.Row.foundAMistakeUploadA')}</Text></Pressable>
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
  pick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderWidth: 1, borderStyle: 'dashed', borderColor: c.lineStrong, borderRadius: radius, paddingHorizontal: 12, backgroundColor: c.subtle },
  pickBtn: { fontSize: fs.sm, color: c.ink, ...type(600) },
  pickName: { flex: 1, fontSize: fs.sm, color: c.muted, ...type(400) },
  pct: { fontSize: fs.xs, color: c.text2, ...type(600, true) },
  codeText: { color: c.text, ...type(600, true) },
  finalBox: { gap: 8, padding: 12, borderWidth: 1, borderColor: c.badLine, backgroundColor: c.badSoft, borderRadius: radius },
});
