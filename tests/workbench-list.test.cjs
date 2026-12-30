// A workbench tab as the screen keeps it (screens/tasks/useWorkbench.ts): page by page, searched, read again after news, and what
// this phone kept of it until the site answers
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { clock, hooks } = require('./helpers/hooks.cjs');
const { english } = require('./helpers/words.cjs');

const { ApiError } = service('api/errors', {});
const row = (id, over) => ({ id, file: id, claim: 'none', day: '2026-12-01', dayLabel: '1 Dec', timeMs: 0, ...over });
const listed = (rows, page = 1, pages = 1, over = {}) => ({
  org: { id: 'g1', name: 'Group' },
  rows: rows.map(x => (typeof x === 'string' ? row(x) : x)),
  paged: { page, pages, total: rows.length },
  ...over,
});
const settle = () => new Promise(resolve => setImmediate(resolve));

/** An open workbench. Each request waits in asked until the test answers it */
function desk({ kept = {}, request } = {}) {
  const ui = hooks();
  const time = clock();
  const heard = new Map();
  const asked = [];
  const saved = [];
  const page = path =>
    new Promise((resolve, reject) => {
      asked.push({
        path,
        answer: async props => {
          resolve({ props });
          await settle();
        },
        fail: async e => {
          reject(e);
          await settle();
        },
      });
    });
  const { useFocusRefresh } = service(
    'hooks/useFocusRefresh',
    {
      react: ui.react,
      '@react-navigation/native': { useFocusEffect: run => ui.react.useEffect(run, [run]) },
      '../../services/live': {
        on: (event, run) => {
          heard.set(event, run);
          return () => heard.delete(event);
        },
      },
    },
    time.globals,
  );
  const { useWorkbench } = service('screens/tasks/useWorkbench', {
    react: ui.react,
    '../../../services/failure': {
      failureText: e => (e.status === 0 ? 'No network' : 'Refused'),
    },
    '../../../services/tasks/list': service('tasks/list', { '../i18n': english, './words': { memberOf: () => '' } }),
    '../../../services/tasks/workbench': service('tasks/workbench', {
      '../api': { page },
      '../cache': {
        keepAnswer: async (name, d) => saved.push([name, d]),
        keptAnswer: async name => kept[name] ?? null,
      },
      zod: require('zod'),
    }),
    '../../hooks/useFocusRefresh': { useFocusRefresh },
  });
  let wants = request;
  const screen = ui.mount(() => useWorkbench('g1', wants));
  return {
    asked,
    saved,
    now: screen.now,
    ids: () => screen.now().rows.map(r => r.id),
    paths: () => asked.map(x => x.path),
    last: () => asked.at(-1),
    /** Opened again from a notice */
    ask: next => {
      wants = next;
      screen.again();
    },
    news: async () => {
      heard.get('work')();
      await time.pass(800);
    },
    leave: ui.unmount,
  };
}

test('what this phone kept is there until the site answers, and the first page is kept again', async () => {
  const d = desk({ kept: { 'work-g1-todo': listed(['old']) } });
  await settle();
  assert.deepEqual([d.ids(), d.now().ready, d.now().busy], [['old'], true, true]);
  await d.last().answer(listed(['a', 'b'], 1, 1, { message: 'Taken', errorMsg: 'x', uploaded: { code: 'c' } }));
  assert.deepEqual([d.ids(), d.now().busy, d.now().data.message], [['a', 'b'], false, 'Taken']);
  assert.deepEqual(d.paths(), ['/g1/work']);
  const [[name, page]] = d.saved;
  assert.deepEqual([d.saved.length, name, page.rows.length], [1, 'work-g1-todo', 2]);
  assert.deepEqual([page.message, page.errorMsg, page.uploaded], ['', '', null], 'what was said once is not kept');
});

test('a kept copy that is read late does not take the place of the answer', async () => {
  let give;
  const d = desk({ kept: { 'work-g1-todo': new Promise(resolve => (give = resolve)) } });
  await d.last().answer(listed(['new']));
  give(listed(['old']));
  await settle();
  assert.deepEqual(d.ids(), ['new']);
});

