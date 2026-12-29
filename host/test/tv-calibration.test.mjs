import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { openRoom } from './support/wave13-room.mjs';
import { stepClock, walk } from './support/wave14-room.mjs';
import { AWAY, aim, objective, startRun, toR2, until } from './support/wave15d-room.mjs';

const layout = { artwork: 'tv-mark-v1', widthMeters: 0.22, layout: '1200x850-2-690-210' };
const floor = { min: [-1, -4], max: [2, 0.4] };
const seat = phone => ({ 'x-haunt-player-id': phone.id, 'x-haunt-player-secret': phone.secret });
const transform = { at: [0, 1.5, 2], turn: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2] };

async function fixture(t, enabled = true, haunt = 'scarecrow', swarm = false) {
  const previous = process.env.HAUNT_TV;
  const previousSwarm = process.env.HAUNT_SWARM;
  t.after(() => {
    if (previous === undefined) delete process.env.HAUNT_TV;
    else process.env.HAUNT_TV = previous;
    if (previousSwarm === undefined) delete process.env.HAUNT_SWARM;
    else process.env.HAUNT_SWARM = previousSwarm;
  });
  process.env.HAUNT_TV = enabled ? '1' : '0';
  process.env.HAUNT_SWARM = swarm ? '1' : '0';
  const room = await openRoom(t, haunt, { rejoinTtlMs: 10000 });
  const origin = 'http://127.0.0.1:' + room.port;
  const send = (path, method, body, headers) => fetch(origin + path, {
    method, headers: { 'Content-Type': 'application/json', ...headers },
    body: body && JSON.stringify(body), signal: AbortSignal.timeout(5000),
  });
  const display = (method = 'GET', body, extra) =>
    send('/api/tv-calibration', method, body, { origin, 'x-haunt-tv': '1', ...extra });
  const fallback = (revision, extra) =>
    send('/api/tv-calibration/fallback', 'POST', { revision }, { origin, 'x-haunt-tv': '1', ...extra });
  const ready = (phone, { revision, frameId }, extra) =>
    send('/api/rooms/' + room.pkg.roomId + '/tv-ready', 'POST',
      { revision, frameId, connection: phone?.sid, ...extra }, phone && seat(phone));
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
  return { room, display, player, calibrate, fallback, ready };
}

async function swarmRoom(t, haunt, swarm = true, alignGuest = true) {
  const setup = await fixture(t, true, haunt, swarm);
  const { room, player, calibrate, ready } = setup;
  const lead = await room.join('Lead'), guest = await room.join('Guest');
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const pose = await calibrate();
  await lead.pose(lead.last.you.nodeId);
  assert.equal((await player(lead, { ...pose, connection: lead.sid })).status, 204);
  if (alignGuest) {
    await guest.pose(guest.last.you.nodeId);
    assert.equal((await ready(guest, pose)).status, 204);
  }
  assert.equal((await (await setup.display()).json()).morph, alignGuest);
  return { ...setup, lead, guest, pose };
}

for (const [budget, cap] of [[0, 0], [1, 50], [2, 100], [3, 200], [null, 200]]) {
  test('confirmed TV + director respects the shared cap, including v40 peers: ' + budget, async t => {
    const old = process.env.HAUNT_DIRECTOR;
    process.env.HAUNT_DIRECTOR = '1';
    t.after(() => { if (old === undefined) delete process.env.HAUNT_DIRECTOR; else process.env.HAUNT_DIRECTOR = old; });
    const { room, lead, guest } = await swarmRoom(t, 'scarecrow');
    await lead.phase('begin', 'PREP');
    for (const phone of [lead, guest]) {
      await aim(room, phone, AWAY);
      if (phone === guest && budget === null) continue;
      const received = once(room.server.io.sockets.sockets.get(phone.sid), 'directorReady',
        { signal: AbortSignal.timeout(5000) });
      phone.ws.send('42' + JSON.stringify(['directorReady', { revision: phone.last.caseDirector.revision,
        stopGeneration: phone.last.stop.generation, budget: phone === guest ? budget : 3 }]));
      await received;
    }
    const snap = await lead.phase('start', 'R1');
    assert.equal(snap.tvSwarm?.limit ?? 0, cap);
    assert.equal(snap.caseDirector.beats.length > 0, budget !== null && budget > 0);
  });
}

