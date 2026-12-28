import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom } from './support/wave13-room.mjs';

const layout = { artwork: 'tv-mark-v1', widthMeters: 0.22, layout: '1200x850-2-690-210' };
const floor = { min: [-1, -4], max: [2, 0.4] };
const seat = phone => ({ 'x-haunt-player-id': phone.id, 'x-haunt-player-secret': phone.secret });
const transform = { at: [0, 1.5, 2], turn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] };

async function fixture(t, enabled = true, haunt = 'scarecrow') {
  const previous = process.env.HAUNT_TV;
  t.after(() => {
    if (previous === undefined) delete process.env.HAUNT_TV;
    else process.env.HAUNT_TV = previous;
  });
  process.env.HAUNT_TV = enabled ? '1' : '0';
  const room = await openRoom(t, haunt, { rejoinTtlMs: 10000 });
  const origin = 'http://127.0.0.1:' + room.port;
  const send = (path, method, body, headers) => fetch(origin + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(5000),
  });
  const display = (method = 'GET', body, extra) =>
    send('/api/tv-calibration', method, body, { origin, 'x-haunt-tv': '1', ...extra });
  const player = (phone, body, path = 'tv-mark') =>
    send('/api/rooms/' + room.pkg.roomId + '/' + path, body ? 'PUT' : 'GET', body, phone && seat(phone));
  async function calibrate() {
    const response = await display('POST', layout);
    assert.equal(response.status, 200);
    const { revision, frameId, registered, leadReady } = await response.json();
    assert.equal(leadReady, true);
    assert.equal(registered, false);
    assert.equal(frameId, room.pkg.frameId);
    assert.ok(revision);
    return { revision, frameId, ...transform };
  }
  return { room, display, player, calibrate };
}

test('TV endpoints stay offline without the pilot flag', async t => {
  const { display, player } = await fixture(t, false);
  assert.equal((await display()).status, 404);
  assert.equal((await display('POST', layout)).status, 404);
  assert.equal((await player()).status, 404);
});

test('legacy scan and rejoin both require a tracking pose in the current room', async t => {
  const { room, player, calibrate } = await fixture(t, true, 'werewolf');
  const lead = await room.join('Scanner');
  await lead.pose(lead.last.you.nodeId);
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const pose = await calibrate();
  assert.equal((await player(lead, pose)).status, 409);
  await lead.pose(lead.last.you.nodeId);
  assert.equal((await (await player(lead)).json()).canRegister, true);
  await lead.disconnect();
  assert.equal((await player(lead)).status, 401);
  const rejoined = await room.join('Scanner', { previous: lead });
  assert.equal((await player(rejoined, pose)).status, 409);
  await rejoined.pose(rejoined.last.you.nodeId);
  assert.equal((await player(rejoined, pose)).status, 204);
});

test('only the local display can publish a measured target or retire the matching revision', async t => {
  const { room, display, player, calibrate } = await fixture(t);
  assert.equal((await display()).headers.get('cache-control'), 'no-store');
  assert.equal((await display('GET', null, { origin: 'https://example.org' })).status, 403);
  for (const headers of [{ origin: 'null' }, { origin: 'http://localhost:5111' }, { 'x-haunt-tv': '' }]) {
    assert.equal((await display('POST', layout, headers)).status, 403);
  }
  for (const patch of [{ widthMeters: 0.242 }, { artwork: 'other' }, { layout: '' }, { layout: '<x>' }, { extra: 1 }]) {
    assert.equal((await display('POST', { ...layout, ...patch })).status, 400);
  }
  assert.equal((await (await display()).json()).leadReady, false);
  const unscanned = await display('POST', layout);
  assert.equal(unscanned.status, 409);
  assert.deepEqual(await unscanned.json(), { error: 'scan-required' });
  const lead = await room.join('Scanner');
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const old = await calibrate(), current = await calibrate();
  assert.notEqual(old.revision, current.revision);
  assert.equal((await display('DELETE', { revision: old.revision })).status, 409);
  const body = { revision: current.revision };
  assert.equal((await display('DELETE', body, { 'x-haunt-tv': '0' })).status, 403);
  assert.equal((await (await display()).json()).revision, current.revision);
  assert.equal((await display('DELETE', body)).status, 200);
  assert.equal((await (await display()).json()).revision, null);
});