test('without a connection the kept rows stay and it says why', async () => {
  const d = desk({ kept: { 'work-g1-todo': listed(['old']) } });
  await settle();
  await d.last().fail(new ApiError(0, 'network'));
  assert.deepEqual([d.ids(), d.now().error, d.now().busy], [['old'], 'No network', false]);
  void d.now().refresh();
  assert.equal(d.now().error, '', 'asked again');
  await d.last().answer(listed(['a']));
  assert.deepEqual([d.ids(), d.now().error], [['a'], '']);
});

test('the next page comes after the rows shown, without those that moved onto it', async () => {
  const d = desk({ request: { work: 'approved' } });
  await d.last().answer(listed(['a', 'b'], 1, 3));
  const more = d.now().more();
  assert.equal(d.now().busy, true);
  void d.now().more();
  assert.equal(d.asked.length, 2, 'one page at a time');
  await d.last().answer(listed(['b', 'c'], 2, 3));
  await more;
  assert.deepEqual([d.ids(), d.now().data.paged.page, d.now().busy], [['a', 'b', 'c'], 2, false]);
  assert.deepEqual(d.paths(), ['/g1/work/approved', '/g1/work/approved?page=2']);
  assert.equal(d.saved.length, 1, 'only the first page is kept');
});

test('a next page that fails says nothing and is asked for again; after the last one nothing is', async () => {
  const d = desk({ request: { work: 'approved' } });
  await d.last().answer(listed(['a'], 1, 2));
  void d.now().more();
  await d.last().fail(new ApiError(0, 'network'));
  assert.deepEqual([d.ids(), d.now().error, d.now().busy], [['a'], '', false]);
  void d.now().more();
  await d.last().answer(listed(['b'], 2, 2));
  assert.deepEqual(d.ids(), ['a', 'b']);
  await d.now().more();
  assert.equal(d.asked.length, 3);
});

test('news reads every page on the screen again; pulling down reads the first', async () => {
  const d = desk({ request: { work: 'approved' } });
  await d.last().answer(listed(['a', 'b'], 1, 3));
  void d.now().more();
  await d.last().answer(listed(['c'], 2, 3));
  await d.news();
  assert.equal(d.now().pulled, false);
  await d.last().answer(listed(['new', 'a'], 1, 3));
  assert.deepEqual(d.ids(), ['a', 'b', 'c'], 'the list waits for all its pages');
  await d.last().answer(listed(['a', 'b'], 2, 3));
  assert.deepEqual([d.ids(), d.now().data.paged.page], [['new', 'a', 'b'], 2]);
  assert.deepEqual(d.paths().slice(2), ['/g1/work/approved', '/g1/work/approved?page=2']);

  d.now().pull();
  assert.deepEqual([d.now().pulled, d.now().busy], [true, true]);
  await d.last().answer(listed(['new', 'a'], 1, 3));
  assert.deepEqual([d.ids(), d.now().pulled, d.asked.length], [['new', 'a'], false, 5]);
});

test('a list that got shorter ends at its last page', async () => {
  const d = desk({ request: { work: 'approved' } });
  await d.last().answer(listed(['a'], 1, 2));
  void d.now().more();
  await d.last().answer(listed(['b'], 2, 2));
  await d.news();
  await d.last().answer(listed(['a'], 1, 1));
  assert.deepEqual([d.ids(), d.asked.length], [['a'], 3]);
  await d.news();
  await d.last().answer(listed(['a'], 1, 2));
  assert.deepEqual([d.ids(), d.asked.length], [['a'], 4], 'one page is on the screen now');
});

test('an answer for another tab, or older than the last question, is dropped', async () => {
  const d = desk({ kept: { 'work-g1-fix': listed(['kept'], 1, 1) } });
  await d.last().answer(listed(['a'], 1, 1, { message: 'todo' }));
  void d.now().refresh();
  const late = d.last();
  d.now().setPreset('due');
  d.now().setQuery('x');
  d.now().setTab('fix');
  assert.deepEqual([d.now().tab, d.now().ready, d.ids(), d.now().data.message], ['fix', false, [], 'todo']);
  assert.deepEqual([d.now().preset, d.now().query], ['all', '']);
  await late.answer(listed(['late']));
  assert.deepEqual([d.now().ready, d.ids(), d.now().busy], [true, ['kept'], true]);
  await d.last().answer(listed(['f']));
  assert.deepEqual([d.ids(), d.last().path], [['f'], '/g1/work/fix']);

  void d.now().refresh();
  const first = d.last();
  void d.now().refresh();
  await first.fail(new ApiError(500, 'bad'));
  assert.deepEqual([d.now().error, d.now().busy], ['', true]);
  await d.last().answer(listed(['g']));
  assert.deepEqual([d.ids(), d.now().busy], [['g'], false]);
});

