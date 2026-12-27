// Which of the website's words the app's source names: whole keys ('common.open2') and, for keys put together at run time, their
// beginning ('chat.ChatList.section.' + key, `work.terms.rounds${n}`). Shared by site-words.mjs and tests/words.test.cjs.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const KEY = /(['"`])((?:[a-z][\w-]*\.)+[\w-]*)(\1|\$\{)/gi;

export function namedWords(root) {
  const keys = new Set();
  const prefixes = new Set();
  for (const file of readdirSync(join(root, 'src'), { recursive: true })) {
    if (!/\.tsx?$/.test(file) || file.endsWith('site-words.ts')) continue;
    for (const [, , key, end] of readFileSync(join(root, 'src', file), 'utf8').matchAll(KEY))
      (end === '${' || key.endsWith('.') ? prefixes : keys).add(key);
  }
  return { keys: [...keys], prefixes: [...prefixes] };
}

export function usedWords(root) {
  const { keys, prefixes } = namedWords(root);
  const whole = new Set(keys);
  return key => whole.has(key) || prefixes.some(prefix => key.startsWith(prefix));
}
