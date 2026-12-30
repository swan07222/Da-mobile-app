// What is being sent and fetched goes on when its screen is left, and ends when the person signs out.
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { english } = require('./helpers/words.cjs');

class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}
const settle = () => new Promise(resolve => setImmediate(resolve));

function phone() {
  const p = { removed: [], leases: [], stopped: 0 };
  p.jobs = service('jobs', {
    './files': { discardUpload: uri => p.removed.push(uri) },
    './background': {
      beginTransfer: async (_ctrl, upload, recoverable) => {
        const lease = { upload, recoverable, shown: [] };
        p.leases.push(lease);
        return {
          progress: pct => lease.shown.push(pct),
          finish: unfinished => {
            lease.unfinished ??= unfinished ?? false;
          },
        };
      },
      stopTransfers: () => p.stopped++,
    },
  });
  return p;
}
const pick = (uri, over) => ({ uri, name: 'a.zip', size: 10, modified: 0, ...over });
const about = (id, over) => ({ id, upload: true, title: 'SHOT_1', name: 'a.zip', to: null, ...over });
const failed = e => ({ message: { kind: 'bad', text: e.message } });

test('a job runs once, tells how far it is, and stays until it was seen', async () => {
  const p = phone();
  const { runJob, jobs, onJobs, forgetJob } = p.jobs;
  let heard = 0;
  onJobs(() => heard++);
  let step;
  let end;
  const done = runJob(about('a', { picks: [pick('file:///1')] }), {
    awake: true,
    failed,
    step: s => {
      step = s;
      return new Promise(resolve => {
        end = resolve;
      });
    },
  });
  await settle();
  assert.equal(await runJob(about('a'), { awake: true, failed, step: async () => ({ message: null }) }), false);
  step.progress(0.254);
  step.progress(0.257);
  assert.equal(jobs()[0].pct, 25);
  assert.deepEqual(p.leases[0].shown, [25], 'the same number is not told twice');
  step.retry(5);
  assert.equal(jobs()[0].retryIn, 5);
  step.progress(0.258);
  assert.equal(jobs()[0].retryIn, undefined, 'it moves again');
  forgetJob('a');
  assert.equal(jobs().length, 1, 'one that runs cannot be dismissed');
  step.checking();
  assert.equal(jobs()[0].state, 'checking');
  assert.equal(p.leases[0].unfinished, false, 'Android may let go: everything is sent');
  end({ message: { kind: 'ok', text: 'done' } });
  assert.equal(await done, true);
  assert.equal(jobs()[0].state, 'over');
  assert.deepEqual(p.removed, []);
  const before = heard;
  forgetJob('a');
  assert.equal(heard, before + 1);
  assert.deepEqual(jobs(), []);
  assert.deepEqual(p.removed, ['file:///1'], 'the picked copy goes with the job');
});

test('one that failed keeps its files for the next try, and lets go of those that are not sent again', async () => {
  const p = phone();
  const { runJob, jobs } = p.jobs;
  const drop = async () => {
    throw new Error('network');
  };
  await runJob(about('a', { picks: [pick('file:///1'), pick('file:///2')] }), { awake: true, failed, step: drop });
  assert.equal(p.leases[0].unfinished, true);
  assert.equal(jobs()[0].message.text, 'network');
  assert.equal(jobs()[0].picks.length, 2);
  await runJob(about('a', { picks: [pick('file:///2')] }), {
    awake: true,
    failed,
    step: async () => ({ message: null }),
  });
  assert.deepEqual(p.removed, ['file:///1', 'file:///2'], 'nothing to say: it leaves the list, and its file with it');
  assert.deepEqual(jobs(), []);
});

test('signing out ends every job, tells nobody how it ended, and the next account starts with none', async () => {
  const p = phone();
  const { runJob, jobs, stopJobs } = p.jobs;
  let end;
  const done = runJob(about('a'), {
    awake: false,
    failed,
    step: s =>
      new Promise((resolve, reject) => {
        end = resolve;
        s.signal.addEventListener('abort', () => reject(new Error('stopped')));
      }),
  });
  await settle();
  assert.deepEqual(p.leases, [], 'a small file needs no notice');
  stopJobs();
  assert.deepEqual(jobs(), []);
  end({ message: { kind: 'ok', text: 'late' } });
  await done;
  assert.deepEqual(jobs(), []);
  assert.equal(p.stopped, 1);
});

