// The app against a real site, for somebody in every role (website backend/tests/helpers/everyone-site.js): that both agree on
// which places each person has, and that each one's work goes through with what the app sends. The site's own side of the first
// question is its tests/apps/phone-site.test.js. Local, as site.cjs: needs the sibling website and MODEL3D_TEST_DATABASE_URL.
const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');
const localSite = require('./localSite.cjs');
const { english } = require('./helpers/words.cjs');

const { w } = english;
const format = service('format', { './i18n': english });
const { screenFor, routeOf } = service('notify', {
  '@react-navigation/native': { createNavigationContainerRef: () => ({}) },
  'react-native': {},
  './i18n': english,
});
const words = service('tasks/words', { '../format': format, '../i18n': english });

/** The files on the phone, by their address */
const disk = new Map();
class File {
  constructor(uri) {
    this.uri = uri;
  }
  get size() {
    return disk.get(this.uri).length;
  }
  open() {
    const bytes = disk.get(this.uri);
    return {
      offset: 0,
      readBytes(n) {
        const part = bytes.subarray(this.offset, this.offset + n);
        this.offset += part.length;
        return new Uint8Array(part);
      },
      close() {},
    };
  }
}
function pick(name, content) {
  const uri = 'file:///' + name;
  disk.set(uri, Buffer.from(content));
  return { uri, name, size: disk.get(uri).length, modified: 1 };
}

const { foundPeople } = service('chat/directory', { '../i18n': english });
const viewsAnd = (places, api) => ({
  places,
  views: service('views', { 'expo-sqlite/kv-store': {}, './api': api, './i18n': english, './places': places }),
});

/** The app's services as this person, signed in with the api given */
function appOf(api) {
  const jobs = service('jobs', {
    './files': { discardUpload() {} },
    './background': { beginTransfer: async () => ({ progress() {}, finish() {} }), stopTransfers() {} },
  });
  const upload = service('tasks/upload', {
    '../api': api,
    'expo-crypto': {
      CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
      digest: (name, bytes) => globalThis.crypto.subtle.digest(name, bytes),
    },
    'expo-file-system': { File },
  });
  return {
    api,
    jobs,
    upload,
    ...viewsAnd(service('places', { './api': api }), api),
    features: service('features', {
      './api': api,
      './files': {},
      './format': format,
      './notify': { routeOf },
    }),
    work: service('tasks/workbench', { '../api': api, '../cache': {}, zod: require('zod') }),
    shots: service('chat/shots', {
      '../api': api,
      '../cache': { keptAnswer: async () => null, keepAnswer: async () => {} },
      zod: require('zod'),
    }),
    client: service('client', { './api': api, './format': format, './i18n': english }),
    general: service('tasks/general', {
      '../api': api,
      '../background': { waitForForeground: async () => true },
      '../diagnostics': { reportFailure() {} },
      '../i18n': english,
      '../jobs': jobs,
      '../live': { stepped() {} },
      '../notify': { routeOf },
      './upload': upload,
    }),
    shotJobs: service('tasks/jobs', {
      '../api': api,
      '../background': {},
      '../diagnostics': {},
      '../failure': {},
      '../fetchFile': {},
      '../files': {},
      '../format': format,
      '../i18n': english,
      '../jobs': jobs,
      './download': {},
      './transfers': {},
      './upload': upload,
      './workbench': {},
    }),
  };
}
/** What the app shows is no key of a word that is missing */
const said = text => {
  assert.ok(text);
  assert.doesNotMatch(text, /\b(?:work|page|delivery|ui|chat|workbench)\.\w+|undefined|\{\w+\}/);
  return text;
};

