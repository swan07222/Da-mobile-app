const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const test = require('node:test');

// Resolve from each consumer so these checks also work with nested npm installs.
test('Expo fingerprint matching respects nested ignores and exceptions', () => {
  const fromExpo = createRequire(require.resolve('expo'));
  const paths = fromExpo('@expo/fingerprint/build/utils/Path');
  const patterns = paths.buildPathMatchObjects(['**/build/**', '!android/build/keep.xml']);
  const ignored = path => paths.isIgnoredPathWithMatchObjects(path, patterns);
  assert.equal(ignored('android/app/build/generated/Manifest.xml'), true);
  assert.equal(ignored('android/build/keep.xml'), false);
  assert.equal(ignored('android/app/src/main/AndroidManifest.xml'), false);
});

test('SVG CSS selectors still match classes, attributes and child relationships', () => {
  const fromSvg = createRequire(require.resolve('react-native-svg'));
  const select = fromSvg('css-select').default;
  const svg = { type: 'tag', name: 'svg', children: [], attribs: { id: 'icon' } };
  const path = { type: 'tag', name: 'path', parent: svg, children: [], attribs: { class: 'stroke', fill: 'red' } };
  svg.children.push(path);
  const matches = selector => select(selector, svg, { xmlMode: true }).includes(path);
  assert.equal(matches('*[color], *[fill], *[stroke]'), true);
  assert.equal(matches('svg#icon > path.stroke[fill="red"]'), true);
  assert.equal(matches('svg > path:not(.stroke)'), false);
  assert.equal(matches('path[fill="blue"]'), false);
});
