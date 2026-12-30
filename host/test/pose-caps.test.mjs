// H03: a phone that says clientCaps gets poses once (peerHeads); a phone that says nothing gets today's events.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom } from './support/wave13-room.mjs';

const POSE_EVENTS = ['partyPoses', 'peerHeads'];
const caps = (phone, body = { peerHeadsOnly: true }) => phone.ws.send('42' + JSON.stringify(['clientCaps', body]));
const pose = (room, phone, x) => phone.ws.send('42' + JSON.stringify(['poseUpdate', {
  frameId: room.pkg.frameId, position: [x, 1.6, 0], trackingState: 'tracking', timestampMs: room.now,
}]));

// send one pose from `sender`, wait until every watcher has the peerHeads that carries it, return what each got
async function round(room, sender, watchers, x) {
  const marks = watchers.map((p) => p.events.length);
  room.now += 100;
  pose(room, sender, x);
  const got = await Promise.all(watchers.map((watcher, i) => watcher.wait('peerHeads', () => {
    const fresh = watcher.events.slice(marks[i]).filter((e) => POSE_EVENTS.includes(e.event));
    const carried = fresh.some((e) => e.event === 'peerHeads' && e.body.serverTimeMs === room.now);
    return carried && fresh;
  })));
  return got.map((events) => Object.fromEntries(events.filter((e) => e.body.serverTimeMs === room.now).map((e) => [e.event, e.body])));
}
const ids = (list) => list.map((item) => item.playerId).sort();

test('minotaur: opt-in is per socket, the other phone is untouched, rejoin says it again', async (t) => {
  const room = await openRoom(t, 'minotaur');
  const old = await room.join('Old');
  let lean = await room.join('Lean');
  caps(lean, { peerHeadsOnly: true, extra: 1 }); // strict: ignored
  await round(room, lean, [old, lean], 1);
  let [a, b] = await round(room, old, [old, lean], 2);
  assert.ok(b.partyPoses, 'a malformed caps frame changes nothing');

  caps(lean);
  await round(room, lean, [old, lean], 3);
  [a, b] = await round(room, old, [old, lean], 4);
  assert.deepEqual(ids(a.partyPoses.poses), [old.id, lean.id].sort());
  assert.deepEqual(ids(a.peerHeads.heads), [old.id, lean.id].sort());
  assert.equal(b.partyPoses, undefined);
  assert.deepEqual(ids(b.peerHeads.heads), [old.id]);
  assert.deepEqual(b.peerHeads.heads[0].position, [4, 1.6, 0]);

  await lean.disconnect();
  lean = await room.join('Lean', { previous: lean });
  [, b] = await round(room, old, [old, lean], 5);
  assert.ok(b.partyPoses, 'the new socket has not opted in yet');
  caps(lean);
  await round(room, lean, [old, lean], 6);
  [a, b] = await round(room, old, [old, lean], 7);
  assert.ok(a.partyPoses);
  assert.equal(b.partyPoses, undefined);
  assert.deepEqual(ids(b.peerHeads.heads), [old.id]);
});

test('wave 13: an opted-out phone gets no partyPoses and no head ever carries a position', async (t) => {
  const room = await openRoom(t, 'guardian');
  const old = await room.join('Old');
  const lean = await room.join('Lean');
  caps(lean);
  await round(room, lean, [old, lean], 1);
  const [a, b] = await round(room, old, [old, lean], 2);
  assert.deepEqual(ids(a.partyPoses.poses), [old.id]);
  assert.equal(b.partyPoses, undefined);
  assert.deepEqual(ids(b.peerHeads.heads), [old.id]);
  for (const head of [...a.peerHeads.heads, ...b.peerHeads.heads]) {
    for (const key of ['position', 'rotation', 'trackingState', 'timestampMs']) assert.ok(!(key in head), key);
  }
});
