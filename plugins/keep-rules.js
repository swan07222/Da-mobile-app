// Adds the -keep rules a minified release needs to the generated project, each once however often prebuild runs.
const fs = require('node:fs');
const path = require('node:path');

module.exports = function keepClasses(platformRoot, names) {
  const file = path.join(platformRoot, 'app/proguard-rules.pro');
  const existing = fs.readFileSync(file, 'utf8');
  const missing = names.map(name => `-keep class ${name} { *; }`).filter(rule => !existing.includes(rule));
  if (missing.length) fs.appendFileSync(file, `\n${missing.join('\n')}\n`);
};