test('TV swarm is opt-in even with a morphed TV and two aligned phones', async t => {
  const { room, lead, guest } = await swarmRoom(t, 'scarecrow', false);
  await startRun(room, [lead, guest]);
  for (const phone of [lead, guest]) assert.ok(phone.frames.every(f => !('tvSwarm' in f)));
});

test('Scarecrow swarm shares one play clock, survives STOP and host pause, expires at 12 s', async t => {
  const { room, lead, guest, pose, display } = await swarmRoom(t, 'scarecrow');
  await startRun(room, [lead, guest]);
  const first = lead.last.tvSwarm;
  assert.ok(Number.isInteger(first.seed) && first.seed > 0 && first.seed <= 0x7fffffff);
  assert.deepEqual(first, { frameId: pose.frameId, revision: pose.revision, seed: first.seed, elapsedMs: 500 });
  assert.deepEqual(guest.last.tvSwarm, first);
  assert.ok(!('tvSwarm' in await room.status()));
  assert.ok(!('tvSwarm' in await (await display()).json()));
  assert.equal((await lead.phase('allStop', 'STOPPED')).tvSwarm, undefined);
  room.now += 15_000;
  assert.deepEqual((await lead.phase('resume', 'R1')).tvSwarm, first);
  await lead.disconnect();
  const paused = await guest.snapshot(f => f.haunt.hostPaused, 'paused');
  assert.equal(paused.tvSwarm, undefined);
  room.now += 2000;
  const back = await room.join('Lead', { previous: lead });
  assert.equal(back.last.tvSwarm, undefined, 'new socket must confirm again');
  await guest.wait('resumed', () => !guest.last.haunt.hostPaused && guest.last.tvSwarm);
  assert.deepEqual(guest.last.tvSwarm, first);
  await stepClock(room, [guest, back], 11_499);
  assert.deepEqual(guest.last.tvSwarm, { ...first, elapsedMs: 11_999 });
  assert.equal(back.last.tvSwarm, undefined);
  await stepClock(room, [guest, back], 1);
  assert.equal(guest.last.haunt.phase, 'R1');
  assert.equal(guest.last.tvSwarm, undefined);
});

test('Werewolf swarm joins in progress after PC approval and vanishes on TV reset', async t => {
  const { room, lead, guest, pose, display, fallback } = await swarmRoom(t, 'werewolf', true, false);
  await lead.phase('begin', 'PREP');
  for (const [node, itemId] of [['corner-a', 'silver-blade'], ['hall-fork', 'silver-bolts']]) {
    await walk(lead, node);
    await lead.command('pickupItem', { itemId }, f => f.haunt.prep.foundIds.includes(itemId));
  }
  await lead.phase('start', 'R1');
  await stepClock(room, [lead, guest], 1234);
  assert.ok(lead.frames.every(f => !('tvSwarm' in f)));
  assert.equal((await fallback(pose.revision)).status, 200);
  const live = await lead.snapshot(f => f.tvSwarm, 'late TV approval');
  assert.equal(live.tvSwarm.elapsedMs, 1234);
  assert.equal(live.tvSwarm.revision, pose.revision);
  assert.equal((await display('DELETE', { revision: pose.revision })).status, 200);
  await stepClock(room, [lead, guest], 1);
  assert.equal(lead.last.tvSwarm, undefined);
  assert.ok(guest.frames.every(f => !('tvSwarm' in f)), '2D seat stays in 2D');
});

