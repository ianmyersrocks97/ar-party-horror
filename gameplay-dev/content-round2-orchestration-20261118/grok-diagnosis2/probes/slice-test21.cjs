'use strict';
const fs = require('node:fs');
const line = fs.readFileSync('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/browser.test.cjs', 'utf8').split(/\n/)[20];
const parts = line.split(/assert\.|t\.|await page\.evaluate|textContent/);
fs.writeFileSync('D:/AR-Party-Horror/gameplay-dev/content-round2-orchestration-20261118/grok-diagnosis2/probes/browser-test-21-slices.txt', parts.map((p, i) => `\n--- ${i} ---\n` + p.slice(0, 500)).join('\n'));
console.log('parts', parts.length, 'chars', line.length);