test('only what takes long gets the notice that keeps Android from ending the app', () => {
  const { needsNotice } = phone().jobs;
  assert.deepEqual([undefined, 1000, 25 * 1024 * 1024].map(needsNotice), [true, false, true]);
});

// ---- a shot's own files

const task = { org: 'g1', id: 'T1', tab: 'todo', title: 'SHOT_1' };
const row = over => ({ id: 'T1', state: 'todo', claim: 'none', pkg: 'T1', zip: '', sub: null, ...over });

/** tasks/jobs.ts over the real jobs; upload, poll and download do what the test says */
function shots({ upload, poll, download, answer, status = 200, now } = {}) {
  const p = phone();
  p.journal = new Map();
  p.reports = [];
  p.fetched = 0;
  const target = { name: 'T1.zip', exists: false, whole: true };
  p.target = target;
  const api = {
    ApiError,
    sessionId: () => 1,
    checkSession() {},
    errorText: (e, network, other) => (e.status === 0 ? network : e.message !== e.code ? e.message : other),
    serverFailed: e => e.status >= 500,
    readJson: r => r.json(),
    request: async () => ({ ok: status < 400, status, json: async () => answer ?? { ok: true } }),
  };
  p.shots = service('tasks/jobs', {
    '../api': api,
    '../failure': service('failure', { './api': api, './i18n': english }),
    '../background': { waitForForeground: async () => true },
    '../diagnostics': { reportFailure: (area, e) => p.reports.push([area, e.message]) },
    '../fetchFile': {},
    '../files': {
      discardUpload: uri => p.removed.push(uri),
      localFile: () => target,
      matches: async file => file.whole,
    },
    '../format': service('format', { './i18n': { lang: 'en' } }),
    '../i18n': english,
    '../jobs': p.jobs,
    './download': {
      downloadZip: async (...args) => {
        p.fetched++;
        return download(...args);
      },
    },
    './transfers': {
      prepare: async (of, file) => ({ ...of, ...file, key: 'k', kind: 'upload', received: 0 }),
      restore: entry => ({ ...entry, uri: 'file:///kept' }),
      record: entry => p.journal.set(entry.key, { ...entry }),
      discard: entry => p.journal.delete(entry.key),
      lookup: (_of, kind) => [...p.journal.values()].find(x => x.kind === kind),
      startDownload: (of, name) => {
        const entry = { ...of, key: 'd', kind: 'download', name };
        p.journal.set('d', entry);
        return entry;
      },
    },
    './upload': { uploadResult: upload, pollReceipt: poll },
    './workbench': { findRow: async () => now?.() ?? null },
  });
  p.last = () => p.jobs.jobs()[0]?.message;
  return p;
}
const sent = async (_org, _id, _copy, _signal, onProgress, beforeFinish) => {
  onProgress({ received: 5, total: 10 });
  beforeFinish('u1');
  return { id: 'u1', state: 'queued' };
};

test("a finished ZIP is kept until the site has checked it, and the check's own words are shown", async () => {
  for (const [ok, text] of [
    [true, english.w('workbench.QuickUpload.uploadPassedPlain')],
    [false, `${english.t.zipRefused}\na.zip · 10 B`],
  ]) {
    const end = ok ? { state: 'done', ok } : { state: 'failed', ok, received: { pack: 0 } };
    const p = shots({ upload: sent, poll: async () => ({ ...end, text: '24 frames checked' }) });
    await p.shots.sendZip(task, pick('file:///picked'));
    assert.deepEqual(p.last(), { kind: ok ? 'ok' : 'bad', text, detail: '24 frames checked' });
    assert.equal(p.removed[0], 'file:///picked', 'its own copy is what is sent');
    assert.equal(p.journal.size, 0);
    assert.deepEqual(p.reports, []);
  }
  // the check broke off on the site, which still has the file: the same one can be sent again
  const broke = shots({
    upload: sent,
    poll: async () => ({ state: 'failed', ok: false, text: 'Please try again', received: { pack: 10 } }),
  });
  await broke.shots.sendZip(task, pick('file:///picked'));
  assert.deepEqual(broke.last(), { kind: 'bad', text: 'Please try again' });
  assert.equal(broke.journal.get('k').checking, undefined);
});

