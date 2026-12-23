const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => {
  const text = fs.readFileSync('src/services/site-words.ts', 'utf8');
  return JSON.parse(text.match(new RegExp(`${name}: Record<string, string> = (\\{.*\\});`))[1]);
};

test('every website word the screens ask for exists in both languages, and none is carried unused', async () => {
  const { usedWords } = await import('../scripts/used-words.mjs');
  const zh = read('siteZh');
  const en = read('siteEn');
  assert.deepEqual(Object.keys(zh), Object.keys(en));
  const used = usedWords('.');
  assert.deepEqual(
    Object.keys(zh).filter(key => !used(key)),
    [],
  );
  const asked = fs
    .readdirSync('src', { recursive: true })
    .filter(file => /\.tsx?$/.test(file) && !file.endsWith('site-words.ts'))
    .flatMap(file => [
      ...fs
        .readFileSync(path.join('src', file), 'utf8')
        .matchAll(/['"`]((?:(?:common|calls)|(?:chat|ui|page|briefs|workbench)\.[\w-]+)\.\w+)['"`]/g),
    ])
    .map(match => match[1]);
  assert.ok(asked.length > 300);
  assert.deepEqual(
    [...new Set(asked)].filter(key => !(key in zh)),
    [],
  );
});
