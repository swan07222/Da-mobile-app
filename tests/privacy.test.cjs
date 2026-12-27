const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('./service.cjs');

function privacy(lang = 'en', kept = new Map(), full = false) {
  return service('privacy', {
    './i18n': { lang },
    'expo-sqlite/kv-store': {
      getItemSync: key => kept.get(key) ?? null,
      setItemSync: (key, value) => {
        if (full) throw new Error('disk full');
        kept.set(key, value);
      },
    },
  });
}

test('nothing is agreed to at first; a yes is kept, error reports apart from it', () => {
  const kept = new Map();
  const { agree, consent } = privacy('en', kept);
  assert.equal(consent(), null);
  agree(false);
  assert.deepEqual(consent(), { reports: false });
  agree(true);
  assert.deepEqual(privacy('zh', kept).consent(), { reports: true }, 'also after a restart');
  const [[key, value]] = kept;
  kept.set(key, JSON.stringify({ ...JSON.parse(value), notice: 0 }));
  assert.equal(consent(), null, 'an older notice does not count for the new one');
  kept.set(key, '{broken');
  assert.equal(consent(), null);
  assert.throws(() => privacy('en', new Map(), true).agree(true), /disk full/);
});

test('both languages say the same things, JPush by its full name', () => {
  const [zh, en] = ['zh', 'en'].map(lang => privacy(lang).privacyText);
  assert.equal(zh.parts.length, en.parts.length);
  const all = text => [text.title, text.lead, ...text.parts.flat()];
  assert.ok(all(zh).every(x => /[㐀-鿿]/.test(x)));
  assert.ok(all(en).every(x => /^[^㐀-鿿]+$/.test(x)));
  assert.match(all(zh).join(''), /深圳市和讯华谷信息技术有限公司/);
  assert.match(all(en).join(''), /JPush \(Shenzhen Hexun Huagu/);
});