test('an upload that was cut off, stopped or not answered can go on, and is never sent twice', async () => {
  const cut = shots({
    upload: async (_org, _id, _copy, _signal, onProgress) => {
      onProgress({ received: 4, total: 10 });
      throw new ApiError(0, 'network');
    },
  });
  await cut.shots.sendZip(task, pick('file:///picked'));
  assert.equal(cut.last().text, english.w('workbench.QuickUpload.connectionLostResume', { pct: 40 }));
  assert.equal(cut.journal.get('k').received, 4);
  assert.deepEqual(cut.reports, [['upload', 'network']]);

  const stopped = shots({
    upload: async () => {
      stopped.jobs.stopJob('shot:g1/T1:up');
      throw new Error('Stopped');
    },
  });
  await stopped.shots.sendZip(task, pick('file:///picked'));
  assert.equal(stopped.last().text, english.w('workbench.QuickUpload.cancelledResume'));
  assert.deepEqual(stopped.reports, []);

  let polls = 0;
  const silent = shots({
    upload: sent,
    poll: async () => {
      polls++;
      if (polls === 1) throw new ApiError(0, 'network');
      return { state: 'done', ok: true, text: '' };
    },
  });
  await silent.shots.sendZip(task, pick('file:///picked'));
  assert.equal(silent.last().text, english.t.network);
  const entry = silent.journal.get('k');
  assert.equal(entry.checking, 'u1', 'written down before the answer');
  await silent.shots.checkZip(entry);
  assert.equal(silent.last().kind, 'ok');
  assert.equal(silent.journal.size, 0);

  // the site does not know of the upload any more: the copy kept here can be sent again
  const forgotten = shots({
    upload: sent,
    poll: async () => {
      throw new ApiError(404, 'not-found');
    },
  });
  await forgotten.shots.sendZip(task, pick('file:///picked'));
  assert.equal(forgotten.last().kind, 'warn');
  assert.equal(forgotten.journal.size, 1);
  assert.equal(forgotten.journal.get('k').checking, undefined);
});

test('what stops a download is said before anything is fetched, with the guide to read first', async () => {
  const p = shots({ answer: { ok: false, error: 'Read the guide first.', guide: 'pr-shots' } });
  await p.shots.fetchZip(task, row(), false);
  assert.deepEqual(p.last(), { kind: 'bad', text: 'Read the guide first.', guide: 'pr-shots' });
  assert.equal(p.fetched, 0);
  assert.equal(p.journal.size, 0);
});

test('the ZIP on the phone is used while it is the right one; taking it again, or another state, fetches it', async () => {
  const p = shots({ download: async () => p.target });
  p.target.exists = true;
  await p.shots.fetchZip(task, row({ claim: 'mine' }), false);
  assert.equal(p.fetched, 0);
  assert.equal(p.jobs.jobs()[0].file, p.target);
  await p.shots.fetchZip(task, row({ claim: 'mine' }), true);
  assert.equal(p.fetched, 1);
  await p.shots.fetchZip(task, row(), false);
  assert.equal(p.fetched, 2, 'a free shot is taken by the download');
  p.target.whole = false;
  await p.shots.fetchZip(task, row({ claim: 'mine' }), false);
  assert.equal(p.fetched, 3);
});

test('a download that ends early stays in the profile, and a full phone is said', async () => {
  const full = shots({
    download: async () => {
      throw new Error('write failed: ENOSPC');
    },
  });
  await full.shots.fetchZip(task, row(), false);
  assert.equal(full.last().text, english.t.storageError);
  assert.equal(full.journal.size, 1);
  const stopped = shots({
    download: async () => {
      stopped.jobs.stopJob('shot:g1/T1:zip');
      throw new Error('Cancelled');
    },
  });
  await stopped.shots.fetchZip(task, row(), false);
  assert.deepEqual(stopped.last(), { kind: 'warn', text: english.t.pendingZip });
});

// ---- room on the phone

const DAY = 24 * 3600_000;
function kept(folders, states) {
  const p = { gone: [], asked: 0, session: 1, running: [] };
  p.zips = service('tasks/zips', {
    '../api': {
      sessionId: () => p.session,
      checkSession(id) {
        if (id !== p.session) throw new Error('Session changed');
      },
      api: async path => {
        p.asked++;
        assert.equal(path, '/g1/work/live.json');
        if (!states) throw new ApiError(0, 'network');
        return states;
      },
    },
    '../files': {
      keptFolders: folder =>
        folder.length === 1
          ? [{ name: 'g1', size: folders.reduce((n, x) => n + x.size, 0), newest: 0 }]
          : folders.filter(x => !p.gone.includes(x.name)),
      pruneKept: (folder, keep) => {
        assert.equal(keep, null);
        p.gone.push(folder[2]);
      },
    },
    '../jobs': { jobs: () => p.running },
    './jobs': { shotJobs: (org, id) => `shot:${org}/${id}:` },
  });
  return p;
}

