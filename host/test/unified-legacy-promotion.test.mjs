import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom } from './support/wave13-room.mjs';

const LEGACY_TTL_MS = 600_000;
const initialGeneration = { stopGeneration: 0 }; // Minotaur exposes the generation under snapshot.stop.
const prepItems = {
  queen: [['hall', 'web-cutter'], ['corner-a', 'holy-water']],
  talos: [['hall', 'defuse-kit'], ['corner-a', 'emp-disruptor']],
  dracula: [['hall', 'garlic-1'], ['corner-a', 'garlic-2']],
  werewolf: [['corner-a', 'silver-blade'], ['hall-fork', 'silver-bolts']],
  drowned: [['corner-a', 'sea-salt'], ['corner-b', 'blessing-flask']],
  golem: [['hall', 'iron-chisel'], ['corner-a', 'mezuzah-ward']],
  clown: [['hall-fork', 'sledge-prop'], ['corner-a', 'flash-bulb']],
  fairy: [['corner-a', 'cold-iron-nail'], ['hall-fork', 'true-name-scroll']],
  cerberus: [['hall-fork', 'obsidian-mirror'], ['corner-a', 'obol-01']],
};

async function reachFromHall(phone, node) {
  if (node === 'corner-b') await phone.move('corner-a');
  if (node !== 'hall') await phone.move(node);
}

async function startRound(type, host, guest, survivor) {
  await host.command('begin', initialGeneration, (f) => f.haunt.phase === 'PREP');
  if (type === 'minotaur') {
    await survivor.command('move', { toNodeId: 'hall-fork', ...initialGeneration }, (f) => f.you.nodeId === 'hall-fork');
    const offerings = [[host, 'off-01'], [guest, 'off-02'], [survivor, 'off-03']];
    for (const [index, [phone, offeringId]] of offerings.entries()) {
      await phone.command('pickup', { offeringId, ...initialGeneration }, (f) => f.haunt.prep.found === index + 1);
    }
  } else {
    for (const [index, phone] of [host, guest].entries()) {
      const [node, itemId] = prepItems[type][index];
      await reachFromHall(phone, node);
      await phone.command('pickupItem', { itemId }, (f) => f.you.inventory.includes(itemId));
    }
  }
  return host.command('start', initialGeneration, (f) => f.haunt.phase === 'R1');
}

for (const type of ['minotaur', ...Object.keys(prepItems)]) {
  test(`${type} LAN / simultaneous legacy expiry promotes one survivor and thaws R1`, async (t) => {
    const room = await openRoom(t, type);
    const host = await room.join('Host');
    const guest = await room.join('Guest');
    const survivor = await room.join('Survivor');
    const initial = await startRound(type, host, guest, survivor);

    await host.disconnect();
    await guest.disconnect();
    room.now += LEGACY_TTL_MS;
    const toNodeId = type === 'minotaur' ? 'hall' : 'corner-a';
    const move = { toNodeId, ...initialGeneration };
    const reserved = await survivor.expectReply('move', move, 'HOST_PAUSED');
    assert.equal(reserved.haunt.host, host.id);
    assert.equal(reserved.haunt.phase, 'R1');
    assert.equal(reserved.haunt.hostPaused, true);
    assert.equal(reserved.at, initial.at);
    assert.deepEqual(reserved.players.map((p) => [p.id, p.connected]), [
      [host.id, false], [guest.id, false], [survivor.id, true],
    ]);

    const expiryMark = survivor.frames.length;
    // Reservations are valid through the legacy deadline itself.
    room.now++;
    await room.join('Expired host', { previous: host, denied: true });
    await room.join('Expired guest', { previous: guest, denied: true });
    const resumed = await survivor.snapshot((f) => f.haunt.host === survivor.id && !f.haunt.hostPaused, 'promoted R1');
    assert.equal(resumed.haunt.phase, 'R1');
    assert.equal(resumed.at, initial.at);
    assert.deepEqual(resumed.players.map((p) => p.id), [survivor.id]);
    await survivor.command('move', move, (f) => f.you.nodeId === toNodeId);
    const roster = (frame) => frame.players.map((p) => p.id).join(',');
    const rosters = survivor.frames.slice(expiryMark).filter((f) => f.type === 'snapshot').map(roster);
    const rosterChanges = rosters.filter((ids, i) => ids !== (rosters[i - 1] ?? roster(reserved)));
    assert.deepEqual(rosterChanges, [survivor.id], 'expiry publishes one roster change with no intermediate seats');
    assert.deepEqual(survivor.events.filter((e) => e.event === 'unifiedHostChanged').map((e) => e.body), [
      { previousHost: host.id, hostId: survivor.id, hostResumed: true, timestamp: room.now },
    ]);

    if (type === 'minotaur') {
      assert.deepEqual(resumed.offerings.slice(0, 3).map(({ id, state, nodeId, carriedBy }) => [id, state, nodeId, carriedBy]), [
        ['off-01', 'STAGED', 'hall', null],
        ['off-02', 'STAGED', 'hall', null],
        ['off-03', 'CARRIED', null, survivor.id],
      ]);
    } else if (type === 'queen') {
      const items = resumed.items.filter((item) => ['web-cutter', 'holy-water'].includes(item.id));
      assert.deepEqual(items.map(({ id, state, nodeId, carriedBy }) => [id, state, nodeId, carriedBy]), [
        ['holy-water', 'STAGED', 'corner-a', null],
        ['web-cutter', 'STAGED', 'hall', null],
      ]);
      await survivor.command('pickupItem', { itemId: 'holy-water' }, (f) => f.you.inventory.includes('holy-water'));
    }
  });
}
