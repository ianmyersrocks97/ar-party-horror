// Wave 15 (H2-01 Deep One, H10-02 Android mimic, H1-03 Spitter). Same rules as the other bots: every decision is read
// from frames a seat itself received, every action is a public phone command, the clock only moves by `room.now`.
import assert from 'node:assert/strict';
import { attempt, walk } from './wave14-room.mjs';
import { hold, keep, tick } from './wave15-room.mjs';

export const DEEP_ONE_SCENARIO_ID = 'H2-01.deep-one-name';
export const MIMIC_SCENARIO_ID = 'H10-02.third-call';
export const SPITTER_SCENARIO_ID = 'H1-03.own-mess';

export async function until(room, phones, ready, label, limitMs = 90_000) {
  for (let waited = 0; !ready(); waited += 500) {
    assert.ok(waited < limitMs && !['COMPLETE', 'FAILED'].includes(phones[0].last.haunt.phase), `never ${label}`);
    await tick(room, phones);
  }
}

// The lease may already be gone with the round, so a refusal is fine here.
const letGo = (phone, channelId) => attempt(phone, 'cancel', { channelId }, (f) => f.you.hold === null);

// Any standing seat picks a downed one back up.
async function patchUp(room, phones) {
  const down = phones.find((p) => p.last.you.downed);
  const helper = phones.find((p) => !p.last.you.downed);
  if (!down || !helper) return;
  await walk(helper, down.last.you.nodeId);
  await attempt(helper, 'revive', { targetId: down.id }, (f) => f.haunt.revives.length > 0);
  for (let i = 0; i < 8; i += 1) await tick(room, phones);
}

// Put down every husk, spark or zombie; only the Deep One view lists strike targets, so just try.
export async function clear(room, phones) {
  for (let turn = 0; phones[0].last.haunt.enemies.length > 0; turn += 1) {
    assert.ok(turn < 80, 'the adds did not fall');
    await patchUp(room, phones);
    const free = phones.filter((p) => !p.last.you.downed && !p.last.you.hold);
    const phone = free[turn % free.length];
    const [enemy] = phones[0].last.haunt.enemies;
    await walk(phone, enemy.nodeId);
    await tick(room, phones, undefined, 1_000);
    if (!phone.last.haunt.enemies.some((e) => e.id === enemy.id && e.nodeId === enemy.nodeId)) continue;
    await attempt(phone, 'strike', { targetId: enemy.id }, (f) => !f.haunt.enemies.some((e) => e.id === enemy.id));
  }
}

async function begin(room, phones) {
  const [host] = phones;
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  await tick(room, phones);
}

async function breather(room, phones, from, to) {
  await phones[0].snapshot((f) => f.haunt.phase === from, `${from} reached`);
  await phones[0].phase('skipBreather', to);
  await tick(room, phones);
}

// ---- Deep One ----------------------------------------------------------------------------------------------------
// No warning open means the next flood is at least 6 s away, so one 5 s hold fits.
const dry = (p) => p.last.haunt.tide.floodedNodeId === null && p.last.haunt.tide.warningNodeId === null;

// Seat 0 holds the circle, seat 1 reads by light (and so becomes the Reader).
export async function reading(room, phones) {
  const [circle, reader] = phones;
  await until(room, phones, () => circle.last.haunt.ritual.surfaced && dry(circle), 'surfaced');
  await clear(room, phones);
  await until(room, phones, () => dry(circle), 'dry');
  const { ritual } = circle.last.haunt;
  await walk(circle, ritual.circle.nodeId);
  await walk(reader, ritual.poolNodeId);
  const ring = await hold(circle, 'beginCircle');
  const light = await hold(reader, 'beginLight', { attemptId: ritual.attemptId });
  await keep(room, phones, 5_500, [ring, light]);
  await letGo(circle, ring.channelId); // credit is banked; the finish may end the round
  await reader.command('finishLight', { attemptId: ritual.attemptId, channelId: light.channelId }, (f) => f.you.hold === null);
}

export async function toDeepFinale(room, phones) {
  await begin(room, phones);
  await clear(room, phones);
  await breather(room, phones, 'BREATHER_1', 'R2');
  await clear(room, phones);
  await reading(room, phones);
  await breather(room, phones, 'BREATHER_2', 'R3');
  for (let i = 0; i < 3; i += 1) await reading(room, phones);
  await until(room, phones, () => {
    const { ritual } = phones[0].last.haunt;
    return ritual.surfaced && ritual.namingOpen && dry(phones[0]);
  }, 'naming', 60_000);
  await clear(room, phones);
  await until(room, phones, () => dry(phones[0]), 'dry');
}

