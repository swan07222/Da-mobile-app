const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const localSite = require('./localSite.cjs');

test('mobile client signs in, reads tasks, sends chat once, restores then logs out', { timeout: 100000 }, async t => {
  const { phone, password } = await localSite(t);
  const worker = phone(),
    boss = phone();
  assert.equal((await worker.signIn('scale-w1@x.test', password)).account.id, 'scale-w1');
  assert.equal((await boss.signIn('boss@x.test', password)).account.id, 'boss');
  const work = await worker.page('/scale-g1/work');
  assert.ok(Array.isArray(work.props.rows));
  const clocks = await worker.api('/scale-g1/work/api/v1/deadlines');
  assert.equal(typeof clocks.mine.open, 'number');
  const chat = await boss.post('/chat/api/direct', { with: 'scale-w1' });
  const url = '/chat/api/c/' + chat.id;
  const send = () => boss.post(url + '/messages', { text: 'Test delivery', cid: 'mobile-retry-1' });
  const sent = await send();
  assert.equal((await send()).message.seq, sent.message.seq);
  const { parsePage } = service('chat/sync', { zod: require('zod') });
  const page = parsePage(await worker.api(url + '/messages'));
  assert.equal(page.conversation.boundedReads, true);
  assert.equal(page.messages.filter(m => m.text === 'Test delivery').length, 1);
  await worker.post(url + '/read', { readThroughSeq: sent.message.seq });
  assert.equal((await worker.resume()).id, 'scale-w1');
  await Promise.all([worker.signOut(), boss.signOut()]);
  assert.equal(await worker.resume(), null);
});
