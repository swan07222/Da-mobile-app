// The chat's icons and GIFs: read from the site, put into the text or sent at once, and shown large when sent alone
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { clock, hooks } = require('./helpers/hooks.cjs');

const icons = service('chat/icons', {});
const PACK = {
  v: 'v1',
  groups: [{ zh: '表情', en: 'Smileys', icons: [['😂', '笑哭', 'face with tears of joy']] }],
  moving: ['1f602', '1f600'],
  gifs: [
    { id: 'drawn-hello', zh: '你好', en: 'Hello' },
    { id: '1f602', zh: '笑哭', en: 'Tears of joy' },
  ],
};

test('one icon is told from words, several icons and signs', () => {
  for (const s of ['😂', ' 👍 ', '❤️', '👍🏽', '👨‍👩‍👧', '🇨🇳', '✌️']) assert.equal(icons.isOneIcon(s), true, s);
  for (const s of ['', 'ok', '😂😂', '😂 ok', '1', '#', '©', '™', 'T001']) assert.equal(icons.isOneIcon(s), false, s);
  assert.equal(icons.codeOf('❤️'), '2764');
  assert.equal(icons.codeOf('👨‍👩‍👧'), '1f468_200d_1f469_200d_1f467');
});

test('an icon or a GIF alone is large; with words, a quote, a shot or when forwarded it is a message like the others', () => {
  const file = (name, more) => ({ name, size: 9, image: true, ...more });
  const m = over => icons.largeOf({ seq: 1, from: 'a', at: '', text: '', file: null, ...over });
  assert.equal(m({ text: ' 😂 ' }), 'icon');
  assert.equal(m({ file: file('Party.GIF') }), 'gif');
  const other = { reply: { seq: 1 }, forwarded: { from: 'a' }, shots: ['s1'], card: { type: 'hall' } };
  for (const [key, value] of Object.entries(other))
    for (const alone of [{ text: '😂' }, { file: file('a.gif') }])
      assert.equal(m({ ...alone, [key]: value }), null, key);
  for (const over of [
    { text: '😂😂' },
    { text: 'Look', file: file('a.gif') },
    { text: '😂', file: file('a.gif') },
    { file: file('a.png') },
    { file: file('a.gif', { image: false }) },
    { file: file('a.gif', { expired: true }) },
    { file: file('a.gif'), fileExpired: true },
  ])
    assert.equal(m(over), null, JSON.stringify(over));
  // on its way: the same
  const p = over => icons.largeOf(undefined, { cid: 'c', at: '', text: '', ...over });
  assert.equal(p({ upload: { uri: 'file:///a', name: 'Hello.gif', type: 'image/gif', size: 1 } }), 'gif');
  assert.equal(p({ text: '👍' }), 'icon');
  assert.equal(p({ text: '👍', reply: { seq: 1 } }), null);
});

test('a GIF is shown whole, between 160 and 280', () => {
  const size = (width, height) => Object.values(icons.gifSize({ width, height }));
  assert.deepEqual(size(80, 80), [160, 160]);
  assert.deepEqual(size(200, 100), [200, 100]);
  assert.deepEqual(size(1000, 500), [280, 140]);
  assert.deepEqual(size(100, 400), [70, 280]);
  assert.deepEqual(size(0, 0), [160, 160]);
});

test('the line under a chat says GIF, not the name of the file', () => {
  const words = { '../../../services/i18n': { t: {}, w: key => key } };
  const { previewOf } = service('screens/chat/conversationData', {
    ...words,
    react: {},
    'expo-secure-store': {},
    '../../../services/api': {},
    '../../../services/cache': {},
    '../../../services/chat/directory': {},
    '../../../services/chat/fileLimit': {},
    '../../../services/chat/icons': icons,
    '../../../services/chat/outbox': {},
    '../../../services/database': {},
    '../../components': {},
    '../../hooks/useFocusRefresh': {},
  });
  const last = file => ({ seq: 1, from: 'a', at: '', text: '', file });
  assert.deepEqual(previewOf(last('Party popper.gif'), 'me'), { text: 'GIF', icon: undefined });
  assert.deepEqual(previewOf(last('plan.pdf'), 'me'), { text: 'plan.pdf', icon: 'clip' });
});

/** The list of a site that answers `site.answer` */
function phone(os = 'android') {
  const time = clock();
  const kept = new Map();
  const site = { at: 'https://one.test', asked: 0, answer: async () => PACK, files: new Map(), fetched: [] };
  const art = service(
    'chat/art',
    {
      'react-native': { Platform: { OS: os } },
      '../api': {
        api: path => {
          assert.equal(path, '/static/chat-art/pack.json');
          site.asked++;
          return site.answer();
        },
      },
      '../config': { currentSite: () => site.at },
      '../database': { preference: k => kept.get(k), savePreference: (k, v) => kept.set(k, v) },
      '../files': {
        localFile: (folder, name) => {
          const uri = ['file://', ...folder, name].join('/');
          return { uri, exists: site.files.has(uri), size: site.files.get(uri) ?? 0 };
        },
        download: async (path, file) => {
          site.fetched.push(path);
          site.files.set(file.uri, 77);
          return { uri: file.uri, size: 77 };
        },
      },
    },
    time.globals,
  );
  return { ...time, art, site };
}

