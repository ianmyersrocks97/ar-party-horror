import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom, start } from './support/wave13-room.mjs';
import { aim } from './support/wave15d-room.mjs';

const legacy = ['minotaur', 'queen', 'dracula', 'talos', 'golem', 'clown', 'drowned', 'werewolf',
  'fairy', 'cerberus', 'troll', 'demon'];
const current = ['guardian', 'brute', 'sage', 'flood', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow'];

for (const type of [...legacy, ...current]) {
  test(type + ' | a new host can start after every reservation expires', async (t) => {
    const room = await openRoom(t, type, { tickMs: 3_600_000, matchNonce: undefined });
    const old = await room.join('Previous host');
    const guest = await room.join('Previous guest');
    // Some haunts are impossible alone, so they need more seats before anyone can begin.
    const [refusal, needed] = { hunter: ['SOLO_IMPOSSIBLE', 2], pharaoh: ['NOT_ENOUGH_PLAYERS', 3], mech: ['IMPOSSIBLE_SOLO', 4], kraken: ['NOT_ENOUGH_PLAYERS', 3], shoggoth: ['IMPOSSIBLE_SOLO', 2] }[type] ?? [null, 1];
    const extra = [];
    for (let seat = 3; seat <= needed; seat += 1) extra.push(await room.join('Previous ' + seat));
    const map = room.pkg;
    // The Scarecrow refuses to start until two phones have reported where their cameras point.
    const startGazing = async () => {
      await old.phase('begin', 'PREP');
      for (const phone of [old, guest]) await aim(room, phone);
      return old.phase('start', 'R1');
    };
    const initial = type === 'scarecrow' ? await startGazing()
      : current.includes(type) ? await start(old) : await old.phase('begin', 'PREP');
    const nonce = room.engine.checkpoint().opts?.matchNonce;
    const previousOverlay = room.server.unified.gameTypeOverlay;
    await old.disconnect();
    await guest.disconnect();
    for (const phone of extra) await phone.disconnect();
    room.now += current.includes(type) ? 60_000 : 600_001;
    await room.join('Retired', { previous: old, denied: true });
    const empty = await room.status();
    assert.equal(empty.phase, 'LOBBY');
    assert.equal(empty.hostId, null);
    assert.deepEqual(empty.players, []);
    assert.equal(room.server.unified.getHauntType(), type);
    assert.notEqual(room.server.unified.gameTypeOverlay, previousOverlay);
    assert.deepEqual(room.pkg, map);
    if (nonce !== undefined) assert.notEqual(room.engine.checkpoint().opts.matchNonce, nonce);
    const fresh = await room.join('New party');
    assert.notEqual(fresh.id, old.id);
    assert.notEqual(fresh.id, guest.id);
    assert.equal(fresh.last.haunt.host, fresh.id);
    assert.equal(fresh.last.haunt.hostPaused, false);
    assert.equal(fresh.last.at, 0);
    assert.ok(fresh.last.hauntRevision > initial.hauntRevision || fresh.last.stopGeneration > initial.stopGeneration);
    await room.join('Retired', { previous: guest, denied: true });
    // A lone host is refused and stays in the lobby until enough seats join.
    if (refusal) await fresh.expectReply('begin', {}, refusal);
    for (let seat = 2; seat <= needed; seat += 1) await room.join('Seat ' + seat);
    const prepared = await fresh.phase('begin', 'PREP');
    assert.equal(prepared.players.length, needed);
    assert.equal(prepared.players[0].id, fresh.id);
    assert.doesNotMatch(JSON.stringify(prepared), /Previous host|Previous guest/);
  });
}

test('An active reserved seat prevents a fresh lobby until the final host reservation expires', async (t) => {
  const room = await openRoom(t, 'brute', { tickMs: 3_600_000 });
  const host = await room.join('Host');
  const guest = await room.join('Guest');
  const other = await room.join('Other');
  await start(host);
  await guest.disconnect();
  await other.disconnect();
  room.now += 5000;
  await host.disconnect();
  room.now += 55_000;
  await room.join('Retired', { previous: other, denied: true });
  const retained = await room.status();
  assert.equal(retained.hostId, host.id);
  assert.equal(retained.players.length, 1);
  assert.notEqual(retained.phase, 'LOBBY');
  room.now += 5000;
  const fresh = await room.join('Replacement');
  assert.equal(fresh.last.haunt.phase, 'LOBBY');
  assert.equal(fresh.last.haunt.host, fresh.id);
  await start(fresh);
});

test('An orphaned safety stop does not strand the next party in the previous game', async (t) => {
  const room = await openRoom(t, 'sage', { tickMs: 3_600_000 });
  const host = await room.join('Host');
  await start(host);
  await host.phase('allStop', 'STOPPED');
  await host.disconnect();
  room.now += 60_000;
  const next = await room.join('Next party');
  assert.equal(next.last.haunt.phase, 'LOBBY');
  assert.equal(next.last.haunt.host, next.id);
  await start(next);
  await next.phase('allStop', 'STOPPED');
  await next.phase('resume', 'R1');
});
