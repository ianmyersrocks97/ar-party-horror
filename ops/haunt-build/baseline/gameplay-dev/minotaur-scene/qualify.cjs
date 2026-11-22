'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const startedAt = new Date().toISOString();
const args = ['--test', '--test-reporter=tap', '--test-concurrency=1', 'bridge.test.cjs', 'scene.browser.test.cjs'];
const run = spawnSync(process.execPath, args, { cwd: __dirname, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const output = (run.stdout || '') + (run.stderr || '');
fs.writeFileSync(path.join(__dirname, 'scene-browser.tap'), output);
const count = name => Number(output.match(new RegExp(`^# ${name} (\\d+)$`, 'm'))?.[1] ?? -1);
const summary = Object.fromEntries(['tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo'].map(k => [k, count(k)]));
const root = path.resolve(__dirname, '..');
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'scene-recovery-20261115/baseline.json'), 'utf8'));
const protectedMismatches = Object.entries(baseline.protectedHashes).filter(([file, hash]) => sha(path.join(root, file)) !== hash).map(([file]) => file);
const preparedMismatches = Object.entries(baseline.preparedHashes).filter(([file, hash]) => sha(path.join(__dirname, file)) !== hash).map(([file]) => file);
const accepted = run.status === 0 && summary.tests === 14 && summary.pass === 14 &&
  ['fail', 'skipped', 'cancelled', 'todo'].every(k => summary[k] === 0) && !protectedMismatches.length && !preparedMismatches.length;
const files = ['server.cjs', 'index.html', 'scene.mjs', 'scene.browser.test.cjs', 'bridge.test.cjs', 'PREPARED.md', 'README.md', 'qualify.cjs'];
const hashes = Object.fromEntries(files.map(file => [file, sha(path.join(__dirname, file))]));
const result = { startedAt, finishedAt: new Date().toISOString(), verifiedBy: 'Parent overseer, actual source/browser/wire checks',
  command: ['node', ...args].join(' '), workdir: __dirname, processExitCode: run.status, runnerExitCode: accepted ? 0 : 1,
  accepted, summary, protectedMismatches, preparedMismatches, hashes, rawOutput: 'scene-browser.tap',
  screenshots: ['review-evidence/scene-1280.png', 'review-evidence/scene-390.png'],
  scope: 'Isolated loopback visual prototype; no Unity, physical phone or production qualification.', error: run.error?.message || null };
fs.writeFileSync(path.join(__dirname, 'implementation-result.json'), JSON.stringify(result, null, 2) + '\n');
process.stdout.write(output.split('\n').slice(-12).join('\n'));
process.stdout.write(`Protected mismatches: ${protectedMismatches.length}; prepared mismatches: ${preparedMismatches.length}\n`);
process.exitCode = accepted ? 0 : 1;
