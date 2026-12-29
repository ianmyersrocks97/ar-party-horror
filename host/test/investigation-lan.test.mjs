import assert from 'node:assert/strict';
import test from 'node:test';
import { MotionBricksBridge } from '../dist/motionbricks-bridge.js';
import { openRoom } from './support/wave13-room.mjs';
import { stepClock, walk } from './support/wave14-room.mjs';
import { tick } from './support/wave15-room.mjs';
import { AWAY, objective, startRun, until } from './support/wave15d-room.mjs';

// Play through the legacy engine over real sockets. Only the server clock is synthetic.
async function werewolfBreak(t, options = {}) {
  const room = await openRoom(t, 'werewolf', options);
  const host = await room.join('Host');
  const guest = await room.join('Guest');
  await reachWolfBreak(room, host, guest);
  return { room, host, guest };
}

async function reachWolfBreak(room, host, guest) {
  await host.phase('begin', 'PREP');
  for (const [node, itemId] of [['corner-a', 'silver-blade'], ['hall-fork', 'silver-bolts']]) {
    await walk(host, node);
    await host.command('pickupItem', { itemId }, f => f.haunt.prep.foundIds.includes(itemId));
  }
  await host.phase('start', 'R1');
  for (let hits = 0; host.last.haunt.phase === 'R1'; hits++) {
    assert.ok(hits < 12, 'hounds should fall');
    const enemy = host.last.haunt.enemies.find(e => e.alive);
    if (enemy) {
      await walk(host, enemy.nodeId);
      await host.command('strike', { targetId: enemy.id },
        f => !f.haunt.enemies.some(e => e.id === enemy.id && e.health === enemy.health));
    }
    if (host.last.haunt.phase === 'R1') await stepClock(room, [host, guest], 1000);
  }
  await guest.wait('first break', () => guest.last.haunt.phase === 'BREATHER_1');
  assert.equal(host.last.haunt.phase, 'BREATHER_1');
}

async function reject(phone, fields, code = 'BAD_COMMAND') {
  // Older haunts do not send a forced snapshot after an error.
  const commandId = phone.send('caseAnswer', fields);
  const reply = await phone.wait(code, () => phone.frames.find(f => f.commandId === commandId));
  assert.equal(reply.type, 'error');
  assert.equal(reply.code, code);
}

function question(phone, step) {
  const note = phone.last.investigation;
  assert.equal(note.mode, 'question');
  assert.equal(note.step, step);
  assert.ok(note.caseId);
  assert.ok(note.options.length >= 2);
  for (const option of note.options) assert.deepEqual(Object.keys(option).sort(), ['id', 'label']);
  for (const key of ['choice', 'correct', 'feedback', 'answer', 'rule']) assert.equal(key in note, false);
  return note;
}

async function answer(phone, choice, correct) {
  const { caseId } = phone.last.investigation;
  const frame = await phone.command('caseAnswer', { caseId, choice }, f => f.investigation?.mode === 'result');
  assert.equal(frame.investigation.choice, choice);
  assert.equal(frame.investigation.correct, correct);
  assert.ok(frame.investigation.feedback);
  return frame.investigation;
}

// Both counter views send the same shopBuy. Replaying a receipt cannot grant a second item.
async function verifyPurchase(room, phone) {
  const before = phone.last;
  const item = before.haunt.shop.catalog.find(x => x.cost <= before.you.coins && !x.id.startsWith('bag:'));
  assert.ok(item, 'expected an affordable shop item');
  const fields = { itemId: item.id, commandId: 'counter-1' };
  const paid = await phone.command('shopBuy', fields, f => f.you.coins === before.you.coins - item.cost);
  assert.equal(paid.you.shopItems.length, before.you.shopItems.length + 1);
  assert.equal(paid.you.shopItems.at(-1).id, item.id);
  const retry = async seat => {
    const mark = seat.frames.length;
    seat.send('shopBuy', fields);
    await seat.wait('original receipt', () => seat.frames.slice(mark).find(f =>
      f.type === 'command-replayed' && f.commandId === fields.commandId));
    const snapshot = room.engine.getSnapshot(seat.id);
    assert.equal(snapshot.you.coins, paid.you.coins);
    assert.deepEqual(snapshot.you.shopItems, paid.you.shopItems);
  };
  await retry(phone);
  await phone.disconnect();
  const joined = await room.join(phone.name, { previous: phone });
  assert.equal(joined.last.you.coins, paid.you.coins);
  assert.deepEqual(joined.last.you.shopItems, paid.you.shopItems);
  await retry(joined);
}

test('Werewolf: shop purchase costs exactly once across duplicate sends and reconnect', async t => {
  const { room, guest } = await werewolfBreak(t);
  await guest.pose(guest.last.you.nodeId, { trackingState: 'lost' });
  await verifyPurchase(room, guest);
});

