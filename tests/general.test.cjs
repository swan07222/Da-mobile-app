// The tasks of a general project: handing in, what the site's checks say, and taking the next one.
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
const json = (body, status = 200, url = '') => ({ status, ok: status < 400, url, json: async () => body });

/** answers: what the site says to each request, in order (a function may throw); page: the task's page */
function general({ answers = [], page = async () => ({ props: { item: {}, versions: [] } }), pieces } = {}) {
  const p = { asked: [], reports: [], sent: 0, now: [], steps: 0 };
  p.jobs = service('jobs', {
    './files': { discardUpload() {} },
    './background': { beginTransfer: async () => ({ progress: x => p.now.push(x), finish() {} }), stopTransfers() {} },
  });
  p.general = service(
    'tasks/general',
    {
      '../api': {
        ApiError,
        page,
        postForm: async (path, fields) => {
          p.asked.push([path, fields]);
          return { ok: 'claimed' };
        },
        readJson: r => r.json(),
        request: async (path, init) => {
          p.asked.push([path, init]);
          const next = answers.shift();
          return typeof next === 'function' ? next() : next;
        },
      },
      '../background': { waitForForeground: async () => true },
      '../diagnostics': { reportFailure: (area, e) => p.reports.push([area, e.message]) },
      '../i18n': english,
      '../jobs': p.jobs,
      '../live': { stepped: () => p.steps++ },
      '../notify': {
        routeOf: path =>
          path.startsWith('/') ? { name: /items/.test(path) ? 'Item' : 'Task', params: { path } } : null,
      },
      './upload': {
        sendForTask:
          pieces ??
          (async (item, file, _signal, onProgress) => {
            assert.equal(item, 'A 1');
            onProgress({ received: file.size, total: file.size });
            return `up-${file.name}`;
          }),
      },
    },
    { setTimeout: f => setImmediate(f), clearTimeout() {} },
  );
  p.handIn = (files, version = 0) =>
    p.general.handIn(
      { id: 'A 1', name: 'A1 · Cats', version },
      files,
      { note: 'a & b', body: '', link: '' },
      () => p.sent++,
    );
  p.last = () => p.jobs.jobs()[0]?.message;
  return p;
}
const file = (name, size) => ({ uri: 'file:///' + name, name, size, modified: 0 });
const lost = () => {
  throw new ApiError(0, 'network');
};

test('a hand-in sends its files, then the hand-in itself, and says what became of it', async () => {
  const p = general({ answers: [json({ ok: true, status: 'submitted' })] });
  await p.handIn([file('one.png', 30), file('two.png', 10)]);
  assert.deepEqual(p.now, [75, 100], 'the files count together');
  const [path, init] = p.asked[0];
  assert.equal(path, '/work/items/A%201/submit');
  assert.equal(init.headers.Accept, 'application/json');
  const sent = new URLSearchParams(init.body);
  assert.deepEqual(sent.getAll('uploads'), ['up-one.png', 'up-two.png']);
  assert.equal(sent.get('note'), 'a & b');
  assert.equal(p.sent, 1, 'what was written can go');
  assert.equal(p.steps, 1, 'the badges are read again');
  assert.deepEqual(p.last(), { kind: 'ok', text: english.w('work.said.handedIn') });

  const direct = general({ answers: [json({ ok: true, status: 'approved' })] });
  await direct.handIn([]);
  assert.equal(direct.last().text, english.w('work.said.doneNow'), 'a project without a review');
});

test('a large file is checked in the background: asked for until the answer is there, through a lost connection', async () => {
  const p = general({
    answers: [
      json({ job: 'j/1' }, 202),
      json({ job: 'j/1' }, 202),
      lost,
      json(undefined, 502),
      json({ ok: false, errors: ['one.png: 100 px wide', 'one.png: no code'] }, 422),
    ],
  });
  await p.handIn([file('one.png', 30)]);
  assert.deepEqual(
    p.asked.slice(1).map(x => x[0]),
    Array(4).fill('/work/jobs/j%2F1'),
  );
  assert.equal(p.last().kind, 'bad');
  assert.deepEqual(p.last().text.split('\n• ').slice(1), ['one.png: 100 px wide', 'one.png: no code']);
  assert.deepEqual([p.sent, p.steps], [0, 0]);
  assert.equal(p.jobs.jobs()[0].picks.length, 1, 'the files are there for the next try');
});

test('a hand-in that arrived although its answer was lost is not sent again', async () => {
  const page = newest => async () => ({ props: { item: { status: 'submitted' }, versions: [{ version: newest }] } });
  const arrived = general({ answers: [lost], page: page(3) });
  await arrived.handIn([file('one.png', 30)], 2);
  assert.equal(arrived.sent, 1);
  assert.equal(arrived.last().kind, 'ok');
  const not = general({ answers: [lost], page: page(2) });
  await not.handIn([file('one.png', 30)], 2);
  assert.equal(not.sent, 0);
  assert.equal(not.last().text, english.t.handInFailed);
  assert.deepEqual(not.reports, [['upload', 'network']]);
});

