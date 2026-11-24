'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const tests = ['engine.test.js', 'hold-protocol.test.js', 'transport.test.js', 'browser-safety.test.js'];
const args = ['--test', '--test-reporter=tap', '--test-concurrency=1', ...tests];
const startedAt = new Date().toISOString();
const run = spawnSync(process.execPath, args, { cwd: __dirname, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const output = (run.stdout || '') + (run.stderr || '');
fs.writeFileSync(path.join(__dirname, 'qualification.tap'), output);
const count = name => Number(output.match(new RegExp(`^# ${name} (\\d+)$`, 'm'))?.[1] ?? -1);
const summary = Object.fromEntries(['tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo'].map(k => [k, count(k)]));
const accepted = run.status === 0 && summary.tests === 56 && summary.pass === 56 &&
  ['fail', 'skipped', 'cancelled', 'todo'].every(k => summary[k] === 0);
const files = ['engine.js', 'server.js', 'public/index.html', ...tests, 'qualify.cjs', 'README.md'];
const hashes = Object.fromEntries(files.map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, file))).digest('hex')]));
const result = { startedAt, finishedAt: new Date().toISOString(), command: ['node', ...args].join(' '),
  workdir: __dirname, processExitCode: run.status, runnerExitCode: accepted ? 0 : 1, summary, accepted,
  expectedSuites: { engine: 27, holdProtocol: 7, transport: 5, browser: 17 }, hashes,
  rawOutput: 'qualification.tap', error: run.error?.message || null,
  scope: 'Loopback development prototype. Chromium desktop and390px emulation; no Unity or physical phone qualification.',
  withdrawn: ['Earlier8/10 report is superseded.', 'Earlier keyboard claim substituted pointer input.',
    'Earlier channel identity claim lacked a channelId.', 'Earlier hashes=updated and future timestamp were not verification evidence.'] };
fs.writeFileSync(path.join(__dirname, 'browser-safety-result.json'), JSON.stringify(result, null, 2) + '\n');
process.stdout.write(output.split('\n').slice(-12).join('\n'));
process.exitCode = accepted ? 0 : 1;
