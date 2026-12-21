const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const files = dir =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? files(full) : /\.tsx?$/.test(e.name) ? [full] : [];
  });

test('services never import from the ui layer and hold no React components', () => {
  const ui = path.resolve('src/ui');
  for (const file of files('src/services')) {
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(!file.endsWith('.tsx'), file + ' is a component file inside src/services');
    for (const [, spec] of text.matchAll(/(?:from|import|require\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = path.resolve(path.dirname(file), spec);
      assert.ok(!target.startsWith(ui + path.sep) && target !== ui, file + ' imports ' + spec + ' from src/ui');
    }
  }
});

test('nothing is left at the top of src outside the two layers', () => {
  assert.deepEqual(fs.readdirSync('src').sort(), ['services', 'ui']);
});
