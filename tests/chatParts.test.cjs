// The parts of a chat message that are not its words: addresses, shared shots, and a photo while it is enlarged
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

test('an address ends before the punctuation and the Chinese text around it', () => {
  const { linkParts } = service('chat/links', {});
  const links = text =>
    linkParts(text)
      .filter(x => x.link)
      .map(x => x.text);
  assert.deepEqual(links('看https://a.test/x?y=1，谢谢 (http://b.test/z).'), [
    'https://a.test/x?y=1',
    'http://b.test/z',
  ]);
  assert.deepEqual(links('javascript:alert(1) file:///etc a.test'), []);
  const text = 'a https://a.test b';
  assert.equal(
    linkParts(text)
      .map(x => x.text)
      .join(''),
    text,
  );
});

test('the shots of all rows are asked for together; one the person may not open is not shown', async () => {
  const calls = [];
  let session = 1;
  const shot = id => ({ id, code: 'S' + id, projectTitle: 'P', status: 'done', label: 'Done', url: '/s/' + id });
  const shots = service('chat/shots', {
    zod: require('zod'),
    '../cache': { keptAnswer: async () => null, keepAnswer: async () => {} },
    '../api': {
      sessionId: () => session,
      api: async path => {
        calls.push(path);
        return { shots: [shot('1'), { id: '2' }] };
      },
    },
  });
  let heard = 0;
  shots.watchShots(() => heard++);
  shots.wantShots(['1', '2']);
  shots.wantShots(['1', '3']);
  await new Promise(setImmediate);
  assert.deepEqual(calls, ['/chat/api/shots?ids=1,2,3']);
  assert.equal(heard, 1);
  assert.equal(shots.shotOf('1').code, 'S1');
  assert.equal(shots.shotOf('3'), null);
  shots.wantShots(['1']);
  await new Promise(setImmediate);
  assert.equal(calls.length, 1, 'fresh for a minute');
  session = 2;
  assert.equal(shots.shotOf('1'), undefined, 'not for the next person');
});

test('without a connection a shot in a chat is what the phone kept of it', async () => {
  const shot = (id, label) => ({ id, code: 'S' + id, projectTitle: 'P', status: 'done', label, url: '/s/' + id });
  const kept = new Map([['chat-shots', [shot('1', 'In review'), shot('2', 'In review')]]]);
  let offline = true;
  const shots = service('chat/shots', {
    zod: require('zod'),
    '../cache': {
      keptAnswer: async name => kept.get(name) ?? null,
      keepAnswer: async (name, value) => void kept.set(name, value),
    },
    '../api': {
      sessionId: () => 1,
      api: async () => {
        if (offline) throw new Error('offline');
        return { shots: [shot('1', 'Approved')] };
      },
    },
  });
  shots.wantShots(['1', '9']);
  await new Promise(setImmediate);
  assert.equal(shots.shotOf('1').label, 'In review');
  assert.equal(shots.shotOf('9'), undefined, 'nothing is known of this one');
  offline = false;
  shots.wantShots(['1']);
  await new Promise(setImmediate);
  assert.equal(shots.shotOf('1').label, 'Approved', 'asked for again at once');
  assert.deepEqual(
    kept.get('chat-shots').map(x => [x.id, x.label]),
    [
      ['2', 'In review'],
      ['1', 'Approved'],
    ],
  );
});

test('an enlarged picture keeps the point under the fingers and leaves no empty edge', () => {
  const { contained, limit, moved, MAX_SCALE, WHOLE } = service('zoom', {});
  const frame = { width: 400, height: 800 };
  const shown = contained({ width: 2000, height: 1000 }, frame);
  assert.deepEqual(shown, { width: 400, height: 200 });
  assert.deepEqual(contained(null, frame), frame);
  const at = { x: 50, y: 20 };
  const p = moved(WHOLE, at, at, 2);
  assert.deepEqual([p.x + 2 * at.x, p.y + 2 * at.y], [50, 20]);
  const far = limit({ scale: 2, x: 900, y: 900 }, shown, frame);
  assert.deepEqual(far, { scale: 2, x: 200, y: 0 });
  assert.deepEqual(limit({ scale: 0.4, x: 30, y: 9 }, shown, frame), WHOLE);
  assert.equal(limit({ scale: 50, x: 0, y: 0 }, shown, frame).scale, MAX_SCALE);
});

test("the site's short answers to a chat become sentences; its own sentences stay", () => {
  const { english } = require('./helpers/words.cjs');
  class ApiError extends Error {
    constructor(status, code, message, max) {
      super(message || code);
      Object.assign(this, { status, code, max });
    }
  }
  const { chatError } = service('chat/errors', {
    '../api': { ApiError },
    '../format': service('format', { './i18n': english }),
    '../i18n': english,
    './fileLimit': { fileLimit: () => 50 * 1024 * 1024 },
  });
  const { t, w } = english;
  const said = (code, message, max) => chatError(new ApiError(400, code, message, max));
  assert.match(said('file too large'), /50 MB/);
  assert.match(said('daily file quota', undefined, 500 * 1024 * 1024), /500 MB/);
  assert.doesNotMatch(said('daily file quota'), /\{|undefined/);
  assert.equal(said('too many messages'), w('chat.store.youAreSendingTooFast'));
  assert.equal(said('http-418'), w('chat.store.theActionFailedTryAgain'), 'a code is no reason for a person');
  assert.equal(said('refused', 'You left this group.'), 'You left this group.');
  assert.equal(chatError(new ApiError(0, 'network')), t.network);
  assert.equal(chatError(new Error('x')), w('chat.store.theActionFailedTryAgain'));
});
