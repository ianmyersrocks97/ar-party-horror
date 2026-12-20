// Every match reaches R2 using only phone commands. Boss HP is gated until R3
// in several scenarios, so compare the applied hit amounts in the host's event
// summaries. unified-lan-server.test.mjs also exercises the resulting R3 stuns.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom } from './support/wave13-room.mjs';

// Haunt, server damage, and two PREP pickups (node, item). Minotaur uses offerings.
const matches = [
  ['minotaur', 20],
  ['dracula', 20, ['hall', 'garlic-1'], ['corner-a', 'garlic-2']],
  ['queen', 20, ['hall', 'web-cutter'], ['corner-a', 'holy-water']],
  ['talos', 20, ['hall', 'defuse-kit'], ['corner-a', 'emp-disruptor']],
  ['golem', 20, ['hall', 'iron-chisel'], ['corner-a', 'mezuzah-ward']],
  ['drowned', 20, ['corner-a', 'sea-salt'], ['corner-b', 'blessing-flask']],
  ['drowned', 50, ['mouth', 'silver-bell'], ['corner-b', 'blessing-flask']],
  ['clown', 20, ['hall-fork', 'sledge-prop'], ['corner-a', 'flash-bulb']],
  ['werewolf', 20, ['corner-a', 'silver-blade'], ['corner-b', 'singing-bowl']],
  ['cerberus', 20, ['corner-a', 'obol-01'], ['corner-b', 'obol-02']],
  ['fairy', 40, ['corner-a', 'cold-iron-nail'], ['corner-b', 'rowan-charm']],
  ['demon', 20, ['hall-fork', 'bagua-mirror'], ['corner-a', 'banish-sigil']],
  ['troll', 12, ['corner-b', 'bless-stone-01'], ['mouth', 'bless-stone-02']],
];

const fromHall = {
  hall: [],
  'hall-fork': ['hall-fork'],
  'corner-a': ['corner-a'],
  'corner-b': ['corner-a', 'corner-b'],
  mouth: ['hall-fork', 'spine', 'mouth'],
};

// Minotaur's original snapshot omits stopGeneration. No match here has stopped.
function command(phone, type, fields, accepted) {
  return phone.command(type, { stopGeneration: 0, ...fields }, accepted);
}

function move(phone, toNodeId) {
  return command(phone, 'move', { toNodeId }, (f) => f.you.nodeId === toNodeId);
}

async function pickUp(phone, [node, itemId]) {
  for (const step of fromHall[node]) await move(phone, step);
  await command(phone, 'pickupItem', { itemId }, (f) => f.you.inventory.includes(itemId));
}

async function collectOfferings(phones) {
  await move(phones[2], 'hall-fork');
  for (const [i, phone] of phones.entries()) {
    const offeringId = `off-0${i + 1}`;
    await command(phone, 'pickup', { offeringId }, (f) => f.you.carryingOfferingId === offeringId);
  }
}

// Both starting-hall offerings are genuine. The carriers witness one another
// at the door. In Dracula, the two players instead ward adjacent nodes.
async function completeHolds(room, host, guest, deliveries) {
  if (!deliveries) await move(guest, 'hall');
  await move(host, 'hall-fork');
  await move(guest, 'hall-fork');
  if (deliveries) await move(host, 'tribute-door');
  await move(guest, 'tribute-door');

  const hold = (f) => deliveries ? f.you.channel : f.you.hold;
  const active = [];
  for (const [i, phone] of [host, guest].entries()) {
    const snap = deliveries
      ? await command(phone, 'deliver', { offeringId: phone.last.you.carryingOfferingId }, hold)
      : await command(phone, 'placeGarlic', { wardNodeId: phone.last.you.nodeId, itemId: `garlic-${i + 1}` }, hold);
    active.push([phone, hold(snap)]);
  }
  const duration = deliveries ? 3_000 : 2_000;
  for (let elapsed = 500; elapsed <= duration; elapsed += 500) {
    room.now += 500;
    for (const [phone, initial] of active) {
      await command(phone, 'holdAck', { channelId: initial.id }, (f) =>
        hold(f)?.leaseExpiresAt === initial.leaseExpiresAt + elapsed);
    }
  }
  for (const [phone, initial] of active) {
    await command(phone, deliveries ? 'finishDelivery' : 'finishGarlic', { channelId: initial.id }, (f) => !hold(f));
  }
  assert.equal(guest.last.haunt.phase, 'BREATHER_1');
}

