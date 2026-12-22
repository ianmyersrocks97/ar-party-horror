// Wave 15 (H0-04 Scarecrow). Phones steer the watch with real `poseUpdate` frames only: every decision is read from
// frames a seat itself received and the clock only moves by `room.now`.
import assert from 'node:assert/strict';
import { attempt, walk } from './wave14-room.mjs';
import { hold, tick } from './wave15-room.mjs';

export const SCARECROW_SCENARIO_ID = 'H0-04.dont-look-away';
export const AWAY = Math.PI;

export const straw = (phone) => phone.last.haunt.scarecrow;

// A sample 0.5 m beside the seat's own node, turned `off` radians from the scarecrow (identity looks along -Z).
export function sampleFor(room, phone, off = 0, y = 1.4) {
  const at = (id) => room.pkg.nodeBindings.find((b) => b.nodeId === id).position;
  const own = at(phone.last.you.nodeId);
  const position = [own[0] + 0.4, y, own[2] + 0.3];
  const target = at(straw(phone).nodeId);
  const yaw = Math.atan2(-(target[0] - position[0]), -(target[2] - position[2])) + off;
  return { position, rotation: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)] };
}

// Send one pose and wait for this seat's own receipt.
export async function send(room, phone, sample, trackingState = 'tracking') {
  const mark = phone.events.length;
  phone.ws.send('42' + JSON.stringify(['poseUpdate',
    { frameId: room.pkg.frameId, ...sample, trackingState, timestampMs: room.now }]));
  const ack = await phone.wait('pose receipt', () =>
    phone.events.slice(mark).find((e) => e.event === 'partyPoses' || e.event === 'poseError'));
  assert.equal(ack.event, 'partyPoses', ack.body?.message);
}

export const aim = (room, phone, off = 0, y) => send(room, phone, sampleFor(room, phone, off, y));

// An honest party: a spent or blinded phone really turns away, every other free phone stays on the scarecrow.
const honest = (phone) => (phone.last.you.lookAway || phone.last.you.blinded || phone.last.you.hold ? AWAY : 0);

// One 500 ms step: poses, leases, clock (with sidesteps), then crows in reach are struck.
export async function step(room, phones, offOf = honest) {
  for (const phone of phones) await aim(room, phone, offOf(phone));
  await tick(room, phones);
  for (const phone of phones) {
    const lease = phone.last.at + 1_500;
    if (phone.last.you.hold && phone.last.you.hold.leaseExpiresAt !== lease) {
      await attempt(phone, 'holdAck', { channelId: phone.last.you.hold.id }, (f) => f.you.hold?.leaseExpiresAt === lease);
    }
    const { you, haunt } = phone.last;
    const [targetId] = haunt.strikeTargets;
    if (targetId && !you.hold && !you.downed && ['R1', 'R2', 'R3'].includes(haunt.phase)) {
      await attempt(phone, 'strike', { targetId }, (f) => !f.haunt.enemies.some((e) => e.id === targetId));
    }
  }
}

export async function until(room, phones, ready, label, offOf, limit = 240) {
  for (let i = 0; !ready(); i += 1) {
    assert.ok(i < limit && !['COMPLETE', 'FAILED'].includes(phones[0].last.haunt.phase), `never ${label}`);
    await step(room, phones, offOf);
  }
}

// begin, one pose each (gaze-ready), start.
export async function startRun(room, phones) {
  const [host] = phones;
  await host.phase('begin', 'PREP');
  for (const phone of phones) await aim(room, phone, AWAY);
  await host.phase('start', 'R1');
  await tick(room, phones);
}

export async function toR2(room, phones) {
  const [host] = phones;
  await startRun(room, phones);
  for (const phone of phones) await walk(phone, 'mouth');
  await until(room, phones, () => host.last.haunt.phase === 'BREATHER_1', 'R1 cleared', () => AWAY);
  await host.phase('skipBreather', 'R2');
  await tick(room, phones);
}

// One cut or pull for a party of two or more: a phone with eyes to spare watches while another does the work.
export async function objective(room, phones, verb) {
  const [host] = phones;
  for (const phone of phones) await walk(phone, straw(host).nodeId);
  let watcher;
  await until(room, phones, () => {
    watcher = phones.find((p) => p.last.you.watching && straw(p).eyeLeftMs >= 6_000);
    return watcher && straw(host).knotLockMs === 0 && phones.every((p) => p.last.you.holdReadyInMs === 0);
  }, `ready to ${verb}`);
  const worker = phones.find((p) => p !== watcher);
  await walk(worker, straw(host).nodeId);
  const { attemptId } = straw(worker);
  const held = await hold(worker, `begin${verb}`, { attemptId });
  await until(room, phones, () => {
    assert.ok(worker.last.you.hold, `${verb} was broken off`);
    return worker.last.you.hold.remainingMs === 0;
  }, `${verb} credited`);
  await worker.command(`finish${verb}`, { attemptId, channelId: held.channelId }, (f) => f.you.hold === null);
}

export async function toR3(room, phones) {
  const [host] = phones;
  await toR2(room, phones);
  await objective(room, phones, 'Cut');
  await until(room, phones, () => host.last.haunt.phase === 'BREATHER_2', 'R2 cleared');
  await host.phase('skipBreather', 'R3');
  await tick(room, phones);
}
