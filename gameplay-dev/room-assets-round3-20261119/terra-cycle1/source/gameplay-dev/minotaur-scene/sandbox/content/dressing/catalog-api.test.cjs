'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createSceneServer } = require('../../../server.cjs');
const D = require('./storage.cjs');

const catalogPath = '/sandbox/content/api/dressing/catalog';
const assetPath = id => `/sandbox/content/api/dressing/asset/${encodeURIComponent(id)}`;
const privateKeys = ['sourcePath', 'approvedRoot', 'absolutePath', 'realPath', 'localPath'];

async function setup(t) {
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-api-sandbox-'));
  const server = createSceneServer({ port: 0, sandboxDataRoot: sandboxRoot });
  const address = await server.whenReady;
  const base = `http://127.0.0.1:${address.port}`;
  t.after(async () => {
    await server.close();
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
  });
  return { server, base };
}
async function json(base, route, options) {
  const response = await fetch(base + route, options);
  return { response, body: await response.json().catch(() => null) };
}

test('catalog HTTP publishes stable safe metadata, accurate totals, search and pagination', async t => {
  const { server, base } = await setup(t);
  const first = await json(base, `${catalogPath}?limit=100&offset=0`);
  assert.equal(first.response.status, 200);
  assert.equal(first.body.schemaVersion, 'haunt-local-catalog/1');
  assert.equal(first.body.total, 647);
  assert.equal(first.body.offset, 0);
  assert.equal(first.body.limit, 100);
  assert.equal(first.body.items.length, 100);
  assert.equal(server.contentManager.activeAssetLoads, 0, 'catalog metadata must not start binary streams');

  const page2 = await json(base, `${catalogPath}?limit=100&offset=100`);
  assert.equal(page2.response.status, 200);
  assert.equal(page2.body.total, 647);
  assert.equal(page2.body.items.length, 100);
  assert.notEqual(page2.body.items[0].id, first.body.items[0].id);
  const last = await json(base, `${catalogPath}?limit=10&offset=640`);
  assert.equal(last.body.items.length, 7);
  assert.equal(last.body.offset, 640);

  const lastLocal = D.registry.entries.at(-1);
  const searched = await json(base, `${catalogPath}?q=${encodeURIComponent(lastLocal.name)}&limit=20&offset=0`);
  assert.equal(searched.response.status, 200);
  assert.ok(searched.body.items.some(row => row.id === lastLocal.id), 'search must find entries beyond page one');
  assert.ok(searched.body.total >= 1);

  const id = first.body.items[0].id;
  const details1 = await json(base, `${catalogPath}/${encodeURIComponent(id)}`);
  const details2 = await json(base, `${catalogPath}/${encodeURIComponent(id)}`);
  assert.equal(details1.response.status, 200);
  assert.deepEqual(details2.body, details1.body, 'stable catalog metadata is read-only');
  for (const forbidden of privateKeys) assert.equal(Object.hasOwn(details1.body, forbidden), false, `no ${forbidden} field`);
  assert.doesNotMatch(JSON.stringify(details1.body), /[A-Z]:\\|\\Users\\|\\Downloads\\|\\asset-lab\\assets/i);
  assert.equal((await fetch(base + `${catalogPath}/${encodeURIComponent(id)}`, { method: 'PUT' })).status, 405);
  assert.equal((await json(base, `${catalogPath}/not-a-real-id`)).response.status, 404);
});

test('catalog query and method validation rejects malformed requests', async t => {
  const { base } = await setup(t);
  for (const query of ['limit=0', 'limit=101', 'limit=nope', 'offset=-1', 'offset=1.5', `q=${'x'.repeat(129)}`]) {
    const result = await json(base, `${catalogPath}?${query}`);
    assert.equal(result.response.status, 400, query);
  }
  assert.equal((await fetch(base + catalogPath, { method: 'POST' })).status, 405);
  assert.equal((await fetch(base + catalogPath, { method: 'HEAD' })).status, 405);
});

