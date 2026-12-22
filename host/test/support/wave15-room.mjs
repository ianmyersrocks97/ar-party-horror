// Wave 15 (H2-03 Star-spawn, H5-02 Smoke in the Lamp). Same rules as the wave14 bots: every decision is read from frames
// a seat itself received, every action is a public phone command, and the clock only moves by the injected `room.now`.
import assert from 'node:assert/strict';
import { attempt, stepClock, walk } from './wave14-room.mjs';

export const STAR_SPAWN_SCENARIO_ID = 'H2-03.star-spawn-clock';
export const LAMP_SCENARIO_ID = 'H5-02.lamp-wish';
const STARS = ['corner-a', 'tribute-door', 'mouth'];

// One clock step, then every free seat sidesteps whatever is about to land on it.
export async function tick(room, phones, onTick, ms = 500) {
  await stepClock(room, phones, ms);
  if (onTick) await onTick();
  for (const phone of phones) {
    const { you, haunt } = phone.last;
    // A Deep One Undertow stays listed after a sidestep (the seat is only excluded from the hit), so bots just take it.
    const aimed = haunt.attacks.filter((a) => a.targetId === phone.id && a.hitInMs <= 500 && a.creatureId !== 'deep-one');
    if (!you.downed && !you.hold && aimed.length) {
      await attempt(phone, 'sidestep', {}, (f) => !f.haunt.attacks.some((a) => a.targetId === phone.id && aimed.some((x) => x.id === a.id)));
    }
  }
}

// Put down every husk or wisp standing; the free, standing seats take turns.
export async function clear(room, phones, onTick) {
  for (let turn = 0; phones[0].last.haunt.enemies.length > 0; turn += 1) {
    assert.ok(turn < 80, 'the adds did not fall');
    const free = phones.filter((p) => !p.last.you.downed && !p.last.you.hold);
    const phone = free[turn % free.length];
    const [enemy] = phones[0].last.haunt.enemies;
    await walk(phone, enemy.nodeId);
    await tick(room, phones, onTick, 1_000);
    if (!phone.last.haunt.strikeTargets.includes(enemy.id)) continue;
    await attempt(phone, 'strike', { targetId: enemy.id }, (f) => !f.haunt.enemies.some((e) => e.id === enemy.id));
  }
}

// Keep the given leases alive for `ms`, every seat in step.
export async function keep(room, phones, ms, holds, onTick) {
  for (let elapsed = 0; elapsed < ms; elapsed += 500) {
    await tick(room, phones, onTick);
    for (const { phone, channelId } of holds) {
      const lease = phone.last.at + 1_500;
      await phone.command('holdAck', { channelId }, (f) => f.you.hold?.leaseExpiresAt === lease);
    }
  }
}

export async function hold(phone, type, fields = {}) {
  const frame = await phone.command(type, fields, (f) => f.you.hold !== null);
  return { phone, channelId: frame.you.hold.id };
}

// begin -> R1 (clear) -> R2 (`drill`, then clear) -> R3.
async function toRiteR3(room, phones, drill, onTick) {
  const [host] = phones;
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  await tick(room, phones, onTick);
  await clear(room, phones, onTick);
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_1', 'R1 cleared');
  await host.phase('skipBreather', 'R2');
  await tick(room, phones, onTick);
  await clear(room, phones, onTick);
  await drill();
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_2', 'R2 cleared');
  await host.phase('skipBreather', 'R3');
  await tick(room, phones, onTick);
}

export async function lightStar(room, phones, phone, nodeId, onTick) {
  await clear(room, phones, onTick);
  await walk(phone, nodeId);
  const lamp = await hold(phone, 'beginLamp');
  await keep(room, phones, 4_000, [lamp], onTick);
  await phone.command('finishLamp', { channelId: lamp.channelId }, (f) => f.you.hold === null);
}

export async function toStarFinale(room, phones, onTick) {
  await toRiteR3(room, phones, async () => {
    for (const nodeId of STARS) await lightStar(room, phones, phones[0], nodeId, onTick);
  }, onTick);
}

// Light all three until only the true name is left (three alignments, then hold the sky).
export async function leaveOneName(room, phones, onTick) {
  const [host] = phones;
  const left = () => host.last.haunt.cards.filter((c) => !c.struck);
  for (let guard = 0; left().length > 1; guard += 1) {
    assert.ok(guard < 400 && host.last.haunt.phase === 'R3', `the sky was never held (${host.last.haunt.phase})`);
    const dark = () => host.last.haunt.sky.state !== 'open';
    const unlit = host.last.haunt.lamps.find((l) => !l.lit);
    if (!dark() && unlit) await lightStar(room, phones, host, unlit.nodeId, onTick);
    else {
      await clear(room, phones, onTick);
      await tick(room, phones, onTick);
    }
  }
  return left()[0].id;
}

