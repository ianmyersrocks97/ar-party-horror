import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openRoom, start } from './support/wave13-room.mjs';

test('Wave 13 LAN / Flood duo reads private rises, rescues a teammate, seals and escapes together',
  { timeout: 30_000 }, async (t) => {
    const room = await openRoom(t, 'flood', { seed: 42, matchNonce: 11 });
    const host = await room.join('Host');
    const guest = await room.join('Guest');
    const first = await start(host);
    const origin = room.now - first.at;
    assert.equal(first.haunt.soloHard, false);
    assert.equal(first.haunt.flood.highRoom, 'mouth');
    for (const phone of [host, guest]) {
      await phone.move('corner-a');
      await phone.move('corner-b');
    }

    // The three spawn points are within one hop. Only strike a live target offered to this phone.
    async function strike() {
      const [targetId] = host.last.haunt.strikeTargets;
      assert.ok(targetId);
      room.now += 1_000;
      return host.command('strike', { targetId }, (f) => !f.haunt.enemies.some((e) => e.id === targetId && e.alive));
    }
    await strike();
    await strike();
    assert.equal((await strike()).haunt.phase, 'BREATHER_1');
    const round = await host.phase('skipBreather', 'R2');
    assert.equal(round.you.nodeId, 'corner-b');
    const watchman = [host, guest].find((phone) => phone.id === round.haunt.flood.watchman);
    assert.ok(watchman);
    const teammate = watchman === guest ? host : guest;

    // Both clients must see the same virtual instant before a clock jump or a privacy comparison.
    async function at(time) {
      assert.ok(time + origin > room.now);
      room.now = origin + time;
      return Promise.all([watchman, teammate].map((phone) =>
        phone.snapshot((f) => f.at === time, 'Flood time ' + time)));
    }
    function privateWarning([owner, peer], phase, seq) {
      const { rise } = owner.you.warning;
      assert.equal(owner.you.role, 'watchman');
      assert.equal(owner.you.warning.seq, seq);
      assert.equal(rise.phase, phase);
      assert.equal(rise.ordinal, 1);
      assert.equal(rise.shared, false);
      assert.equal(rise.haptic, true);
      assert.equal(rise.audible, false);
      assert.notEqual(rise.target, owner.haunt.flood.highRoom);
      assert.deepEqual(peer.you.warning, { seq: 0, rise: null });
      assert.deepEqual(peer.haunt, owner.haunt);
      assert.deepEqual(peer.players, owner.players);
      assert.ok(!JSON.stringify(peer).includes(rise.text));
      return rise;
    }
    async function consoleBeforeImpact(rise) {
      const status = await room.status();
      const serialized = JSON.stringify(status);
      assert.ok(!serialized.includes(rise.text));
      assert.doesNotMatch(serialized, /"(warning|impactAt|schedule|expansion|surge|rehearsal)":/);
      assert.ok(!status.recentEvents.some((e) => e.phase === rise.phase && e.type === 'rise'));
    }

    await strike();
    const wave2 = await strike();
    assert.deepEqual(wave2.haunt.wave, { index: 2, total: 2, remainingAlive: 2 });
    await strike(); // Leave one alive so both phones can see the flooded room before the breather drains it.
    const rehearsal = wave2.at + 11_518;
    const [quiet] = await at(rehearsal - 5_001);
    assert.deepEqual(quiet.you.warning, { seq: 0, rise: null });
    const practice = privateWarning(await at(rehearsal - 5_000), 'R2', 1);
    assert.equal(practice.remainingMs, 5_000);
    assert.equal(privateWarning(await at(rehearsal - 1), 'R2', 1).remainingMs, 1);
    await consoleBeforeImpact(practice);
    for (const f of await at(rehearsal)) {
      assert.equal(f.you.warning.rise, null);
      assert.deepEqual(f.haunt.flood.floodedNodes, [{ nodeId: practice.target, floodedAt: rehearsal }]);
    }
    const breakTime = await strike();
    assert.equal(breakTime.haunt.phase, 'BREATHER_2');
    assert.deepEqual(breakTime.haunt.flood.floodedNodes, []);

    const finale = await host.phase('skipBreather', 'R3');
    assert.equal(finale.haunt.flood.deadlineRemainingMs, 180_000);
    await teammate.move('spine');
    await watchman.move('spine');
    await watchman.move('mouth');
    await watchman.expectReply('beginSeal', {}, 'SEAL_NOT_OPEN');
    let warning;
    for (let offset = 5_000; offset <= 14_000; offset += 1_000) {
      const pair = await at(finale.at + offset);
      if (pair[0].you.warning.rise) { warning = pair; break; }
    }
    assert.ok(warning, 'first surge must have a warning before impact');
    const surge = privateWarning(warning, 'R3', 2);
    assert.ok(surge.remainingMs > 4_000 && surge.remainingMs <= 5_000);
    const impact = warning[0].at + surge.remainingMs;
    assert.equal(privateWarning(await at(impact - 1), 'R3', 2).remainingMs, 1);
    await consoleBeforeImpact(surge);
    for (const f of await at(impact)) {
      assert.equal(f.you.warning.rise, null);
      assert.equal(f.haunt.flood.risesResolved, 1);
      assert.equal(f.haunt.flood.sealOpen, true);
      assert.deepEqual(f.haunt.flood.floodedNodes, [{ nodeId: 'hall', floodedAt: impact }]);
    }

    const announced = (await room.status()).recentEvents.find((e) => e.type === 'rise' && e.phase === 'R3');
    assert.equal(announced?.t, impact);
    assert.equal(announced.surge, surge.target);
    assert.equal(announced.flooded, 'hall');

    // The sixth rise floods the last low room by 119 s. Thirteen water hits down the
    // teammate by 158 s. Mouth stays dry and can rescue Spine while the seal is open.
    const [safe, down] = await at(finale.at + 159_000);
    assert.equal(down.you.downed, true);
    assert.equal(down.you.nodeId, 'spine');
    assert.equal(safe.you.nodeId, 'mouth');
    assert.equal(safe.you.hp, 100);
    assert.equal(safe.haunt.flood.sealOpen, true);
    assert.equal(safe.haunt.flood.sealHp, 0);
    const revive = () => watchman.command('revive', { targetId: teammate.id },
      (f) => f.haunt.revives.some((r) => r.reviverId === watchman.id && r.targetId === teammate.id));
    await revive();
    await watchman.expectReply('beginSeal', {}, 'ALREADY_CHANNELLING');
    await watchman.command('cancelRevive', {}, (f) => !f.haunt.revives.length);
    const rescue = await revive();
    assert.equal(rescue.haunt.revives[0].remainingMs, 3_000);
    const [, recovered] = await at(rescue.at + 3_000);
    assert.equal(recovered.you.downed, false);
    assert.equal(recovered.you.hp, 50);
    assert.equal(recovered.you.sanity, 0);

    const held = await watchman.command('beginSeal', {}, (f) => f.you.hold?.kind === 'flood-seal');
    const { id: channelId, leaseExpiresAt } = held.you.hold;
    assert.equal(leaseExpiresAt, held.at + 1_500);
    assert.equal(held.you.hold.remainingMs, 2_000);
    await watchman.expectReply('finishSeal', { channelId }, 'HOLD_TOO_SHORT');
    for (let elapsed = 500; elapsed <= 2_000; elapsed += 500) {
      room.now += 500;
      const ack = await watchman.command('holdAck', { channelId }, (f) =>
        f.you.hold?.id === channelId && f.you.hold.leaseExpiresAt === leaseExpiresAt + elapsed);
      assert.equal(ack.you.hold.remainingMs, 2_000 - elapsed);
    }
    const visible = await teammate.snapshot((f) => f.haunt.flood.repair?.remainingMs === 0, 'public seal progress');
    assert.deepEqual(visible.haunt.flood.repair, { holderId: watchman.id, durationMs: 2_000, remainingMs: 0 });
    assert.equal(visible.you.hold, null);
    assert.ok(!JSON.stringify(await room.status()).includes(JSON.stringify(channelId)));
    const sealed = await watchman.command('finishSeal', { channelId }, (f) => f.haunt.flood.sealHp === 50);
    assert.equal(sealed.you.hold, null);
    assert.equal(sealed.haunt.phase, 'R3');
    assert.deepEqual(sealed.haunt.flood.arrivals, { inside: 1, living: 2, required: 2 });

    const arrived = await teammate.move('mouth');
    const won = await watchman.snapshot((f) => f.haunt.phase === 'COMPLETE', 'Watchman escape');
    for (const f of [arrived, won]) {
      assert.equal(f.haunt.phase, 'COMPLETE');
      assert.equal(f.haunt.outcome, 'FLOOD_HIGH_ROOM_SEALED');
      assert.ok(f.players.every((p) => p.nodeId === 'mouth' && !p.downed));
    }
    assert.equal((await room.status()).flood.outcome, 'FLOOD_HIGH_ROOM_SEALED');
    assert.ok(!JSON.stringify(teammate.frames).includes(JSON.stringify(channelId)));
    for (const f of teammate.frames.filter((f) => f.type === 'snapshot')) {
      assert.deepEqual(f.you.warning, { seq: 0, rise: null });
      assert.doesNotMatch(JSON.stringify(f), /"(director|privateLog|impactAt|schedule|expansion|rehearsal|matchNonce)":/);
    }
  });