// The card whose glyphs match what the Reader's own screen shows.
export function trueCard(reader) {
  const glyphs = reader.last.you.glyphs.join();
  return reader.last.haunt.ritual.cards.find((c) => c.glyphs.join() === glyphs).id;
}

// ---- Android mimic -----------------------------------------------------------------------------------------------
function path(phone, from, to) {
  const graph = new Map(phone.last.nodes.filter((n) => !n.forbidden).map((n) => [n.id, [...n.connections].sort()]));
  const paths = new Map([[from, [from]]]);
  for (const [node, way] of paths) {
    for (const next of graph.get(node)) if (graph.has(next) && !paths.has(next)) paths.set(next, [...way, next]);
  }
  return paths.get(to);
}

export async function call(room, phones, caller, nodeId) {
  await clear(room, phones);
  await walk(caller, nodeId);
  const { attemptId } = caller.last.haunt.calls;
  const ring = await hold(caller, 'beginCall', { attemptId });
  await keep(room, phones, 2_000, [ring]);
  await caller.command('finishCall', { attemptId, channelId: ring.channelId }, (f) => f.you.hold === null);
}

const idle = (phones) => phones[0].last.haunt.android.state === 'IDLE';

export async function toMimicR3(room, phones) {
  await begin(room, phones);
  await clear(room, phones);
  await breather(room, phones, 'BREATHER_1', 'R2');
  await call(room, phones, phones[0], 'hall');
  await clear(room, phones);
  await breather(room, phones, 'BREATHER_2', 'R3');
}

// Two pulls, a third call across the vent by seat 0, and seat 1 drops it at the breaker.
export async function dropAndroid(room, phones) {
  const [caller, cutter] = phones;
  await toMimicR3(room, phones);
  const vent = caller.last.haunt.calls.ventNodeId;
  await until(room, phones, () => idle(phones), 'idle');
  await call(room, phones, caller, 'hall');
  await until(room, phones, () => idle(phones), 'heard the first call');
  await call(room, phones, caller, 'corner-b');
  await until(room, phones, () => idle(phones), 'heard the second call');
  const { callRooms, usedRooms } = caller.last.haunt.calls;
  const from = caller.last.haunt.android.nodeId;
  const third = callRooms.find((r) => !usedRooms.includes(r) && r !== from && path(caller, from, r).includes(vent));
  assert.ok(third, 'a third room across the vent');
  await call(room, phones, caller, third);
  await until(room, phones, () => caller.last.haunt.android.nodeId === vent, 'at the vent');
  await clear(room, phones);
  await walk(cutter, vent);
  const cut = await hold(cutter, 'beginCut');
  await keep(room, phones, 3_000, [cut]);
  await cutter.command('finishCut', { channelId: cut.channelId }, (f) => f.haunt.down !== null);
  await walk(caller, vent);
}

// ---- Spitter ------------------------------------------------------------------------------------------------------
const links = (phone, id) => phone.last.nodes.find((n) => n.id === id).connections
  .filter((c) => phone.last.nodes.some((n) => n.id === c && !n.forbidden));
const fouled = (phone) => new Set(phone.last.haunt.puddles.map((p) => p.nodeId));
// A dry neighbour if there is one, else any neighbour (a little acid beats the spit).
const away = (phone, from) => links(phone, from).find((n) => !fouled(phone).has(n)) ?? links(phone, from)[0];

// Playable rooms without a puddle, nearest first.
const dryRooms = (phone, from) => phone.last.nodes.filter((n) => !n.forbidden && !fouled(phone).has(n.id))
  .map((n) => n.id).sort((a, b) => path(phone, from, a).length - path(phone, from, b).length);

// Nobody stands in acid between jobs.
async function dryOut(phones) {
  for (const p of phones) {
    if (!p.last.you.downed && fouled(p).has(p.last.you.nodeId)) await walk(p, dryRooms(p, p.last.you.nodeId)[0]);
  }
}

