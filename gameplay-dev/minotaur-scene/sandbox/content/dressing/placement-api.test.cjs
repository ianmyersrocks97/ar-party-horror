'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createSceneServer } = require('../../../server.cjs');
const { layouts } = require('../../contract.cjs');
const D = require('./storage.cjs');

const basePath = '/sandbox/content/api';
const roomPath = id => `${basePath}/room?roomId=${encodeURIComponent(id)}`;
const dressingPath = id => `${basePath}/dressing?roomId=${encodeURIComponent(id)}`;
const layoutPath = id => `/sandbox/api/layout/${encodeURIComponent(id)}`;
async function setup(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'placement-api-root-'));
  const server = createSceneServer({ port: 0, sandboxDataRoot: root });
  const address = await server.whenReady;
  t.after(async () => { await server.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { root, server, base: `http://127.0.0.1:${address.port}` };
}
async function request(base, route, method = 'GET', body) {
  const response = await fetch(base + route, body === undefined ? { method } : {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: response.status, text, json, headers: response.headers };
}
const validFixture = room => D.fixture(room);
const dressingFile = (root, id) => path.join(root, 'dressing', `${id}.json`);

async function validate(base, candidate) {
  return request(base, `${basePath}/dressing/validate`, 'POST', candidate);
}

 test('both canonical eight-object fixtures validate; empty saves and room sidecars stay independent', async t => {
  const { base } = await setup(t);
  for (const room of layouts) {
    const intake = await request(base, dressingPath(room.roomId));
    assert.equal(intake.status, 200);
    assert.equal(intake.json.dressing.objects.length, 8);
    assert.equal(intake.json.revalidation.valid, true, room.roomId);
    assert.equal(intake.json.revalidation.stale, false, room.roomId);
    const checked = await validate(base, intake.json.dressing);
    assert.equal(checked.status, 200, checked.text);
    assert.deepEqual(intake.json.dressing.objects.map(o => o.assetId).sort(), D.manifest.assets.map(a => a.id).sort());
    const saved = await request(base, `${basePath}/dressing`, 'PUT', intake.json.dressing);
    assert.equal(saved.status, 200, saved.text);
    assert.equal(saved.json.revision, 1);
  }
  const a = await request(base, dressingPath(layouts[0].roomId));
  const b = await request(base, dressingPath(layouts[1].roomId));
  const empty = { ...a.json.dressing, revision: 1, objects: [] };
  const savedEmpty = await request(base, `${basePath}/dressing`, 'PUT', empty);
  assert.equal(savedEmpty.status, 200, savedEmpty.text);
  assert.deepEqual((await request(base, dressingPath(layouts[0].roomId))).json.dressing.objects, []);
  assert.equal((await request(base, dressingPath(layouts[1].roomId))).json.dressing.objects.length, 8);
});

test('strict schema and spatial validation rejects exact invalid cases before changing the saved sidecar', async t => {
  const { base, root } = await setup(t);
  const room = layouts[0];
  const saved = await request(base, dressingPath(room.roomId));
  const original = saved.json.dressing;
  const put = await request(base, `${basePath}/dressing`, 'PUT', original);
  assert.equal(put.status, 200, put.text);
  const current = { ...original, revision: put.json.revision };
  const diskBefore = fs.readFileSync(dressingFile(root, room.roomId), 'utf8');
  const one = original.objects[0];
  const candidate = update => ({ ...current, objects: [{ ...one, ...update }] });
  const malformed = [
    ['root extra key', { ...current, extra: true }],
    ['object extra key', candidate({ extra: true })],
    ['wrong schema', { ...current, schemaVersion: 'other/1' }],
    ['wrong room', { ...current, roomId: layouts[1].roomId }],
    ['wrong frame', { ...current, frameId: 'bad' }],
    ['duplicate ID', { ...current, objects: [one, { ...one, assetId: original.objects[1].assetId }] }],
    ['unknown asset', candidate({ assetId: 'unknown' })],
    ['forbidden role', candidate({ nodeRole: 'stairwell' })],
    ['nonzero vertical offset', candidate({ offsetMeters: [0, 0.1, 0] })],
    ['unbounded offset', candidate({ offsetMeters: [3.01, 0, 0] })],
    ['nonfinite offset', candidate({ offsetMeters: [null, 0, 0] })],
    ['nonfinite yaw', candidate({ yawRadians: null })],
    ['yaw range', candidate({ yawRadians: Math.PI + 0.01 })],
    ['zero size', candidate({ sizeMeters: 0 })],
    ['size range', candidate({ sizeMeters: 2.401 })],
    ['33 object cap', { ...current, objects: Array.from({ length: 33 }, (_, i) => ({ ...one, id: `dress-over-${i}` })) }],
    ['unsafe revision', { ...current, revision: -1 }]
  ];
  for (const [label, input] of malformed) {
    const result = await validate(base, input);
    assert.equal(result.status, 400, `${label}: ${result.text}`);
  }

  const cases = [
    ['wall/full footprint', { nodeRole: 'hall', offsetMeters: [-1.85, 0, 0], sizeMeters: 0.55 }, 'fixed geometry', 'west'],
    ['fixed furniture', { nodeRole: 'corner-a', offsetMeters: [1.75, 0, -0.9], sizeMeters: 0.4 }, 'fixed geometry', 'table'],
    ['route corridor', { nodeRole: 'hall', offsetMeters: [1.5, 0, 0], sizeMeters: 0.55 }, 'route clearance', 'hall → hall-fork'],
    ['forbidden anchor clearance', { nodeRole: 'corner-b', offsetMeters: [3, 0, 0], sizeMeters: 0.12 }, 'anchor clearance', 'stairwell'],
    ['north doorway aperture', { nodeRole: 'hall-fork', offsetMeters: [2, 0, -1.35], sizeMeters: 0.5 }, 'doorway clearance', 'north doorway'],
    ['south doorway aperture', { nodeRole: 'corner-b', offsetMeters: [2.5, 0, 2.75], sizeMeters: 2 }, 'doorway clearance', 'south doorway'],
    ['rotated conservative AABB', { nodeRole: 'hall', offsetMeters: [-1.4, 0, -1.2], sizeMeters: 1.2, yawRadians: Math.PI / 4 }, 'fixed geometry', 'west']
  ];
  for (const [label, update, reason, blocker] of cases) {
    const input = candidate(update);
    const result = await validate(base, input);
    assert.equal(result.status, 400, `${label}: ${result.text}`);
    assert.equal(result.json.diagnostic.reason, reason, label);
    assert.equal(result.json.diagnostic.blocker, blocker, label);
    for (const key of ['objectId', 'assetId', 'roomId', 'frameId', 'role']) assert.ok(result.json.diagnostic[key], `${label}: ${key}`);
  }
  const second = original.objects[1];
  const overlapping = {
    ...current,
    objects: [one, { ...second, nodeRole: one.nodeRole, offsetMeters: one.offsetMeters, yawRadians: one.yawRadians, sizeMeters: one.sizeMeters }]
  };
  const overlapResult = await validate(base, overlapping);
  assert.equal(overlapResult.status, 400, overlapResult.text);
  assert.equal(overlapResult.json.diagnostic.reason, 'dressing overlap');
  assert.equal(overlapResult.json.diagnostic.blocker, one.id);

  const invalidSave = await request(base, `${basePath}/dressing`, 'PUT', candidate({ nodeRole: 'corner-a', offsetMeters: [1.75, 0, -0.9], sizeMeters: 0.4 }));
  assert.equal(invalidSave.status, 400);
  assert.equal(fs.readFileSync(dressingFile(root, room.roomId), 'utf8'), diskBefore, 'failed save preserves exact last valid bytes');
  assert.deepEqual((await request(base, dressingPath(room.roomId))).json.dressing, current);
  assert.deepEqual(fs.readdirSync(path.dirname(dressingFile(root, room.roomId))).filter(n => n.endsWith('.tmp')), []);
});

test('stale dressing remains inspectable, requires explicit room revision repair, and old runs stay pinned', async t => {
  const { base } = await setup(t);
  const roomId = layouts[0].roomId;
  const initial = await request(base, dressingPath(roomId));
  const saved = await request(base, `${basePath}/dressing`, 'PUT', initial.json.dressing);
  assert.equal(saved.status, 200, saved.text);
  const oldRun = await request(base, `${basePath}/run`, 'POST', { roomId });
  assert.equal(oldRun.status, 201, oldRun.text);
  const staleClient = { ...saved.json, roomRevision: 0 };

  const roomRead = await request(base, layoutPath(roomId));
  assert.equal(roomRead.status, 200, roomRead.text);
  const nextRoom = structuredClone(roomRead.json);
  nextRoom.anchors.find(a => a.id === 'hall').position = [2.05, 0, 2];
  const roomSave = await request(base, layoutPath(roomId), 'PUT', nextRoom);
  assert.equal(roomSave.status, 200, roomSave.text);
  assert.equal(roomSave.json.revision, 1);

  const intake = await request(base, dressingPath(roomId));
  assert.equal(intake.status, 200, intake.text);
  assert.equal(intake.json.revalidation.stale, true);
  assert.equal(intake.json.revalidation.currentRoomRevision, 1);
  assert.equal(intake.json.dressing.revision, saved.json.revision);
  assert.equal(intake.json.dressing.roomRevision, 0);
  assert.deepEqual(intake.json.dressing.objects, saved.json.objects);
  const blockedSave = await request(base, `${basePath}/dressing`, 'PUT', saved.json);
  assert.equal(blockedSave.status, 409, blockedSave.text);
  const blockedRun = await request(base, `${basePath}/run`, 'POST', { roomId });
  assert.equal(blockedRun.status, 409, blockedRun.text);

  const repaired = { ...intake.json.dressing, roomRevision: 1 };
  const repairSave = await request(base, `${basePath}/dressing`, 'PUT', repaired);
  assert.equal(repairSave.status, 200, repairSave.text);
  assert.equal(repairSave.json.revision, saved.json.revision + 1);
  assert.deepEqual(repairSave.json.objects, saved.json.objects, 'explicit revision acknowledgement preserves all transforms');
  const newRun = await request(base, `${basePath}/run`, 'POST', { roomId });
  assert.equal(newRun.status, 201, newRun.text);
  assert.equal(newRun.json.dressing.revision, repairSave.json.revision);
  const oldState = await request(base, `${basePath}/run/${oldRun.json.id}/state`);
  assert.equal(oldState.status, 200, oldState.text);
  assert.deepEqual(oldState.json.dressing, oldRun.json.dressing);

  assert.equal((await request(base, `${basePath}/dressing`, 'PUT', staleClient)).status, 409, 'stale competing editor conflicts');
  const latestRoom = await request(base, layoutPath(roomId));
  const editedAgain = structuredClone(latestRoom.json);
  editedAgain.anchors.find(a => a.id === 'hall').position = [2.1, 0, 2];
  const secondRoomSave = await request(base, layoutPath(roomId), 'PUT', editedAgain);
  assert.equal(secondRoomSave.status, 200, secondRoomSave.text);
  const repairedButNowStale = { ...repairSave.json, roomRevision: 1 };
  assert.equal((await request(base, `${basePath}/dressing`, 'PUT', repairedButNowStale)).status, 409);
  assert.equal((await request(base, `${basePath}/run`, 'POST', { roomId })).status, 409);
});

test('missing-sidecar canonical fixture stays inspectable when current geometry invalidates it; no run starts', async t => {
  const { base, root } = await setup(t);
  const roomId = layouts[0].roomId;
  const roomRead = await request(base, layoutPath(roomId));
  const updated = structuredClone(roomRead.json);
  updated.anchors.find(a => a.id === 'hall').position = [1, 0, 1];
  const roomSave = await request(base, layoutPath(roomId), 'PUT', updated);
  assert.equal(roomSave.status, 200, roomSave.text);
  const snapshot=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>{const f=path.join(dir,e.name);return e.isDirectory()?snapshot(f):[[path.relative(root,f),fs.readFileSync(f).toString('base64')]];}).sort((a,b)=>a[0].localeCompare(b[0]));
  const beforeFiles=snapshot(root);
  const author = await request(base, dressingPath(roomId));
  assert.equal(author.status, 200, author.text);
  assert.equal(author.json.dressing.objects.length, 8);
  assert.equal(author.json.revalidation.valid, false);
  assert.equal(author.json.revalidation.stale, false);
  assert.equal(author.json.dressing.roomRevision, 1);
  assert.equal(author.json.revalidation.currentRoomRevision, 1);
  assert.deepEqual(author.json.dressing.objects, validFixture(layouts[0]).objects);
  assert.deepEqual(author.json.revalidation.diagnostics[0].diagnostic, {objectId:'dress-arched-black-cat-407cf6',assetId:'arched-black-cat-407cf6',roomId,frameId:updated.frameId,role:'hall',reason:'room bounds',blocker:'room'});
  assert.equal(fs.existsSync(dressingFile(root, roomId)), false, 'invalid fixture is not silently written');
  const run = await request(base, `${basePath}/run`, 'POST', { roomId });
  assert.equal(run.status, 400, run.text);
  assert.equal(fs.existsSync(dressingFile(root, roomId)), false);
  assert.deepEqual(snapshot(root),beforeFiles,'GET and failed run leave room and item files byte-identical');
});

test('request caps and dressing method rules stay enforced', async t => {
  const { base } = await setup(t);
  assert.equal((await request(base, `${basePath}/dressing`, 'POST', {})).status, 405);
  assert.equal((await request(base, `${basePath}/dressing/validate`, 'GET')).status, 405);
  const oversized = await fetch(base + `${basePath}/dressing/validate`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ roomId: layouts[0].roomId, payload: 'x'.repeat(40000) })
  });
  assert.equal(oversized.status, 413);
});



test('floor and ceiling bounds follow the longest-dimension cap for any yaw',()=>{
 const room=layouts[0],asset=D.fixture(room).objects[0];assert.equal(room.bounds.min[1],0);assert.ok(room.bounds.max[1]>=2.8);for(const yaw of [0,Math.PI/4,Math.PI/2,Math.PI]){const b=D.bounds(room,{...asset,sizeMeters:2.4,yawRadians:yaw});assert.equal(b.min[1],0);assert.ok(b.max[1]<=2.4+1e-9);assert.ok(b.max[1]<room.bounds.max[1]);assert.ok(b.size[0]>=0&&b.size[2]>=0);}
});
