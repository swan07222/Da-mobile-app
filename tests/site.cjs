const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const localSite = require('./localSite.cjs');

test('mobile client signs in, reads tasks, sends chat once, restores then logs out', { timeout: 100000 }, async t => {
  const { phone, base, password } = await localSite(t);
  const worker = phone(),
    boss = phone();
  assert.equal((await worker.signIn('scale-w1@x.test', password)).account.id, 'scale-w1');
  assert.equal((await boss.signIn('boss@x.test', password)).account.id, 'boss');
  const work = await worker.page('/scale-g1/work');
  assert.ok(Array.isArray(work.props.rows));
  const clocks = await worker.api('/scale-g1/work/api/v1/deadlines');
  assert.equal(typeof clocks.mine.open, 'number');
  // The fixture phone is in English: so is what the site says
  const { people } = await boss.api('/chat/api/people');
  assert.ok(people.length && people.every(p => p.roles && !/[\u3400-\u9fff]/.test(p.roles)));
  const chat = await boss.post('/chat/api/direct', { with: 'scale-w1' });
  const url = '/chat/api/c/' + chat.id;
  const send = () => boss.post(url + '/messages', { text: 'Test delivery', cid: 'mobile-retry-1' });
  const sent = await send();
  assert.equal((await send()).message.seq, sent.message.seq);
  const { pageAround, parsePage } = service('chat/sync', { zod: require('zod') });
  const page = parsePage(await worker.api(url + '/messages'));
  assert.equal(page.conversation.boundedReads, true);
  assert.equal(page.messages.filter(m => m.text === 'Test delivery').length, 1);
  // A message found by the search is loaded with the ones up to those already shown
  const later = await boss.post(url + '/messages', { text: 'Later', cid: 'mobile-later-1' });
  const found = await pageAround(sent.message.seq, later.message.seq, q => worker.api(url + '/messages' + q));
  assert.ok(found.messages.some(m => m.seq === sent.message.seq));
  assert.ok(found.messages.every(m => m.seq < later.message.seq));
  await worker.post(url + '/read', { readThroughSeq: sent.message.seq });
  // Deleted for both: one's own message, and the one the other person wrote
  const { goneIn, rowsOf, withoutGone } = service('chat/messages', {
    '../format': { dayKey: () => '', dayLabel: () => '' },
    '../i18n': { w: key => key },
  });
  const answer = await worker.post(url + '/messages', {
    text: 'An answer',
    cid: 'mobile-answer-1',
    replyTo: later.message.seq,
  });
  const before = parsePage(await worker.api(url + '/messages'));
  assert.ok(before.messages.every(m => m.mayDelete));
  await worker.post(`${url}/messages/${later.message.seq}/delete`, {});
  await worker.post(`${url}/messages/${later.message.seq}/delete`, {});
  for (const who of [worker, boss]) {
    const { messages, conversation } = parsePage(await who.api(url + '/messages'));
    assert.deepEqual(conversation.deleted, [later.message.seq]);
    assert.doesNotMatch(JSON.stringify(messages), /Later/);
    const rows = rowsOf(withoutGone(messages, goneIn(messages, new Set(conversation.deleted))), [], 'me');
    assert.equal(rows.filter(r => r.m?.seq === later.message.seq).length, 0);
    assert.equal(rows[0].m.reply.gone, true);
    const list = (await who.api('/chat/api/conversations')).conversations.find(c => c.id === chat.id);
    assert.deepEqual(list.deleted, [later.message.seq]);
    assert.equal(list.last.seq, answer.message.seq);
  }
  assert.equal((await worker.resume()).id, 'scale-w1');
  // The largest file each may send, in both answers the app reads it from
  for (const [who, bytes] of [
    [worker, 20971520],
    [boss, 52428800],
  ])
    for (const at of ['/chat/api/conversations', url + '/messages'])
      assert.equal((await who.api(at)).maxAttachmentBytes, bytes);
  // Signing out with an access token that has run out on the phone still ends the session on the site
  const [mine, theirs] = [worker.savedToken(), boss.savedToken()];
  const now = Date.now;
  Date.now = () => now() + 16 * 60e3;
  await worker.signOut();
  await worker.serverLogout();
  Date.now = now;
  await boss.signOut();
  await boss.serverLogout();
  assert.equal(await worker.resume(), null);
  for (const refreshToken of [mine, theirs]) {
    const r = await fetch(`${base}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-M3D-Client': 'mobile/1.0.8' },
      body: JSON.stringify({ refreshToken }),
    });
    assert.equal(r.status, 401, 'the sign-in is over on the site too');
  }
});

test('a new account: registered on the phone, signed in again, and given a role', { timeout: 60000 }, async t => {
  const { phone, password } = await localSite(t);
  const mine = phone();
  const refused = status => e => e.status === status;
  await assert.rejects(mine.join('phone_li', 'Li Phone', 'short', ''), refused(400));
  assert.equal((await mine.join('phone_li', 'Li Phone', 'phone-pass-2026', 'hello')).account.name, 'Li Phone');
  assert.deepEqual((await mine.me()).roles, []);
  await assert.rejects(phone().join('PHONE_LI', 'Another', 'phone-pass-2026', ''), refused(409));
  await assert.rejects(phone().signIn('phone_li', 'not-the-password'), refused(400));
  const again = phone();
  const { account } = await again.signIn('Phone_Li', 'phone-pass-2026');
  const boss = phone();
  await boss.signIn('boss@x.test', password);
  // (the page's answer is a redirect, which this fixture does not follow)
  await assert.rejects(
    boss.postForm(`/admin/accounts/${account.id}/roles`, { roles: 'tasker_online', org: 'scale-g1' }),
    refused(302),
  );
  const now = await again.me();
  assert.deepEqual([now.roles, now.orgId], [['tasker_online'], 'scale-g1']);
});
