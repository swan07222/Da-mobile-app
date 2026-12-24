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

test('a message not sent on an earlier day stands under the day above it, without a second mark for its own day', () => {
  const { rowsOf } = load('chat/messages', {
    '../format': { dayKey: ms => new Date(ms).toISOString().slice(0, 10), dayLabel: at => at.slice(0, 10) },
  });
  const msgs = [
    { seq: 1, from: 'a', at: '2026-01-01T10:00:00.000Z', text: 'old' },
    { seq: 2, from: 'a', at: '2026-01-02T10:00:00.000Z', text: 'today' },
  ];
  const stuck = { cid: 'x', at: '2026-01-01T11:00:00.000Z', text: 'never sent', failed: true };
  const keys = rowsOf(msgs, [stuck], 'me').map(r => r.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(keys.reverse(), ['d2026-01-01', 'm1', 'd2026-01-02', 'm2', 'px']);
  assert.equal(rowsOf([], [stuck], 'me').at(-1).key, 'd2026-01-01');
});

test('editing, answering and taking back an unsent message never lose the draft', () => {
  const { draftOf, endEdit, startEdit, startReply, takeBack } = load('chat/compose', {});
  const quote = { seq: 1, from: 'a', fromName: 'A', text: 'question', file: '' };
  const box = { text: 'my draft', editing: null, replying: quote };
  const first = startEdit(box, { seq: 5, text: 'sent five' });
  const second = startEdit({ ...first, text: 'sent five changed' }, { seq: 6, text: 'sent six' });
  assert.equal(second.text, 'sent six');
  assert.equal(second.editing.seq, 6);
  assert.equal(draftOf(second), 'my draft');
  assert.deepEqual(endEdit(second), box);
  const other = { ...quote, seq: 2 };
  assert.deepEqual(startReply(second, other), { text: 'my draft', editing: null, replying: other });
  assert.deepEqual(takeBack(second, { text: 'not sent' }), {
    text: 'not sent\nmy draft',
    editing: null,
    replying: quote,
  });
  assert.deepEqual(takeBack({ text: ' ', editing: null, replying: null }, { text: 'not sent', reply: other }), {
    text: 'not sent',
    editing: null,
    replying: other,
  });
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

test('a quick reply goes into the draft and never takes its place', () => {
  const { insertAt } = load('chat/compose', {});
  const words = 'Received, thanks.';
  assert.deepEqual(insertAt('', words, null, true), { text: words, caret: 17 });
  assert.equal(insertAt('Shot 12 is done', words, null, true).text, 'Shot 12 is done Received, thanks.');
  assert.deepEqual(insertAt('Shot 12 is done', words, { start: 7, end: 7 }, true), {
    text: 'Shot 12 Received, thanks. is done',
    caret: 25,
  });
  assert.equal(insertAt('Shot 12\n', words, { start: 8, end: 8 }, true).text, 'Shot 12\nReceived, thanks.');
  // an emoji goes exactly where the cursor is, over the selected words
  assert.deepEqual(insertAt('good job', '!', { start: 4, end: 8 }), { text: 'good!', caret: 5 });
  assert.equal(insertAt('ab', '!', { start: 9, end: 12 }).text, 'ab!');
  assert.equal(insertAt('x'.repeat(3990), words, null, true), null, 'too long: the draft stays as it was');
});

test('the file limit is what the site says for this account, else 50 MB', () => {
  let session = 1;
  const { hearFileLimit, fileLimit, fileLimitText } = load('chat/fileLimit', {
    '../api': { sessionId: () => session },
    '../format': load('format', { './i18n': { lang: 'en' } }),
  });
  assert.equal(fileLimit(), 52428800);
  assert.equal(fileLimitText(), '50 MB');
  const answer = { conversations: [], maxAttachmentBytes: 20 * 1024 * 1024 };
  assert.equal(hearFileLimit(answer, 1), answer);
  assert.equal(fileLimit(), 20971520);
  assert.equal(fileLimitText(), '20 MB');
  session = 2;
  assert.equal(fileLimit(), 52428800, 'another account starts from the default');
  hearFileLimit(answer, 1);
  assert.equal(fileLimit(), 52428800, 'a late answer to the account before says nothing about this one');
  hearFileLimit(answer, 2);
  assert.equal(fileLimit(), 20971520);
  for (const old of [{}, null, { maxAttachmentBytes: '5' }, { maxAttachmentBytes: 0 }]) {
    hearFileLimit(answer, 2);
    hearFileLimit(old, 2);
    assert.equal(fileLimit(), 52428800);
  }
});
