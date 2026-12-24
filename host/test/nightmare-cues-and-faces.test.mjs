// Aligned selfie face sharing, linked-phone peerHeads poses, live fearProfile telemetry, and Director/Ghost AR cues.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { party } from './support/wave15c-room.mjs';

test('aligned selfie face JPEG syncs across linked phones and deletes cleanly', async (t) => {
  const { room, phones: [host, friend] } = await party(t, 'mimic', 19, ['Host', 'Friend']);
  const seat = () => friend.last.players?.find((p) => p.id === host.id);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(220, 9)]);
  const post = (body, secret, id = host.id) => fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${id}`, {
    method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-haunt-player-secret': secret }, body,
  });

  assert.equal((await post(jpg, 'wrong')).status, 401);
  assert.equal((await post(jpg, friend.secret)).status, 401);
  assert.equal((await post(Buffer.alloc(200, 1), host.secret)).status, 400);
  assert.equal((await post(Buffer.concat([jpg, Buffer.alloc(150_000)]), host.secret)).status, 413);

  const res = await post(jpg, host.secret);
  assert.equal(res.status, 200);
  const { id } = await res.json();
  assert.ok(id && id.length >= 16);
  await friend.wait('face photo id', () => seat()?.facePhoto === id);

  const got = await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${id}`);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), jpg);

  // Delete removes it from snapshots and future fetches return 404.
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${host.id}`, {
    method: 'DELETE', headers: { 'x-haunt-player-secret': 'wrong' },
  })).status, 401);
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${host.id}`, {
    method: 'DELETE', headers: { 'x-haunt-player-secret': host.secret },
  })).status, 200);
  await friend.wait('face cleared', () => seat()?.facePhoto === undefined);
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${id}`)).status, 404);
});

test('linked phones receive peerHeads room poses with facePhoto and fearProfile telemetry is accepted', async (t) => {
  const { room, phones: [host, friend] } = await party(t, 'mimic', 23, ['Host', 'Friend']);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(180, 4)]);
  const { id } = await (await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${host.id}`, {
    method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-haunt-player-secret': host.secret }, body: jpg,
  })).json();

  let seenPeerHeads = null;
  let poseErr = null;
  let resolveHeads;
  const gotHeads = new Promise((r) => { resolveHeads = r; });
  friend.ws.on('message', (raw) => {
    const text = String(raw);
    if (!text.startsWith('42')) return;
    try {
      const [ev, data] = JSON.parse(text.slice(2));
      if (ev === 'peerHeads' && data?.heads?.some((h) => h.playerId === host.id)) {
        seenPeerHeads = data;
        resolveHeads();
      }
    } catch {}
  });
  host.ws.on('message', (raw) => {
    const text = String(raw);
    if (text.startsWith('42["poseError"')) poseErr = text;
  });

  const st = await room.status();
  const frameId = st.frameId || st.roomPackage?.frameId || (await (await fetch(`http://127.0.0.1:${room.port}/api/rooms/${st.roomId}/package`)).json()).frameId;
  room.now += 500;
  host.ws.send('42' + JSON.stringify(['fearProfile', { audio: 0.9, peripheral: 0.8, darkness: 0.4, gaze: 0.7 }]));
  host.ws.send('42' + JSON.stringify(['poseUpdate', {
    frameId,
    position: [1.2, 1.55, -0.8],
    rotation: [0, 0.3827, 0, 0.9239],
    trackingState: 'tracking',
    timestampMs: room.now,
  }]));

  await Promise.race([gotHeads, new Promise((_, rej) => setTimeout(() => rej(new Error('peerHeads timeout; poseErr=' + poseErr + '; frameId=' + frameId)), 3000))]);
  const h = seenPeerHeads.heads.find((x) => x.playerId === host.id);
  assert.equal(h.facePhoto, id);
  assert.equal(h.name, 'Host');
  assert.deepEqual(h.position, [1.2, 1.55, -0.8]);
  assert.equal(h.trackingState, 'tracking');
});

test('Director emits structured private cues and dead-player ghostAct emits physical ghost cues', async () => {
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { withNight, createNight } = require('../../gameplay-dev/minotaur/haunt-night.js');
  const { createHaunt } = require('../../gameplay-dev/minotaur/mimic-haunt.js');

  let clock = 0;
  let wall = 1e12;
  const bare = createHaunt({ roomId: 'minotaur-room-a', seed: 42, matchNonce: 9, startAt: 0 });
  const eng = withNight(bare, 'mimic', { seed: 42, night: createNight(), clock: () => wall });
  assert.equal(eng.addPlayer({ id: 'p1', name: 'Alex' }).ok, true);
  assert.equal(eng.addPlayer({ id: 'p2', name: 'Sam' }).ok, true);
  eng.setFearProfile('p1', { audio: 0.9, peripheral: 0.9, darkness: 0.8, gaze: 0.7 });

  const S = eng._live || eng._core;
  let seq = 1;
  const gen = () => S().stopGeneration ?? S().eng._state.stopGeneration;
  const cmd = (pid, type, extra = {}) => eng.dispatch(pid, { type, commandId: `c-${seq++}`, stopGeneration: gen(), ...extra }, clock);
  assert.equal(cmd('p1', 'begin').ok, true);
  assert.equal(cmd('p1', 'start').ok, true);
  eng.getSnapshot('p1');

  // Mom cue emitted on round start.
  const s1Start = eng.getSnapshot('p1');
  assert.ok(s1Start.you.bag.cues.some((c) => c.kind === 'mom'));

  // Advance through Director events (keeping p1 healthy so the haunt doesn't end early) to verify structured cues appear.
  const seenKinds = new Set();
  for (let i = 0; i < 16; i++) {
    eng._bag.player('p1').hp = 100;
    eng._bag.player('p1').downed = false;
    eng._bag.player('p2').hp = 100;
    eng._bag.player('p2').downed = false;
    clock += 12000;
    wall += 12000;
    eng.advanceTo(clock);
    const snap = eng.getSnapshot('p1');
    for (const c of snap.you.bag.cues) seenKinds.add(c.kind);
  }
  assert.ok(seenKinds.size >= 2, `expected multiple Director cue kinds, got: ${[...seenKinds]}`);

  // Down p2, wait GHOST_AFTER_MS (15s), trigger ghost_knock on p1, verify p1 gets ghost_knock and p2 does not.
  eng._bag.player('p1').hp = 100;
  eng._bag.player('p1').downed = false;
  const p2 = eng._bag.player('p2');
  p2.downed = true;
  p2.hp = 0;
  eng.advanceTo(clock);
  clock += 16000;
  wall += 16000;
  eng._bag.player('p1').hp = 100;
  eng._bag.player('p1').downed = false;
  eng.advanceTo(clock);
  const knockRes = cmd('p2', 'ghostAct', { act: 'knock', targetId: 'p1' });
  assert.equal(knockRes.ok, true);

  const p1Snap = eng.getSnapshot('p1');
  const p2Snap = eng.getSnapshot('p2');
  assert.ok(p1Snap.you.bag.cues.some((c) => c.kind === 'ghost_knock' && c.fromId === 'p2'));
  assert.equal(p2Snap.you.bag.cues.some((c) => c.kind === 'ghost_knock'), false);

  // ALL-STOP hides all cues immediately.
  assert.equal(cmd('p1', 'allStop').ok, true);
  assert.deepEqual(eng.getSnapshot('p1').you.bag.cues, []);
});