test('Scarecrow swarm arms on each break and keeps the elapsed remainder of a long timer tick', async t => {
  const { room, lead, guest } = await swarmRoom(t, 'scarecrow');
  const phones = [lead, guest];
  await toR2(room, phones);
  assert.equal(lead.last.tvSwarm.elapsedMs, 500, 'host skip starts another burst');
  assert.deepEqual(guest.last.tvSwarm, lead.last.tvSwarm);
  await objective(room, phones, 'Cut');
  await until(room, phones, () => lead.last.haunt.phase === 'BREATHER_2', 'second break');
  await stepClock(room, phones, lead.last.haunt.breather.remainingMs + 250);
  assert.equal(lead.last.haunt.phase, 'R3');
  assert.equal(lead.last.tvSwarm.elapsedMs, 250);
  assert.deepEqual(guest.last.tvSwarm, lead.last.tvSwarm);
  for (const phone of phones) {
    assert.ok(phone.frames.every(f => !('tvSwarm' in f) || /^R[123]$/.test(f.haunt.phase)));
  }
});

test('TV endpoints stay offline without the pilot flag', async t => {
  const { display, player, ready, fallback } = await fixture(t, false);
  assert.equal((await display()).status, 404);
  assert.equal((await display('POST', layout)).status, 404);
  assert.equal((await player()).status, 404);
  assert.equal((await fallback('disabled')).status, 404);
  assert.equal((await ready(null, {})).status, 404);
});

test('legacy scan and rejoin both require a tracking pose in the current room', async t => {
  const { room, player, calibrate, fallback } = await fixture(t, true, 'werewolf');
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
  assert.equal((await player(rejoined, { ...pose, connection: lead.sid })).status, 409);
  assert.equal((await player(rejoined, pose)).status, 204);
  const legacy = await (await player(rejoined)).json();
  assert.equal(legacy.ready, false);
  assert.equal(legacy.morph, false);
  assert.equal((await fallback(pose.revision)).status, 200);
  assert.equal((await (await player(rejoined)).json()).ready, false);
  const next = await calibrate();
  assert.equal((await player(rejoined, { ...next, connection: rejoined.sid })).status, 204);
  const current = await (await player(rejoined)).json();
  assert.equal(current.ready, true);
  assert.equal(current.morph, true);
  assert.equal('connection' in current.mark, false);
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
  assert.equal((await player(lead, { ...pose, connection: lead.sid })).status, 204);
  assert.equal((await player(lead, pose)).status, 409);
  assert.deepEqual(await (await player(lead, null, 'mark')).json(), peer);
  const status = await (await display()).json();
  assert.equal(status.registered, true);
  assert.equal('mark' in status, false);
  const { revision, ...mark } = pose;
  const expected = { revision, frameId: pose.frameId, artwork: layout.artwork, widthMeters: 0.22, mark,
    canRegister: false, morph: false, phase: 'LOBBY', paused: false };
  assert.deepEqual(await (await player(host)).json(), { ...expected, connection: host.sid, ready: false });
  assert.deepEqual(await (await player(lead)).json(), { ...expected, connection: lead.sid, ready: true });
  assert.equal((await player(host, floor, 'scan')).status, 200);
  assert.equal((await player(host)).status, 404);
  const fresh = await calibrate();
  assert.equal((await player(host, { ...fresh, frameId: pose.frameId })).status, 409);
  assert.equal((await player(lead, fresh)).status, 403);
  await host.pose(host.last.you.nodeId);
  await host.phase('begin', 'PREP');
  assert.equal((await player(host, fresh)).status, 409);
});

