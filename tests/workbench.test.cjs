const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

class ApiError extends Error {
  constructor(status) {
    super('request failed');
    this.status = status;
  }
}

function workbench(page, api, request) {
  return service('tasks/workbench', {
    '../cache': {},
    '../api': { page, api, request, ApiError },
    zod: require('zod'),
  });
}

test('a moved task is looked up in the original tab first, then in workbench order', async () => {
  const calls = [];
  const row = { id: 'shot #1' };
  const client = workbench(async path => {
    calls.push(path);
    return { props: { rows: path.includes('/fix?') ? [row] : [] } };
  });
  assert.deepEqual(await client.findRow('group one', row.id, 'review'), { row, tab: 'fix' });
  assert.deepEqual(calls, [
    '/group%20one/work/review?find=shot%20%231',
    '/group%20one/work?find=shot%20%231',
    '/group%20one/work/fix?find=shot%20%231',
  ]);
});

test('a link to a shot alone finds its work group and tab where the site sends it', async () => {
  let answer;
  const asked = [];
  const client = workbench(undefined, undefined, async path => {
    asked.push(path);
    return answer;
  });
  const at = (path, status = 200) => {
    answer = { ok: status < 400, status, url: 'https://example.test' + path };
    return client.locateTask('shot #1');
  };
  assert.deepEqual(await at('/g-1/work/fix?production=&find=x&open=x#task-x'), { org: 'g-1', tab: 'fix' });
  assert.deepEqual(await at('/g-1/work?find=x'), { org: 'g-1', tab: 'todo' });
  assert.equal(await at('/dispatch/projects/p1?shot=S1'), null);
  assert.equal(await at('/start'), null);
  await assert.rejects(at('/work/shot/x', 503), e => e.status === 503);
  assert.equal(asked[0], '/work/shot/shot%20%231');
});

test('only a missing deadline endpoint falls back to the full workbench', async () => {
  let calls = 0;
  const fallback = async () => {
    calls++;
    return { props: { rows: [], mine: { open: 2 } } };
  };
  for (const status of [403, 500, 404]) {
    const client = workbench(fallback, async () => {
      throw new ApiError(status);
    });
    if (status === 404) assert.deepEqual(await client.deadline('group'), { open: 2 });
    else await assert.rejects(client.deadline('group'), { status });
  }
  await assert.rejects(workbench(fallback, async () => ({ mine: 'invalid' })).deadline('group'));
  assert.equal(calls, 1);
});

test('leaving an upload receipt screen cancels its timer and prevents follow-up requests', async () => {
  const ctrl = new AbortController();
  const timers = new Set();
  let calls = 0;
  const upload = service(
    'tasks/upload',
    {
      'expo-file-system': {},
      'expo-crypto': {},
      '../api': {
        sessionId: () => 1,
        checkSession() {},
        uploadResponse: async (_path, options) => {
          calls++;
          assert.equal(options.signal, ctrl.signal);
          return { state: 'done', ok: true };
        },
      },
    },
    {
      setTimeout(fn) {
        timers.add(fn);
        return fn;
      },
      clearTimeout(fn) {
        timers.delete(fn);
      },
    },
  );
  assert.deepEqual(await upload.pollReceipt('org', 'task', 'id', ctrl.signal), { state: 'done', ok: true });
  const pending = upload.pollReceipt('org', 'task', 'id', ctrl.signal, { state: 'queued' });
  assert.equal(timers.size, 1);
  ctrl.abort();
  await assert.rejects(pending, upload.Stopped);
  assert.equal(timers.size, 0);
  assert.equal(calls, 1);
});

test('the profile lists several roles apart, from a site that sends a list or one text', async () => {
  const rolesOf = async roles => {
    const places = service('places', {
      './api': {
        page: async () => ({ shared: { nav: [{ key: 'me', name: 'Me', items: [] }], me: { id: 'a', roles } } }),
      },
    });
    return (await places.loadPlaces()).me.roles;
  };
  assert.equal(await rolesOf(['Dispatch', 'Review']), 'Dispatch · Review');
  assert.equal(await rolesOf('Dispatch, Review'), 'Dispatch, Review');
  assert.equal(await rolesOf(undefined), '');
});

test('a shot that left the group shows what was done to it, not its old buttons', () => {
  const { goneText } = require('./service.cjs')('tasks/words', { '../format': {}, '../i18n': { w: k => k } });
  assert.deepEqual(goneText({ kind: 'ok', text: 'You abandoned S0004.' }), { title: 'You abandoned S0004.' });
  for (const last of [null, { kind: 'bad', text: 'No network' }])
    assert.equal(goneText(last).title, 'workbench.Row.thisTaskIsNoLonger');
});

const { english } = require('./helpers/words.cjs');
const words = () =>
  service('tasks/words', { '../format': service('format', { './i18n': english }), '../i18n': english });