test('Werewolf: a belief item bought during tracking loss stays in the bag after reconnect', async t => {
  const room = await openRoom(t, 'werewolf');
  const host = await room.join('Host'), guest = await room.join('Guest');
  await guest.command('setLook', { head: 12, belief: 'belief-4', profession: 'profession-45', starter: 'D31' },
    f => f.you.bag?.items?.[0]?.typeId === 'D31');
  await reachWolfBreak(room, host, guest);
  await guest.pose(guest.last.you.nodeId, { trackingState: 'lost' });
  const before = guest.last.you;
  const item = guest.last.haunt.shop.catalog.find(x => x.id.startsWith('bag:') && x.cost <= before.coins);
  assert.ok(item);
  const order = { commandId: 'bag-order', itemId: item.id };
  const paid = await guest.command('shopBuy', order, f => f.you.bag.items.length === before.bag.items.length + 1);
  assert.equal(paid.you.coins, before.coins - item.cost);
  await guest.disconnect();
  const back = await room.join('Guest', { previous: guest });
  back.send('shopBuy', order);
  await back.wait('receipt', () => back.frames.some(f => f.type === 'command-replayed' && f.commandId === order.commandId));
  const after = room.engine.getSnapshot(back.id).you;
  assert.equal(after.coins, paid.you.coins);
  assert.deepEqual(after.bag.items.map(i => i.instanceId), paid.you.bag.items.map(i => i.instanceId));
});

test('Scarecrow: shop purchase costs exactly once across duplicate sends and reconnect', async t => {
  const room = await openRoom(t, 'scarecrow');
  const phones = [await room.join('Host'), await room.join('Guest')];
  await startRun(room, phones);
  for (const phone of phones) await walk(phone, 'mouth');
  await until(room, phones, () => phones[1].last.haunt.phase === 'BREATHER_1', 'first break', () => AWAY);
  await verifyPurchase(room, phones[1]);
});

test('Werewolf: STOP, stale generation, private answers, rejoin and safe host skip', async t => {
  const { room, host, guest } = await werewolfBreak(t);
  const first = question(host, 1);
  const guestCase = question(guest, 1).caseId;
  assert.notEqual(first.caseId, guestCase);
  const response = { caseId: guestCase, choice: 'b' };
  await reject(host, response); // another seat's case
  await reject(guest, { ...response, choice: 'bogus' });
  await reject(guest, { ...response, correct: true });
  const generation = guest.last.stop.generation;
  await guest.phase('allStop', 'STOPPED');
  await host.snapshot(f => f.haunt.phase === 'STOPPED', 'host stopped');
  await reject(guest, response, 'STOPPED');
  await host.phase('resume', 'BREATHER_1');
  await guest.snapshot(f => f.haunt.phase === 'BREATHER_1' && f.stop.generation > generation, 'guest resumed');
  await reject(guest, { ...response, stopGeneration: generation }, 'STALE_GENERATION');
  assert.equal(question(guest, 1).caseId, guestCase);

  const result = await answer(guest, 'b', true);
  assert.deepEqual(await answer(guest, 'b', true), result, 'a retry returns the same result');
  await reject(guest, { ...response, choice: 'a' });
  await guest.disconnect();
  const rejoined = await room.join('Guest', { previous: guest });
  assert.deepEqual(rejoined.last.investigation, result);
  assert.deepEqual(question(host, 1), first);
  const tv = JSON.stringify(await room.status());
  for (const secret of [first.caseId, guestCase, result.feedback]) assert.ok(!tv.includes(secret));
  assert.ok(!JSON.stringify(host.frames).includes(guestCase));

  const recap = (await host.phase('skipBreather', 'R2')).investigation;
  assert.equal(recap.mode, 'recap');
  assert.ok(recap.feedback);
  assert.equal(recap.correct, undefined, 'skipping cannot count as a failure');
  const guestRecap = await rejoined.snapshot(f => f.haunt.phase === 'R2', 'private recap');
  assert.equal(guestRecap.investigation.correct, true);
  assert.equal(guestRecap.investigation.choice, 'b');
  await rejoined.command('caseAnswer', response, f => f.investigation?.mode === 'recap');
  await reject(rejoined, { ...response, choice: 'a' });
});

test('Werewolf: host departure pauses deduction and promotion keeps the surviving notebook', async t => {
  const { room, host, guest } = await werewolfBreak(t, { rejoinTtlMs: 1000 });
  const { caseId } = question(guest, 1);
  await answer(host, 'b', true);
  await host.disconnect();
  const paused = await guest.snapshot(f => f.haunt.hostPaused, 'host paused');
  assert.equal(paused.investigation.caseId, caseId, 'the private notebook stays readable during host pause');
  await reject(guest, { caseId, choice: 'a' }, 'HOST_PAUSED');
  room.now += 1100;
  await guest.snapshot(f => f.haunt.host === guest.id && !f.haunt.hostPaused, 'host promoted');
  await room.join('Host', { previous: host, denied: true });
  assert.equal(question(guest, 1).caseId, caseId);
  await answer(guest, 'a', false);
  await guest.phase('skipBreather', 'R2');
});