test('a lead looking at a locked crow in PREP can register with a fresh socket, then registration closes at R1', async t => {
  const { room, display, player, calibrate, ready } = await fixture(t);
  const lead = await room.join('Lead'), guest = await room.join('Guest');
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const pose = await calibrate();
  const request = { ...pose, connection: lead.sid };
  await lead.phase('begin', 'PREP');
  await aim(room, lead, AWAY);
  assert.equal((await (await display()).json()).registrationOpen, true);
  assert.equal((await (await player(lead)).json()).canRegister, true);
  assert.equal((await player(guest, { ...pose, connection: guest.sid })).status, 403);
  assert.equal((await player(lead, { ...pose, connection: guest.sid })).status, 409);
  assert.equal((await player(lead, pose)).status, 409);
  room.now += 2001;
  assert.equal((await player(lead, request)).status, 409);
  await aim(room, lead, AWAY);
  await lead.phase('allStop', 'STOPPED');
  assert.equal((await (await display()).json()).registrationOpen, false);
  assert.equal((await player(lead, request)).status, 409);
  await lead.phase('resume', 'PREP');
  for (const phone of [lead, guest]) await aim(room, phone, AWAY);
  assert.equal((await player(lead, request)).status, 204);
  assert.equal((await ready(guest, pose)).status, 204);
  const state = await (await display()).json();
  assert.deepEqual([state.registered, state.readyCount, state.morph], [true, 2, true]);
  await lead.phase('start', 'R1');
  assert.equal((await ready(guest, pose)).status, 409);
  const next = await calibrate();
  await aim(room, lead, AWAY);
  assert.equal((await (await display()).json()).registrationOpen, false);
  assert.equal((await (await player(lead)).json()).canRegister, false);
  assert.equal((await player(lead, { ...next, connection: lead.sid })).status, 409);
});

test('TV waits for all current connections, preserves the roster through disconnects, and morphs only once', async t => {
  const { room, display, player, calibrate, ready } = await fixture(t);
  const lead = await room.join('Lead'), guest = await room.join('Guest');
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const pose = await calibrate();
  await lead.pose(lead.last.you.nodeId);
  assert.equal((await ready(lead, pose)).status, 409);
  assert.equal((await player(lead, { ...pose, connection: lead.sid })).status, 204);
  const counts = async (readyCount, participantCount, morph) => {
    const state = await (await display()).json();
    assert.deepEqual([state.readyCount, state.participantCount, state.morph], [readyCount, participantCount, morph]);
    assert.equal(JSON.stringify(state).includes(lead.sid), false);
    assert.equal(JSON.stringify(state).includes(guest.sid), false);
  };
  await counts(1, 2, false);
  const third = await room.join('Third');
  await counts(1, 3, false);
  assert.equal((await ready(null, pose)).status, 401);
  assert.equal((await ready(guest, pose)).status, 409);
  await guest.pose(guest.last.you.nodeId);
  assert.equal((await ready(guest, pose, { frameId: 'old' })).status, 409);
  assert.equal((await ready(guest, pose, { connection: lead.sid })).status, 409);
  assert.equal((await ready(guest, pose, { force: true })).status, 400);
  assert.equal((await ready(guest, pose)).status, 204);
  assert.equal((await ready(guest, pose)).status, 204);
  await counts(2, 3, false);
  await third.disconnect();
  await counts(2, 3, false);
  await guest.disconnect();
  const rejoined = await room.join('Guest', { previous: guest });
  assert.equal((await (await player(rejoined)).json()).ready, false);
  await rejoined.pose(rejoined.last.you.nodeId);
  assert.equal((await ready(guest, pose)).status, 409, 'a late HTTP request cannot mark a newer socket ready');
  await counts(1, 3, false);
  assert.equal((await ready(rejoined, pose)).status, 204);
  const back = await room.join('Third', { previous: third });
  await back.pose(back.last.you.nodeId);
  await lead.pose(lead.last.you.nodeId, { trackingState: 'lost' });
  assert.equal((await ready(back, pose)).status, 204);
  await counts(2, 3, false);
  await lead.pose(lead.last.you.nodeId);
  await counts(3, 3, true);
  const late = await room.join('Late');
  const lateView = await player(late);
  assert.equal(lateView.headers.get('cache-control'), 'no-store');
  const body = await lateView.json();
  assert.equal(body.ready, false);
  assert.equal(body.morph, true);
  assert.equal(body.mark.frameId, pose.frameId);
  await late.pose(late.last.you.nodeId);
  assert.equal((await ready(late, pose)).status, 204);
  assert.equal((await (await player(late)).json()).ready, true);
  await counts(3, 3, true);
  const next = await calibrate();
  await counts(0, 0, false);
  assert.equal((await player(lead, { ...next, connection: lead.sid })).status, 204);
  assert.equal((await ready(late, pose)).status, 409);
  await counts(1, 4, false);
});

