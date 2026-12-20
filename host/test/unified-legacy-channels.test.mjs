import assert from 'node:assert/strict';
import { test } from 'node:test';
import campaign from '../../gameplay-dev/minotaur-scene/sandbox/content/campaign-lifecycle.cjs';
import { openRoom } from './support/wave13-room.mjs';

const actions = [
  ['dracula', 'placeGarlic', 'finishGarlic', 'tribute-door', { wardNodeId: 'tribute-door', itemId: 'garlic-1' },
    (h) => h.wards.placedNodes.includes('tribute-door')],
  ['dracula', 'beginCrucifixHold', 'finishCrucifixHold', 'spine', { itemId: 'crucifix' }, (h) => h.mirror.crucifixConfirmed],
  ['queen', 'beginSeal', 'finishSeal', 'mouth', { anchorNodeId: 'mouth', itemId: 'holy-water' }, (h) => h.seals.vent.sealed],
  ['talos', 'beginDefuse', 'finishDefuse', 'spine', { itemId: 'defuse-kit' }, (h) => h.boss.outcome === 'TALOS_DEFUSED'],
  ['drowned', 'beginSalt', 'finishSalt', 'tribute-door', { itemId: 'sea-salt' }, (h) => h.flood.salted],
  ['drowned', 'beginPour', 'finishPour', 'mouth', { itemId: 'blessing-flask' }, (h) => h.flood.poured],
  ['drowned', 'beginPlace', 'finishPlace', 'corner-b', { itemId: 'drowned-relic' }, (h) => h.flood.placed],
  ['clown', 'beginClownStrike', 'finishClownStrike', 'mouth', {}, (h) => h.clown.hitsLanded === 1],
  ['werewolf', 'beginRestraint', 'finishRestraint', 'mouth', {}, (h) => h.werewolf.outcome === 'WEREWOLF_RESTRAINED'],
  ['golem', 'beginWipe', 'finishWipe', 'mouth', { itemId: 'iron-chisel' }, (h) => h.golem.outcome === 'GOLEM_WIPED'],
];

// Start real phone sessions, seed only the round prerequisites, then use the wire exclusively.
async function atObjective(t, type, begin, node, itemId) {
  const room = await openRoom(t, type);
  const actor = await room.join('Warden');
  const mate = await room.join('Scout');
  const down = type === 'queen' ? await room.join('Healer') : null;
  await actor.phase('begin', 'PREP');
  const cp = room.engine.checkpoint();
  const round = begin === 'placeGarlic' ? 'R1' : 'R3';
  while (cp.camp.phase !== round) {
    const reporter = campaign.createPhaseReporter(cp.camp.definitionId, cp.camp.phase, () => true);
    cp.camp = campaign.reportPhaseOutcome(cp.camp, reporter, {}, room.now);
    if (cp.camp.phase.startsWith('BREATHER')) {
      cp.camp = campaign.advanceBreather(cp.camp, { actorId: actor.id, now: room.now });
    }
  }

  cp.brain.nodeId = 'corner-a';
  cp.brain.nextStepAt = cp.vt + 60000;
  for (const key of ['nextQueenWebAt', 'nextGhostSurgeAt', 'nextTalosShockAt', 'nextThrowAt',
    'nextWerewolfLungeAt', 'nextGolemChargeAt']) {
    if (key in cp) cp[key] = cp.vt + 60000;
  }
  for (const p of cp.players) {
    p.nodeId = node;
    if (p.id === down?.id) Object.assign(p, { hp: 0, downed: true });
  }
  if (itemId) Object.assign(cp.items.find((it) => it.id === itemId), { state: 'CARRIED', carriedBy: actor.id, nodeId: null });
  if (['talos', 'clown', 'golem'].includes(type)) cp.boss.suppressedUntil = cp.vt + 10000;
  if (type === 'werewolf') Object.assign(cp.boss, { silverStunUntil: cp.vt + 12000, calmUntil: cp.vt + 12000 });
  if (begin === 'beginPour') Object.assign(cp.flood, { salted: true, saltedBy: mate.id });
  if (begin === 'beginPlace') Object.assign(cp.flood, { salted: true, saltedBy: actor.id, poured: true, pouredBy: mate.id });
  room.engine.restore(cp);
  return { room, actor, mate, down };
}

// A legacy error need not include an automatic snapshot. Match only the sender's command ID.
async function rejected(phone, type, fields, code) {
  const mark = phone.frames.length;
  const commandId = phone.send(type, fields);
  const reply = await phone.wait(type + ' error', () =>
    phone.frames.slice(mark).find((f) => f.commandId === commandId));
  assert.equal(reply.type, 'error');
  assert.equal(reply.code, code, type + ' ' + JSON.stringify(fields));
}

