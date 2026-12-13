'use strict';
const fs = require('node:fs');
const path = require('node:path');
const file = path.resolve(__dirname, '../../../minotaur-scene/sandbox/content/app.mjs');
const lines = fs.readFileSync(file, 'utf8').split(/\n/);
const hits = [];
lines.forEach((line, index) => {
  if (!/catch|status\.textContent|feedback|sessionStorage|draw\(/.test(line)) return;
  hits.push({
    line: index + 1,
    writesStatus: line.includes('status.textContent'),
    writesFeedback: line.includes('feedback'),
    mentionsAlive: line.includes('alive'),
    mentionsEpoch: line.includes('epoch'),
    mentionsLoadEpoch: line.includes('loadEpoch'),
    removesSession: line.includes('sessionStorage.removeItem'),
    callsDraw: line.includes('draw()')
  });
});
const out = { file, hits };
fs.writeFileSync(path.join(__dirname, 'continuation-scan.json'), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
