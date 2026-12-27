const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = name => {
  const text = fs.readFileSync('src/services/site-words.ts', 'utf8');
  return JSON.parse(text.match(new RegExp(`${name}: Record<string, string> = (\\{.*\\});`))[1]);
};
// (other dotted texts in the source are names of files, stores and native modules)
const OURS = /^(?:(?:common|calls|work)\.|(?:chat|ui|page|briefs|workbench|delivery)\.[\w-]+\.)/;

test('every website word the screens ask for exists in both languages, and none is carried unused', async () => {
  const { namedWords, usedWords } = await import('../scripts/used-words.mjs');
  const zh = read('siteZh');
  const en = read('siteEn');
  assert.deepEqual(Object.keys(zh), Object.keys(en));
  const used = usedWords('.');
  const have = Object.keys(zh);
  assert.deepEqual(
    have.filter(key => !used(key)),
    [],
  );
  const { keys, prefixes } = namedWords('.');
  const asked = keys.filter(key => OURS.test(key));
  assert.ok(asked.length > 300);
  assert.deepEqual(
    asked.filter(key => !(key in zh)),
    [],
  );
  // keys put together at run time: at least one word begins so
  assert.deepEqual(
    prefixes.filter(prefix => OURS.test(prefix) && !have.some(key => key.startsWith(prefix))),
    [],
  );
});
