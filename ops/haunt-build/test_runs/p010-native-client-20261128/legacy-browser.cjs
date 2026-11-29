'use strict';
// Run unchanged legacy assertions while redirecting their fixed evidence paths.
// Compiling at the real filename preserves every relative application import.
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const crypto = require('node:crypto');
const files = require('./legacy-files.json'), hashes = [];
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const dest = path.join(__dirname, 'legacy').replaceAll('\\', '/');
fs.mkdirSync(dest, { recursive: true });
for (const relative of files) {
  const filename = path.resolve(relative), bytes = fs.readFileSync(filename), source = bytes.toString('utf8');
  const adapted = source.replaceAll('../../../../ops/haunt-build/test_runs/', `${dest}/`);
  if (adapted === source) throw Error(`Missing evidence redirect: ${relative}`);
  hashes.push({ path: relative, sourceSha256: hash(bytes), executedSha256: hash(adapted), adaptation: 'Fixed evidence path prefix only' });
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(adapted, filename);
}
fs.writeFileSync(path.join(__dirname, 'legacy-test-adaptations.json'), JSON.stringify(hashes, null, 2) + '\n');
