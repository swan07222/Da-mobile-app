// Which of the website's words the app's source names: whole keys ('common.open2') and, for keys put together at run time, their
// beginning ('chat.ChatList.section.' + key). Shared by site-words.mjs and tests/words.test.cjs.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const KEY = /(['"`])((?:[a-z][\w-]*\.)+[\w-]*)(?:\1|\$\{)/gi;

export function usedWords(root) {
  const keys = new Set();
  const prefixes = new Set();
  for (const file of readdirSync(join(root, 'src'), { recursive: true })) {
    if (!/\.tsx?$/.test(file) || file.endsWith('site-words.ts')) continue;
    for (const [, , key] of readFileSync(join(root, 'src', file), 'utf8').matchAll(KEY))
      (key.endsWith('.') ? prefixes : keys).add(key);
  }
  return key => keys.has(key) || [...prefixes].some(prefix => key.startsWith(prefix));
}