test('ZIPs go once nobody needs them: approved, out of the group, or a month old', async () => {
  const now = 100 * DAY;
  const zip = (name, days = 1) => ({ name, size: 100, newest: now - days * DAY });
  const folders = [zip('todo'), zip('fix'), zip('approved'), zip('final'), zip('gone'), zip('old', 40), zip('busy')];
  const states = {
    taskIds: ['todo', 'fix', 'approved', 'final', 'old', 'busy'],
    states: { fix: 'fix', approved: 'approved', final: 'final', busy: 'approved' },
  };
  const p = kept(folders, states);
  p.running = [{ id: 'shot:g1/busy:zip', state: 'running' }];
  assert.equal(p.zips.zipSpace(), 700);
  await p.zips.tidyZips(now);
  assert.deepEqual(p.gone.sort(), ['approved', 'final', 'gone', 'old']);
  await p.zips.tidyZips(now + 3600_000);
  assert.equal(p.asked, 1, 'not again within some hours');
  p.session = 2;
  await p.zips.tidyZips(now + 3600_000);
  assert.equal(p.asked, 2, 'another account has its own');

  const offline = kept(folders);
  await offline.zips.tidyZips(now);
  assert.deepEqual(offline.gone, ['old'], 'without an answer only the old ones go');
  offline.running = [{ id: 'shot:g1/busy:zip', state: 'running' }];
  offline.zips.removeZips();
  assert.deepEqual(offline.gone.sort(), ['approved', 'final', 'fix', 'gone', 'old', 'todo']);
});

test('a download that was cut off goes on from the profile, but takes nothing that is not theirs any more', async () => {
  const cut = { ...task, key: 'd', kind: 'download', name: 'T1.zip' };
  const mine = shots({ download: async () => mine.target, now: () => ({ row: row({ claim: 'mine' }) }) });
  mine.journal.set('d', cut);
  await mine.shots.continueZip(cut);
  assert.equal(mine.fetched, 1);
  assert.equal(mine.jobs.jobs()[0].file, mine.target);
  assert.equal(mine.journal.size, 0);

  for (const now of [null, row(), row({ claim: 'other' }), row({ claim: 'mine', state: 'review' })]) {
    const p = shots({ now: () => now && { row: now } });
    p.journal.set('d', cut);
    await p.shots.continueZip(cut);
    assert.equal(p.fetched, 0);
    assert.deepEqual(p.last(), { kind: 'warn', text: english.t.zipNotNeeded });
    assert.equal(p.journal.size, 0);
  }

  const offline = shots({
    now: () => {
      throw new ApiError(0, 'network');
    },
  });
  offline.journal.set('d', cut);
  await offline.shots.continueZip(cut);
  assert.equal(offline.last().text, english.t.network);
  assert.equal(offline.journal.size, 1, 'to be tried again');
});

test('the site failing is not the shot being refused', async () => {
  const p = shots({ status: 503, answer: {} });
  await p.shots.fetchZip(task, row({ claim: 'mine' }), false);
  assert.equal(p.last().text, english.t.serverError);
});

test('what was said of a shot goes when it is not so any more', async () => {
  const passed = async () => ({ state: 'done', ok: true, text: '' });
  const p = shots({
    upload: sent,
    poll: passed,
    download: async () => {
      throw new ApiError(0, 'network');
    },
  });
  await p.shots.fetchZip(task, row({ claim: 'mine' }), false);
  await p.shots.sendZip(task, pick('file:///picked'));
  const kinds = () => p.jobs.jobs().map(j => j.message.kind);
  assert.deepEqual(kinds().sort(), ['bad', 'ok']);
  p.shots.forgetOutdated('g1', row({ claim: 'mine', state: 'review' }));
  assert.deepEqual(kinds(), ['ok'], 'handed in: the failed download is no news');
  assert.equal(p.journal.size, 0, 'and there is none to go on with');
  p.shots.forgetOutdated('g1', row({ claim: 'mine', state: 'fix' }));
  assert.deepEqual(kinds(), [], 'sent back: "passed the checks" would read as if it still stood');
});
