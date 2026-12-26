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
