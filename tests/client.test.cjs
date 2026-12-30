// A client's answer to a delivery: what is sent, and what the site says became of it.
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { english } = require('./helpers/words.cjs');

const { w } = english;
class ApiError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}
function client(answer) {
  const asked = [];
  const c = service('client', {
    './api': {
      ApiError,
      readJson: r => r.json(),
      reason: async () => 'The site said no.',
      postForm: async (path, fields) => {
        asked.push([path, fields]);
        return { ok: answer ?? '' };
      },
      request: async (path, init) => {
        asked.push([path, init]);
        return { ok: true, status: 200, json: async () => ({ props: {} }), ...answer };
      },
    },
    './format': service('format', { './i18n': english }),
    './i18n': english,
  });
  return { ...c, asked };
}
const shown = (props, status = 200) => ({ ok: status < 400, status, json: async () => ({ props }) });
const project = over => ({
  id: 'p 1',
  total: 6,
  approved: 4,
  review: 1,
  canAct: true,
  decision: '',
  decisionKey: 'seen-1',
  filesGone: '',
  stage: 'awaiting',
  autoSignoffAt: '',
  delivery: { version: 'abcdef0123', versionNo: 2, at: '2026-12-20T02:00:00.000Z', changes: null, partial: false },
  shots: [{ id: 's1', code: 'HARBOR_001', duration: 3 }],
  ...over,
});

test('signing off names the version that was looked at, and says what became of it', async () => {
  const c = client(shown({ ok: 'approved' }));
  assert.equal(await c.signOff(project()), w('delivery.ClientProject.deliverySignedOffThankYou'));
  const [path, init] = c.asked[0];
  assert.equal(path, '/client/projects/p%201/decision');
  assert.equal(init.headers['X-M3D-Page'], '1');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(init.body)), {
    status: 'approved',
    seen: 'seen-1',
    deliveryVersion: 'abcdef0123',
  });
});

test('changes go as a list; one the site does not take is named with its shot', async () => {
  const remarks = [{ shotId: 's1', seconds: '1.5', note: 'Too dark & cold' }];
  const c = client(shown({ ok: 'changes' }));
  assert.equal(await c.askChanges(project(), remarks), w('delivery.ClientProject.yourChangeRequestWasSent'));
  assert.deepEqual(JSON.parse(new URLSearchParams(c.asked[0][1].body).get('remarks')), remarks);

  const wrong = client(shown({ feedback: { field: 'time', shotId: 's1', seconds: '9', note: 'late' } }, 422));
  await assert.rejects(wrong.askChanges(project(), remarks), {
    status: 422,
    message: `HARBOR_001 · ${w('delivery.ClientProject.enterATimeWithinThe2')} · late`,
  });
});

test('a delivery that changed meanwhile, or a site that says no, is not taken for a yes', async () => {
  const changed = client(shown({ ok: 'delivery-changed' }));
  await assert.rejects(changed.signOff(project()), {
    message: w('delivery.ClientProject.theDeliveryPackageHasChanged'),
  });
  await assert.rejects(client(shown({ ok: 'something new' })).signOff(project()), { status: 409, code: 'refused' });
  await assert.rejects(client({ ok: false, status: 403 }).signOff(project()), {
    status: 403,
    message: 'The site said no.',
  });
});

test('who may answer, and which moments of a shot can be named', () => {
  const c = client();
  assert.equal(c.mayDecide(project()), true);
  for (const over of [{ canAct: false }, { delivery: null }, { decision: 'approved' }])
    assert.equal(c.mayDecide(project(over)), false);
  assert.equal(c.mayDecide(project({ decision: 'changes' })), true, 'after changes the new version can be signed off');
  const [shot] = project().shots;
  assert.deepEqual(
    ['', '0', '2.5', '3', '3.1', '1:20', '-1', 'x'].map(s => c.timeFits(s, shot)),
    [true, true, true, true, false, false, false, false],
  );
  assert.equal(c.timeFits('2'), false, 'a moment needs its shot');
  assert.equal(c.timeFits('99', { ...shot, duration: null }), true, 'its length is not known');
  // taken from the player: one the site takes, also at the very end of a video that runs on
  assert.deepEqual(
    [c.momentOf(1.2399, 3), c.momentOf(3.04, 3), c.momentOf(3.04, 3.005), c.momentOf(7.129, null)],
    [1.23, 3, 3, 7.12],
  );
});