test('the list is read once; a failed one again when asked to, or by itself after a minute', async () => {
  const { art, site, pass } = phone();
  const heard = [];
  art.watchArt(() => heard.push([!!art.artNow().pack, art.artNow().failed]));
  site.answer = async () => {
    throw new Error('404');
  };
  await art.loadArt();
  await art.loadArt();
  assert.deepEqual([site.asked, heard], [1, [[false, true]]]);
  // "Try again": loading, then failed once more
  await art.loadArt(true);
  assert.deepEqual(heard.splice(0), [
    [false, true],
    [false, false],
    [false, true],
  ]);
  site.answer = async () => ({ page: 'something else' });
  await pass(61_000);
  await art.loadArt();
  assert.equal(art.artNow().failed, true, 'an answer that is no list');
  site.answer = async () => PACK;
  await art.loadArt(true);
  await art.loadArt();
  assert.deepEqual([site.asked, art.artNow()], [4, { pack: PACK, failed: false }]);
  // another site has its own
  site.at = 'https://two.test';
  await art.loadArt();
  assert.equal(site.asked, 5);
});

test('what moves is what the app can show moving; a GIF is fetched once and named in words', async () => {
  const { art, site } = phone();
  assert.equal(art.movingUri(PACK, '1f602'), 'https://one.test/static/chat-art/e/1f602.webp?v=v1');
  assert.equal(art.movingUri(PACK, '1f600'), 'https://one.test/static/chat-art/e/1f600.webp?v=v1');
  assert.equal(art.movingUri(PACK, '2600'), undefined, 'one that does not move');
  assert.equal(art.movingUri(null, '1f602'), undefined);
  const iphone = phone('ios').art;
  assert.equal(iphone.movingUri(PACK, '1f602'), 'https://one.test/static/chat-art/g/1f602.gif?v=v1');
  assert.equal(iphone.movingUri(PACK, '1f600'), undefined, 'only as WebP');
  const upload = await art.gifFile(PACK.gifs[0], 'v1');
  assert.deepEqual([upload.name, upload.type, upload.size], ['Hello.gif', 'image/gif', 77]);
  assert.deepEqual(await art.gifFile(PACK.gifs[0], 'v1'), upload);
  assert.deepEqual(site.fetched, ['/static/chat-art/g/drawn-hello.gif?v=v1']);
});

test('the icons picked last come first, each once, 24 of them', () => {
  const { art } = phone();
  for (const icon of ['a', 'b', 'a']) art.keepIcon(icon);
  assert.deepEqual(art.recentIcons(), ['a', 'b']);
  for (let i = 0; i < 30; i++) art.keepIcon(`i${i}`);
  assert.deepEqual([art.recentIcons().length, art.recentIcons()[0]], [24, 'i29']);
});

/** The state behind the message box, with a draft and the message it answers */
function messageBox(gifFile) {
  const ui = hooks();
  const sent = [];
  const told = [];
  const reply = { seq: 4, from: 'bob', fromName: 'Bob', text: 'Done?', file: '' };
  const { useMessageBox } = service('screens/chat/useMessageBox', {
    react: ui.react,
    'react-native': {},
    'expo-crypto': { randomUUID: () => 'cid-12345' },
    '../../../services/api': {},
    '../../../services/chat/art': { gifFile },
    '../../../services/chat/compose': service('chat/compose', {}),
    '../../../services/chat/messages': {},
    '../../../services/files': {},
    '../../../services/i18n': { t: {}, w: key => key },
    '../../components': { tell: x => told.push(x) },
    './pickAttachment': {},
    './useOutbox': {
      useOutbox: () => ({ box: {}, saved: { draft: 'half a sen', reply, shot: 's1' }, pending: [], discard() {} }),
      useDraft() {},
    },
    './useSend': { useSend: () => async p => sent.push(p), fits: () => true },
  });
  const conversation = { visible: { current: true }, goneMessages: new Set() };
  const box = ui.mount(() => useMessageBox('c1', conversation, () => {}));
  return { box: () => box.now().composer, all: box.now, sent, told, reply };
}

test('a GIF is sent at once with the message it answers; what is typed and the shot stay', async () => {
  const upload = { uri: 'file:///Hello.gif', name: 'Hello.gif', type: 'image/gif', size: 77 };
  const { box, all, sent, reply } = messageBox(async (gif, v) => {
    assert.deepEqual([gif.id, v], ['drawn-hello', 'v1']);
    return upload;
  });
  await box().sendGif(PACK.gifs[0], 'v1');
  const { at, ...message } = sent[0];
  assert.ok(Date.parse(at));
  assert.deepEqual([sent.length, message], [1, { cid: 'cid-12345', text: '', upload, reply }]);
  assert.deepEqual([box().text, box().replying, box().shot], ['half a sen', null, 's1']);
  all().edit({ seq: 9, text: 'Sent before' });
  assert.equal(box().sendGif, undefined, 'icons only while a message is edited');
});

test('a GIF that cannot be fetched says so, and the answer stays', async () => {
  const { box, sent, told, reply } = messageBox(async () => {
    throw new Error('network');
  });
  await box().sendGif(PACK.gifs[0], 'v1');
  assert.deepEqual([sent, told, box().replying], [[], ['chat.ChatPicker.failed'], reply]);
});

test('an icon goes in at the cursor or over the selected words', () => {
  const { insertAt } = service('chat/compose', {});
  assert.deepEqual(insertAt('ab', '😂', { start: 1, end: 1 }), { text: 'a😂b', caret: 3 });
  assert.deepEqual(insertAt('ab', '😂', { start: 0, end: 2 }), { text: '😂', caret: 2 });
});
