const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const service = require('./service.cjs');
const dates = require('../src/ui/festivalDates.json');
const calendar = () => service('festivals', { './festivalDates.json': dates });

test('all festival dates resolve to bundled artwork and each banner can appear', () => {
  const { festivalAt, festivals } = calendar();
  const observed = new Set();
  for (const [year, events] of Object.entries(dates)) {
    for (const [md, id] of Object.entries(events)) {
      const time = Date.UTC(Number(year), Math.floor(md / 100) - 1, md % 100);
      assert.equal(festivalAt(time), id);
    }
  }
  for (let day = 1; day <= 365; day++) {
    const id = festivalAt(Date.UTC(2026, 0, day));
    if (id) observed.add(id);
  }
  assert.deepEqual(observed, new Set(Object.keys(festivals)));
  for (const id of observed) assert.ok(fs.statSync(`assets/festivals/${id}.png`).size > 0);
  assert.equal(festivalAt(Date.UTC(2028, 9, 3)), 'moon');
  assert.equal(festivalAt(Date.UTC(2028, 9, 4)), 'national');
  assert.equal(festivalAt(Date.UTC(2028, 9, 8)), undefined);
});

test('festival banners change at Beijing midnight, refresh on resume and stop on unmount', t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse('2027-02-05T15:59:59.999Z') });
  const seen = [];
  const clock = calendar().watchFestival(id => seen.push(id));
  t.mock.timers.tick(1);
  assert.deepEqual(seen, ['eve', 'spring']);
  t.mock.timers.setTime(Date.parse('2027-02-13T00:00:00+08:00'));
  clock.refresh();
  clock.stop();
  t.mock.timers.tick(86400000);
  assert.deepEqual(seen, ['eve', 'spring', undefined]);
});
