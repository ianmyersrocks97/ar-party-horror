'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

// Only the child created by this invocation and its descendants are stopped.
function stopOwned(child) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    killer.on('error', () => child.kill());
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); } catch { child.kill('SIGKILL'); }
  }
}

function runJob({ name, cwd, args, log, timeoutMs, heartbeatMs = 20000 }) {
  return new Promise(resolve => {
    const startedAt = new Date().toISOString(), started = Date.now();
    let bytes = 0, lastOutput = started, lastLine = '', timedOut = false, interrupted = false, error;
    const fd = fs.openSync(log, 'wx');
    const child = spawn(process.execPath, args, { cwd, windowsHide: true, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    const capture = data => {
      fs.writeSync(fd, data); bytes += data.length; lastOutput = Date.now();
      const lines = data.toString().trim().split(/\r?\n/);
      const progress = lines.filter(line => /^(# Subtest:|(?:not )?ok |# (?:pass|fail|tests) )/.test(line)).at(-1);
      if (progress) lastLine = progress.slice(0, 180);
    };
    child.stdout.on('data', capture); child.stderr.on('data', capture);
    child.on('error', e => { error = e.message; });
    const timer = setTimeout(() => { timedOut = true; stopOwned(child); }, timeoutMs);
    const heartbeat = setInterval(() => console.log(JSON.stringify({ suite: name, elapsedSeconds: Math.round((Date.now() - started) / 1000), quietSeconds: Math.round((Date.now() - lastOutput) / 1000), bytes, lastLine })), heartbeatMs);
    const cancel = () => { interrupted = true; stopOwned(child); };
    process.once('SIGINT', cancel); process.once('SIGTERM', cancel);
    child.once('close', (code, signal) => {
      clearTimeout(timer); clearInterval(heartbeat); process.removeListener('SIGINT', cancel); process.removeListener('SIGTERM', cancel); fs.closeSync(fd);
      resolve({ name, startedAt, finishedAt: new Date().toISOString(), pid: child.pid, exit: timedOut ? 124 : interrupted ? 130 : code, signal, timedOut, interrupted, error, bytes, log });
    });
  });
}

const root = path.resolve(__dirname, '..');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function seals() {
  const round = path.join(root, 'gameplay-dev/room-assets-round3-20261119');
  const read = file => JSON.parse(fs.readFileSync(path.join(round, file), 'utf8'));
  const source = read('terra-cycle3/source-manifest.json').files, owned = new Set(source.map(f => f.path));
  const groups = [
    ['source', source, [root, path.join(round, 'terra-cycle3/source')], 17],
    ['protected', read('baseline-manifest.json').files.filter(f => !owned.has(f.path)), [root], 107],
    ['inputs', read('intake-input-hashes.json'), [round], 7]
  ];
  const result = groups.map(([name, files, bases, expected]) => ({ name, count: files.length, expected, drift: files.filter(f => bases.some(base => { try { return sha(path.join(base, f.path)) !== f.sha256; } catch { return true; } })).map(f => f.path) }));
  return { at: new Date().toISOString(), passed: result.every(g => g.count === g.expected && !g.drift.length), groups: result };
}
function tests(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (['evidence', 'data', 'node_modules'].includes(e.name)) return [];
    const file = path.join(dir, e.name);
    return e.isDirectory() ? tests(file) : e.name.endsWith('.test.cjs') ? [file] : [];
  }).sort();
}
function evidenceFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    if (e.isSymbolicLink()) throw Error('Evidence directory contains a link: ' + e.name);
    const file = path.join(dir, e.name);
    return e.isDirectory() ? evidenceFiles(file) : /\.(png|json)$/.test(e.name) ? [file] : [];
  });
}
async function main() {
  if (process.argv.length > 2) throw Error('Usage: node tools/haunt-regression.cjs (fixed 30-minute deadline)');
  const parent = path.join(root, 'gameplay-dev/overseer-20261120');
  fs.mkdirSync(parent, { recursive: true });
  const output = fs.mkdtempSync(path.join(parent, 'regression-'));
  const write = (file, value) => fs.writeFileSync(path.join(output, file), JSON.stringify(value, null, 2) + '\n');
  const before = seals(); write('seals-before.json', before);
  if (!before.passed) throw Error('Accepted source drift; stopped before tests. See ' + output);
  const scene = path.join(root, 'gameplay-dev/minotaur-scene'), engine = path.join(root, 'gameplay-dev/minotaur');
  const evidenceDirs = [
    path.join(scene, 'review-evidence'), path.join(scene, 'sandbox/evidence'),
    path.join(scene, 'sandbox/content/dressing/evidence'),
    path.join(root, 'gameplay-dev/content-round2-orchestration-20261118/evidence/terra-cycle2'),
    path.join(root, 'gameplay-dev/room-assets-round3-20261119/evidence/terra-cycle3')
  ];
  const original = new Map(evidenceDirs.flatMap(evidenceFiles).map(file => [file, fs.readFileSync(file)]));
  // Backup survives an external interruption; normal exit also restores every prior byte.
  for (const [file, bytes] of original) {
    const dest = path.join(output, 'prior-evidence', path.relative(root, file));
    fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, bytes);
  }
  const flags = ['--test', '--test-reporter=tap', '--test-concurrency=1'];
  const jobs = [
    ['engine', engine, ['engine.test.js', 'hold-protocol.test.js', 'transport.test.js', 'browser-safety.test.js'], 52],
    ['scene', scene, ['bridge.test.cjs', 'scene.browser.test.cjs'], 14],
    ['prior-sandbox', scene, fs.readdirSync(path.join(scene, 'sandbox')).filter(f => f.endsWith('.test.cjs')).sort().map(f => 'sandbox/' + f), 21],
    ['content', scene, tests(path.join(scene, 'sandbox/content')), 146]
  ];
  const results = [], deadline = Date.now() + 30 * 60 * 1000;
  console.log(JSON.stringify({ output, deadline: new Date(deadline).toISOString(), expected: 233 }));
  try {
    for (const [name, cwd, files, expected] of jobs) {
      console.log('Starting ' + name);
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw Error('30-minute regression deadline reached');
      const result = await runJob({ name, cwd, args: [...flags, ...files], log: path.join(output, name + '.tap'), timeoutMs: remaining });
      const tap = fs.readFileSync(result.log, 'utf8');
      for (const key of ['tests', 'pass', 'fail', 'skipped', 'cancelled', 'todo']) result[key] = Number(tap.match(new RegExp('^# ' + key + ' (\\d+)$', 'm'))?.[1] ?? -1);
      result.expected = expected;
      result.accepted = result.exit === 0 && result.tests === expected && result.pass === expected && ['fail', 'skipped', 'cancelled', 'todo'].every(k => result[k] === 0);
      results.push(result); write('results.json', results); console.log(JSON.stringify(result));
      if (!result.accepted) break;
    }
  } finally {
    try {
      for (const file of evidenceDirs.flatMap(evidenceFiles)) {
        const dest = path.join(output, 'current-evidence', path.relative(root, file));
        fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.copyFileSync(file, dest);
      }
    } finally {
      for (const [file, bytes] of original) fs.writeFileSync(file, bytes);
    }
    const after = seals(); write('seals-after.json', after);
    const preservation = [...original].every(([file, bytes]) => fs.readFileSync(file).equals(bytes));
    const accepted = results.length === jobs.length && results.every(r => r.accepted) && after.passed && preservation;
    const summary = { accepted, passed: results.reduce((n, r) => n + Math.max(0, r.pass), 0), expected: 233, preservedEvidenceFiles: original.size, preservation, output,
      limits: ['Chromium desktop and 390px emulation only; no physical phone qualification.', 'Historical Windows symlink subcase may report EPERM inside a passing test; junction case remains distinct.'] };
    write('summary.json', summary); console.log(JSON.stringify(summary)); process.exitCode = accepted ? 0 : 1;
  }
}
module.exports = { runJob, seals };
if (require.main === module) main().catch(error => { console.error(error.stack || error); process.exitCode = 1; });
