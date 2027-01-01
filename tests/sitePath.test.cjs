const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { client, response, tokens } = require('./helpers/api.cjs');

const { safePath, sitePath, sameOrigin } = service('sitePath', {});
// What a site that repeated someone's own words as an address could say
const ELSEWHERE = [
  '//evil.example/x',
  '@evil.example/x',
  'https://evil.example/x',
  '/\\evil.example/x',
  '\\\\evil.example/x',
  '.evil.example/x',
  ':443@evil.example/x',
  'x',
  '',
  '/a\\b',
  '/a\nb',
  '/a\u0000b',
  null,
  undefined,
  7,
];
const OWN = [
  '/chat/api/people?a=1',
  '/chat/files/3/7?name=a%20b%2Fc&x=%E5%9B%BE#top',
  '/',
  '/a/@b',
  '/a//b',
  '/图/1.png',
];

test('only a path that begins with one slash may follow the site address', () => {
  for (const path of ELSEWHERE) {
    assert.equal(sitePath(path), '', String(path));
    assert.equal(safePath(path), '', String(path));
  }
  for (const path of OWN) {
    assert.equal(sitePath(path), path);
    assert.equal(safePath(path), path);
  }
  // a name with a space is fetched, but the site never writes such an address for a screen to open
  assert.equal(sitePath('/files/a b.png'), '/files/a b.png');
  assert.equal(safePath('/files/a b.png'), '');
  assert.equal(safePath('/a\u2028b'), '');
});

test('a request with the sign-in token is refused before it is sent anywhere but the site', async () => {
  const sent = [];
  const { api } = client(async (url, init) => {
    sent.push([url, init.headers.Authorization]);
    return response(url.endsWith('/login') ? tokens('a') : { ok: true });
  });
  await api.signIn('a', 'password');
  sent.length = 0;
  for (const path of ELSEWHERE) {
    for (const ask of [
      () => api.api(path),
      () => api.request(path),
      () => api.post(path, {}),
      () => api.refusal(path, 403),
    ]) {
      const e = await ask().catch(x => x);
      assert.ok(e instanceof api.ApiError, String(path));
      assert.equal(e.status === 404 || e.status === 403, true);
    }
  }
  assert.deepEqual(sent, [], 'nothing was fetched');
  assert.equal((await api.api('/chat/api/people?a=1&b=%20c')).ok, true);
  assert.deepEqual(sent, [['https://example.test/chat/api/people?a=1&b=%20c', 'Bearer access-a']]);
});

test('a picture address that is not a path of the site gets no token and no source', async () => {
  const { api } = client(async () => response(tokens('a')));
  await api.signIn('a', 'password');
  for (const path of ELSEWHERE) {
    assert.equal(api.siteImage(path), undefined, String(path));
    await assert.rejects(api.freshImage(path), e => e instanceof api.ApiError && e.code === 'invalid-path');
  }
  const own = '/chat/api/avatar/7?a=1&v=%2F';
  const source = { uri: 'https://example.test' + own, auth: 'Bearer access-a' };
  assert.deepEqual([api.siteImage(own).uri, api.siteImage(own).headers.Authorization], [source.uri, source.auth]);
  assert.equal((await api.freshImage(own)).uri, source.uri);
  // without a connection too: the address alone is not built either
  const now = Date.now;
  Date.now = () => now() + 24 * 3600e3;
  try {
    await assert.rejects(api.freshImage('//evil.example/x'), /invalid-path/);
  } finally {
    Date.now = now;
  }
});

test('a download is refused before the token is renewed or anything is fetched from another host', async () => {
  class ApiError extends Error {
    constructor(status, code) {
      super(code);
      this.status = status;
      this.code = code;
    }
  }
  const asked = [];
  let renewed = 0;
  class File {
    exists = false;
    constructor(...parts) {
      this.parts = parts;
    }
    static async downloadFileAsync(url, _partial, options) {
      asked.push([url, options.headers.Authorization]);
      throw new Error('stopped here');
    }
  }
  const { download } = service('files', {
    './api': {
      ApiError,
      sessionId: () => 1,
      checkSession() {},
      freshToken: async () => {
        renewed++;
        return 'a';
      },
      authHeaders: () => ({ Authorization: 'Bearer a' }),
      refusal: async () => assert.fail('asked the site why'),
    },
    './config': { currentSite: () => 'https://example.test' },
    'expo-sharing': {},
    'expo-crypto': { randomUUID: () => 'temporary' },
    'expo-file-system': { File },
  });
  const target = { parentDirectory: {} };
  for (const path of ELSEWHERE) {
    const e = await download(path, target).catch(x => x);
    assert.ok(e instanceof ApiError, String(path));
    assert.deepEqual([e.status, e.code], [404, 'invalid-path']);
  }
  assert.deepEqual([asked, renewed], [[], 0]);
  await assert.rejects(download('/chat/api/files/3/7?a=1&n=%E5%9B%BE', target), /stopped here/);
  assert.deepEqual(asked, [['https://example.test/chat/api/files/3/7?a=1&n=%E5%9B%BE', 'Bearer a']]);
});

test('a page shown in the app is of the site only when scheme, host and port are its own', () => {
  const site = 'https://example.test';
  for (const url of [
    'https://example.test',
    'https://example.test/',
    'https://example.test/briefs/b-1?a=1#x',
    'https://example.test?a=1',
    'HTTPS://Example.Test/a',
    'https://example.test:443/a',
    'https://example.test/a@b',
    'https://example.test/?next=https://evil.example/',
  ]) {
    assert.equal(sameOrigin(url, site), true, url);
  }
  for (const url of [
    'https://evil.example/',
    'https://example.test.evil.example/',
    'https://evil-example.test/',
    'https://sub.example.test/',
    'http://example.test/',
    'https://example.test:8443/',
    'https://site@evil.example/',
    'https://example.test@evil.example/',
    'https://example.test:443@evil.example/',
    'https://example.test\\@evil.example/',
    'https://example.test\\.evil.example/',
    'https://user:pass@example.test/',
    '//example.test/',
    '/briefs',
    'about:blank',
    'javascript:alert(1)',
    'data:text/html,https://example.test/',
    'intent://example.test/#Intent;scheme=https;end',
    ' https://example.test/',
    'https://example.test/\nx',
    '',
  ]) {
    assert.equal(sameOrigin(url, site), false, url);
  }
  assert.equal(sameOrigin('http://10.0.2.2:3000/a', 'http://10.0.2.2:3000'), true);
  assert.equal(sameOrigin('http://10.0.2.2/a', 'http://10.0.2.2:80'), true);
  assert.equal(sameOrigin('http://10.0.2.2:3001/a', 'http://10.0.2.2:3000'), false);
  assert.equal(sameOrigin('https://example.test/', ''), false, 'no site chosen yet');
});