test('a next page that comes after a refresh began is dropped', async () => {
  const d = desk({ request: { work: 'approved' } });
  await d.last().answer(listed(['a'], 1, 2));
  void d.now().more();
  const page = d.last();
  void d.now().refresh();
  await page.answer(listed(['b'], 2, 2));
  assert.deepEqual([d.ids(), d.now().busy], [['a'], true]);
  await d.last().answer(listed(['c'], 1, 2));
  assert.deepEqual([d.ids(), d.now().busy], [['c'], false]);
});

test('a notice opens its tab, and leaving the screen drops what is on its way', async () => {
  const d = desk();
  await d.last().answer(listed(['a']));
  d.ask({ work: 'review' });
  assert.deepEqual([d.now().tab, d.last().path], ['review', '/g1/work/review']);
  d.leave();
  await d.last().answer(listed(['r']));
  assert.deepEqual([d.now().ready, d.saved.length], [false, 1]);
});

test('the search of Approved asks the site over every page, and is not kept', async () => {
  const d = desk({ request: { work: 'approved' } });
  await d.last().answer(listed(['a', 'b'], 1, 2));
  assert.equal(d.now().serverSearch, true);
  d.now().setQuery(' tree 1&2 ');
  assert.deepEqual([d.now().filtered, d.ids()], [false, ['a', 'b']], 'nothing until it is submitted');
  d.now().search();
  assert.deepEqual([d.last().path, d.now().ready], ['/g1/work/approved?q=tree%201%262', false]);
  await d.last().answer(listed(['t1'], 1, 2, { q: 'tree 1&2' }));
  void d.now().more();
  assert.equal(d.last().path, '/g1/work/approved?page=2&q=tree%201%262');
  await d.last().answer(listed(['t2'], 2, 2, { q: 'tree 1&2' }));
  assert.deepEqual([d.ids(), d.saved.length], [['t1', 't2'], 1]);
  await d.news();
  await d.last().answer(listed(['t1'], 1, 2, { q: 'tree 1&2' }));
  assert.equal(d.last().path, '/g1/work/approved?page=2&q=tree%201%262');
  await d.last().answer(listed(['t2'], 2, 2, { q: 'tree 1&2' }));

  d.now().search();
  await d.last().answer(listed(['t3'], 1, 2, { q: 'tree 1&2' }));
  assert.deepEqual([d.ids(), d.asked.length], [['t3'], 6], 'the same search again: its first page');
  d.now().clear();
  assert.deepEqual([d.now().query, d.last().path], ['', '/g1/work/approved']);
  await d.last().answer(listed(['a', 'b'], 1, 2));
  assert.deepEqual([d.ids(), d.saved.length], [['a', 'b'], 2]);
});

test('elsewhere the search and the quick views look at the rows that are there', async () => {
  const d = desk();
  await d.last().answer(listed([row('tree'), row('house', { claim: 'mine', dueMs: 5, day: '' })]));
  const shown = () => d.now().sections.map(s => [s.title, s.data.map(r => r.id)]);
  assert.deepEqual([d.now().serverSearch, d.now().filtered, shown().length], [false, false, 2]);
  d.now().setQuery(' TREE ');
  d.now().search();
  assert.deepEqual([d.now().filtered, shown(), d.asked.length], [true, [['1 Dec', ['tree']]], 1]);
  d.now().reset();
  d.now().setPreset('mine');
  assert.deepEqual([d.now().filtered, shown()[0][1]], [true, ['house']]);
  d.now().setPreset('due');
  assert.deepEqual([d.now().filtered, shown()], [false, [['', ['house', 'tree']]]]);
});