// Seat 0 speaks at spine; every other seat holds the circle at hall.
export async function speakName(room, phones, cardId, onTick) {
  const [speaker, ...circle] = phones;
  await clear(room, phones, onTick);
  for (const phone of circle) await walk(phone, speaker.last.haunt.ritual.circle.nodeId);
  await walk(speaker, speaker.last.haunt.ritual.mirrorNodeId);
  const holds = [];
  for (const phone of circle) holds.push(await hold(phone, 'beginCircle'));
  const { attemptId } = speaker.last.haunt.ritual;
  const mirror = await hold(speaker, 'beginMirror', { attemptId, cardId });
  await keep(room, phones, 5_000, [...holds, mirror], onTick);
  return speaker.command('finishMirror', { attemptId, channelId: mirror.channelId }, (f) => f.haunt.phase === 'COMPLETE');
}

export async function winStarSpawn(room, phones, onTick) {
  await toStarFinale(room, phones, onTick);
  return speakName(room, phones, await leaveOneName(room, phones, onTick), onTick);
}

// The wish holds: seat 0 opens the lamp at hall, seat 1 reads at spine.
export async function beginWish(phones, words, ending) {
  const [keeper, wisher] = phones;
  const { attemptId, lampNodeId, deskNodeId } = keeper.last.haunt.wish;
  await walk(keeper, lampNodeId);
  await walk(wisher, deskNodeId);
  const lamp = await hold(keeper, 'beginOpen', { attemptId });
  const wish = await hold(wisher, 'beginWish', { attemptId, words, ...(ending ? { ending } : {}) });
  return { attemptId, lamp, wish };
}

export async function toLampFinale(room, phones, onTick) {
  await toRiteR3(room, phones, async () => {
    const { attemptId, wish } = await beginWish(phones, ['sit down', 'on the chair']);
    await keep(room, phones, 5_000, [await current(phones[0]), wish], onTick);
    await wish.phone.command('finishWish', { attemptId, channelId: wish.channelId }, (f) => f.haunt.phase === 'BREATHER_2');
  }, onTick);
}
const current = async (phone) => ({ phone, channelId: phone.last.you.hold.id });

// Fight on until all three trap pages have been dealt, then the only word per slot nobody holds is the Smoke's.
export async function poolTraps(room, phones, onTick) {
  const traps = () => new Set(phones.flatMap((p) => p.last.you.notebook.traps.map((t) => t.word)));
  for (let guard = 0; traps().size < 12; guard += 1) {
    assert.ok(guard < 300 && phones[0].last.haunt.phase === 'R3', `the pages never surfaced (${phones[0].last.haunt.phase})`);
    await clear(room, phones, onTick);
    await tick(room, phones, onTick);
  }
  await clear(room, phones, onTick);
  return phones[0].last.haunt.wish.slots.map((words) => {
    const open = words.filter((w) => !traps().has(w));
    assert.equal(open.length, 1, 'twelve traps leave one word per slot');
    return open[0];
  });
}

export async function grantWish(room, phones, words, ending = 'seal', onTick) {
  for (let guard = 0; phones[0].last.haunt.phase === 'R3'; guard += 1) {
    assert.ok(guard < 6, 'the wish was never granted');
    await clear(room, phones, onTick);
    const { attemptId, lamp, wish } = await beginWish(phones, words, ending);
    await keep(room, phones, 5_000, [lamp, wish], onTick);
    // A wisp that reached the lamp smothers it: put it down and read again.
    const done = await attempt(wish.phone, 'finishWish', { attemptId, channelId: wish.channelId }, (f) => f.haunt.phase === 'COMPLETE');
    if (done.ok) break;
    await keeperLetsGo(phones);
  }
  return phones[0].last;
}

async function keeperLetsGo(phones) {
  for (const phone of phones) {
    const id = phone.last.you.hold?.id;
    if (id) await attempt(phone, 'cancel', { channelId: id }, (f) => f.you.hold === null);
  }
}

export async function winLamp(room, phones, onTick) {
  await toLampFinale(room, phones, onTick);
  return grantWish(room, phones, await poolTraps(room, phones, onTick), 'seal', onTick);
}
