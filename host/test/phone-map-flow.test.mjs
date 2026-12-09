// Run after Start Room Mapper has built its isolated runtime:
// node --test test/phone-map-flow.test.mjs
// This checks the HTTP contract. Actual reconstruction is verified with a video separately.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createServer } from 'node:http';
import express from 'express';
import { Server } from 'socket.io';

test('phone capability builds, resumes, retries and downloads only its own room map over LAN', async () => {
  const scratch = mkdtempSync(join(tmpdir(), 'haunt-phone-map-'));
  const previousCwd = process.cwd();
  process.chdir(scratch);
  const dist = new URL('../.room-mapper/dist/', import.meta.url);
  const db = await import(new URL('database.js', dist));
  const rooms = await import(new URL('rooms.js', dist));
  const { CaptureStore } = await import(new URL('capture-store.js', dist));
  const { registerDesktopRoutes } = await import(new URL('desktop-routes.js', dist));
  const store = new CaptureStore({ databasePath: db.getDatabasePath(), mediaDirectory: join(scratch, 'media') });
  const scene = join(scratch, 'scene.glb');
  writeFileSync(scene, Buffer.from('glTF-contract-fixture'));
  const enqueued = [];
  const runner = { enqueue: id => enqueued.push(id), getScenePath: () => scene };
  const app = express(); app.use(express.json());
  const server = createServer(app), io = new Server(server);
  let lanOrigin;
  registerDesktopRoutes(app, io, store, () => lanOrigin, runner, new URL('../../', import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
  server.listen(0, '0.0.0.0'); await once(server, 'listening');
  const port = server.address().port;
  const local = 'http://127.0.0.1:' + port;
  const address = Object.values(networkInterfaces()).flat().find(x => x?.family === 'IPv4' && !x.internal && /^192\.168\.|^10\.|^172\.(1[6-9]|2\d|3[01])\./.test(x.address));
  assert.ok(address, 'A LAN adapter is needed to check the real phone authorization boundary.');
  lanOrigin = 'http://' + address.address + ':' + port;
  async function api(path, { token, method = 'GET', body, raw = false, remote = false, headers = {} } = {}) {
    return fetch((remote ? lanOrigin : local) + path, { method, signal: AbortSignal.timeout(5000),
      headers: { ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...headers },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  }
  try {
    const pc = await (await api('/api/desktop/parties', { method: 'POST', body: { hostName: 'Phone map contract' } })).json();
    const makeSet = () => api('/api/desktop/parties/' + pc.partyId + '/captures', { method: 'POST', token: pc.controllerToken }).then(r => r.json());
    const set = await makeSet(), other = await makeSet();
    const path = '/api/captures/' + set.setId;
    const phone = { token: set.uploadToken, remote: true };
    assert.equal((await api(path + '/map-jobs', { method: 'POST', ...phone })).status, 400);
    assert.equal((await api(path + '/map-jobs', { method: 'POST', remote: true })).status, 403);
    assert.equal((await api(path + '/map-jobs', { method: 'POST', token: other.uploadToken, remote: true })).status, 403);
    assert.equal((await api('/map', { remote: true })).status, 403);
    assert.equal((await api(path + '/clips', { method: 'POST', ...phone, raw: true, body: Buffer.from('phone-video-fixture'), headers: { 'Content-Type': 'video/mp4', 'X-Filename': 'room.mp4' } })).status, 201);
    const requested = await api(path + '/map-jobs', { method: 'POST', ...phone });
    assert.equal(requested.status, 200);
    const job = await requested.json();
    assert.equal(enqueued.at(-1), job.jobId);
    assert.equal((await (await api(path + '/map-jobs', { method: 'POST', ...phone })).json()).jobId, job.jobId);
    const scenePath = path + '/map-jobs/' + job.jobId + '/scene';
    assert.equal((await api(scenePath, phone)).status, 409);
    store.markJobRunning(job.jobId);
    store.failJob(job.jobId, 'Contract fixture failure');
    const retried = await (await api(path + '/map-jobs', { method: 'POST', ...phone })).json();
    assert.equal(retried.jobId, job.jobId);
    assert.equal(retried.status, 'awaiting_backend');
    store.markJobRunning(job.jobId);
    assert.equal(store.finishJob(job.jobId, { backend: 'mapanything-apache', frameCount: 4, clipCount: 1, vertexCount: 12, faceCount: 4, warnings: [] }, scratch), true);
    const status = await (await api(path, phone)).json();
    assert.equal(status.backendConfigured, true);
    assert.equal(status.latestJob.status, 'reconstruction_preview');
    assert.equal(status.latestJob.revision, status.revision);
    for (const privateValue of [scratch, pc.controllerToken, set.uploadToken]) assert.equal(JSON.stringify(status).includes(privateValue), false);
    const download = await api(scenePath, phone);
    assert.equal(download.status, 200);
    assert.match(download.headers.get('cache-control'), /no-store/);
    assert.match(download.headers.get('content-disposition'), /attachment; filename="haunt-room-.*\.glb"/);
    assert.equal(download.headers.get('content-type'), 'model/gltf-binary');
    assert.equal(Buffer.from(await download.arrayBuffer()).toString(), 'glTF-contract-fixture');
    assert.equal((await api('/api/captures/' + other.setId + '/map-jobs/' + job.jobId + '/scene', { token: other.uploadToken, remote: true })).status, 404);
    assert.equal((await api(scenePath, { token: other.uploadToken, remote: true })).status, 403);
    assert.equal((await api('/api/map-jobs/' + job.jobId + '/scene', phone)).status, 403);
    for (const asset of ['/assets/map-viewer.mjs', '/assets/camera-orbit-follow.js', '/assets/three/build/three.module.js']) assert.equal((await api(asset, { remote: true })).status, 200, asset);
    assert.equal((await api(path + '/map-jobs', {method:'POST', ...phone, body:{rebuild:'yes'}})).status,400);
    const rebuiltResponse=await api(path + '/map-jobs',{method:'POST',...phone,body:{rebuild:true}});
    assert.equal(rebuiltResponse.status,200);const rebuilt=await rebuiltResponse.json();
    assert.notEqual(rebuilt.jobId,job.jobId);assert.equal(rebuilt.revision,job.revision+1);
    assert.equal(store.getJob(job.jobId).status,'reconstruction_preview');
    assert.deepEqual(store.getJobInput(rebuilt.jobId).clips,store.getJobInput(job.jobId).clips);
    assert.equal((await (await api(path + '/map-jobs',{method:'POST',...phone,body:{rebuild:true}})).json()).jobId,rebuilt.jobId);
    assert.equal((await api(scenePath,phone)).status,200,'Previous map remains downloadable after rebuild');
    store.cancelJob(job.jobId);
    assert.equal((await api(scenePath, phone)).status, 409);
    rooms.setPartyPhase(pc.partyId, 'ended');
    assert.equal((await api(path + '/map-jobs', { method: 'POST', ...phone })).status, 409);
    assert.equal((await api(scenePath, phone)).status, 409);
  } finally {
    await new Promise(resolve => io.close(resolve));
    store.close(); db.closeDatabase(); process.chdir(previousCwd);
  }
});
