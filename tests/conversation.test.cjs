// An open chat (screens/chat/useConversation.ts): what the phone kept, what the site adds, what was read, deleted or found
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { clock, hooks } = require('./helpers/hooks.cjs');

const { ApiError, errorText } = service('api/errors', {});
const w = key => key;
const at = '2026-01-01T10:00:00.000Z';
const said = (seq, over) => ({ seq, from: 'bo', at, text: `m${seq}`, file: null, ...over });
const upTo = n => Array.from({ length: n }, (_, i) => said(i + 1));
const gone = seq => said(seq, { text: '', recalled: true, deleted: true });

/**
 * A phone with chat c1 open. site: its messages, how many a page has, and what it says of the chat. fail: what the next requests
 * end with; hold: they wait until it resolves
 */
function phone({ site, kept = {}, seq = 0, open = true } = {}) {
  const ui = hooks();
  const time = clock();
  const listeners = service('listeners', {});
  const events = listeners.createListeners();
  const resyncs = listeners.createListeners();
  const store = new Map(Object.entries(kept));
  const p = {
    site: { page: 50, conv: {}, ...site },
    app: { currentState: 'active' },
    asked: [],
    read: [],
    kept: store,
    keeps: 0,
    dropped: [],
    told: [],
    focused: open,
    time,
  };
  const answer = query => {
    const { messages, page, conv } = p.site;
    const [, way, n] = /^\?(after|before)=(\d+)$/.exec(query) ?? [];
    const list =
      way === 'after'
        ? messages.filter(m => m.seq > n)
        : messages.filter(m => way !== 'before' || m.seq < n).slice(-page);
    return {
      messages: list,
      conversation: {
        id: 'c1',
        type: 'direct',
        title: 'Bo',
        seq: messages.at(-1)?.seq ?? 0,
        boundedReads: true,
        ...conv,
      },
      hasMore: way !== 'after' && list.length > 0 && list[0].seq > messages[0].seq,
    };
  };
  const api = async path => {
    const rest = path.replace('/chat/api/c/c1/messages', '');
    assert.notEqual(rest, path);
    p.asked.push(rest);
    const { hold, fail } = p;
    await hold;
    if (fail) throw fail;
    if (rest.startsWith('/')) return { message: p.site.messages.find(m => `/${m.seq}` === rest) };
    return answer(rest);
  };
  const cache = {
    keptAnswer: async name => store.get(name) ?? null,
    keepAnswer: async (name, value) => {
      p.keeps++;
      store.set(name, value);
    },
    dropAnswer: name => p.dropped.push(name),
  };
  const live = { on: (_, f) => events.watch(f), onResync: resyncs.watch };
  const messages = service('chat/messages', { '../format': {}, '../i18n': { w } });
  const deleted = service('chat/deleted', {
    '../api': {},
    '../cache': cache,
    '../files': { forgetDownloads() {} },
    '../jobs': { stopJob() {}, forgetJob() {} },
    '../live': live,
    './directory': service('chat/directory', { '../i18n': { w } }),
    './messages': messages,
    './outbox': { forgetQuotes() {} },
  });
  deleted.watchDeletions();
  const pages = service('chat/pages', {
    '../api': { api, sessionId: () => 1 },
    './fileLimit': {
      hearFileLimit: (x, session) => {
        assert.equal(session, 1);
        return x;
      },
    },
  });
  const all = {
    react: ui.react,
    'react-native': { AppState: p.app },
    '@react-navigation/native': { useIsFocused: () => p.focused },
    '../../../services/api': {
      ApiError,
      errorText,
      api,
      post: async (path, body) => {
        assert.equal(path, '/chat/api/c/c1/read');
        p.read.push(body.readThroughSeq);
        if (p.fail) throw p.fail;
      },
    },
    '../../../services/cache': cache,
    '../../../services/chat/deleted': deleted,
    '../../../services/chat/errors': { chatError: e => `why: ${e.code}` },
    '../../../services/chat/messages': messages,
    '../../../services/chat/pages': pages,
    '../../../services/chat/sync': service('chat/sync', { zod: require('zod') }),
    '../../../services/i18n': { t: { network: 'No network', serverError: 'Server error' }, w },
    '../../../services/live': live,
    '../../components': { tell: x => p.told.push(x) },
  };
  const part = name => service(`screens/chat/${name}`, all, time.globals);
  for (const name of ['useOfflineCopy', 'useReadReceipts', 'useFoundMessage']) all[`./${name}`] = part(name);
  const { useConversation } = part('useConversation');
  const chat = ui.mount(() => useConversation('c1', 'me', seq));
  return Object.assign(p, {
    now: chat.now,
    /** The numbers of the messages that are there; deleted ones as -n */
    seqs: () => chat.now().msgs.map(m => (m.deleted ? -m.seq : m.seq)),
    settle: () => time.pass(0),
    hear: d => events.tell({ id: 'c1', ...d }),
    back: () => resyncs.tell(),
    /** What was asked since the last time */
    news: () => p.asked.splice(0),
    see: (...seqs) =>
      chat.now().viewed({
        viewableItems: [{ item: { kind: 'day' } }, ...seqs.map(n => ({ item: { kind: 'msg', m: { seq: n } } }))],
      }),
    focus: on => {
      p.focused = on;
      chat.again();
    },
    leave: ui.unmount,
  });
}
/** Requests wait until the given function is called */
function hold(p) {
  let go;
  p.hold = new Promise(resolve => {
    go = resolve;
  });
  return async () => {
    p.hold = undefined;
    go();
    await p.settle();
  };
}

