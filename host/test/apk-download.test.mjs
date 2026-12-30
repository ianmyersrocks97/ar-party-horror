// H01: only the named APKs are served. Temp app root with tiny fake files; no real build is read.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { APPROVED_APKS, registerDesktopRoutes } from '../dist/desktop-routes.js';

test('the approved versions download and nothing else in the folder does', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'haunt-apk-'));
  const folder = join(root, 'builds', 'android');
  mkdirSync(folder, { recursive: true });
  for (const name of ['haunt-p3-v51.apk', 'haunt-p3-v52.apk', 'haunt-p3-v53.apk', 'haunt-p3-rollback-v36.apk']) writeFileSync(join(folder, name), name);
  writeFileSync(join(root, 'builds', 'secret.txt'), 'no');
  const app = express();
  registerDesktopRoutes(app, {}, {}, () => '', undefined, root);
  const server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); rmSync(root, { recursive: true, force: true }); });
  const get = (path) => fetch(`http://127.0.0.1:${server.address().port}${path}`);

  const ok = await get('/downloads/haunt-p3-v52.apk');
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-type'), /application\/vnd\.android\.package-archive/);
  assert.equal(await ok.text(), 'haunt-p3-v52.apk');
  assert.equal((await get('/downloads/haunt-p3-v51.apk')).status, 200);
  for (const path of ['/downloads/haunt-p3-v53.apk', '/downloads/haunt-p3-rollback-v36.apk', '/downloads/..%2Fsecret.txt', '/downloads/%2e%2e%2fsecret.txt']) {
    assert.equal((await get(path)).status, 404, path);
  }
  assert.equal(new Set(APPROVED_APKS).size, APPROVED_APKS.length);
});
