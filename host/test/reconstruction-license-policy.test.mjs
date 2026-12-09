// Compile the current server into host/.room-mapper/dist before running.
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const appRoot = fileURLToPath(new URL('../../', import.meta.url));
const serverURL = new URL('../.room-mapper/dist/server.js', import.meta.url).href;
const source = `import {once} from 'node:events';
const {httpServer}=await import(${JSON.stringify(serverURL)});
if(!httpServer.listening)await once(httpServer,'listening');
const response=await fetch('http://127.0.0.1:'+httpServer.address().port+'/api/room-mapper');
console.log('POLICY_RESULT '+JSON.stringify(await response.json()));
process.emit('SIGTERM');`;
const configured = {
  HAUNT_RECON_PYTHON: join(appRoot, 'reconstruction/.venv/Scripts/python.exe'),
  HAUNT_RECON_CHECKPOINT: join(process.env.USERPROFILE, '.cache/haunt/map-anything-apache'),
  HAUNT_RECON_ENCODER: join(process.env.USERPROFILE, '.cache/haunt/dinov2-source'),
};
function probe(extra = {}, launcher = false) {
  const env = {...process.env};
  for (const key of Object.keys(env)) if (key.startsWith('HAUNT_RECON_')) delete env[key];
  const scratch = mkdtempSync(join(tmpdir(), 'haunt-policy-'));
  return spawnSync(process.execPath, launcher ? [join(appRoot, 'host/run-room-mapper.mjs')] : ['--input-type=module', '-e', source], {
    cwd: scratch, env: {...env, PORT:'0', HOST:'127.0.0.1', HAUNT_APP_ROOT:appRoot,
      HAUNT_MAP_OUTPUT_ROOT:join(scratch, 'maps'), ...extra},
    encoding:'utf8', timeout:15000, maxBuffer:65536, windowsHide:true,
  });
}
function successfulProbe(extra) {
  const result = probe(extra);
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  const line = result.stdout.split('\n').find(value => value.startsWith('POLICY_RESULT '));
  assert.ok(line, result.stdout);
  return JSON.parse(line.slice('POLICY_RESULT '.length));
}
test('actual server accepts unconfigured and configured Apache defaults without loading a model', () => {
  assert.equal(successfulProbe({}).backendConfigured, false);
  const active = successfulProbe(configured);
  assert.equal(active.backendConfigured, true);
  assert.equal(active.reconstructionBackend, 'mapanything-apache');
  assert.equal(active.maxFrames, 12);
});
test('actual server rejects restricted and unknown selection even without model configuration', () => {
  for (const [backend, message] of [['room-splat', /MASt3R.*noncommercial/], ['not-a-backend', /Unknown room reconstruction backend/]]) {
    const result = probe({HAUNT_RECON_BACKEND:backend});
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, message);
  }
  const explicit = successfulProbe({...configured, HAUNT_RECON_BACKEND:'mapanything-apache', HAUNT_RECON_MAX_FRAMES:'4'});
  assert.equal(explicit.maxFrames, 4);
  const invalid = probe({...configured, HAUNT_RECON_MAX_FRAMES:'49'});
  assert.notEqual(invalid.status, 0);
  assert.match(invalid.stderr, /integer from 4 to 48/);
});
test('actual launcher rejects restricted configuration before an already-running mapper can hide it', () => {
  const result = probe({HAUNT_RECON_BACKEND:'room-splat'}, true);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /only mapanything-apache/);
});