test('ID-only asset GET and HEAD return exact cataloged bytes and headers, including the largest eligible model', async t => {
  const { base } = await setup(t);
  const eligible = D.registry.entries.filter(row => row.readiness === 'ready-local').sort((a, b) => b.bytes - a.bytes);
  assert.equal(eligible.length, 646);
  const chosen = [eligible[0], eligible.find(row => row.bytes < 32 * 1024 * 1024)];
  assert.ok(chosen[0].bytes <= 96 * 1024 * 1024);
  assert.ok(chosen[0].bytes >= 60_000_000, 'largest eligible source exercises large-file streaming');
  for (const row of chosen) {
    const route = assetPath(row.id);
    const head = await fetch(base + route, { method: 'HEAD' });
    assert.equal(head.status, 200, row.id);
    assert.equal(Number(head.headers.get('content-length')), row.bytes);
    assert.equal(head.headers.get('content-type'), 'model/gltf-binary');
    assert.equal(head.headers.get('etag'), `"${row.sha256}"`);
    assert.equal(await head.arrayBuffer().then(b => b.byteLength), 0);

    const response = await fetch(base + route);
    assert.equal(response.status, 200, row.id);
    assert.equal(Number(response.headers.get('content-length')), row.bytes);
    assert.equal(response.headers.get('content-type'), 'model/gltf-binary');
    assert.equal(response.headers.get('etag'), `"${row.sha256}"`);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(bytes.length, row.bytes);
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), row.sha256);
  }
  const obj = D.registry.entries.find(row => row.readiness === 'requires-conversion');
  assert.ok(obj);
  assert.equal((await fetch(base + assetPath(obj.id))).status, 404);
  assert.equal((await fetch(base + assetPath(eligible[0].id), { method: 'POST' })).status, 405);
});