test('the app and the site agree, whoever is signed in', { timeout: 300000 }, async t => {
  const { phone, password, ids, people } = await localSite(t, { everyone: true });
  const as = {};
  const seen = {};
  await Promise.all(
    people.map(async ({ id }) => {
      const api = phone();
      await api.signIn(`${id}@x.test`, password);
      as[id] = appOf(api);
      seen[id] = (await api.page('/chat')).shared;
    }),
  );
  const opens = (id, path) =>
    as[id].api.page(path).then(
      x => x.page,
      e => {
        assert.ok(e.status, `${id} ${path}: ${e.message}`);
        return null;
      },
    );
  const shot = n => `${ids.pack}-T00${n}`;
  const rowOf = async (who, n, tab = 'todo') => (await as[who].work.findRow('g1', shot(n), tab))?.row;

  await t.test("every page of a person's website menu is somewhere in the app, and every place opens", async () => {
    for (const { id, roles } of people) {
      // admins look at the pages of the others
      const admin = roles.includes('admin');
      const p = as[id].places.placesOf(seen[id]);
      const more = new Set([...p.pages, ...p.more].map(x => x.href));
      const orgs = p.work.map(x => x.org);
      const projects = p.projects.map(x => x.id);
      const offline = p.offline.map(x => `/${x.org}/offline`);
      /** Whether the app has a way to this screen for them: a tab, or a row in the profile */
      const has = ({ name, params } = {}) => {
        if (name === 'Pay') return p.earnings;
        if (name === 'Plan') return p.plan;
        if (name === 'Announcements') return p.announcements !== null;
        // everybody has it, under Me
        if (name === 'Projects') return true;
        if (name === 'Guide') return projects.includes(params.id);
        if (name === 'Delivery') return p.client;
        if (name !== 'Home') return false;
        if (params.project) return p.projects.some(x => x.id === params.project && x.flow === 'tasks');
        if (params.org) return orgs.includes(params.org);
        return { briefs: p.briefs, client: p.client }[params.tab];
      };
      for (const item of seen[id].nav.flatMap(g => g.items))
        assert.ok(
          more.has(item.href) || offline.includes(item.href.split('?')[0]) || has(screenFor(item.href)),
          `${id}: ${item.name} (${item.href})`,
        );
      for (const path of offline) {
        const { page, props } = await as[id].api.page(path);
        assert.equal(page, 'org-offline');
        assert.ok(Array.isArray(props.rows) && props.counts && props.org.name, `${id}: ${path}`);
      }
      for (const { href } of [...p.pages, ...p.more]) {
        assert.equal(routeOf(href).name, 'Site', `${id}: ${href}`);
        assert.ok(await opens(id, href), `${id}: ${href}`);
      }
      // and the other way round: what the app leaves out is not theirs
      for (const [path, mine] of [
        ['/plan', p.plan],
        ['/earnings', p.earnings],
        ['/client', p.client || admin],
        ['/briefs', p.briefs || admin],
      ])
        assert.equal(!!(await opens(id, path)), mine, `${id} ${path}`);
      for (const org of orgs) assert.equal((await as[id].work.loadWork(org, 'todo')).org.id, org);
      for (const { id: project, flow } of p.projects) {
        assert.equal(await opens(id, `/documents?production=${project}`), 'documents');
        // (Bob has not agreed to the project's terms yet)
        if (flow === 'tasks')
          assert.equal(
            await opens(id, as[id].general.itemsPath(project, 'mine')),
            id === 'bob' ? 'work-agree' : 'work',
          );
      }
    }
    assert.deepEqual(
      people.map(x => x.id).filter(id => as[id].places.placesOf(seen[id]).work.length),
      ['boss', 'fixer', 'lead', 'ann', 'bob', 'idle'],
      'who has a workbench',
    );
    assert.ok(as.off.places.placesOf(seen.off).offline.length, 'an offline tasker has their work in the Tasks tab');
  });

  await t.test('each role view lists places that open, and together they leave nothing out', async () => {
    const switchers = {};
    for (const { id } of people) {
      const { views, places, api } = as[id];
      const menus = await views.loadViews();
      if (!menus.length) continue;
      switchers[id] = menus.map(m => m.view);
      const whole = places.placesOf(seen[id]);
      const { orgId } = await api.me();
      const lists = menus.map(m => {
        assert.ok(m.en && m.zh && m.waiting >= 0, `${id} ${m.view}`);
        return views.placesIn(m, whole, orgId);
      });
      // a tab for who works there, a page under Me for who looks after it
      const orgsIn = (p, list) => [
        ...p[list].map(x => x.org),
        ...p.more.flatMap(x => (x.href.endsWith(`/${list}`) ? x.href.split('/')[1] : [])),
      ];
      for (const list of ['work', 'offline'])
        assert.deepEqual(
          [...new Set(lists.flatMap(p => orgsIn(p, list)))].sort(),
          whole[list].map(x => x.org).sort(),
          `${id}: ${list}`,
        );
      assert.deepEqual(
        [...new Set(lists.flatMap(p => p.projects.map(x => x.id)))].sort(),
        whole.projects.map(x => x.id).sort(),
        `${id}: projects`,
      );
      for (const page of ['plan', 'earnings', 'client'])
        assert.equal(
          lists.some(p => p[page]),
          whole[page],
          `${id}: ${page}`,
        );
      const briefs = lists.some(p => p.briefs);
      assert.ok(briefs || !whole.briefs, `${id}: briefs`);
      if (briefs) assert.equal(await opens(id, '/briefs'), 'briefs', id);
      for (const { href } of lists.flatMap(p => [...p.pages, ...p.more]))
        assert.ok(await opens(id, href), `${id}: ${href}`);
    }
    assert.ok(Object.keys(switchers).length, 'somebody has two roles');
  });

  await t.test(
    'teams, trials, the checklist and the Projects page answer everyone; an admin sets a co-admin',
    async () => {
      for (const { id } of people) {
        const { features } = as[id];
        const mine = await features.loadMyTeams();
        assert.ok(Array.isArray(mine.manages) && Array.isArray(mine.invites), id);
        for (const team of mine.manages) assert.ok((await features.loadTeam(team.id)).members, `${id}: ${team.name}`);
        assert.ok(Array.isArray((await features.loadMyTrials()).trials), id);
        await features.loadTeamTrials();
        assert.equal(typeof (await features.loadChecklist()).show, 'boolean', id);
        assert.ok(Array.isArray((await features.loadPosts()).posts), id);
      }
      const { features } = as.boss;
      const [team] = await features.findTeams('');
      const memberOf = async () => (await features.loadTeam(team.id)).members.find(m => !m.lead);
      const { id, co } = await memberOf();
      // just signed in: the site does not ask for the password again
      said(await features.setCo(team.id, id, !co));
      assert.equal((await memberOf()).co, !co);
      await features.setCo(team.id, id, co);
      await assert.rejects(as.ann.features.setCo(team.id, id, true), { status: 403, code: 'denied' });
    },
  );

  await t.test(
    'a shot: the guide first, taking it, what giving it up costs, and where a link to it leads',
    async () => {
      // the lead has not worked here yet: the guide is to be read first, and the app opens it
      const [lead, ann] = [as.lead, as.ann];
      const { refused } = await lead.shotJobs.askForZip('g1', shot(1));
      assert.equal(refused.guide, ids.shots);
      said(refused.text);
      const { guide } = (await lead.api.page(`/documents?production=${refused.guide}`)).props;
      await lead.api.postForm('/documents/guide/read', { production: refused.guide, at: guide.at });
      const may = await lead.shotJobs.askForZip('g1', shot(1));
      assert.equal(may.refused, undefined);

      const free = await rowOf('ann', 2);
      assert.equal(free.claim, 'none');
      const claim = (n, action) =>
        ann.api.postForm(`${ann.shotJobs.shotPath('g1', shot(n))}/claim?tab=todo`, { action });
      said((await claim(2, 'take')).ok);
      const mine = await rowOf('ann', 2);
      assert.equal(mine.claim, 'mine');
      assert.equal(mine.giveUp, 'group');
      assert.ok(said(words.giveUpText(mine)).includes(w('workbench.Row.giveUpFree')));
      assert.equal((await as.bob.shotJobs.askForZip('g1', shot(2))).refused.kind, 'bad', 'it is taken');
      said((await claim(2, 'give-up')).ok);
      assert.equal((await rowOf('ann', 2)).claim, 'none');

      // sent back: giving it up sends it to the repair desk and charges the review
      const back = await rowOf('ann', 5, 'fix');
      assert.ok(back.giveUpFeeMinor > 0);
      assert.ok(said(words.giveUpText(back)).includes(format.fmtCnyMinor(back.giveUpFeeMinor)));
      assert.match(words.noteText(back.review.note), /\[00:02\]/);
      assert.equal((words.noteText(back.review.note).match(/0?0:02/g) || []).length, 1, 'each time stands once');

      assert.deepEqual(await ann.work.locateTask(shot(5)), { org: 'g1', tab: 'fix' });
      assert.equal(await as.rev.work.locateTask(shot(6)), null, 'a reviewer sees it on a page of the site');
      assert.ok((await ann.work.deadline('g1')).open >= 1);
    },
  );

  await t.test('a result that the check refuses says why', async () => {
    const { upload } = as.ann;
    const signal = new AbortController().signal;
    const file = pick('T003.zip', 'PK\x03\x04 not a real result');
    const sent = await upload.uploadResult('g1', shot(3), file, signal, () => {});
    const end = await upload.pollReceipt('g1', shot(3), sent.id, signal, sent);
    assert.equal(end.ok, false);
    said(end.text);
    assert.equal((await rowOf('ann', 3)).claim, 'mine', 'the shot stays theirs');
  });

  await t.test('asking about a shot opens a chat with who can answer, and the shot goes with the message', async () => {
    const chat = await as.ann.shots.askAboutShot(shot(5));
    assert.ok(chat.title);
    assert.equal(chat.shot, shot(5));
    const sent = await as.ann.api.post(`/chat/api/c/${chat.id}/messages`, {
      text: 'Which arm?',
      cid: 'roles-message-1',
      shots: [chat.shot],
    });
    assert.deepEqual(sent.message.shots, [shot(5)]);
    as.ann.shots.wantShots([shot(5)]);
    let known;
    as.ann.shots.watchShots(() => known());
    await new Promise(resolve => {
      known = resolve;
    });
    assert.equal(as.ann.shots.shotOf(shot(5)).code, 'T005');
  });

  await t.test('a general task: taken, handed in with a file, and the next one', async () => {
    const { general, api, jobs } = as.ann;
    const pageOf = async id => (await api.page(general.itemPath(id))).props;
    const list = (await api.page(general.itemsPath(ids.tasks, 'mine'))).props;
    assert.ok(list.items.length && list.free.items.length);
    for (const line of general.termLines((await api.page(`/documents?production=${ids.tasks}`)).props.terms, String))
      said(line);

    // one that came back says why
    assert.match(said(general.whyBack(await pageOf(ids.items.A3))), /blurred.*The rim is missing/);

    said(await general.itemStep(ids.items.A1, 'claim'));
    const taken = await pageOf(ids.items.A1);
    assert.equal(general.whyBack(taken), '');
    assert.equal(taken.item.mine, true);
    assert.equal(taken.handIn.may, true);
    for (const line of general.ruleLines(taken.handIn)) said(line);
    let written = 0;
    const about = { id: ids.items.A1, name: 'A1', version: 0 };
    const text = { note: 'First & last', body: 'Two wheels', link: '' };
    await general.handIn(about, [pick('wheel one.txt', 'a wheel')], text, () => written++);
    const [job] = jobs.jobs();
    assert.deepEqual(job.message, { kind: 'ok', text: said(w('work.said.handedIn')) });
    assert.equal(written, 1);
    const { versions, item } = await pageOf(ids.items.A1);
    assert.equal(item.status, 'submitted');
    assert.equal(versions[0].note, 'First & last');
    assert.deepEqual(
      versions[0].files.map(f => f.name),
      ['wheel one.txt'],
    );

    // whoever reviews gets the way to the site's page for it with the task; nobody else does
    const { reviewUrl } = (await as.rev.api.page(general.itemPath(ids.items.A1))).props;
    assert.ok(reviewUrl && (await opens('rev', reviewUrl)), reviewUrl);
    assert.equal((await pageOf(ids.items.A1)).reviewUrl, '');

    // who has not agreed to the project's terms is asked first, by its list and by a task opened from a link
    const other = as.bob;
    const free = other.general.itemPath(ids.items.A6);
    for (const path of [other.general.itemsPath(ids.tasks, 'mine'), free]) {
      const { page, props } = await other.api.page(path);
      assert.deepEqual([page, props.terms], ['work-agree', 'Show these pictures to nobody else.'], path);
    }
    await other.general.agree(ids.tasks);
    assert.equal((await other.api.page(free)).page, 'work-item');

    // for somebody else's task it is refused, with the site's reason, and what was written stays
    await other.general.handIn({ id: ids.items.A2, name: 'A2', version: 0 }, [], text, () => written++);
    const [refused] = other.jobs.jobs();
    assert.equal(refused.message.kind, 'bad');
    assert.notEqual(said(refused.message.text), english.t.handInFailed);
    assert.equal(written, 1);
    // the site chooses among their shots and tasks: here a shot, which opens itself and not only its list
    const { to: next, elsewhere } = await general.nextTask(ids.tasks);
    assert.equal(elsewhere, true);
    assert.equal(next.name, 'Task');
    assert.ok([shot(3), shot(5)].includes(next.params.id), next.params.id);
  });

  await t.test('a client answers a delivery and a general task; one who only looks cannot', async () => {
    const { client, api } = as.cli;
    const list = (await api.page('/client')).props;
    assert.deepEqual(list.list.map(x => x.id).sort(), [ids.done, ids.pack]);
    for (const x of list.list) said(`${client.stageText(x.stage, x.signedPartial)} ${client.countsText(x)}`);
    const pack = async who => (await as[who].api.page(client.projectPath(ids.done))).props.project;
    const p = await pack('cli');
    assert.equal(client.mayDecide(p), true);
    for (const line of [...client.deliveryNotes(p), client.versionText(p.delivery), client.signOffQuestion(p, 1)])
      said(line);
    const looked = await pack('look');
    assert.equal(client.mayDecide(looked), false);
    await assert.rejects(as.look.client.signOff({ ...looked, canAct: true }), { status: 403 });

    const [one] = p.shots;
    const remark = { shotId: one.id, seconds: '9999', note: 'Too dark' };
    if (one.duration) await assert.rejects(client.askChanges(p, [remark]), { status: 422 });
    await assert.rejects(client.signOff({ ...p, delivery: { ...p.delivery, version: 'another' } }), { status: 409 });
    said(await client.askChanges(p, [{ ...remark, seconds: '' }]));
    assert.equal((await pack('cli')).decision, 'changes');

    const d = (await api.page(client.deliveryPath(ids.tasks))).props;
    const [x] = d.delivered;
    assert.equal(x.code, 'A5');
    // until when each waits for an answer: a date, or '' when it does not count by itself
    const dates = [...list.list.map(y => y.autoSignoffAt), ...list.general.map(y => y.acceptAt), x.acceptAt];
    for (const at of dates) assert.ok(at === '' || Date.parse(at) > 0, `answer by ${at}`);
    for (const line of [...list.list.map(client.packageAnswerBy), ...list.general.map(client.generalAnswerBy)])
      assert.doesNotMatch(line, /undefined|\{/);
    t.diagnostic(`answer by: ${JSON.stringify(dates)}`);
    said(await client.answerFor(d, x));
    const after = (await api.page(client.deliveryPath(ids.tasks))).props;
    assert.deepEqual([after.delivered.length, after.accepted.length], [0, 1]);
  });

  await t.test(
    'a tasker finds everybody; a leader invites one of them from the chat, who takes it on the card',
    async () => {
      const found = async (who, text) => {
        const directory = await as[who].api.api('/chat/api/people');
        return foundPeople(directory, text, new Set()).flatMap(s => s.data.map(x => x.p.id));
      };
      // clients are met in their projects only
      for (const { id, roles } of people) {
        if (id === 'ann' || roles.includes('client')) continue;
        const { name } = await as[id].api.me();
        assert.ok((await found('ann', name)).includes(id), `${id}: ${name}`);
      }
      assert.ok((await found('ann', 'Harbor team')).includes('lead'), 'by the name of the team');
      assert.equal(await as.ann.features.findAccount('idle@x.test'), 'idle');

      const [team] = (await as.lead.features.loadMyTeams()).manages;
      assert.deepEqual((await as.ann.features.loadMyTeams()).manages, []);
      await assert.rejects(as.ann.features.inviteTo(team.id, 'idle'));
      said(await as.lead.features.inviteTo(team.id, 'idle'));
      const { id: chat } = await as.idle.api.post('/chat/api/direct', { with: 'lead' });
      const cards = async () =>
        (await as.idle.api.api(`/chat/api/c/${chat}/messages`)).messages.flatMap(m => (m.card ? [m.card] : []));
      const [card] = await cards();
      assert.deepEqual([card.type, card.state, card.team], ['invite', 'open', team.name]);
      assert.deepEqual(as.idle.features.cardSteps(card), ['accept', 'decline']);
      await as.idle.features.teamStep(as.idle.features.cardPath(card, 'accept'));
      assert.equal((await as.idle.features.loadMyTeams()).team.id, team.id);
      assert.equal((await cards())[0].state, 'accepted');
    },
  );

  await t.test('every notice that came of it opens a page its reader may see', async () => {
    let n = 0;
    for (const { id } of people) {
      const { items } = await as[id].api.api('/notices/api?limit=50');
      for (const { url } of items.filter(x => x.url)) {
        n++;
        assert.ok(routeOf(url), `${id}: ${url}`);
        assert.ok(await opens(id, url), `${id}: ${url}`);
      }
    }
    assert.ok(n > 3, `${n} notices`);
  });
});