test('Werewolf: an answer racing the 45-second deadline cannot change the default', async t => {
  const { room, host } = await werewolfBreak(t);
  const { caseId } = question(host, 1);
  room.now += host.last.haunt.breather.remainingMs;
  await reject(host, { caseId, choice: 'a' });
  const recap = await host.snapshot(f => f.haunt.phase === 'R2', 'expired break');
  assert.equal(recap.investigation.mode, 'recap');
  assert.equal(recap.investigation.choice, undefined);
  assert.equal(recap.investigation.correct, undefined);
});

test('Werewolf: the same seats start a new haunt with fresh evidence and no old answers', async t => {
  const { room, host, guest } = await werewolfBreak(t);
  const { caseId } = await answer(host, 'b', true);
  await host.phase('skipBreather', 'R2');
  // Let both phones stand idle until the pack takes them out.
  for (let i = 0; i < 5 && host.last.haunt.phase === 'R2'; i++) {
    await stepClock(room, [host, guest], 300_000);
  }
  assert.equal(host.last.haunt.phase, 'FAILED');
  const lobby = await host.phase('nightNext', 'LOBBY');
  assert.equal('investigation' in lobby, false);
  await reachWolfBreak(room, host, guest);
  assert.notEqual(question(host, 1).caseId, caseId);
  await reject(host, { caseId, choice: 'b' });
  await answer(host, 'a', false);
});

test('Werewolf: a break pauses pose work and drops late packets until the next round', { timeout: 8000 }, async t => {
  // Pretend the optional GPU worker is ready, including an in-flight reply on the paused tick.
  let pausedTick, priorTag;
  let maxLive = 0;
  const paused = new Promise(resolve => { pausedTick = resolve; });
  t.mock.method(MotionBricksBridge.prototype, 'isReady', () => true);
  t.mock.method(MotionBricksBridge.prototype, 'step', function (roomId, time, hold, monsters, tag) {
    maxLive = Math.max(maxLive, monsters.length);
    const packet = { roomId, serverTimeMs: time, engine: hold ? 'late' : 'live', monsters: [] };
    if (priorTag) this.onPacket({ ...packet, engine: 'late' }, priorTag);
    this.onPacket(packet, tag);
    if (hold) priorTag = tag;
    if (hold) pausedTick(monsters);
  });
  const { host } = await werewolfBreak(t, { motionBricks: false });
  assert.deepEqual(await paused, []);
  assert.equal(maxLive, 1, 'only one live pose stream during the pilot');
  const mark = host.events.length;
  await host.phase('skipBreather', 'R2');
  await host.wait('live poses resume', () => host.events.slice(mark)
    .some(e => e.event === 'monsterPoses' && e.body.engine === 'live'));
  assert.ok(!host.events.some(e => e.event === 'monsterPoses' && e.body.engine === 'late'));
});

test('Werewolf: disabling investigation leaves the original breather and skip available', async t => {
  const { host } = await werewolfBreak(t, { investigation: false });
  assert.equal('investigation' in host.last, false);
  await reject(host, { caseId: 'disabled', choice: 'b' });
  assert.equal('investigation' in await host.phase('skipBreather', 'R2'), false);
});

test('Scarecrow: two private deductions change the next prompt, then the timer commits R3 once',
  { timeout: 60_000 }, async t => {
    const room = await openRoom(t, 'scarecrow');
    const host = await room.join('Host');
    const guest = await room.join('Guest');
    const phones = [host, guest];
    await startRun(room, phones);
    for (const phone of phones) await walk(phone, 'mouth');
    await until(room, phones, () => host.last.haunt.phase === 'BREATHER_1', 'first break', () => AWAY);
    const first = question(host, 1);
    assert.equal(first.title, 'The stitched crow');
    assert.equal(first.cards.length, 4);
    assert.equal(new Set(first.cards.map(c => [c.lit, c.watched].join())).size, 4);
    for (const card of first.cards) assert.equal(card.moved, !card.lit && !card.watched);
    await answer(host, 'b', true);
    await answer(guest, 'a', false);
    await guest.expectReply('skipBreather', {}, 'NOT_HOST');
    await host.phase('skipBreather', 'R2');
    await tick(room, phones);
    await objective(room, phones, 'Cut');
    await until(room, phones, () => host.last.haunt.phase === 'BREATHER_2', 'second break');
    const second = question(host, 2);
    assert.notEqual(second.caseId, first.caseId);
    assert.notEqual(second.prompt, question(guest, 2).prompt);
    await reject(host, { caseId: first.caseId, choice: 'b' });
    await answer(host, 'a', true);
    await answer(guest, 'b', false);
    await stepClock(room, phones, host.last.haunt.breather.remainingMs);
    for (const phone of phones) {
      assert.equal(phone.last.haunt.phase, 'R3');
      assert.equal(phone.last.investigation.mode, 'recap');
      assert.equal(phone.last.investigation.correct, phone === host);
    }
  });