test('unknown IDs, traversal, source drift, missing files and symlinks fail closed', async t => {
  const { base, server } = await setup(t);
  assert.equal((await fetch(base + assetPath('unknown-model'))).status, 404);
  assert.equal((await fetch(base + '/sandbox/content/api/dressing/asset/%2e%2e%2fsecret')).status, 403);

  const original = D.assets.get('catalog-test-source');
  const downloads = path.resolve('C:/Users/ianmy/Downloads');
  const tag = `.catalog-api-test-${process.pid}-${Date.now()}`;
  const tempFiles = [];
  const tempPath = name => { const file = path.join(downloads, `${tag}-${name}`); tempFiles.push(file); return file; };
  const bytes = Buffer.from('test-owned source bytes');
  const goodFile = tempPath('good.glb');
  fs.writeFileSync(goodFile, bytes);
  const row = {
    id: 'catalog-test-source', name: 'Test source', file: 'good.glb', bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex'), approvedRoot: downloads,
    sourcePath: goodFile, readiness: 'ready-local', scope: 'test-owned'
  };
  try {
    D.assets.set(row.id, row);
    assert.equal((await fetch(base + assetPath(row.id))).status, 200);
  const missing = { ...row, id: 'catalog-test-missing', sourcePath: tempPath('missing.glb') };
    D.assets.set(missing.id, missing);
    const missingResponse = await fetch(base + assetPath(missing.id));
    assert.equal(missingResponse.status, 409);
    assert.doesNotMatch(await missingResponse.text(), /[A-Z]:\\|\\Users\\|\\Downloads\\|\\asset-lab\\assets/i);
    const driftFile = tempPath('drift.glb');
    const sameLengthDrift = Buffer.from(bytes);
    sameLengthDrift[0] ^= 0xff;
    assert.equal(sameLengthDrift.length, bytes.length);
    fs.writeFileSync(driftFile, sameLengthDrift);
    D.assets.set('catalog-test-drift', { ...row, id: 'catalog-test-drift', sourcePath: driftFile });
    const driftResponse = await fetch(base + assetPath('catalog-test-drift'));
    assert.equal(driftResponse.status, 409);
    assert.doesNotMatch(await driftResponse.text(), /[A-Z]:\\|\\Users\\|\\Downloads\\|\\asset-lab\\assets/i);
    assert.equal(server.contentManager.activeAssetLoads,0);assert.equal(server.contentManager.heavyAssetLoads,0);assert.equal(server.contentManager.assetControllers.size,0);

    const target = tempPath('target.glb');
    fs.writeFileSync(target, bytes);
    const link = tempPath('link.glb');
    try {
      fs.symlinkSync(target, link, 'file');
      D.assets.set('catalog-test-link', { ...row, id: 'catalog-test-link', sourcePath: link });
      assert.equal((await fetch(base + assetPath('catalog-test-link'))).status, 403);
    } catch (error) {
      if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error;
      t.diagnostic(`symlink case skipped by OS: ${error.code}`);
    }

    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-api-junction-target-'));
    const outsideFile = path.join(outside, 'source.glb');
    fs.writeFileSync(outsideFile, bytes);
    const junction = tempPath('junction');
    try {
      fs.symlinkSync(outside, junction, 'junction');
      D.assets.set('catalog-test-junction', { ...row, id: 'catalog-test-junction', sourcePath: path.join(junction, 'source.glb') });
      assert.equal((await fetch(base + assetPath('catalog-test-junction'))).status, 403);
    } catch (error) {
      if (!['EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error;
      t.diagnostic(`junction case skipped by OS: ${error.code}`);
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  } finally {
    if (original) D.assets.set('catalog-test-source', original);
    else D.assets.delete('catalog-test-source');
    for (const id of ['catalog-test-missing', 'catalog-test-drift', 'catalog-test-link', 'catalog-test-junction']) D.assets.delete(id);
    for (const file of tempFiles) { try { fs.rmSync(file, { recursive: true, force: true }); } catch {} }
  }
});

test('large stream concurrency is bounded and client abort releases its slot', async t => {
  const { server, base } = await setup(t);
  const largest = D.registry.entries.filter(row => row.readiness === 'ready-local').sort((a, b) => b.bytes - a.bytes)[0];
  const first = await fetch(base + assetPath(largest.id));
  assert.equal(first.status, 200);
  assert.equal(server.contentManager.activeAssetLoads, 1);
  assert.equal(server.contentManager.heavyAssetLoads, 1);
  const rejected = await fetch(base + assetPath(largest.id));
  assert.equal(rejected.status, 503, 'only one heavy stream may run at a time');
  const errorText = await rejected.text();
  assert.doesNotMatch(errorText, /[A-Z]:\\|\\Users\\|\\Downloads\\|\\asset-lab\\assets/i);
  await first.body.cancel();
  const deadline = Date.now() + 5000;
  while (server.contentManager.activeAssetLoads !== 0 && Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.equal(server.contentManager.activeAssetLoads, 0, 'aborted response releases its active stream slot');
  assert.equal(server.contentManager.heavyAssetLoads, 0, 'aborted response releases its heavy stream slot');
});



test('held real streams enforce heavy and small admission in both orders',async t=>{
 const {server,base}=await setup(t);const ready=D.registry.entries.filter(x=>x.readiness==='ready-local');const heavy=ready.filter(x=>x.bytes>32*1024*1024).sort((a,b)=>b.bytes-a.bytes)[0],small=ready.filter(x=>x.bytes<32*1024*1024&&x.bytes>8*1024*1024).sort((a,b)=>b.bytes-a.bytes)[0];assert.ok(heavy&&small);
 const drain=async()=>{const until=Date.now()+5000;while(server.contentManager.activeAssetLoads&&Date.now()<until)await new Promise(r=>setTimeout(r,10));assert.equal(server.contentManager.activeAssetLoads,0);assert.equal(server.contentManager.heavyAssetLoads,0);assert.equal(server.contentManager.assetControllers.size,0);};
 const h=await fetch(base+assetPath(heavy.id));assert.equal(h.status,200);assert.equal((await fetch(base+assetPath(small.id))).status,503);await h.body.cancel();await drain();
 const s1=await fetch(base+assetPath(small.id));assert.equal(s1.status,200);assert.equal((await fetch(base+assetPath(heavy.id))).status,503);const s2=await fetch(base+assetPath(small.id));assert.equal(s2.status,200);assert.equal((await fetch(base+assetPath(small.id))).status,503);await Promise.all([s1.body.cancel(),s2.body.cancel()]);await drain();
});

test('server close aborts held real asset stream and releases ownership',async t=>{
 const {server,base}=await setup(t),heavy=D.registry.entries.filter(x=>x.readiness==='ready-local').sort((a,b)=>b.bytes-a.bytes)[0],response=await fetch(base+assetPath(heavy.id));assert.equal(response.status,200);assert.equal(server.contentManager.activeAssetLoads,1);await server.close();const deadline=Date.now()+5000;while(server.contentManager.activeAssetLoads&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));assert.equal(server.contentManager.activeAssetLoads,0);assert.equal(server.contentManager.heavyAssetLoads,0);assert.equal(server.contentManager.assetControllers.size,0);await response.body.cancel().catch(()=>{});
});

test('HTTP source admission rejects above 96 MiB before source access',async t=>{
 const {server,base}=await setup(t),id='catalog-test-cap',cap=96*1024*1024,baseRow={id,name:'Synthetic boundary',readiness:'ready-local',bytes:cap+1,approvedRoot:path.resolve('C:/Users/ianmy/Downloads'),sourcePath:path.resolve('C:/Users/ianmy/Downloads/catalog-cap-missing.glb'),sha256:'0'.repeat(64)};try{D.assets.set(id,baseRow);assert.equal((await fetch(base+assetPath(id))).status,413);assert.equal(server.contentManager.activeAssetLoads,0);D.assets.set(id,{...baseRow,bytes:cap});const response=await fetch(base+assetPath(id));assert.notEqual(response.status,413);assert.equal(response.status,409);assert.equal(server.contentManager.activeAssetLoads,0);assert.equal(server.contentManager.assetControllers.size,0);}finally{D.assets.delete(id);}
});