const copy = over => ({
  'chat-c1': { msgs: [said(1), said(2)], title: 'Kept', group: null, peerRead: 1, readBy: null, ...over },
});

test('what the phone kept is shown at once, and the first answer takes its place', async () => {
  const conv = { peerRead: 7, members: [{ id: 'me' }, { id: 'bo' }] };
  const p = phone({ site: { messages: upTo(90), conv }, kept: copy(), open: false });
  const answer = hold(p);
  p.focus(true);
  assert.equal(p.now().state, 'loading');
  await p.settle();
  assert.deepEqual([p.seqs(), p.now().state, p.now().title, p.now().peerRead], [[1, 2], 'ready', 'Kept', 1]);
  await answer();
  assert.deepEqual([p.seqs()[0], p.seqs().at(-1), p.seqs().length], [41, 90, 50], 'no gap hidden behind the kept ones');
  assert.deepEqual([p.now().title, p.now().peerRead, p.now().peer, p.now().more], ['Bo', 7, 'bo', true]);
});

test('a kept copy that is read after the answer is left alone', async () => {
  let give;
  const late = new Promise(resolve => {
    give = resolve;
  });
  const p = phone({ site: { messages: upTo(90) }, kept: { 'chat-c1': late } });
  await p.settle();
  give(copy()['chat-c1']);
  await p.settle();
  assert.deepEqual([p.seqs()[0], p.now().title], [41, 'Bo']);
});

test('without a connection the kept messages stay, nothing is kept over them, and the next answer replaces them', async () => {
  const p = phone({ site: { messages: upTo(90) }, kept: copy({ board: true }), open: false });
  p.fail = new ApiError(0, 'network');
  p.focus(true);
  await p.time.pass(1000);
  assert.deepEqual([p.seqs(), p.now().state, p.now().why], [[1, 2], 'ready', 'No network']);
  assert.deepEqual([p.now().title, p.now().peerRead, p.now().board, p.keeps], ['Kept', 1, true, 0]);
  p.fail = undefined;
  p.back();
  await p.time.pass(1000);
  assert.deepEqual([p.seqs()[0], p.seqs().length, p.now().board, p.keeps], [41, 50, false, 1]);
});

test('the newest 60 messages are kept, once things are quiet, without the deleted ones', async () => {
  const messages = upTo(90).map(m => (m.seq === 88 ? gone(88) : m));
  const p = phone({ site: { messages, page: 80, conv: { peerRead: 3 } } });
  await p.time.pass(499);
  assert.equal(p.keeps, 0);
  await p.time.pass(1);
  const { msgs, ...rest } = p.kept.get('chat-c1');
  assert.deepEqual([p.keeps, msgs.length, msgs[0].seq, msgs.at(-1).seq], [1, 60, 30, 90]);
  assert.ok(!msgs.some(m => m.seq === 88));
  assert.deepEqual(rest, { title: 'Bo', group: null, peerRead: 3, readBy: null, board: false });
});

