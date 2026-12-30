// Synthetic UI data for an isolated Android preview. Use only with the test application ID.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const WebSocket = require('ws');
const at = minutes => new Date(Date.now() - minutes * 60000).toISOString();
const account = {
  id: 'me',
  name: 'Alex Chen',
  email: 'alex@example.test',
  initials: 'AC',
  status: 'active',
  roles: ['admin', 'tasker_online'],
  orgId: 'north',
};
const item = (key, href, en, zh, badge) => ({ key, href, en, zh, ...(badge ? { badge } : {}) });
const group = (key, en, zh, items) => ({ key, en, zh, items });
const NORTH = group('org:north', 'North Studio', '北方工作室', [
  item('o-north', '/north/work', 'Workbench', '工作台', 12),
]);
const NOTICES = item('notices', '/notices', 'Announcements', '通知', 1);
/** A person with three roles: what the menu of each lists, and how much waits there */
const VIEWS = {
  admin: {
    names: ['Admin', '管理员'],
    n: 104,
    menu: [
      group('admin', 'Admin', '管理', [
        item('accounts', '/admin/accounts', 'Accounts', '账号与申请', 100),
        item('d-team', '/dispatch/team', 'Team now', '团队现况'),
      ]),
      group('pr:shore', 'North Shore', '北岸', [
        item('shore:review', '/reviewer?production=shore', 'Review', '检视', 4),
      ]),
      group('me', 'Me', '我的', [NOTICES]),
    ],
  },
  leader: {
    names: ['Team leader', '组长'],
    n: 3,
    menu: [
      NORTH,
      group('me', 'Me', '我的', [
        item('team-review', '/team/review', 'Team review', '组内检视', 2),
        item('team', '/team', 'Team progress', '团队进度', 1),
        item('briefs', '/briefs', 'Briefs for my team', '收到的需求'),
        NOTICES,
      ]),
    ],
  },
  tasker: {
    names: ['Tasker', '作业员'],
    n: 12,
    menu: [NORTH, group('me', 'Me', '我的', [item('plan', '/plan', 'My plan', '我的计划'), NOTICES])],
  },
};
const views = view => ({
  ok: true,
  view,
  views: Object.entries(VIEWS).map(([key, { names, n }]) => ({
    key,
    en: names[0],
    zh: names[1],
    n: key === view ? 0 : n,
  })),
  menu: VIEWS[view].menu,
});
const shared = {
  me: { ...account, roles: 'Admin' },
  nav: Object.values(VIEWS)
    .flatMap(v => v.menu)
    .map(g => ({ ...g, name: g.en, items: g.items.map(it => ({ ...it, name: it.en })) })),
};
const people = ['Maya Lin', 'James Park', 'Sofia Rivera', 'Noah James', 'Amelia Moon', 'Zoe Chan', 'Daniel Smith'].map(
  (name, i) => ({
    name,
    id: 'p' + i,
    initials: name
      .split(' ')
      .map(p => p[0])
      .join(''),
    photo: '',
    group: '',
    roles: ['Producer', 'Animator', 'Art director', 'Client'][i] || '',
    online: i % 2 === 0,
    groups: [{ key: i < 3 ? 'studio' : 'client', name: i < 3 ? 'Studio' : 'Client', kind: i < 3 ? 'team' : 'client' }],
  }),
);
/** Somebody one has no chat with yet, who leads another team */
people.push({
  ...people[0],
  id: 'p7',
  name: 'Ivy Stone',
  initials: 'IS',
  roles: 'Tasker',
  groups: [{ key: 'coast', name: 'Coast team', kind: 'team', lead: true }],
});
const conversations = people.slice(0, 7).map((p, i) => ({
  ...p,
  title: p.name,
  members: [account, p],
  type: 'direct',
  unread: [3, 1, 0, 0, 120, 0, 0][i],
  last: {
    seq: 4,
    from: p.id,
    at: at(i * 59 + 4),
    text: [
      'The latest lighting pass looks great.',
      'Can we review shot 018 together?',
      'Updated the sequence notes.',
      'Thank you for the preview!',
      'The storyboard is ready for review.',
      'I sent over a new reference.',
      'See you at the review.',
    ][i],
  },
}));
const mine = { open: 2, max: 5, fixes: 0, releaseAt: null, halfPayAt: null, fixAt: null };
const rows = ['Harbor approach', 'Lighthouse close-up', 'Wide shot of the bay'].map((name, i) => ({
  id: 's' + i,
  name: name + ' · SH0' + (18 + i),
  code: 'SH0' + (18 + i),
  pkg: `North_Shore_SH0${i + 18}`,
  file: 'harbor_' + (18 + i) + '.mp4',
  project: 'North Shore',
  folder: 'Sequence 03',
  client: 'Studio 12',
  state: 'todo',
  phase: 'todo',
  claim: i < 2 ? 'mine' : 'none',
  day: '1',
  dayLabel: 'Today',
  durationSec: 8 + i,
  video: true,
  payMinor: null,
  dueMs: Date.now() + 3600000 * 8,
}));
function fixture(url) {
  const path = url.pathname;
  if (path.startsWith('/api/v1/auth/')) return { account, accessToken: 'fixture', refreshToken: 'fixture' };
  if (path === '/chat') return { page: 'chat', props: {}, shared };
  if (path === '/chat/api/conversations') return { conversations };
  if (path === '/chat/api/people') return { people, ownTeam: 'studio' };
  if (path === '/chat/api/unread') return { total: 124 };
  if (path === '/chat/api/find') return { id: '' };
  if (path === '/chat/api/direct') return { id: 'p7' };
  if (path === '/api/v1/views') return views(url.searchParams.get('view') || 'admin');
  if (path === '/api/v1/teams/mine')
    return {
      team: null,
      canJoin: true,
      requests: [],
      invites: [],
      manages: [{ id: 't1', name: 'North team' }],
      pending: 1,
    };
  if (path === '/api/v1/teams/t1/invites') return { ok: true, message: 'Invitation sent.' };
  if (path.endsWith('/messages')) {
    const peer = conversations.find(p => path.includes('/' + p.id + '/')) || conversations[0];
    const texts = [
      'Are the harbor shots ready?',
      'Yes, I just uploaded the revised lighting.',
      'I will review them before the meeting.',
      peer.last.text,
    ];
    const messages = texts.map((text, i) => ({
      seq: i + 1,
      text,
      at: at(28 - i * 8),
      from: i === 1 ? 'me' : peer.id,
      fromName: i === 1 ? 'Alex Chen' : peer.name,
    }));
    return {
      conversation: { ...peer, seq: 4, peerRead: 3 },
      hasMore: false,
      messages: messages.slice(Number(url.searchParams.get('after') || 0)),
    };
  }
  if (path === '/north/work/api/v1/deadlines') return { mine };
  if (path.startsWith('/north/work')) {
    const tab = path.split('/')[3] || 'todo';
    const tabs = ['todo', 'fix', 'review', 'approved', 'final'].map((key, i) => ({ key, n: [3, 0, 2, 7, 0][i] }));
    return {
      page: 'work',
      props: {
        rows: tab === 'todo' ? rows : [],
        tabs,
        tab,
        mine,
        member: true,
        org: { name: 'North Studio' },
        paged: { page: 1, pages: 1 },
        summary: { approved: 7, total: 12, review: 2 },
        message: '',
      },
    };
  }
  if (path === '/notices')
    return {
      page: 'notices',
      props: {
        openCount: 1,
        rows: [
          {
            id: 'n1',
            title: 'Lighting review',
            body: 'Bring the latest harbor shots to the morning review.',
            at: at(20),
            by: 'Alex Chen',
            audience: '',
            teams: [],
            withdrawn: false,
            canAck: true,
            ackedAt: null,
            ackedBy: null,
          },
        ],
      },
    };
  if (path === '/briefs/b0' || path === '/briefs/b1') {
    const id = path.slice(-2);
    return {
      page: 'brief',
      props: {
        brief: {
          id,
          title: id === 'b0' ? 'North Shore · Lighting and render tests' : 'Above the Clouds · Environment studies',
          client: 'Studio 12',
          publishedAt: at(1400),
          feedbackUntil: '',
          note: 'Compare the lighting with the reference and send a test render.',
        },
        docs: [],
        videos: [],
        results: [],
        feedback: [],
        samples: [],
        open: true,
        team: 'North Studio',
        maxUploadMB: 100,
        message: '',
        error: '',
      },
    };
  }
  if (path === '/briefs')
    return {
      page: 'briefs',
      props: {
        openCount: 2,
        unreadCount: 1,
        rows: ['North Shore · Lighting and render tests', 'Above the Clouds · Environment studies'].map((title, i) => ({
          title,
          id: 'b' + i,
          client: 'Studio 12',
          publishedAt: at(1400 + i * 500),
          open: true,
          unread: !i,
          feedback: i,
          samples: 0,
          status: i ? 'feedback' : 'none',
          docs: [],
          videos: [],
          results: [],
        })),
      },
    };
  return { ok: true, update: 'none', unread: 0 };
}
const server = http.createServer((req, res) => {
  req.resume();
  const { pathname } = new URL(req.url, 'http://localhost');
  // the chat's icons and GIFs are the website's own files
  if (/^\/static\/chat-art\/[\w./-]+$/.test(pathname) && !pathname.includes('..')) {
    const file = path.join(__dirname, '../../website/frontend/public', pathname.slice('/static'.length));
    res.writeHead(fs.existsSync(file) ? 200 : 404);
    res.end(fs.existsSync(file) ? fs.readFileSync(file) : '');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(fixture(new URL(req.url, 'http://localhost'))));
});
const sockets = new WebSocket.Server({ server, path: '/live/ws' });
server.listen(18574, '127.0.0.1', () => console.log('Synthetic local UI fixture ready'));
const close = () => {
  sockets.clients.forEach(s => {
    s.terminate();
  });
  server.close();
};
process.stdin.once('data', close);
setTimeout(close, 15 * 60 * 1000).unref();
