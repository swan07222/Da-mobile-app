const fs = require('node:fs');
const assert = require('node:assert/strict');
const ts = require('typescript');

const compiled = new Map();

// Run the real TS services without a native runtime. Each test supplies its own dependencies.
function service(name, dependencies, globals = {}) {
  if (name === 'api' && !dependencies['expo-sqlite/kv-store']) {
    const markers = new Map();
    dependencies['expo-sqlite/kv-store'] = {
      getItemSync: key => markers.get(key) ?? null,
      setItemSync: (key, value) => markers.set(key, value),
      removeItemSync: key => markers.delete(key),
    };
  }
  // Share only transpiled text. Every simulated phone has separate module state.
  let js = compiled.get(name);
  if (!js) {
    // Names are relative to a layer folder: logic lives in src/services, the theme in src/ui.
    const file = ['src/services/', 'src/ui/'].map(dir => dir + name + '.ts').find(f => fs.existsSync(f));
    assert.ok(file, 'No service named ' + name);
    const source = fs.readFileSync(file, 'utf8');
    js = ts.transpileModule(source, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    compiled.set(name, js);
  }
  const exports = {};
  const load = k => {
    assert.ok(k in dependencies, 'Unexpected dependency ' + k);
    return dependencies[k];
  };
  new Function('exports', 'require', ...Object.keys(globals), js)(exports, load, ...Object.values(globals));
  return exports;
}
module.exports = service;