test('news is asked for once per burst, from the last message on', async () => {
  const p = phone({ site: { messages: upTo(3) } });
  await p.settle();
  assert.deepEqual(p.news(), ['']);
  p.site.messages = upTo(5);
  p.hear({ seq: 4 });
  await p.time.pass(100);
  p.hear({ seq: 5 });
  await p.time.pass(199);
  assert.deepEqual(p.news(), []);
  await p.time.pass(1);
  assert.deepEqual([p.news(), p.seqs()], [['?after=3'], [1, 2, 3, 4, 5]]);
  p.hear({ id: 'c2', seq: 9 });
  p.hear({ gone: true });
  await p.time.pass(1000);
  assert.deepEqual(p.news(), [], 'another chat, or a group this person was taken out of');
});

test('news that comes while the chat is being read is asked for after it, once', async () => {
  const p = phone({ site: { messages: upTo(3) }, open: false });
  const answer = hold(p);
  p.focus(true);
  p.hear({ seq: 4 });
  await p.time.pass(200);
  p.hear({ seq: 5 });
  await p.time.pass(200);
  assert.deepEqual(p.news(), ['']);
  await answer();
  assert.deepEqual([p.news(), p.seqs()], [['?after=3'], [1, 2, 3]]);
});

test('a message that changed is read again alone, and only when it is loaded', async () => {
  const p = phone({ site: { messages: upTo(5), page: 2 } });
  await p.settle();
  p.news();
  p.site.messages = p.site.messages.map(m => ({ ...m, text: 'edited' }));
  p.hear({ seq: 5, change: 'edit' });
  p.hear({ seq: 1, change: 'edit' });
  await p.settle();
  assert.deepEqual(p.news(), ['/5', '/1']);
  assert.deepEqual(
    p.now().msgs.map(m => [m.seq, m.text]),
    [
      [4, 'm4'],
      [5, 'edited'],
    ],
  );
  p.fail = new ApiError(500, 'bad');
  p.hear({ seq: 4, change: 'edit' });
  await p.settle();
  assert.deepEqual([p.now().why, p.told, p.seqs()], ['', [], [4, 5]]);
});

test('after a gap in the connection the newest page is read whole as well: it may have been edited', async () => {
  const p = phone({ site: { messages: upTo(3) } });
  await p.settle();
  p.news();
  p.site.messages = [said(1), said(2, { text: 'edited' }), said(3), said(4)];
  p.back();
  await p.settle();
  assert.deepEqual([p.news(), p.seqs(), p.now().msgs[1].text], [['?after=3', ''], [1, 2, 3, 4], 'edited']);
  p.now().reload();
  await p.settle();
  assert.deepEqual(p.news(), ['?after=4', '']);
});

test('the site hears how far was read: what was on the screen, while it was looked at', async () => {
  const p = phone({ site: { messages: upTo(3) } });
  p.see(3);
  await p.settle();
  assert.deepEqual(p.read, [3], 'seen before the answer, said after it');
  p.see(2, 3);
  await p.settle();
  p.see(1, 2);
  await p.settle();
  assert.deepEqual(p.read, [3], 'said once, also after scrolling back up');
  p.see(4);
  await p.settle();
  assert.deepEqual(p.read, [3], 'the pages have not come that far');
  p.site.messages = upTo(5);
  p.app.currentState = 'background';
  p.hear({ seq: 5 });
  await p.time.pass(200);
  p.see(5);
  await p.settle();
  assert.deepEqual(p.read, [3], 'the app is not open');
  p.app.currentState = 'active';
  p.see(5);
  await p.settle();
  assert.deepEqual(p.read, [3, 5]);
});

test('a reading that could not be said is said with the next answer; an older site is told nothing', async () => {
  const p = phone({ site: { messages: upTo(3) } });
  await p.settle();
  p.fail = new ApiError(0, 'network');
  p.see(3);
  await p.settle();
  p.fail = undefined;
  assert.deepEqual(p.read, [3]);
  p.back();
  await p.settle();
  assert.deepEqual(p.read, [3, 3]);

  const old = phone({ site: { messages: upTo(3), conv: { boundedReads: undefined } } });
  await old.settle();
  old.see(3);
  await old.settle();
  assert.deepEqual(old.read, []);
});