test('a delivery in words: its version, what is in it, what is asked before signing off', () => {
  const c = client();
  const p = project();
  assert.match(c.versionText(p.delivery), /2/);
  assert.equal(c.versionText({ version: 'abcdef0123', at: '' }), 'abcdef01');
  assert.match(c.countsText(p), /4.*6.*·.*1/);
  assert.deepEqual(c.changesOf(p.delivery), []);
  assert.deepEqual(c.changesOf({ changes: { added: [], revised: [], removed: [] } }), [
    w('ui.delivery.shotRevisionsMatchThePrevious'),
  ]);
  assert.deepEqual(c.changesOf({ changes: { added: ['A'], revised: ['B', 'C'], removed: [] } }), [
    `${w('ui.delivery.added')} (1) · A`,
    `${w('ui.delivery.revised')} (2) · B, C`,
  ]);
  assert.equal(c.signOffQuestion(p, 0), w('delivery.ClientProject.signOffConfirm'));
  const part = project({ delivery: { ...p.delivery, partial: true, shots: 4, of: 6 } });
  assert.deepEqual(c.partOf(part), { done: 4, total: 6 });
  const asked = c.signOffQuestion(part, 2).split('\n\n');
  assert.equal(asked.length, 2);
  assert.match(asked[0], /4.*6/);
  assert.match(asked[1], /2/);
  assert.deepEqual(c.deliveryNotes(project({ delivery: null, filesGone: 'you' })), [
    w('delivery.ClientProject.youSignedOffThisDelivery'),
  ]);
  const notes = c.deliveryNotes(project({ autoSignoffAt: '2026-12-29T02:00:00.000Z' }));
  assert.equal(notes.length, 2);
  assert.doesNotMatch(notes.join(' '), /delivery\.|undefined|\{/);
});

test("a general project's delivery is accepted by its version, all of it only as it was shown", async () => {
  const c = client('acceptedAll');
  const d = { production: { id: 'pr' }, now: '2026-12-26T10:00:00.000Z' };
  await c.acceptAll(d);
  await c.answerFor(d, { id: 'A 5', version: 3 });
  await c.answerFor(d, { id: 'A 5', version: 3 }, 'Redo the edges');
  const of = { production: 'pr', version: '3' };
  assert.deepEqual(c.asked, [
    ['/client/work/accept-all', { production: 'pr', until: d.now }],
    ['/client/work/A%205/decide', { ...of, decision: 'accept', note: '' }],
    ['/client/work/A%205/decide', { ...of, decision: 'return', note: 'Redo the edges' }],
  ]);
  assert.equal(c.deliveryPath('pr 1', 2), '/client/work?production=pr%201&page=2');
});

test('a client reads until when a delivery waits for an answer, in Beijing time', () => {
  const c = client();
  // 18:30 UTC is already the next day in Beijing (a year that is not this one, so it is written)
  const at = '2099-12-31T18:30:00.000Z';
  const by = word => w(word, { date: `2100/01/01 02:30 ${w('workbench.Row.beijingTime')}` });
  assert.equal(c.packageAnswerBy({ ready: true, autoSignoffAt: at }), by('common.acceptedWithNoAnswer'));
  assert.equal(c.generalAnswerBy({ waiting: 2, acceptAt: at }), by('common.firstAcceptedWithNoAnswer'));
  assert.equal(c.answerBy({ acceptAt: at }), by('common.acceptedWithNoAnswer'));
  // answered, not counting, or an older site
  for (const p of [{ ready: false, autoSignoffAt: at }, { ready: true, autoSignoffAt: '' }, { ready: true }])
    assert.equal(c.packageAnswerBy(p), '');
  for (const g of [{ waiting: 0, acceptAt: at }, { waiting: 1, acceptAt: '' }, { waiting: 1 }])
    assert.equal(c.generalAnswerBy(g), '');
  for (const x of [{ acceptAt: '' }, {}]) assert.equal(c.answerBy(x), '');
  // without a date the number of days is said instead
  const days = delivered => c.answerDays({ days: 7, delivered });
  assert.equal(days([{ acceptAt: at }]), '');
  assert.equal(days([]), '');
  for (const x of [{}, { acceptAt: '' }])
    assert.equal(days([{ acceptAt: at }, x]), w('page.client-work.auto', { n: 7 }));
  assert.equal(c.answerDays({ days: null, delivered: [{}] }), '');
});
