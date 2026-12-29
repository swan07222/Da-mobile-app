const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const { english, wordsIn } = require('./helpers/words.cjs');

const { ApiError } = service('api/errors', {});
const asked = [];
let answer = () => ({});
const features = service('features', {
  './api': {
    ApiError,
    api: async (path, init) => {
      asked.push([path, init?.method || 'GET', init?.body]);
      return answer(path);
    },
    post: async (path, data) => {
      asked.push([path, 'POST', data]);
      return answer(path);
    },
  },
  './format': service('format', { './i18n': { lang: 'en', w: k => k, t: {} } }),
  './files': { appendFile: (form, field, file) => form.append(field, file.name) },
  './notify': { routeOf: path => ({ name: 'Site', params: { path, title: '' } }) },
});
const last = () => asked.at(-1);

test('team steps go to the site, which says what happened', async () => {
  answer = () => ({ ok: true, result: 'already', message: 'already invited' });
  assert.equal(await features.teamStep(features.teamPath('t 1', 'invites'), { account: 'ann' }), 'already invited');
  assert.deepEqual(last(), ['/api/v1/teams/t%201/invites', 'POST', { account: 'ann' }]);
  await features.findTeams(' a&b ');
  assert.equal(last()[0], '/api/v1/teams?q=a%26b');
  assert.equal(features.teamWaiting({ pending: 2, invites: [{}] }), 3);
  assert.equal(features.teamWaiting(null), 0);
});

test('an admin sets a co-admin; the site may ask for the password first', async () => {
  answer = () => {
    throw new ApiError(403, 'password-required', 'Enter your password');
  };
  await assert.rejects(features.setCo('A', 'u 1', true), features.needsProof);
  assert.deepEqual(last(), ['/api/v1/teams/A/members/u%201/co', 'POST', { on: '1' }]);
  answer = () => ({ ok: true, result: 'team', message: 'Team saved', co: false });
  assert.equal(await features.setCo('A', 'u 1', false, { password: 'p', otp: '123456' }), 'Team saved');
  assert.deepEqual(last()[2], { on: '', password: 'p', otp: '123456' });
  assert.ok(!features.needsProof(new ApiError(403, 'denied', 'no')));
});

test('an admin invites only to a team they manage, a super admin to all', () => {
  const may = (...roles) => features.mayInvite({ roles }, [{ id: 'A' }], 'B');
  assert.deepEqual([may('tasker_online'), may('admin'), may('superadmin')], [true, false, true]);
  assert.ok(features.mayInvite({ roles: ['admin'] }, [{ id: 'B' }], 'B'));
});

test('a team card offers only what the reader may do, at the right address', () => {
  const card = { type: 'request', teamId: 'A', id: 'r_1', state: 'open', canAnswer: true, canCancel: false };
  assert.deepEqual(features.cardSteps(card), ['accept', 'decline']);
  assert.deepEqual(features.cardSteps({ ...card, canAnswer: false, canCancel: true }), ['cancel']);
  assert.deepEqual(features.cardSteps({ ...card, state: 'accepted' }), []);
  assert.equal(features.cardPath(card, 'accept'), '/api/v1/teams/A/requests/r_1/accept');
  assert.equal(features.cardPath({ ...card, type: 'invite' }, 'decline'), '/api/v1/teams/invites/A/decline');
});

test('trial steps follow where the trial stands', async () => {
  const at = (status, given = 1) => features.trialSteps({ status, given });
  assert.deepEqual(features.trialSteps(undefined), ['release']);
  assert.deepEqual(at('trying'), ['withdraw', 'end']);
  assert.deepEqual(at('notStarted'), ['withdraw', 'end']);
  assert.deepEqual(at('archived'), ['release']);
  assert.deepEqual([at('passed'), at('failed')], [[], []]);
  assert.deepEqual(['todo', 'rejected', 'team', 'approved'].map(features.clipTab), [
    'todo',
    'fix',
    'review',
    'approved',
  ]);
  await features.trialStep('end', 'p1', 'l2', 'gone');
  assert.deepEqual(last(), ['/api/v1/trials/end', 'POST', { person: 'p1', level: 'l2', reason: 'gone' }]);
});

test('someone who manages no team has no member trials; other failures show', async () => {
  answer = () => {
    throw Object.assign(new Error('no'), { status: 403 });
  };
  assert.equal(await features.loadTeamTrials(), null);
  answer = () => {
    throw Object.assign(new Error('down'), { status: 500 });
  };
  await assert.rejects(features.loadTeamTrials());
  answer = () => ({});
});

test('checklist steps lead to the app screens', () => {
  const to = (key, href) => features.stepTarget({ key, href });
  assert.deepEqual(to('team', '/start?stay=1'), { name: 'Teams' });
  assert.deepEqual(to('trialUpload', '/g/work'), { name: 'Trials' });
  assert.equal(to('tool', features.TOOL_PATH), 'tool');
  assert.equal(to('claim', '/g/work').params.path, '/g/work');
});

test('a post is checked before it is sent', () => {
  const ok = { title: 'x', kind: '3d', requirements: 'y', replyBy: '2027-01-10', budget: '' };
  const problem = (over, files = 0, was = '') => features.postProblem({ ...ok, ...over }, files, was, '2027-01-01');
  assert.equal(problem({}), '');
  assert.equal(problem({ title: ' ' }), 'title');
  assert.equal(problem({ requirements: '' }), 'requirements');
  for (const replyBy of ['2026-12-31', '2027-02-30', 'soon', '2027-13-01'])
    assert.equal(problem({ replyBy }), 'replyby', replyBy);
  assert.equal(problem({ replyBy: '2026-12-31' }, 0, '2026-12-31'), '', 'an old deadline stays');
  assert.equal(problem({}, 11), 'filecount');
  assert.equal(features.dayFrom(14, Date.UTC(2026, 11, 29, 3)), '2027-01-12');
  // 23:30 in London is the next day for the site
  assert.equal(features.dayFrom(0, Date.UTC(2026, 11, 29, 23, 30)), '2026-12-30');
});

test('posting and editing send the form to the right address', async () => {
  const fields = { title: ' T ', kind: '3d', requirements: 'r', replyBy: '2027-01-10', budget: '' };
  await features.savePost('', fields, [{ name: 'a.pdf' }]);
  assert.equal(last()[0], '/api/v1/hall');
  assert.equal(last()[2].get('title'), 'T');
  assert.deepEqual(last()[2].getAll('files'), ['a.pdf']);
  await features.savePost('h_1', fields, [], ['f1', 'f2']);
  assert.equal(last()[0], '/api/v1/hall/h_1');
  assert.deepEqual(last()[2].getAll('remove'), ['f1', 'f2']);
  answer = () => ({ id: 'u2' });
  assert.equal(await features.findAccount(' Ann@x.test '), 'u2');
  assert.deepEqual(last(), ['/chat/api/find', 'POST', { account: 'Ann@x.test' }]);
});

test('the new words are in both languages', () => {
  const keys = o =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? keys(v).map(x => `${k}.${x}`) : [k]));
  assert.deepEqual(keys(english.t), keys(wordsIn('zh').t));
});