async function clearEnemies(room, fighter, haunt) {
  // Keep the item carriers in place. The third phone can cover all spawns
  // from the hall and its fork (corner-a for the Troll's gnomes).
  let snap = await fighter.snapshot((f) => f.haunt.phase === 'R1', 'round one');
  for (let step = 0; step < 12 && snap.haunt.phase === 'R1'; step++) {
    const enemy = snap.haunt.enemies.find((e) => snap.haunt.strikeTargets.includes(e.id));
    if (!enemy) {
      snap = await move(fighter, haunt === 'troll' ? 'corner-a' : 'hall-fork');
      continue;
    }
    snap = await command(fighter, 'strike', { targetId: enemy.id }, (f) =>
      f.haunt.phase === 'BREATHER_1' || !f.haunt.enemies.some((e) => e.id === enemy.id && e.health >= enemy.health));
    room.now += 1_000;
  }
  assert.equal(snap.haunt.phase, 'BREATHER_1');
}

async function expectBadCommand(phone, verb, fields) {
  // Malformed legacy packets receive a correlated error without a new snapshot.
  const id = phone.send(verb, { stopGeneration: 0, ...fields });
  const reply = await phone.wait(`${verb} validation`, () => phone.frames.find((f) => f.commandId === id));
  assert.equal(reply.code, 'BAD_COMMAND', JSON.stringify(fields));
}

for (const [haunt, damage, first, second] of matches) {
  const verb = 'hit' + haunt[0].toUpperCase() + haunt.slice(1);
  const optionalAmount = haunt === 'demon' || haunt === 'troll';
  const modifier = first?.[1] === 'silver-bell' ? ' with the silver bell' : '';
  test(`Legacy hit authority / ${verb}${modifier} ignores 1 and 200, applies ${damage}`, async (t) => {
    const room = await openRoom(t, haunt);
    const host = await room.join('Host');
    const guest = await room.join('Guest');
    const fighter = await room.join('Fighter');
    await command(host, 'begin', {}, (f) => f.haunt.phase === 'PREP');
    if (haunt === 'minotaur') {
      await collectOfferings([host, guest, fighter]);
    } else {
      await pickUp(host, first);
      await pickUp(guest, second);
    }
    await command(host, 'start', {}, (f) => f.haunt.phase === 'R1');
    await host.expectReply(verb, { stopGeneration: 0, amount: 200 }, 'WRONG_PHASE');
    if (haunt === 'minotaur' || haunt === 'dracula') {
      await completeHolds(room, host, guest, haunt === 'minotaur');
    } else {
      await clearEnemies(room, fighter, haunt);
    }
    await command(host, 'skipBreather', {}, (f) => f.haunt.phase === 'R2');
    await host.expectReply(verb, { stopGeneration: 1, amount: 200 }, 'STALE_GENERATION');
    if (haunt === 'demon' || haunt === 'troll') {
      await host.expectReply(verb, { amount: 200 }, 'OUT_OF_RANGE');
      await move(host, 'spine');
    }
    if (haunt === 'fairy') {
      await guest.expectReply(verb, { itemId: 'cold-iron-nail', amount: 200 }, 'ITEM_NOT_CARRIED');
    }

    const claims = [{ commandId: 'low-hit', amount: 1 }, { amount: 200 }];
    if (optionalAmount) claims.push({});
    for (const claim of claims) {
      await command(host, verb, claim, (f) => f.haunt.phase === 'R2');
      room.now += 1_000;
    }
    // A repeated ID with a different claimed amount cannot add another hit.
    await host.expectReply(verb, { stopGeneration: 0, commandId: 'low-hit', amount: 200 }, 'command-replayed');
    // Errors also provide a socket ordering barrier before reading HTTP status.
    for (const amount of [-1, 0, 201, 1.5, '20']) await expectBadCommand(host, verb, { amount });
    await expectBadCommand(host, verb, { amount: 20, extra: true });
    if (!optionalAmount) await expectBadCommand(host, verb, {});

    const { recentEvents } = await room.status();
    const hits = recentEvents.filter((e) => e.type === `${haunt}-hit` && e.playerId === host.id);
    assert.deepEqual(hits.map((e) => e.amount), claims.map(() => damage));
    if (haunt === 'fairy') assert.deepEqual(hits.map((e) => e.hp), [160, 120]);
    if (haunt === 'drowned') assert.equal(hits[0].stunned, damage === 50);
  });
}
