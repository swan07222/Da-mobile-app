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
    '../i18n': { w },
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
    '../i18n': { w },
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
  const box = { text: 'my draft', editing: null, replying: quote, shot: 's1' };
  const first = startEdit(box, { seq: 5, text: 'sent five' });
  const second = startEdit({ ...first, text: 'sent five changed' }, { seq: 6, text: 'sent six' });
  assert.equal(second.text, 'sent six');
  assert.equal(second.editing.seq, 6);
  assert.equal(draftOf(second), 'my draft');
  assert.deepEqual(endEdit(second), box);
  const other = { ...quote, seq: 2 };
  assert.deepEqual(startReply(second, other), { text: 'my draft', editing: null, replying: other, shot: 's1' });
  assert.deepEqual(takeBack(second, { text: 'not sent' }), {
    text: 'not sent\nmy draft',
    editing: null,
    replying: quote,
    shot: 's1',
  });
  const empty = { text: ' ', editing: null, replying: null, shot: null };
  assert.deepEqual(takeBack(empty, { text: 'not sent', reply: other, shots: ['s2'] }), {
    text: 'not sent',
    editing: null,
    replying: other,
    shot: 's2',
  });
});

test('a deleted message leaves no row and no words, and nothing quotes a message that is gone', () => {
  const { goneIn, rowsOf, withoutGone } = load('chat/messages', {
    '../format': { dayKey: () => 'day', dayLabel: () => 'day' },
    '../i18n': { w },
  });
  const at = '2026-01-01T10:00:00.000Z';
  const quote = seq => ({ seq, from: 'a', fromName: 'A', text: 'secret', file: 'secret.zip', image: true });
  const msgs = [
    { seq: 1, from: 'a', at, text: 'secret', file: { name: 'secret.zip' }, reactions: [{}] },
    { seq: 2, from: 'a', at, text: '', recalled: true },
    { seq: 3, from: 'b', at, text: 'to one', reply: quote(1) },
    { seq: 4, from: 'b', at, text: 'to two', reply: quote(2) },
    { seq: 5, from: 'b', at, text: 'to one not loaded', reply: quote(90) },
    { seq: 6, from: 'b', at, text: 'plain' },
  ];
  assert.equal(withoutGone(msgs.slice(5), goneIn(msgs.slice(5), new Set([1]))).length, 1);
  const gone = goneIn(msgs, new Set([1, 90]));
  const list = withoutGone(msgs, gone);
  assert.deepEqual(
    list.map(m => m.seq),
    [1, 2, 3, 4, 5, 6],
    'the numbers stay',
  );
  assert.doesNotMatch(JSON.stringify(list), /secret/);
  assert.deepEqual(
    [3, 4, 5].map(seq => list[seq - 1].reply.text),
    ['chat.Messages.messageDeleted', 'chat.Messages.messageDeleted', 'chat.Messages.messageDeleted'],
  );
  assert.equal(list[5], msgs[5], 'an untouched message keeps its object');
  assert.equal(withoutGone(list, goneIn(list, new Set([1, 90]))), list, 'nothing left to take out');

  const unsent = { cid: 'x', at, text: 'mine', reply: quote(1) };
  const rows = rowsOf(list, [unsent], 'me', gone).filter(r => r.kind === 'msg');
  assert.deepEqual(
    rows.map(r => r.key),
    ['px', 'm6', 'm5', 'm4', 'm3'],
  );
  assert.equal(rows[0].p.reply, undefined);
});

test('an answer to, or an edit of, a message that is gone ends, and the draft stays', () => {
  const { leaveGone } = load('chat/compose', {});
  const quote = { seq: 1, from: 'a', fromName: 'A', text: 'question', file: '' };
  const box = { text: 'sent five', editing: { seq: 5, draft: 'my draft' }, replying: quote, shot: null };
  assert.equal(leaveGone(box, new Set([2])), box);
  assert.deepEqual(leaveGone(box, new Set([5])), { ...box, text: 'my draft', editing: null });
  assert.deepEqual(leaveGone(box, new Set([1, 5])), { ...box, text: 'my draft', editing: null, replying: null });
});

