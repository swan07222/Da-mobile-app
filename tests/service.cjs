const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');

const compiled = new Map();

// Helpers with no imports and no state are always real; everything else a test must supply.
const PURE = new Set(['form', 'listeners', 'tasks/paths', 'tasks/retry', 'chat/icons', 'sitePath']);

// Names are relative to a layer folder: logic lives in src/services, the theme in src/ui.
const fileOf = id => ['src/services/', 'src/ui/'].map(dir => dir + id + '.ts').find(f => fs.existsSync(f));
const find = id => (compiled.has(id) || fileOf(id) ? id : undefined);

// Share only transpiled text. Every simulated phone has separate module state.
function compile(id) {
  let js = compiled.get(id);
  if (!js) {
    const file = fileOf(id);
    assert.ok(file, 'No module named ' + id);
    js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    compiled.set(id, js);
  }
  return js;
}

// Run the real TS services without a native runtime. Each test supplies its own dependencies.
function service(name, dependencies, globals = {}) {
  if ((name === 'api' || name === 'i18n') && !dependencies['expo-sqlite/kv-store']) {
    const markers = new Map();
    dependencies['expo-sqlite/kv-store'] = {
      getItemSync: key => markers.get(key) ?? null,
      setItemSync: (key, value) => markers.set(key, value),
      removeItemSync: key => markers.delete(key),
    };
  }
  // A service may be a folder: its own modules are real and share one state per call. What they import from outside the
  // folder is asked for by the same names as if the service were one file.
  const entry = find(name) ?? find(name + '/index');
  assert.ok(entry, 'No service named ' + name);
  const folder = entry === name ? null : name + '/';
  const loaded = new Map();
  const run = id => {
    if (loaded.has(id)) return loaded.get(id);
    const exports = {};
    loaded.set(id, exports);
    const load = k => {
      const target = path.posix.join(path.posix.dirname(id), k);
      if (folder && k.startsWith('.') && target.startsWith(folder)) return run(target);
      const outside = path.posix.relative(path.posix.dirname(name), target);
      const key = folder && k.startsWith('.') ? (outside.startsWith('.') ? outside : './' + outside) : k;
      if (!(key in dependencies) && k.startsWith('.') && PURE.has(target)) return service(target, {}, globals);
      assert.ok(key in dependencies, 'Unexpected dependency ' + key);
      return dependencies[key];
    };
    new Function('exports', 'require', ...Object.keys(globals), compile(id))(exports, load, ...Object.values(globals));
    return exports;
  };
  return run(entry);
}
module.exports = service;
