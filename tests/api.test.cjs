const test = require('node:test');
const assert = require('node:assert/strict');
const { client, response, site, tokens } = require('./helpers/api.cjs');

test('every request asks the site for its text in the app language, by the cookie the site reads', async () => {
  for (const lang of ['zh', 'en']) {
    const sent = [];
    const { api } = client(
      async (url, init) => {
        sent.push(init.headers.Cookie);
        return response(url.endsWith('/login') ? tokens('first') : { ok: true });
      },
      {},
      site,
      undefined,
      undefined,
      lang,
    );
    await api.signIn('test', 'test');
    await api.api('/chat/api/people');
    assert.deepEqual(sent, [`m3d_lang=${lang}`, `m3d_lang=${lang}`]);
    assert.equal(api.siteImage('/photo').headers.Cookie, `m3d_lang=${lang}`);
  }
});

test('a picture is never asked for with an access token that has run out', async () => {
  let refreshes = 0;
  const { api } = client(async url => {
    if (url.endsWith('/login')) return response({ ...tokens('a'), expiresIn: 900 });
    if (url.endsWith('/refresh')) refreshes++;
    return response({ ...tokens('a'), accessToken: 'access-renewed' });
  });
  await api.signIn('a', 'password');
  assert.equal(api.siteImage('/avatar/b').headers.Authorization, 'Bearer access-a');
  const now = Date.now;
  Date.now = () => now() + 15 * 60e3;
  try {
    assert.equal(api.siteImage('/avatar/b'), undefined);
    const both = await Promise.all([api.freshImage('/avatar/b'), api.freshImage('/avatar/c')]);
    assert.deepEqual(
      both.map(x => x.headers.Authorization),
      ['Bearer access-renewed', 'Bearer access-renewed'],
    );
  } finally {
    Date.now = now;
  }
  assert.equal(refreshes, 1);
});

test('without a connection a picture is its address alone, for the copy the phone kept', async () => {
  let offline = false;
  const { api } = client(async () => {
    if (offline) throw new TypeError('Network request failed');
    return response({ ...tokens('a'), expiresIn: 900 });
  });
  await api.signIn('a', 'password');
  const now = Date.now;
  Date.now = () => now() + 15 * 60e3;
  try {
    offline = true;
    const kept = await api.freshImage('/avatar/b');
    assert.deepEqual([kept.uri, kept.headers.Authorization], ['https://example.test/avatar/b', '']);
    offline = false;
    // the app asks the site again now and then: that is how it learns the line is back
    await api.api('/ping');
    assert.equal((await api.freshImage('/avatar/b')).headers.Authorization, 'Bearer access-a');
  } finally {
    Date.now = now;
  }
});

test('a page reply without props is an error the screen can retry, not an empty page', async () => {
  const { api } = client(async (url, init) => {
    if (url.endsWith('/login')) return response(tokens(JSON.parse(init.body).email));
    if (url.endsWith('/bare')) return response({ ok: true, update: 'none' });
    if (url.endsWith('/empty')) return response({ page: 'briefs', title: 't', props: null });
    return response({ page: 'briefs', title: 't', props: { rows: [] } });
  });
  await api.signIn('first', 'password');
  await assert.rejects(api.page('/bare'), { code: 'bad-page' });
  await assert.rejects(api.page('/empty'), { code: 'bad-page' });
  assert.deepEqual((await api.page('/ok')).props, { rows: [] });
});

test('caller cancellation reaches fetch', async () => {
  const ctrl = new AbortController();
  let aborted;
  const { api } = client(async (url, init) => {
    if (url.endsWith('/login')) return response(tokens('a'));
    ctrl.abort();
    aborted = init.signal.aborted;
    throw new Error('aborted');
  });
  await api.signIn('a', 'b');
  await assert.rejects(api.request('/test', { signal: ctrl.signal }), { status: 0 });
  assert.equal(aborted, true);
});

test('only upload responses preserve business rejection details', async () => {
  const result = { state: 'done', ok: false, text: 'Missing model' };
  const { api } = client(async url => (url.endsWith('/login') ? response(tokens('a')) : response(result)));
  await api.signIn('a', 'b');
  assert.deepEqual(await api.uploadResponse('/check'), result);
  await assert.rejects(api.api('/check'));
});

test('an answer that stops halfway fails as a network error, aborts, and frees the next read', async t => {
  let stalled = true;
  let signal;
  const { api } = client(async (url, init) => {
    if (url.endsWith('/refresh')) return response(tokens('a'));
    if (!stalled) return response({ value: 1 });
    signal = init.signal;
    return { status: 200, ok: true, url: '', json: () => new Promise(() => {}) };
  });
  await api.freshToken();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const read = assert.rejects(api.api('/list'), e => e.status === 0 && e.code === 'network');
  for (let i = 0; i < 20; i++) await Promise.resolve();
  t.mock.timers.tick(31000);
  await read;
  assert.equal(signal.aborted, true);
  stalled = false;
  assert.equal((await api.api('/list')).value, 1);
});

test('concurrent GETs share work, while subsequent reads go to the server', async () => {
  let reads = 0;
  const { api } = client(async url => (url.endsWith('/refresh') ? response(tokens('one')) : response(++reads)));
  await api.refresh();
  assert.deepEqual(await Promise.all([api.api('/list'), api.api('/list')]), [1, 1]);
  assert.equal(await api.api('/list'), 2);
});

test('offline writes never replay when an authenticated check succeeds', async () => {
  let reachable = true,
    writes = 0;
  const { api } = client(async (url, init) => {
    if (url.endsWith('/refresh')) return response(tokens('owner'));
    if (init.method === 'POST') writes++;
    if (!reachable) throw new Error('offline');
    return response({ account: { id: 'owner' } });
  });
  assert.equal((await api.resume()).id, 'owner');
  reachable = false;
  await assert.rejects(api.me(), e => e.status === 0);
  await assert.rejects(api.post('/claim'), e => e.status === 0);
  reachable = true;
  await api.me();
  assert.equal(writes, 0);
  await api.post('/claim');
  assert.equal(writes, 1);
});

test('what the site said to a form is heard from the address it leads back to, or from its JSON answer', async () => {
  const answers = {
    '/withdraw': response({ ok: true, back: 'todo', message: 'Review of T002 cancelled.' }),
    '/claim': Object.assign(response({ page: 'org-work', props: {} }), {
      url: `${site.currentSite()}/g1/work?msg=Taken+over`,
    }),
    '/agree': response({ ok: true }),
  };
  const { api } = client(async url =>
    url.endsWith('/login') ? response(tokens('a')) : answers[url.slice(site.currentSite().length)],
  );
  await api.signIn('a', 'password');
  assert.deepEqual(await api.postForm('/withdraw', {}), { ok: '', message: 'Review of T002 cancelled.' });
  assert.deepEqual(await api.postForm('/claim', {}), { ok: 'Taken over', message: '' });
  assert.deepEqual(await api.postForm('/agree', {}), { ok: '', message: '' });
});
