// Aligned selfie face sharing (JPEG SOF bounds + auth + no-store), linked-phone peerHeads poses (with Wave 13+ privacy), fearProfile telemetry, and Director/Ghost AR cues.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { party } from './support/wave15c-room.mjs';

function makeJpeg(width = 256, height = 256) {
  const sof0 = Buffer.alloc(19);
  sof0[0] = 0xff; sof0[1] = 0xc0; // SOF0 marker
  sof0.writeUInt16BE(17, 2);      // length
  sof0[4] = 8;                    // precision
  sof0.writeUInt16BE(height, 5);
  sof0.writeUInt16BE(width, 7);
  sof0[9] = 3;
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof0, Buffer.alloc(180, 9), Buffer.from([0xff, 0xd9])]);
}

test('aligned selfie face JPEG enforces SOF bounds, requires party auth with no-store, and deletes cleanly', async (t) => {
  const { room, phones: [host, friend] } = await party(t, 'mimic', 19, ['Host', 'Friend']);
  const seat = () => friend.last.players?.find((p) => p.id === host.id);
  const jpg = makeJpeg(256, 256);
  const hugeDimsJpg = makeJpeg(4096, 4096);
  const post = (body, secret, id = host.id) => fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${id}`, {
    method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-haunt-player-secret': secret }, body,
  });

  assert.equal((await post(jpg, 'wrong')).status, 401);
  assert.equal((await post(jpg, friend.secret)).status, 401);
  assert.equal((await post(Buffer.alloc(200, 1), host.secret)).status, 400);
  assert.equal((await post(hugeDimsJpg, host.secret)).status, 400);
  assert.equal((await post(Buffer.concat([jpg, Buffer.alloc(150_000)]), host.secret)).status, 413);

  const res = await post(jpg, host.secret);
  assert.equal(res.status, 200);
  const { id } = await res.json();
  assert.ok(id && id.length >= 16);
  await friend.wait('face photo id', () => seat()?.facePhoto === id);

  // Unauthenticated GET is rejected; authenticated teammate gets no-store JPEG.
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${id}`)).status, 401);
  const got = await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${id}`, {
    headers: { 'x-haunt-player-secret': friend.secret },
  });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.equal(got.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(got.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), jpg);

  // Rapid second upload is rate-limited (429).
  assert.equal((await post(jpg, host.secret)).status, 429);

  // Delete removes it from snapshots and future fetches return 404.
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${host.id}`, {
    method: 'DELETE', headers: { 'x-haunt-player-secret': 'wrong' },
  })).status, 401);
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${host.id}`, {
    method: 'DELETE', headers: { 'x-haunt-player-secret': host.secret },
  })).status, 200);
  await friend.wait('face cleared', () => seat()?.facePhoto === undefined);
  assert.equal((await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${id}`, {
    headers: { 'x-haunt-player-secret': friend.secret },
  })).status, 404);
});

test('Wave 13+ peerHeads never leaks raw pose coordinates while still sharing nodeId and facePhoto', async (t) => {
  const { room, phones: [host, friend] } = await party(t, 'mimic', 23, ['Host', 'Friend']);
  const jpg = makeJpeg(256, 256);
  const { id } = await (await fetch(`http://127.0.0.1:${room.port}/api/unified/face-photo/${host.id}`, {
    method: 'POST', headers: { 'content-type': 'image/jpeg', 'x-haunt-player-secret': host.secret }, body: jpg,
  })).json();

  let seenPeerHeads = null;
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

  const st = await room.status();
  const frameId = st.frameId || st.roomPackage?.frameId || (await (await fetch(`http://127.0.0.1:${room.port}/api/rooms/${st.roomId}/package`)).json()).frameId;
  room.now += 500;
  host.ws.send('42' + JSON.stringify(['fearProfile', { audio: 0.9, peripheral: 0.8, darkness: 0.4, gaze: 0.7 }]));
  host.ws.send('42' + JSON.stringify(['poseUpdate', {
    frameId,
    position: [1.2345, 1.4321, -0.8765],
    rotation: [0, 0.3827, 0, 0.9239],
    trackingState: 'tracking',
    timestampMs: room.now,
  }]));

  await Promise.race([gotHeads, new Promise((_, rej) => setTimeout(() => rej(new Error('peerHeads timeout')), 3000))]);
  const h = seenPeerHeads.heads.find((x) => x.playerId === host.id);
  assert.equal(h.facePhoto, id);
  assert.equal(h.name, 'Host');
  assert.equal('position' in h, false, 'Wave 13+ peerHeads must not leak raw position');
  assert.equal('rotation' in h, false, 'Wave 13+ peerHeads must not leak raw rotation');
});

test('Director emits structured private cues (never leaking truth) and dead-player ghostAct emits physical ghost cues', async () => {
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

  const s1Start = eng.getSnapshot('p1');
  assert.ok(s1Start.you.bag.cues.some((c) => c.kind === 'mom'));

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
    for (const c of snap.you.bag.cues) {
      seenKinds.add(c.kind);
      assert.equal('truth' in c, false, 'whisper cues must never expose truth to the client');
    }
  }
  assert.ok(seenKinds.size >= 2, `expected multiple Director cue kinds, got: ${[...seenKinds]}`);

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

  assert.equal(cmd('p1', 'allStop').ok, true);
  assert.deepEqual(eng.getSnapshot('p1').you.bag.cues, []);
});
