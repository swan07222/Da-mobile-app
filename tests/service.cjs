const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');

// Run the real TS services without a native runtime. Each test supplies its own dependencies.
function service(name, dependencies, globals = {}) {
  const source = fs.readFileSync('src/' + name + '.ts', 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  const load = k => {
    assert.ok(k in dependencies, 'Unexpected dependency ' + k);
    return dependencies[k];
  };
  new Function('exports', 'require', ...Object.keys(globals), js)(exports, load, ...Object.values(globals));
  return exports;
}
module.exports = service;