test('nothing is read or asked for while another screen is in front; coming back reads the chat again', async () => {
  const p = phone({ site: { messages: upTo(3) } });
  await p.settle();
  p.hear({ seq: 4 });
  p.focus(false);
  p.news();
  p.see(3);
  p.hear({ seq: 4 });
  p.back();
  await p.time.pass(1000);
  assert.deepEqual([p.news(), p.read, p.now().visible.current], [[], [], false]);
  p.focus(true);
  await p.settle();
  assert.deepEqual([p.news(), p.read, p.now().visible.current], [['?after=3', ''], [3], true]);
});

test('older messages come a page at a time, and pages with only deleted ones are passed over', async () => {
  const messages = upTo(10).map(m => (m.seq >= 3 && m.seq <= 6 ? gone(m.seq) : m));
  const p = phone({ site: { messages, page: 2 } });
  await p.settle();
  assert.deepEqual([p.seqs(), p.now().more, p.news()], [[9, 10], true, ['']]);
  p.now().loadOlder();
  p.now().loadOlder();
  await p.settle();
  assert.deepEqual([p.news(), p.seqs()], [['?before=9'], [7, 8, 9, 10]]);
  p.now().loadOlder();
  await p.settle();
  assert.deepEqual(p.news(), ['?before=7', '?before=5', '?before=3']);
  assert.deepEqual([p.seqs(), p.now().more], [[1, 2, -3, -4, -5, -6, 7, 8, 9, 10], false]);
  p.now().loadOlder();
  await p.settle();
  assert.deepEqual(p.news(), []);
});

test('when the newest messages are all deleted, what was said before them is shown', async () => {
  const messages = upTo(6).map(m => (m.seq > 4 ? gone(m.seq) : m));
  const p = phone({ site: { messages, page: 2 } });
  await p.settle();
  assert.deepEqual(
    [p.news(), p.seqs()],
    [
      ['', '?before=5'],
      [3, 4, -5, -6],
    ],
  );
});

test('a deleted message goes at once, also from an answer that was on its way, and quotes say so', async () => {
  const quote = { seq: 1, from: 'bo', fromName: 'Bo', text: 'm1', file: '' };
  const p = phone({ site: { messages: [said(1), said(2, { reply: quote }), said(3)] } });
  await p.settle();
  p.news();
  p.hear({ seq: 1, change: 'delete' });
  assert.deepEqual([p.seqs(), p.now().msgs[0].text], [[-1, 2, 3], '']);
  assert.deepEqual([p.now().msgs[1].reply.gone, p.now().msgs[1].reply.text], [true, 'chat.Messages.messageDeleted']);
  await p.time.pass(1000);
  assert.deepEqual(p.news(), [], 'nothing to ask the site');
  p.site.conv = { deleted: [1, 3] };
  p.back();
  await p.settle();
  assert.deepEqual(
    [p.seqs(), [...p.now().goneMessages].sort()],
    [
      [-1, 2, -3],
      [1, 3],
    ],
  );
});

test('a found message is loaded with all that lies between it and the newest page', async () => {
  const p = phone({ site: { messages: upTo(200) }, kept: copy(), seq: 25 });
  assert.equal(p.now().finding, true);
  await p.settle();
  assert.deepEqual(p.news(), ['', '?before=55', '?after=54']);
  assert.deepEqual([p.seqs()[0], p.seqs().length, p.now().finding, p.now().more], [5, 196, false, true]);
  assert.deepEqual([p.now().title, p.told], ['Bo', []], 'the kept copy is not used');
  p.now().loadOlder();
  await p.settle();
  assert.deepEqual([p.news(), p.now().more], [['?before=5'], false]);
});

test('a found message near the start brings all there is', async () => {
  const p = phone({ site: { messages: upTo(200) }, seq: 10 });
  await p.settle();
  assert.deepEqual([p.news(), p.seqs().length, p.now().more], [['', '?before=40', '?after=39'], 200, false]);
});

