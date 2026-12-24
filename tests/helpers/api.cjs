const { afterEach } = require('node:test');
const service = require('../service.cjs');

const response = (body, status = 200, url = '') => ({ status, ok: status < 400, url, json: async () => body });
const tokens = id => ({ accessToken: 'access-' + id, refreshToken: 'refresh-' + id, account: { id } });
const site = { currentSite: () => 'https://example.test' };

// Cached reads (people, quick replies) keep a 60 s cleanup timer, which would hold the test process open.
const started = [];
afterEach(() => {
  for (const online of started.splice(0)) online.clearQueries();
});

// The api service of one phone, signed in earlier with the refresh token 'old'
function client(fetch, storage = {}, config = site, multipartFetch, markers, lang) {
  const store = new Map([['m3d.refresh', 'old']]);
  const online = service('online', { '@tanstack/react-query': require('@tanstack/react-query') });
  started.push(online);
  const api = service(
    'api',
    {
      'whatwg-fetch': { fetch: multipartFetch },
      ...(markers && { 'expo-sqlite/kv-store': markers }),
      './online': online,
      'expo-secure-store': {
        getItemAsync: k => store.get(k),
        setItemAsync: (k, v) => store.set(k, v),
        deleteItemAsync: k => store.delete(k),
        ...storage,
      },
      'expo-application': {},
      'expo-device': {},
      './i18n': { lang },
      './config': config,
      'react-native': { Platform: { OS: 'android' } },
    },
    { fetch },
  );
  return { api, store };
}

module.exports = { client, response, site, tokens };
