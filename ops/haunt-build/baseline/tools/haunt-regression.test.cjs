'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { runJob } = require('./haunt-regression.cjs');
test('deadline stops an owned stalled process and retains its partial log', { timeout: 8000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haunt-deadline-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const log = path.join(root, 'stalled.tap'), started = Date.now();
  const result = await runJob({ name: 'synthetic-stall', cwd: root, args: ['-e', 'console.log("partial evidence");setInterval(()=>{},1000)'], log, timeoutMs: 500, heartbeatMs: 10000 });
  assert.equal(result.exit, 124); assert.equal(result.timedOut, true);
  assert.match(fs.readFileSync(log, 'utf8'), /partial evidence/);
  assert.ok(Date.now() - started < 5000);
  assert.throws(() => process.kill(result.pid, 0), /ESRCH/);
});
test('successful job exits normally and retains raw output', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'haunt-runner-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const result = await runJob({ name: 'success', cwd: root, args: ['-e', 'console.log("complete")'], log: path.join(root, 'pass.tap'), timeoutMs: 2000 });
  assert.equal(result.exit, 0); assert.equal(result.timedOut, false);
  assert.equal(fs.readFileSync(result.log, 'utf8').trim(), 'complete');
});
