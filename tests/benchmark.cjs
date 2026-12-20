const service = require('./service.cjs');
const directory = service('chat/directory', { '../i18n': { w: key => key } });
const { conversationSections, suggestions } = directory;
const people = Array.from({ length: 5000 }, (_, i) => ({
  id: 'person-' + i,
  groups: [{ kind: 'staff', key: 'staff' }],
}));
const data = { people, ownTeam: 'other' };
const byId = new Map(people.map(p => [p.id, p]));
const listed = people.map(p => ({ id: p.id, members: [p], title: p.id }));
const pins = listed
  .filter((_, i) => i % 5 === 0)
  .reverse()
  .map(p => p.id);
for (const [name, run] of Object.entries({
  sections: () => conversationSections(listed, data, byId, 'me', pins, ''),
  suggestions: () => suggestions(data),
})) {
  for (let i = 0; i < 4; i++) run();
  const times = Array.from({ length: 15 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  });
  console.log(name, 'median ms', times.sort((a, b) => a - b)[7].toFixed(3));
}

// Isolate client overhead from HTTP, password hashing and database load.
async function benchmarkReads() {
  const query = require('@tanstack/react-query');
  const clients = Array.from({ length: 50 }, () => service('online', { '@tanstack/react-query': query }));
  const times = [];
  for (let sample = 0; sample < 12; sample++) {
    const start = performance.now();
    for (let i = 0; i < 22; i++) {
      await Promise.all(
        clients.map(c => c.onlineRead(1, '/chat/api/conversations', false, async () => ({ unread: 1 }))),
      );
      for (const client of clients) client.changed();
    }
    if (sample >= 3) times.push(performance.now() - start);
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  console.log('1100 uncached reads (no network) median ms', times.sort((a, b) => a - b)[4].toFixed(3));
}

benchmarkReads().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
