// The shots of offline work in the Tasks tab (services/tasks/offline.ts)
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { english } = require('./helpers/words.cjs');

const format = service('format', { './i18n': english });
const offline = service('tasks/offline', {
  '../format': format,
  '../i18n': english,
  './words': service('tasks/words', { '../format': format, '../i18n': english }),
});
const row = over => ({
  id: 'T1',
  code: 'S 01',
  file: 'a.mp4',
  project: 'Harbour',
  state: 'todo',
  claim: 'none',
  claimName: '',
  durationSec: 5,
  halfPayAt: 0,
  releaseAt: 0,
  clockWaits: false,
  review: null,
  ...over,
});

test('one tab shows its shots, one’s own first, and a tap finds the shot on the site’s page', () => {
  const rows = [
    row({ id: 'a', claim: 'other' }),
    row({ id: 'b' }),
    row({ id: 'c', claim: 'mine' }),
    row({ state: 'fix' }),
  ];
  assert.deepEqual(
    offline.offlineRows({ rows }, 'todo').map(r => r.id),
    ['c', 'b', 'a'],
  );
  assert.equal(offline.offlineShotPath('g1', row()), '/g1/offline?tab=todo&text=S%2001');
  assert.match(offline.offlineFacts(row()), /^Harbour · .+ · Free to take$/);
});

test('a shot says why it came back, and its clock only while it runs against this person', () => {
  const back = row({ state: 'fix', review: { reasons: ['hands', 'new'], note: 'Look at 0:02' } });
  const why = offline.offlineWhy(back, { hands: ['手', 'Hands'] });
  assert.equal(why, 'Hands · new\nLook at 0:02');
  assert.ok(offline.offlineWhy(row({ state: 'fix', review: { reasons: [], note: '' } })));
  const now = Date.parse('2026-12-27T00:00:00Z');
  const clock = over =>
    offline.offlineClock(row({ halfPayAt: now + 3600_000, releaseAt: now + 7200_000, ...over }), now);
  assert.equal(clock({}), '');
  assert.equal(clock({ claim: 'mine', clockWaits: true }), '');
  assert.match(clock({ claim: 'mine' }), /09:00/);
  assert.match(clock({ claim: 'mine', halfPayAt: now - 1 }), /10:00/);
});
