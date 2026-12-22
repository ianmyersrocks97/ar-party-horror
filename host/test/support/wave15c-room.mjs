// Wave 15 (H0-02 Crimson Jack; further haunts add their own section below). Same rules as the other bots: every decision
// is read from frames a seat itself received, every action is a public phone command, the clock only moves by `room.now`.
import { openRoom, walk } from './wave14-room.mjs';
import { keep, hold, tick } from './wave15-room.mjs';
import { clear } from './wave15b-room.mjs';

export async function party(t, type, nonce = 11, names = ['One', 'Two']) {
  const room = await openRoom(t, type, { matchNonce: nonce });
  const phones = [];
  for (const name of names) phones.push(await room.join(name));
  return { room, phones };
}

// begin -> R1 (clear) -> R2 (clear) -> R3, for haunts whose first two rounds are fights.
export async function toR3(room, phones) {
  const [host] = phones;
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  await tick(room, phones);
  await clear(room, phones);
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_1', 'R1 cleared');
  await host.phase('skipBreather', 'R2');
  await tick(room, phones);
  await clear(room, phones);
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_2', 'R2 cleared');
  await host.phase('skipBreather', 'R3');
  await tick(room, phones);
}

// ---- Crimson Jack ------------------------------------------------------------------------------------------------
export const JACK_SCENARIO_ID = 'H0-02.lay-him-right';
const KINDS = { spot: 'spots', gift: 'gifts', facing: 'facings' };
const clueCount = (phones) => new Set(phones.flatMap((p) => p.last.you.clues.map((c) => c.id))).size;

// A party whose seeded Heir is the given seat (0 is the host), at the first matching match nonce from `from`.
export async function heirParty(t, from = 11, seat = 0) {
  for (let nonce = from; ; nonce += 1) {
    const { room, phones } = await party(t, 'crimson-jack', nonce);
    await phones[0].phase('begin', 'PREP');
    const heir = phones[0].last.haunt.heirId;
    if (heir === phones[seat].id) return { nonce, ...await party(t, 'crimson-jack', nonce) };
  }
}

// Wait out the three clue times (all nine are dealt across the seats).
export async function allClues(room, phones) {
  for (let i = 0; clueCount(phones) < 9; i += 1) {
    if (i > 150) throw new Error('the clues never all surfaced');
    await clear(room, phones);
    await tick(room, phones, undefined, 1_000);
  }
}

// The party says its clues out loud: the one option per category that nobody was told is wrong.
export function pooled(phones) {
  const nots = new Set(phones.flatMap((p) => p.last.you.clues.map((c) => c.category + ':' + c.not)));
  return Object.fromEntries(Object.entries(KINDS).map(([category, list]) =>
    [category, phones[0].last.haunt.rite[list].find((v) => !nots.has(category + ':' + v))]));
}

// Heir takes the gift to the grave, knocks Jack down there; the friend holds the door and the rite starts.
export async function startRite(room, phones, heir, friend, { spot, gift, facing }) {
  await clear(room, phones);
  await walk(friend, 'hall-fork');
  if (!heir.last.you.inventory.includes(`gift-${gift}`)) {
    await walk(heir, 'hall');
    await heir.command('pickupItem', { itemId: `gift-${gift}` }, (f) => f.you.inventory.includes(`gift-${gift}`));
  }
  await walk(heir, spot);
  const ready = () => heir.last.haunt.strikeTargets.includes('jack') && !heir.last.jack.braced && !heir.last.jack.down;
  for (let i = 0; !ready(); i += 1) {
    if (i > 90) throw new Error('Jack never came within reach');
    await tick(room, phones, undefined, 1_000);
  }
  while (!heir.last.jack.down) {
    const before = heir.last.jack.hp;
    await heir.command('strike', { targetId: 'jack' }, (f) => f.jack.hp < before || f.jack.down);
    if (!heir.last.jack.down) await tick(room, phones, undefined, 1_000);
  }
  const door = await hold(friend, 'beginDoor');
  const rite = await hold(heir, 'beginRite', { attemptId: heir.last.haunt.rite.attemptId, facing });
  return { door, rite };
}

export async function finishRite(room, phones, heir, { door, rite }, done) {
  const { attemptId } = heir.last.haunt.rite;
  await keep(room, phones, 7_000, [door, rite]);
  await heir.command('finishRite', { attemptId, channelId: rite.channelId }, done);
}