test('a found message among the newest needs no search; one that cannot be read says why', async () => {
  const near = phone({ site: { messages: upTo(200) }, seq: 180 });
  await near.settle();
  assert.deepEqual([near.news(), near.now().finding], [[''], false]);

  const p = phone({ site: { messages: upTo(200) }, seq: 25 });
  p.fail = new ApiError(429, 'too many');
  await p.settle();
  assert.deepEqual([p.now().finding, p.told, p.seqs().length], [false, ['why: too many'], 50]);
  p.fail = undefined;
  p.now().loadOlder();
  await p.settle();
  assert.equal(p.seqs().length, 100);
});

test('a search that fails after the chat was left says nothing', async () => {
  const p = phone({ site: { messages: upTo(200) }, seq: 25 });
  const answer = hold(p);
  await p.settle();
  p.fail = new ApiError(0, 'network');
  p.focus(false);
  await answer();
  assert.deepEqual([p.now().finding, p.told], [false, []]);
});

test('a chat that is gone says so and leaves nothing on the phone', async () => {
  for (const status of [403, 404]) {
    const p = phone({ site: { messages: upTo(3) }, open: false });
    p.fail = new ApiError(status, 'not found');
    p.focus(true);
    await p.settle();
    assert.deepEqual(
      [p.now().gone, p.now().state, p.dropped],
      ['chat.store.thisConversationIsGoneOr', 'failed', ['chat-c1']],
    );
  }
});

test('a first load that fails can be tried again; a later one leaves the messages', async () => {
  const p = phone({ site: { messages: upTo(3) }, open: false });
  p.fail = new ApiError(500, 'http-500');
  p.focus(true);
  await p.settle();
  assert.deepEqual([p.now().state, p.now().why, p.now().gone, p.dropped], ['failed', 'Server error', '', []]);
  p.fail = undefined;
  p.now().retry();
  assert.equal(p.now().state, 'loading');
  await p.settle();
  assert.deepEqual([p.now().state, p.seqs()], ['ready', [1, 2, 3]]);
  p.fail = new ApiError(0, 'network');
  p.back();
  await p.settle();
  assert.deepEqual([p.now().state, p.now().why, p.seqs()], ['ready', 'No network', [1, 2, 3]]);
});

test('a group knows who read what, and says the same thing with the same object', async () => {
  const members = [
    { id: 'me', name: 'Me', photo: '' },
    { id: 'bo', name: 'Bo', photo: 'p' },
    { id: 'cy', name: 'Cy', photo: '' },
  ];
  const conv = {
    type: 'group',
    title: 'All',
    owner: 'bo',
    members,
    readBy: [
      { id: 'bo', read: 3, from: 0 },
      { id: 'cy', read: 1, from: 0 },
    ],
  };
  const p = phone({ site: { messages: upTo(3), conv } });
  await p.settle();
  const { readersOf, group, peer, title } = p.now();
  assert.deepEqual([group.owner, peer, title], ['bo', '', 'All']);
  assert.deepEqual(readersOf(2), { count: 1, total: 2, people: [members[1]] });
  // the poll brings new objects that say the same
  p.site.conv = JSON.parse(JSON.stringify(conv));
  p.back();
  await p.settle();
  assert.equal(p.now().readersOf, readersOf);
  p.site.conv = { ...conv, readBy: [{ id: 'cy', read: 3, from: 0 }] };
  p.back();
  await p.settle();
  assert.deepEqual(p.now().readersOf(2).people, [members[2]]);
  assert.equal(phone({ site: { messages: upTo(1) } }).now().readersOf, null);
});

test('the Projects channel is a board', async () => {
  const p = phone({ site: { messages: upTo(1), conv: { type: 'board', title: 'Projects' } } });
  await p.settle();
  assert.deepEqual([p.now().board, p.now().group, p.now().peer], [true, null, '']);
});

test('a message changed here is shown as the site answers; a refusal says why', async () => {
  const p = phone({ site: { messages: upTo(3) } });
  await p.settle();
  assert.equal(await p.now().change(async () => ({ message: said(2, { text: 'better' }) })), true);
  assert.deepEqual([p.now().msgs[1].text, p.told], ['better', []]);
  const refused = async () => {
    throw new ApiError(403, 'not allowed');
  };
  assert.equal(await p.now().change(refused), false);
  assert.deepEqual([p.now().msgs[1].text, p.told], ['better', ['why: not allowed']]);
  p.now().merge([]);
  p.now().merge([said(4)]);
  assert.deepEqual(p.seqs(), [1, 2, 3, 4]);
});
