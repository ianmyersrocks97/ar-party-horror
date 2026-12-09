'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const manifest = require('../../terra-cycle1-sealed/source-manifest.json');
const root = path.resolve(__dirname, '../../../..');
const files = manifest.files.map(entry => {
  const body = fs.readFileSync(path.join(root, entry.path));
  const sha256 = crypto.createHash('sha256').update(body).digest('hex');
  return { path: entry.path, expected: entry.sha256, actual: sha256, match: sha256 === entry.sha256 };
});
const summary = { matched: files.filter(f => f.match).length, changed: files.filter(f => !f.match).map(f => f.path), files };
fs.writeFileSync(path.join(__dirname, 'source-hash-check.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ matched: summary.matched, changed: summary.changed }));