// A marked hero waits where it is (stepping somewhere safe if the room would cut), then leaves during the spit tell.
export async function dodgeMark(room, phones) {
  const [host] = phones;
  if (!host.last.haunt.mark && !host.last.haunt.spit?.sour) return false;
  const marked = phones.find((p) => p.id === host.last.haunt.mark?.playerId);
  if (marked) {
    if (marked.last.you.wouldCut) await walk(marked, away(marked, marked.last.you.nodeId));
    await until(room, phones, () => host.last.haunt.spit?.roomId || host.last.haunt.phase === 'COMPLETE', 'spat at the mark');
    if (host.last.haunt.spit) await walk(marked, away(marked, host.last.haunt.spit.roomId));
  }
  await until(room, phones, () => !host.last.haunt.spit || host.last.haunt.phase === 'COMPLETE', 'the sour spit landed');
  return true;
}

// One step: seat 0 baits a room beside the Spitter, seat 1 rings it in from beside that room.
export async function step(room, phones, done) {
  const [baiter, ringer] = phones;
  for (let guard = 0; !done(); guard += 1) {
    assert.ok(guard < 600 && baiter.last.haunt.phase !== 'FAILED', `no step landed (${baiter.last.haunt.outcome})`);
    await patchUp(room, phones);
    await dryOut(phones);
    // Once its hide is soft, a bait replaces the mark: at two steps the marks outpace the spit cooldown.
    const soft = baiter.last.haunt.spitter.hardenedInMs <= 3_000;
    if ((!soft || baiter.last.haunt.spit) && await dodgeMark(room, phones)) continue;
    await clear(room, phones);
    const s = baiter.last.haunt;
    if (s.spit || !soft || (!s.mark && s.spitReadyInMs > 0)) { await tick(room, phones); continue; }
    const bait = dryRooms(baiter, s.spitter.nodeId).find((n) => n !== s.spitter.nodeId);
    if (!bait) { await tick(room, phones); continue; }
    await walk(baiter, bait);
    if (baiter.last.you.wouldCut || baiter.last.haunt.spit) { await tick(room, phones); continue; }
    await baiter.command('takeBait', {}, (f) => f.haunt.spit !== null);
    await until(room, phones, () => baiter.last.haunt.spit?.roomId, 'the spit tell');
    await walk(baiter, away(baiter, bait));
    await until(room, phones, () => fouled(baiter).has(bait), 'the puddle');
    await clear(room, phones);
    await walk(ringer, away(ringer, bait));
    await dryOut([baiter]);
    await until(room, phones, () => ringer.last.you.bellReadyInMs === 0, 'a quiet bell');
    if (ringer.last.haunt.enemies.some((e) => e.nodeId === ringer.last.you.nodeId)) continue;
    await ringer.command('ringBell', { nodeId: bait }, (f) => f.haunt.noise?.nodeId === bait);
    await until(room, phones, () => done() || baiter.last.haunt.spitter.nodeId === bait, 'the Spitter walked in');
  }
}

export async function toSpitterR3(room, phones) {
  await begin(room, phones);
  await clear(room, phones);
  await breather(room, phones, 'BREATHER_1', 'R2');
  await step(room, phones, () => phones[0].last.haunt.practiced === true || phones[0].last.haunt.phase !== 'R2');
  await clear(room, phones);
  await breather(room, phones, 'BREATHER_2', 'R3');
}

// R2 as far as a seat ringing in its own puddle: the Spitter walks in and nothing counts.
export async function selfRing(room, phones) {
  const [baiter] = phones;
  await begin(room, phones);
  await clear(room, phones);
  await breather(room, phones, 'BREATHER_1', 'R2');
  await clear(room, phones);
  const bait = links(baiter, baiter.last.haunt.spitter.nodeId)[0];
  await walk(baiter, bait);
  await baiter.command('takeBait', {}, (f) => f.haunt.spit !== null);
  await until(room, phones, () => baiter.last.haunt.spit?.roomId, 'the spit tell');
  await walk(baiter, away(baiter, bait));
  await until(room, phones, () => fouled(baiter).has(bait), 'the puddle');
  await clear(room, phones);
  await dryOut(phones);
  await baiter.command('ringBell', { nodeId: bait }, (f) => f.haunt.noise?.nodeId === bait);
  await until(room, phones, () => baiter.last.haunt.spitter.nodeId === bait, 'the Spitter walked in');
}