async function rejectBadIds(phone, type, hold, at, wrongId = 'hold-999') {
  await rejected(phone, type, {}, 'STALE_CHANNEL');
  await rejected(phone, type, { channelId: wrongId }, 'STALE_CHANNEL');
  const fresh = await phone.command('trackingState', { state: 'tracking' }, (s) => s.at === at);
  assert.equal(fresh.you.hold?.id, hold.id);
  assert.equal(fresh.you.hold.completeAt, hold.completeAt);
  assert.equal(fresh.you.hold.leaseExpiresAt, hold.leaseExpiresAt);
}

async function renew(phone, hold, at, gaze = false) {
  const type = gaze ? 'reportMotion' : 'holdAck';
  const fields = gaze ? mouthGaze : { channelId: hold.id };
  const frame = await phone.command(type, fields, (s) => s.at === at && s.you.hold?.leaseExpiresAt > hold.leaseExpiresAt);
  assert.equal(frame.you.hold.id, hold.id);
  assert.equal(frame.you.hold.completeAt, hold.completeAt);
  return frame.you.hold;
}

for (const [type, begin, finish, node, fields, completed] of actions) {
  test(type + ' LAN / ' + finish + ' requires a live matching phone channel', async (t) => {
    const { room, actor, mate, down } = await atObjective(t, type, begin, node, fields.itemId);
    if (down) {
      await actor.command('revive', { targetId: down.id }, (s) => s.haunt.revives.some((r) => r.reviverId === actor.id));
      await rejected(actor, begin, fields, 'CHANNEL_BUSY');
      await actor.command('cancelRevive', {}, (s) => s.haunt.revives.length === 0);
    }
    let hold = (await actor.command(begin, fields, (s) => s.you.hold?.id)).you.hold;
    let partner;
    if (type === 'werewolf') {
      partner = (await mate.command(begin, fields, (s) => s.you.hold?.id)).you.hold;
      assert.notEqual(partner.id, hold.id);
    }
    if (down) {
      await rejected(actor, 'revive', { targetId: down.id }, 'ALREADY_CHANNELLING');
      await mate.command('revive', { targetId: down.id }, (s) =>
        s.haunt.revives.some((r) => r.reviverId === mate.id) && s.haunt.holds.some((h) => h.id === hold.id));
    }

    const duration = hold.completeAt - hold.startedAt;
    const start = room.now;
    for (let elapsed = 400; elapsed < duration; elapsed += 400) {
      room.now = start + elapsed;
      const at = hold.startedAt + elapsed;
      if (elapsed === 400) await rejectBadIds(actor, 'holdAck', hold, at, partner?.id);
      hold = await renew(actor, hold, at);
      if (partner) partner = await renew(mate, partner, at);
    }
    room.now = start + duration;
    await rejectBadIds(actor, finish, hold, hold.completeAt, partner?.id);
    const end = await actor.command(finish, { channelId: hold.id }, (s) => !s.you.hold && completed(s.haunt));
    assert.equal(end.haunt.holds.length, 0);
    if (down) assert.equal(end.players.find((p) => p.id === down.id).downed, false);
  });
}

// MinotaurClient.ReportMotion sends raw gaze telemetry. The host owns its conversion to wipe intent.
const mouthGaze = {
  speedMps: 0.01, lateralImpulse: 0, verticalDipM: 0, isStill: true, steadyMs: 900,
  gazeNodeId: 'mouth', gazeLocked: true, gazeDwellMs: 750,
};

test('golem LAN / gaze release, replacement and mixed phone heartbeats complete a hands-free wipe', async (t) => {
  const { room, actor } = await atObjective(t, 'golem', 'beginWipe', 'mouth', 'iron-chisel');
  const first = (await actor.command('reportMotion', mouthGaze, (s) => s.you.hold?.id)).you.hold;
  room.now += 400;
  await actor.command('reportMotion', { ...mouthGaze, gazeLocked: false, gazeDwellMs: 0 }, (s) => !s.you.hold);
  let hold = (await actor.command('reportMotion', mouthGaze, (s) => s.you.hold?.id)).you.hold;
  assert.notEqual(hold.id, first.id);
  assert.equal(hold.completeAt, hold.startedAt + 3000);
  await rejected(actor, 'holdAck', { channelId: first.id }, 'STALE_CHANNEL');
  for (let elapsed = 400; elapsed < 3000; elapsed += 400) {
    room.now += 400;
    hold = await renew(actor, hold, hold.startedAt + elapsed, elapsed % 800 === 0);
  }
  room.now += 200;
  const done = await actor.command('reportMotion', mouthGaze, (s) => s.haunt.golem.outcome === 'GOLEM_WIPED');
  assert.equal(done.at, hold.completeAt);
  assert.equal(done.haunt.phase, 'COMPLETE');
  assert.equal(done.you.hold, null);
});