test('expired scanner retires pending calibration without transferring authority to the host', async t => {
  const { room, display, player, calibrate } = await fixture(t);
  const host = await room.join('Host'), lead = await room.join('Scanner');
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const pending = await calibrate();
  await lead.disconnect();
  room.now += 10001;
  assert.equal((await player(host, pending)).status, 404);
  const status = await (await display()).json();
  assert.equal(status.leadReady, false);
  assert.equal(status.revision, null);
  assert.equal((await display('POST', layout)).status, 409);
});

test('camera Z is canonical, TV Z is Unity, and a same-frame landmark save preserves the registered pose', async t => {
  const { room, display, player, calibrate } = await fixture(t);
  const host = await room.join('Host'), lead = await room.join('Scanner');
  assert.equal((await player(lead, { min: [-2, -12], max: [2, 0] }, 'scan')).status, 200);
  const pose = await calibrate();
  const deep = room.pkg.nodeBindings.find(n => !n.forbidden && n.position[2] < -4);
  await lead.pose(deep.nodeId);
  const [x, , z] = deep.position;
  assert.equal((await player(lead, { ...pose, at: [x, 1.6, z] })).status, 400);
  assert.equal((await player(lead, { ...pose, at: [x + 6.1, 1.6, -z] })).status, 400);
  assert.equal((await player(lead, { ...pose, at: [x, 1.6, -z + 1] })).status, 204);
  const path = 'rooms/' + room.pkg.roomId;
  await room.request(path + '/landmarks', {
    method: 'PUT', body: { expectedRevision: room.pkg.mapRevision, landmarks: room.pkg.landmarks },
  });
  await lead.disconnect();
  room.now += 10001;
  const status = await (await display()).json();
  assert.equal(status.revision, pose.revision);
  assert.equal(status.leadReady, false);
  assert.equal(status.registered, true);
  assert.equal((await display('POST', layout)).status, 409);
  assert.deepEqual((await (await player(host)).json()).mark.at, [x, 1.6, -z + 1]);
  const { data, etag } = await room.request(path + '/package');
  await room.request(path + '/package', { method: 'PUT', body: { ...data, mapRevision: data.mapRevision + 1 }, etag });
  assert.equal((await player(host)).status, 404);
});

test('only a freshly tracked scanner can bind one TV pose, separately from peer marks', async t => {
  const { room, display, player, calibrate } = await fixture(t);
  const host = await room.join('Host'), lead = await room.join('Scanner');
  assert.equal((await player()).status, 401);
  assert.equal((await player(lead)).status, 404);
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const old = await calibrate(), pose = await calibrate();
  assert.equal((await player(lead, old)).status, 409);
  assert.equal((await player(lead, pose)).status, 409);
  assert.equal((await player(host, pose)).status, 403);
  await lead.pose(lead.last.you.nodeId);
  assert.equal((await (await player(lead)).json()).canRegister, true);
  assert.equal((await (await player(host)).json()).canRegister, false);
  for (const bad of [{ turn: [0, 0, 0, 0] }, { turn: [0, 0, 0, 1] }, { at: [1, 7, 1] }, { widthMeters: 0.22 }]) {
    assert.equal((await player(lead, { ...pose, ...bad })).status, 400);
  }
  room.now += 2001;
  assert.equal((await player(lead, pose)).status, 409);
  await lead.pose(lead.last.you.nodeId, { trackingState: 'lost' });
  assert.equal((await player(lead, pose)).status, 409);
  await lead.pose(lead.last.you.nodeId);
  const peer = { frameId: pose.frameId, at: [1, 1, 0], turn: [0, 0, 0, 1] };
  assert.equal((await player(host, peer, 'mark')).status, 204);
  assert.equal((await player(lead, pose)).status, 204);
  assert.equal((await player(lead, pose)).status, 409);
  assert.deepEqual(await (await player(lead, null, 'mark')).json(), peer);
  const status = await (await display()).json();
  assert.equal(status.registered, true);
  assert.equal('mark' in status, false);
  const { revision, ...mark } = pose;
  const expected = { revision, frameId: pose.frameId, artwork: layout.artwork, widthMeters: 0.22, mark, canRegister: false };
  assert.deepEqual(await (await player(host)).json(), expected);
  assert.deepEqual(await (await player(lead)).json(), expected);
  assert.equal((await player(host, floor, 'scan')).status, 200);
  assert.equal((await player(host)).status, 404);
  const fresh = await calibrate();
  assert.equal((await player(host, { ...fresh, frameId: pose.frameId })).status, 409);
  assert.equal((await player(lead, fresh)).status, 403);
  await host.pose(host.last.you.nodeId);
  await host.phase('begin', 'PREP');
  assert.equal((await player(host, fresh)).status, 409);
});
