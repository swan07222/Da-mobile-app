const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./service.cjs');

const w = (key, vars) => (vars ? `${key} ${JSON.stringify(vars)}` : key);

test('a task list is searched by every word, narrowed by a quick view and grouped by day', () => {
  const { groupRows } = load('tasks/list', {
    '../i18n': { w },
    './words': { memberOf: r => r.claimName },
  });
  const row = (id, over) => ({ id, file: id, claim: 'none', day: '1', durationSec: 2, dueMs: 0, timeMs: 0, ...over });
  const rows = [
    row('harbor', { client: 'Studio', claim: 'mine', dueMs: 30 }),
    row('bay', { client: 'Studio', day: '2', claimName: 'Maya', claim: 'other', dueMs: 10 }),
    row('tower', { client: 'North', test: true }),
  ];
  const ids = (text, preset = 'all') => groupRows(rows, text, preset).map(g => g.data.map(r => r.id));
  assert.deepEqual(ids(''), [['harbor', 'tower'], ['bay']]);
  assert.equal(groupRows(rows, '', 'all')[0].dur, 4);
  assert.deepEqual(ids('studio harbor'), [['harbor']]);
  assert.deepEqual(ids('maya'), [['bay']]);
  assert.deepEqual(ids('测试'), [['tower']]);
  assert.deepEqual(ids('', 'mine'), [['harbor']]);
  assert.deepEqual(ids('', 'none'), [['tower']]);
  // no due date comes last
  assert.deepEqual(ids('', 'due'), [['bay', 'harbor', 'tower']]);
  assert.deepEqual(ids('nothing', 'due'), []);
});

test('messages become rows newest first, with a sender head after five minutes, another sender or a card', () => {
  const { rowsOf } = load('chat/messages', {
    '../format': { dayKey: ms => new Date(ms).toISOString().slice(0, 10), dayLabel: at => at.slice(0, 10) },
  });
  const at = (day, minute) => `2026-01-0${day}T10:${String(minute).padStart(2, '0')}:00.000Z`;
  const msgs = [
    { seq: 1, from: 'a', at: at(1, 0), text: 'one' },
    { seq: 2, from: 'a', at: at(1, 4), text: 'two' },
    { seq: 3, from: 'a', at: at(1, 9), text: 'three' },
    { seq: 4, from: 'system', at: at(1, 10), text: '', system: { kind: 'delivery' } },
    { seq: 5, from: 'a', at: at(2, 0), text: 'next day' },
  ];
  const rows = rowsOf(msgs, [{ cid: 'x', at: at(2, 1), text: 'sending' }], 'me').reverse();
  assert.deepEqual(
    rows.map(r => (r.kind === 'msg' ? `${r.key}${r.head ? '+' : ''}` : r.kind)),
    ['day', 'm1+', 'm2', 'm3+', 'sys', 'day', 'm5+', 'px+'],
  );
});

test('readers count only members who were there, and an unchanged message keeps its object', () => {
  const { readersBy } = load('chat/messages', { '../format': {} });
  const readers = readersBy(
    [
      { id: 'a', read: 5, from: 0 },
      { id: 'b', read: 2, from: 0 },
      { id: 'late', read: 9, from: 4 },
    ],
    new Map([
      ['a', 'Maya'],
      ['b', 'James'],
    ]),
  );
  assert.deepEqual({ ...readers(3) }, { count: 1, total: 2, names: 'Maya', waiting: 'James' });
  assert.deepEqual({ ...readers(5) }, { count: 2, total: 3, names: 'Maya, ?', waiting: 'James' });
  assert.equal(readers(3), readers(3));
});