test('the chat list does not say the words of a last message that was deleted since', () => {
  const { withoutDeleted } = load('chat/directory', { '../i18n': { w } });
  const list = [
    { id: 'a', last: { seq: 3, from: 'x', text: 'secret', file: 'secret.zip', voice: true } },
    { id: 'b', last: { seq: 3, from: 'x', text: 'stays', file: '' } },
    { id: 'c', last: null },
  ];
  assert.equal(withoutDeleted(list, new Map([['a', new Set([2])]])), list);
  const next = withoutDeleted(list, new Map([['a', new Set([2, 3])]]));
  assert.doesNotMatch(JSON.stringify(next), /secret/);
  assert.equal(next[0].last.deleted, true);
  assert.equal(next[1], list[1]);
  assert.equal(withoutDeleted(next, new Map([['a', new Set([3])]])), next);
});

test('readers count only members who were there, and an unchanged message keeps its object', () => {
  const { readersBy } = load('chat/messages', { '../format': {}, '../i18n': { w } });
  const readers = readersBy(
    [
      { id: 'a', read: 5, from: 0 },
      { id: 'b', read: 2, from: 0 },
      { id: 'late', read: 9, from: 4 },
    ],
    [
      { id: 'a', name: 'Maya', photo: '/avatar/a/1' },
      { id: 'b', name: 'James', photo: '' },
    ],
  );
  // only those who have read it: who has not is nowhere in the answer
  const maya = { id: 'a', name: 'Maya', photo: '/avatar/a/1' };
  assert.deepEqual({ ...readers(3) }, { count: 1, total: 2, people: [maya] });
  assert.deepEqual({ ...readers(5) }, { count: 2, total: 3, people: [maya, { id: 'late', name: '?', photo: '' }] });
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

test('a dialog always has a title: the question itself when it is short, else what the button does', () => {
  const shown = [];
  const { confirm } = load('components/dialogs', {
    'react-native': { Alert: { alert: (title, message) => shown.push([title, message]) }, Linking: {} },
    '../../services/config': {},
    '../../services/i18n': { t: { cancel: 'Cancel' } },
    '../../services/notify': {},
  });
  const ask = (title, message) => confirm(title, message, { text: 'Take', onPress() {} });
  ask('', 'Give up this shot? It goes back to your group.');
  ask('', '放弃这个镜头？它会回到作业组。');
  ask('', 'This task has no price yet, so nothing is paid for it until one is set. Take it anyway?');
  ask('Leave the group', 'Leave “Harbor”? You see no more of it.');
  assert.deepEqual(shown, [
    ['Give up this shot?', 'It goes back to your group.'],
    ['放弃这个镜头？', '它会回到作业组。'],
    ['Take', 'This task has no price yet, so nothing is paid for it until one is set. Take it anyway?'],
    ['Leave the group', 'Leave “Harbor”? You see no more of it.'],
  ]);
});

test('a long message is not cut off as a dialog title: Android shows two lines of one', () => {
  const shown = [];
  const { confirm, tell } = load('components/dialogs', {
    'react-native': { Alert: { alert: (title, message) => shown.push([title, message]) }, Linking: {} },
    '../../services/config': {},
    '../../services/i18n': { t: { cancel: 'Cancel', appName: 'Model3D' } },
    '../../services/notify': {},
  });
  tell('Forwarded.');
  tell('Nothing was recorded: Model3D may not use the microphone. Hold the microphone again and choose Allow.');
  tell('没有麦克风权限，没有录音。请再次按住麦克风，并选择允许。');
  tell('A file that is longer than what fits in the two lines of a title without any stop in it');
  confirm('Nothing was recorded: Model3D may not use the camera. Allow it in the phone settings.', '', {
    text: 'Open settings',
    onPress() {},
  });
  assert.deepEqual(shown, [
    ['Forwarded.', undefined],
    ['Nothing was recorded', 'Model3D may not use the microphone. Hold the microphone again and choose Allow.'],
    ['没有麦克风权限，没有录音', '请再次按住麦克风，并选择允许。'],
    ['Model3D', 'A file that is longer than what fits in the two lines of a title without any stop in it'],
    ['Nothing was recorded', 'Model3D may not use the camera. Allow it in the phone settings.'],
  ]);
});