test("the site's reason is shown; stopping says that it can go on", async () => {
  const refused = general({ answers: [json({ error: 'The deadline has passed.' }, 409)] });
  await refused.handIn([file('one.png', 30)]);
  assert.equal(refused.last().text, 'The deadline has passed.');
  const stopped = general({
    pieces: async () => {
      stopped.jobs.stopJob('item:A 1:up');
      throw new Error('Stopped');
    },
  });
  await stopped.handIn([file('one.png', 30)]);
  assert.deepEqual(stopped.last(), { kind: 'warn', text: english.w('workbench.QuickUpload.cancelledResume') });
  assert.deepEqual(stopped.asked, []);
});

test('the next task is where the site sends to, or its reason why there is none', async () => {
  const at = async (url, status = 200, project = 'pr 1') => {
    const p = general({
      answers: [json({}, status, url)],
      page: async () => ({ props: { production: { id: project } } }),
    });
    const { to, elsewhere } = await p.general.nextTask('pr 1', 'A1');
    return [to, p.asked[0], elsewhere];
  };
  const [next, [asked, init], away] = await at('https://x.test/work/items/A2?ok=claimed');
  assert.deepEqual(next, {
    name: 'Item',
    params: { path: '/work/items/A2?ok=claimed', said: english.w('work.said.claimed') },
  });
  assert.equal(away, false);
  // one they had already in another project, a shot of a work group: they are asked before it opens
  assert.equal((await at('https://x.test/work/items/B1', 200, 'other'))[2], true);
  assert.equal((await at('https://x.test/g1/work?open=T1'))[2], true);
  // one they had already: nothing was done, so nothing is said
  assert.equal((await at('https://x.test/work/items/A3'))[0].params.said, '');
  assert.equal((await at('https://x.test/g1/work?open=T1'))[0].name, 'Task');
  assert.equal(asked, '/work/next');
  assert.equal(init.body, 'production=pr%201&after=A1');
  await assert.rejects(at('https://x.test/work?production=pr&err=Nothing+is+free%21'), { message: 'Nothing is free!' });
  await assert.rejects(at('https://x.test/work/next', 503), { status: 503 });
});

test('a task that came back says who sent it and why', () => {
  const { whyBack } = general().general;
  const { w } = english;
  const review = { ok: false, reasons: ['blurred'], note: 'The rim is missing.' };
  const task = (status, reviews, back) => ({
    item: { status },
    versions: [{ reviews }],
    ...(back === undefined ? {} : { back }),
  });
  assert.equal(
    whyBack(task('returned', [], { from: 'client', note: 'Darker, please.' })),
    `${w('work.back.client')} Darker, please.`,
  );
  assert.equal(
    whyBack(task('doing', [], { from: 'reopened', note: 'Once more' })),
    `${w('work.back.reopened')} Once more`,
  );
  assert.equal(
    whyBack(task('returned', [], { from: 'review', note: '' })),
    `${w('page.work-item.toFix')} ${w('page.work-item.seeMarks')}`,
  );
  assert.equal(whyBack(task('submitted', [review], null)), '');
  // a site from before says it only with the last review
  assert.equal(whyBack(task('returned', [review])), `${w('page.work-item.toFix')} blurred · The rim is missing.`);
  assert.equal(whyBack(task('submitted', [review])), '');
  assert.equal(whyBack({ item: { status: 'todo' }, versions: [] }), '');
});

test('a step says what the site said, and the rules and terms read as sentences', async () => {
  const p = general();
  assert.equal(await p.general.itemStep('A 1', 'claim'), english.w('work.said.claimed'));
  assert.deepEqual(p.asked[0], ['/work/items/A%201/claim', {}]);
  const none = { min: 0, max: 0, types: [], names: [], nameHasCode: false, size: [null, null], seconds: [null, null] };
  assert.deepEqual(p.general.ruleLines({ ...none, maxMB: null, fps: null }), []);
  const lines = p.general.ruleLines({
    ...none,
    min: 1,
    max: 3,
    types: ['png', 'jpg'],
    maxMB: 20,
    nameHasCode: true,
    names: ['{code}.png'],
    size: [640, 480],
    fps: 24,
    seconds: [2, null],
  });
  assert.equal(lines.length, 9);
  assert.ok(lines.some(x => x.includes('png, jpg')) && lines.at(-1).includes('≥ 2'));
  assert.doesNotMatch(lines.join(' '), /page\.|undefined|null|\{(?!code)/);
  const terms = { take: 'open', rounds: 1, workHours: 48, fileTypes: ['png'], pay: 'item', rate: 250 };
  const said = p.general.termLines(terms, fen => `¥${fen / 100}`);
  assert.equal(said.length, 4);
  assert.match(said.at(-1), /¥2\.5$/);
  assert.doesNotMatch(said.join(' '), /work\.|undefined|\{/);
  assert.equal(p.general.itemsPath('pr 1', 'mine', 2, 3), '/work?production=pr%201&view=mine&page=2&free=3');
});