test('only the local PC can approve a fallback, without granting a shop lock to unaligned seats', async t => {
  const { room, display, player, calibrate, ready, fallback } = await fixture(t);
  const lead = await room.join('Lead'), guest = await room.join('Guest');
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const old = await calibrate(), pose = await calibrate();
  assert.equal((await fallback(pose.revision)).status, 409);
  await lead.pose(lead.last.you.nodeId);
  assert.equal((await player(lead, { ...pose, connection: lead.sid })).status, 204);
  assert.equal((await fallback(old.revision)).status, 409);
  assert.equal((await fallback(pose.revision, { origin: 'https://example.org' })).status, 403);
  assert.equal((await fallback(pose.revision, { 'x-haunt-tv': '0' })).status, 403);
  await guest.pose(guest.last.you.nodeId);
  room.now += 2001;
  assert.equal((await ready(guest, pose)).status, 409);
  await lead.phase('begin', 'PREP');
  await guest.pose(guest.last.you.nodeId);
  await lead.phase('allStop', 'STOPPED');
  assert.equal((await ready(guest, pose)).status, 409);
  assert.equal((await fallback(pose.revision)).status, 409);
  assert.equal((await (await player(guest)).json()).paused, true);
  assert.equal((await (await display()).json()).paused, true);
  await lead.phase('resume', 'PREP');
  const response = await fallback(pose.revision);
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.equal(state.morph, true);
  assert.equal(state.paused, false);
  assert.equal(state.phase, 'PREP');
  assert.equal((await (await player(guest)).json()).ready, false);
  assert.equal((await (await player(lead)).json()).ready, true);
  assert.equal((await fallback(pose.revision)).status, 200);
  assert.equal((await display('DELETE', { revision: pose.revision })).status, 200);
  assert.equal((await (await display()).json()).morph, false);
});

test('a rejoined seat can confirm a fresh pose during a break, without replacing the TV', async t => {
  const { room, display, player, calibrate, ready } = await fixture(t);
  const lead = await room.join('Lead'), guest = await room.join('Guest');
  const phones = [lead, guest];
  assert.equal((await player(lead, floor, 'scan')).status, 200);
  const pose = await calibrate();
  await lead.pose(lead.last.you.nodeId);
  assert.equal((await player(lead, { ...pose, connection: lead.sid })).status, 204);
  await startRun(room, phones);
  assert.equal((await ready(guest, pose)).status, 409);
  for (const phone of phones) await walk(phone, 'mouth');
  await until(room, phones, () => lead.last.haunt.phase === 'BREATHER_1', 'first break', () => AWAY);
  assert.equal((await (await display()).json()).morph, false);
  await guest.disconnect();
  const back = await room.join('Guest', { previous: guest });
  assert.equal((await ready(back, pose)).status, 409);
  await back.pose(back.last.you.nodeId);
  assert.equal((await ready(guest, pose)).status, 409);
  room.now += 2001;
  assert.equal((await ready(back, pose)).status, 409);
  await back.pose(back.last.you.nodeId);
  assert.equal((await ready(back, pose)).status, 204);
  assert.equal((await (await display()).json()).morph, false, 'lead still needs a fresh pose');
  await lead.pose(lead.last.you.nodeId);
  const view = await (await player(back)).json();
  assert.equal(view.ready, true);
  assert.equal(view.morph, true);
  assert.equal(view.phase, 'BREATHER_1');
  const replacement = await calibrate();
  assert.equal((await (await player(lead)).json()).canRegister, false);
  assert.equal((await player(lead, { ...replacement, connection: lead.sid })).status, 409);
});