test("a reviewer's times stand once, in brackets, whether the site found them in the text or beside it", () => {
  const { noteText } = words();
  assert.equal(
    noteText([{ text: 'Hand flickers at ' }, { text: '0:02', sec: 2 }, { text: ', then stops' }]),
    'Hand flickers at [00:02], then stops',
  );
  assert.equal(noteText([{ t: 65.4, text: 'Too dark' }]), '[01:05] Too dark');
  assert.equal(noteText([{ sec: 0, text: '(0:00.5)' }]), '[00:00]');
  assert.equal(noteText(undefined), '');
});

test('giving a shot up says where it goes and what it costs before it is done', () => {
  const { giveUpText } = words();
  const { w } = english;
  const row = over => ({ giveUp: 'group', giveUpFeeMinor: 0, test: false, claimDue: null, ...over });
  assert.equal(giveUpText(row()), `${w('workbench.Row.giveUpGroup')} ${w('workbench.Row.giveUpFree')}`);
  const repair = giveUpText(row({ giveUp: 'repair', giveUpFeeMinor: 40 }));
  assert.ok(repair.startsWith(w('workbench.Row.giveUpRepair')));
  assert.match(repair, /¥0\.40/);
  const soon = { halfPayAt: Date.now() + 3600_000, releaseAt: null };
  assert.notEqual(giveUpText(row({ claimDue: soon })), giveUpText(row()), 'half pay when it is taken again later');
  assert.equal(giveUpText(row({ claimDue: soon, test: true })), giveUpText(row()), 'a test shot pays nothing');
  const nextYear = { halfPayAt: Date.parse('2099-01-01T04:00:00Z'), releaseAt: null };
  assert.match(giveUpText(row({ claimDue: nextYear })), /2099\/01\/01 12:00/, 'the hour of a time ahead is kept');
  assert.ok(
    giveUpText(row({ claimDue: { halfPayAt: 1, releaseAt: null } })).endsWith(w('workbench.Row.releaseAlreadyHalf')),
  );
});

test('the review fee is said with the percentage the site uses now', async () => {
  const { payText } = words();
  const fees = { count: 1, base: 399, fee: 20, pay: 379 };
  const at = async shared => {
    const client = workbench(async () => ({
      props: { rows: [{ id: 'a', payMinor: 379, fees }, { id: 'b' }] },
      shared,
    }));
    const { rows } = await client.loadWork('g', 'approved');
    assert.deepEqual(rows[1], { id: 'b' });
    return payText(rows[0]);
  };
  assert.match(await at({ site: { feePct: 5 } }), /¥0\.20.*5%.*¥3\.79/);
  assert.match(await at(undefined), /3%/, 'an older site does not say it');
});

test('full pay is over when the site says so, even if the clock of the phone is behind', () => {
  const { isOverdue } = words();
  const at = 1_000_000;
  const row = over => ({
    claim: 'mine',
    state: 'todo',
    test: false,
    late: false,
    claimDue: { halfPayAt: at },
    ...over,
  });
  assert.equal(isOverdue(row(), at - 1), false);
  assert.equal(isOverdue(row(), at), true);
  assert.equal(isOverdue(row({ late: true }), at - 60_000), true);
  assert.equal(isOverdue(row({ late: true, claimDue: null }), at), false);
});

test('what is wrong with a ZIP is read line by line', () => {
  const { whyText } = words();
  const head = english.w('workbench.QuickUpload.details');
  assert.equal(
    whyText('Your upload needs 2 fixes: Missing file: a.blend | Missing file: meta.json'),
    `${head}: Your upload needs 2 fixes:\nMissing file: a.blend\nMissing file: meta.json`,
  );
  assert.equal(
    whyText('这次提交有 2 处需要修改：缺少 a | 缺少 b'),
    `${head}: 这次提交有 2 处需要修改：\n缺少 a\n缺少 b`,
  );
  assert.equal(whyText('File exceeds the limit: 2 GB'), `${head}: File exceeds the limit: 2 GB`);
});

test('sentences follow each other as the language writes them', () => {
  const { wordsIn } = require('./helpers/words.cjs');
  assert.equal(wordsIn('zh').inARow('可以。', '不收费。'), '可以。不收费。');
  assert.equal(wordsIn('en').inARow('It goes back.', 'It is free.'), 'It goes back. It is free.');
});

test('a shot taken again after its full pay ended does not say that full pay ended just now', () => {
  const { halfWhy } = words();
  // (in the year it is now in Beijing: a time of another year is written as the date alone)
  const year = new Date(Date.now() + 8 * 3600e3).getUTCFullYear();
  const late = { kind: 'late', at: Date.parse(`${year}-06-20T04:00:00Z`), n: 0, by: '' };
  assert.match(halfWhy({ halfReasons: [late] }), /full pay ended .*12:00/);
  const again = halfWhy({ halfReasons: [{ ...late, retaken: true }] });
  assert.ok(again.includes(english.t.halfRetaken));
  assert.doesNotMatch(again, /12:00/);
});
