// The plan of the coming days: what is typed, what is sent, and what the site says to it (services/plan.ts)
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { english } = require('./helpers/words.cjs');

class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const plan = (ok = '1') => {
  const sent = [];
  const postForm = async (path, fields) => {
    sent.push([path, fields]);
    return { ok };
  };
  return { sent, ...service('plan', { './api': { ApiError, postForm }, './i18n': english }) };
};
const days = [
  { day: '2026-12-27', value: 4, locked: true },
  { day: '2026-12-28', value: 3, locked: false },
  { day: '2026-12-29', value: null, locked: false },
];

test('the total follows what is typed, and only what changed is sent', async () => {
  const { totalOf, changesOf, savePlan, sent } = plan();
  assert.equal(totalOf(days, {}), 7);
  const typed = { '2026-12-27': '9', '2026-12-28': '3', '2026-12-29': '0' };
  assert.equal(totalOf(days, { ...typed, '2026-12-28': '5' }), 9, 'a locked day keeps its number');
  assert.deepEqual(changesOf(days, typed), { '2026-12-29': '0' });
  assert.deepEqual(changesOf(days, { '2026-12-28': '' }), { '2026-12-28': '' }, 'emptied is a change');
  assert.equal(await savePlan({ '2026-12-29': '0' }), english.w('page.plan.planSaved'));
  assert.deepEqual(sent, [['/plan', { 'd_2026-12-29': '0' }]]);
});

test('a number the site does not take is not sent, and a plan it did not save is not called saved', async () => {
  const p = plan();
  for (const bad of ['1000', '2.5', '-1', 'a'])
    await assert.rejects(p.savePlan({ '2026-12-28': bad }), { code: 'invalid' });
  assert.deepEqual(p.sent, []);
  await assert.rejects(plan('locked').savePlan({ '2026-12-28': '1' }), {
    message: english.w('page.plan.todayAndEarlierCantBe'),
  });
  await assert.rejects(plan('invalid').savePlan({ '2026-12-28': '1' }), { code: 'invalid' });
});
