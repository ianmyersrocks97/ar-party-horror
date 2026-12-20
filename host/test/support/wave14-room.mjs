// Wave 14 (La Llorona) reuses the Wave 13 loopback phone fixture: a real WebSocket per seat, an injected clock
// and the real createUnifiedLanServer. These helpers only drive PUBLIC phone commands. They read the map and
// enemy list from the frames the seat itself received, never from the engine.
import assert from 'node:assert/strict';

export { openRoom, start } from './wave13-room.mjs';

export const SCENARIO_ID = 'H4-01.seance-banish';

// Traverse only edges this phone actually sees.
export async function walk(phone, destination) {
  const { nodes, you } = phone.last;
  const graph = new Map(nodes.filter((n) => !n.forbidden).map((n) => [n.id, n.connections]));
  const paths = new Map([[you.nodeId, []]]);
  for (const [node, path] of paths) {
    if (node === destination) {
      for (const step of path) await phone.move(step);
      return;
    }
    for (const next of graph.get(node)) {
      if (graph.has(next) && !paths.has(next)) paths.set(next, [...path, next]);
    }
  }
  assert.fail(`No playable path from ${you.nodeId} to ${destination}`);
}

// Advance the injected clock and wait for the host tick that publishes it.
export function advance(room, phone, ms) {
  const at = phone.last.at + ms;
  room.now += ms;
  return phone.snapshot((f) => f.at === at, `tick ${at}`);
}

// One shadow down. The 1000 ms strike cooldown is respected by moving the clock first.
export async function slay(room, phone) {
  const { id: targetId, nodeId } = phone.last.haunt.enemies[0];
  await walk(phone, nodeId);
  assert.ok(phone.last.haunt.strikeTargets.includes(targetId));
  await advance(room, phone, 1_000);
  return phone.command('strike', { targetId }, (f) => !f.haunt.enemies.some((e) => e.id === targetId));
}

export async function slayAll(room, phone) {
  let frame = phone.last;
  while (frame.haunt.enemies.length > 0) frame = await slay(room, phone);
  return frame;
}

export function roles(frame, phone) {
  return frame.players.find((p) => p.id === phone.id).roles;
}

export async function beginHold(phone, action, kind, role, fields = {}) {
  const frame = await phone.command(action, fields, (f) => f.you.hold?.kind === kind);
  const { id, nodeId } = frame.you.hold;
  assert.ok(id);
  assert.equal(nodeId, frame.you.nodeId);
  assert.ok(roles(frame, phone).includes(role), `${phone.name} should hold role ${role}`);
  return { phone, channelId: id };
}

// Renew every lease every 500 ms for `ms`. A hold lapses after 1500 ms without a renewal.
export async function sustain(room, ms, ...holds) {
  for (let elapsed = 0; elapsed < ms; elapsed += 500) {
    room.now += 500;
    await Promise.all(holds.map(({ phone, channelId }) => {
      const expected = phone.last.you.hold.leaseExpiresAt + 500;
      return phone.command('holdAck', { channelId }, (f) =>
        f.you.hold?.id === channelId && f.you.hold.leaseExpiresAt === expected);
    }));
  }
}

// begin -> start, clear R1 and R2 with ordinary strikes, and arrive in R3. Returns the first R3 frame.
export async function toFinale(room, striker) {
  await striker.phase('begin', 'PREP');
  await striker.phase('start', 'R1');
  assert.equal((await slayAll(room, striker)).haunt.phase, 'BREATHER_1');
  await striker.phase('skipBreather', 'R2');
  assert.equal((await slayAll(room, striker)).haunt.phase, 'BREATHER_2');
  return striker.phase('skipBreather', 'R3');
}

// Carry the keepsake from corner-a to the mirror, present it and tap "I said her name".
export async function carryAndName(caller) {
  const { ritual } = caller.last.haunt;
  await walk(caller, ritual.keepsake.nodeId);
  const picked = await caller.command('pickupItem', { itemId: ritual.keepsake.itemId },
    (f) => f.you.inventory.includes(ritual.keepsake.itemId));
  assert.deepEqual(picked.you.inventory, [ritual.keepsake.itemId]);
  await walk(caller, ritual.mirrorNodeId);
  const { attemptId } = ritual;
  const present = await caller.command('presentKeepsake', { attemptId }, (f) => f.haunt.ritual.step === 'present');
  assert.equal(present.haunt.ritual.callerId, caller.id);
  const named = await caller.command('speakTrueName', { attemptId }, (f) => f.haunt.ritual.step === 'named');
  return { attemptId, frame: named };
}
