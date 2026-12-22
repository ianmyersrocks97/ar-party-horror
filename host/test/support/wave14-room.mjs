// Wave 14 (La Llorona) reuses the Wave 13 loopback phone fixture: a real WebSocket per seat, an injected clock
// and the real createUnifiedLanServer. These helpers only drive PUBLIC phone commands. They read the map and
// enemy list from the frames the seat itself received, never from the engine.
import assert from 'node:assert/strict';

export { openRoom, start } from './wave13-room.mjs';

export const SCENARIO_ID = 'H4-01.seance-banish';

// Traverse only edges this phone actually sees.
export async function walk(phone, destination) {
  const { nodes, you } = phone.last;
  const graph = new Map(nodes.filter((n) => !n.forbidden).map((n) => [n.id, n.connections]));
  const paths = new Map([[you.nodeId, []]]);
  for (const [node, path] of paths) {
    if (node === destination) {
      for (const step of path) await phone.move(step);
      return;
    }
    for (const next of graph.get(node)) {
      if (graph.has(next) && !paths.has(next)) paths.set(next, [...path, next]);
    }
  }
  assert.fail(`No playable path from ${you.nodeId} to ${destination}`);
}

// Advance the injected clock and wait for the host tick that publishes it.
export function advance(room, phone, ms) {
  const at = phone.last.at + ms;
  room.now += ms;
  return phone.snapshot((f) => f.at === at, `tick ${at}`);
}

// One shadow down. The 1000 ms strike cooldown is respected by moving the clock first.
export async function slay(room, phone) {
  const { id: targetId, nodeId } = phone.last.haunt.enemies[0];
  await walk(phone, nodeId);
  assert.ok(phone.last.haunt.strikeTargets.includes(targetId));
  await advance(room, phone, 1_000);
  return phone.command('strike', { targetId }, (f) => !f.haunt.enemies.some((e) => e.id === targetId));
}

export async function slayAll(room, phone) {
  let frame = phone.last;
  while (frame.haunt.enemies.length > 0) frame = await slay(room, phone);
  return frame;
}

export function roles(frame, phone) {
  return frame.players.find((p) => p.id === phone.id).roles;
}

export async function beginHold(phone, action, kind, role, fields = {}) {
  const frame = await phone.command(action, fields, (f) => f.you.hold?.kind === kind);
  const { id, nodeId } = frame.you.hold;
  assert.ok(id);
  assert.equal(nodeId, frame.you.nodeId);
  assert.ok(roles(frame, phone).includes(role), `${phone.name} should hold role ${role}`);
  return { phone, channelId: id };
}

// Renew every lease every 500 ms for `ms`. A hold lapses after 1500 ms without a renewal.
export async function sustain(room, ms, ...holds) {
  for (let elapsed = 0; elapsed < ms; elapsed += 500) {
    room.now += 500;
    await Promise.all(holds.map(({ phone, channelId }) => {
      const expected = phone.last.you.hold.leaseExpiresAt + 500;
      return phone.command('holdAck', { channelId }, (f) =>
        f.you.hold?.id === channelId && f.you.hold.leaseExpiresAt === expected);
    }));
  }
}

// begin -> start, clear R1 and R2 with ordinary strikes, and arrive in R3. Returns the first R3 frame.
export async function toFinale(room, striker) {
  await striker.phase('begin', 'PREP');
  await striker.phase('start', 'R1');
  assert.equal((await slayAll(room, striker)).haunt.phase, 'BREATHER_1');
  await striker.phase('skipBreather', 'R2');
  assert.equal((await slayAll(room, striker)).haunt.phase, 'BREATHER_2');
  return striker.phase('skipBreather', 'R3');
}

// Carry the keepsake from corner-a to the mirror, present it and tap "I said her name".
export async function carryAndName(caller) {
  const { ritual } = caller.last.haunt;
  await walk(caller, ritual.keepsake.nodeId);
  const picked = await caller.command('pickupItem', { itemId: ritual.keepsake.itemId },
    (f) => f.you.inventory.includes(ritual.keepsake.itemId));
  assert.deepEqual(picked.you.inventory, [ritual.keepsake.itemId]);
  await walk(caller, ritual.mirrorNodeId);
  const { attemptId } = ritual;
  const present = await caller.command('presentKeepsake', { attemptId }, (f) => f.haunt.ritual.step === 'present');
  assert.equal(present.haunt.ritual.callerId, caller.id);
  const named = await caller.command('speakTrueName', { attemptId }, (f) => f.haunt.ritual.step === 'named');
  return { attemptId, frame: named };
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H7-01 Leviathan. A scripted party of real phones: every decision is read from frames a seat itself
// received (its own `you`, the public `haunt`, `nodes`), every action is a public phone command, and the clock only
// moves by the injected `room.now`. Nothing here may read the engine or the Director store.
export const LEVIATHAN_SCENARIO_ID = 'H7-01.three-seals';
export const SEAL_MS = 5_000;
export const CLEAR_MS = 2_000;
const TICK_MS = 500;
const REST = 'hall';

// Send a command and wait for its outcome: an error frame with the same commandId, or a snapshot satisfying `done`.
export async function attempt(phone, type, fields, done) {
  const mark = phone.frames.length;
  const id = phone.send(type, fields);
  const frame = await phone.wait(`${type} outcome`, () => phone.frames.slice(mark).find((f) =>
    f.type === 'snapshot' ? done(f) : f.commandId === id));
  return frame.type === 'snapshot' ? { ok: true, frame } : { ok: false, code: frame.code };
}

function graphOf(phone) {
  return new Map(phone.last.nodes.filter((n) => !n.forbidden).map((n) => [n.id, n.connections]));
}

// Shortest legal route over the nodes this phone sees, never entering a blocked node.
function route(phone, from, goals, blocked) {
  const graph = graphOf(phone);
  const paths = new Map([[from, []]]);
  for (const [node, path] of paths) {
    if (goals.has(node)) return path;
    for (const next of graph.get(node) ?? []) {
      if (graph.has(next) && !blocked.has(next) && !paths.has(next)) paths.set(next, [...path, next]);
    }
  }
  return null;
}

async function walkRoute(phone, goals, blocked) {
  const path = route(phone, phone.last.you.nodeId, goals, blocked);
  if (!path) return false;
  for (const to of path) {
    const moved = await attempt(phone, 'move', { toNodeId: to }, (f) => f.you.nodeId === to);
    if (!moved.ok) return false;
  }
  return true;
}

const neighbours = (phone, id) => new Set(graphOf(phone).get(id) ?? []);

// Advance the injected clock one step and wait until every phone has received the host tick for it.
export async function stepClock(room, phones, ms = TICK_MS) {
  const phase = phones[0].last.haunt.phase;
  const at = phones[0].last.at + ms;
  const marks = phones.map((p) => p.frames.length);
  room.now += ms;
  // Only frames that arrive after the clock moved count: a terminal state stops the engine clock, so a changed phase ends the wait too.
  await Promise.all(phones.map((p, i) => p.wait(`tick ${at}`, () => p.frames.slice(marks[i]).find((f) =>
    f.type === 'snapshot' && (f.at === at || f.haunt.phase !== phase)))));
}

// Play one round (R1, R2 or R3) as ordinary phone players would: strike what comes close, step off a crush telegraph,
// clear the denied door from next door, then hold the seals (together when the party is big enough) and finish.
// Returns the commands that were refused, by code, so a test can assert a clean run.
export async function playRound(room, phones, round, { limitMs = 290_000, onTick } = {}) {
  const lead = phones[0];
  const began = lead.last.at;
  const lastStrike = new Map();
  const refused = [];
  const noted = (phone, type, outcome) => {
    if (!outcome.ok) refused.push(`${phone.name}:${type}:${outcome.code}`);
    return outcome;
  };
  while (lead.last.haunt.phase === round) {
    assert.ok(lead.last.at - began < limitMs, `${round} did not finish in ${limitMs} ms`);
    await stepClock(room, phones);
    if (onTick) await onTick();
    if (lead.last.haunt.phase !== round) break;
    for (const phone of phones) {
      const { you, haunt } = phone.last;
      if (haunt.phase !== round) break;
      if (you.downed) continue;
      const crush = new Set(haunt.tells.filter((t) => t.kind === 'coil-crush').map((t) => t.nodeId));
      const denied = haunt.deniedNode;
      const blocked = new Set([denied, ...crush].filter(Boolean));
      const solo = haunt.soloHard === true;
      const holding = (p) => p.last.you.hold?.kind;

      if (you.hold) {
        const { hold } = you;
        if (hold.kind === 'leviathan-clear') {
          if (phone.last.at - hold.startedAt >= CLEAR_MS) {
            noted(phone, 'finishClear', await attempt(phone, 'finishClear', { channelId: hold.id },
              (f) => f.you.hold === null));
            continue;
          }
        } else if (solo ? phone.last.at - hold.startedAt >= SEAL_MS : haunt.seals.overlapMs >= SEAL_MS) {
          const done = await attempt(phone, 'finishSeal', { channelId: hold.id },
            (f) => f.you.hold === null || f.haunt.phase !== round);
          noted(phone, 'finishSeal', done);
          if (done.ok && done.frame.haunt.phase === round) await walkRoute(phone, new Set([REST]), blocked);
          continue;
        }
        const lease = phone.last.at + 1_500;
        noted(phone, 'holdAck', await attempt(phone, 'holdAck', { channelId: hold.id },
          (f) => f.you.hold?.leaseExpiresAt === lease));
        continue;
      }

      // Leave a node the coil is about to crush.
      if (crush.has(you.nodeId)) {
        const away = [...neighbours(phone, you.nodeId)].find((n) => n !== 'spine' && !blocked.has(n));
        noted(phone, 'move', await attempt(phone, 'move', { toNodeId: away }, (f) => f.you.nodeId === away));
        continue;
      }

      // Strike the nearest flood-spawn (one hit kills it), then come back to rest.
      const struck = lastStrike.get(phone);
      if (haunt.enemies.length > 0 && (struck === undefined || phone.last.at - struck >= 1_000)) {
        const enemy = haunt.enemies[0];
        const near = new Set([enemy.nodeId, ...neighbours(phone, enemy.nodeId)]);
        if (await walkRoute(phone, near, blocked)) {
          const hit = await attempt(phone, 'strike', { targetId: enemy.id },
            (f) => !f.haunt.enemies.some((e) => e.id === enemy.id));
          if (hit.ok) lastStrike.set(phone, phone.last.at);
          else if (hit.code !== 'COOLDOWN') noted(phone, 'strike', hit);
        }
      }

      // The first idle seat clears a crushed door, unless somebody already is.
      const idle = phones.filter((p) => !p.last.you.downed && !holding(p));
      if (denied && idle[0] === phone && !phones.some((p) => holding(p) === 'leviathan-clear')) {
        const spots = neighbours(phone, denied);
        if (await walkRoute(phone, spots, blocked)) {
          noted(phone, 'beginClear', await attempt(phone, 'beginClear', { nodeId: denied },
            (f) => f.you.hold?.kind === 'leviathan-clear'));
          continue;
        }
      }

      // Seals: one anchor each. A solo hero takes the next open one, a party takes one anchor per seat.
      if (round === 'R3' && haunt.sealsOpen) {
        const open = haunt.anchors.filter((a) => a.active && !a.sealed && !a.denied && a.crushInMs === null);
        const seat = phones.indexOf(phone);
        const anchor = solo ? open[0] : open.find((a) => haunt.anchors.filter((x) => x.active)[seat]?.nodeId === a.nodeId);
        if (anchor && !phones.some((p) => p !== phone && holding(p) === 'leviathan-clear' && solo)) {
          if (await walkRoute(phone, new Set([anchor.nodeId]), blocked)) {
            noted(phone, 'beginSeal', await attempt(phone, 'beginSeal', {}, (f) => f.you.hold?.kind === 'leviathan-seal'));
            continue;
          }
        }
      }

      if (phone.last.you.nodeId !== REST) await walkRoute(phone, new Set([REST]), blocked);
    }
  }
  return refused;
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H3-02 Hunter. Same rules as the Leviathan bot above: every decision is read from frames the seat itself
// received (its own `you`, the public `haunt`, `nodes`, the public roster), every action is a public phone command and
// the clock only moves through `stepClock`. The bot sends NO pose samples, so stillness is never proven and the freeze
// beam can never start: the campaign is the hunt, the mirror and the tags.
export const HUNTER_SCENARIO_ID = 'H3-02.no-more-hiding';
export const MIRROR_COLD_MS = 85_000;
const MIRROR_NODE = 'spine';
const TAG_NODE = 'mouth';

const hopsFrom = (phone, a, b) => route(phone, a, new Set([b]), new Set())?.length ?? Infinity;

export async function stepToward(phone, goal) {
  const path = route(phone, phone.last.you.nodeId, new Set([goal]), new Set());
  if (!path?.length) return { ok: false, code: 'NO_PATH' };
  return attempt(phone, 'move', { toNodeId: path[0] }, (f) => f.you.nodeId === path[0]);
}

// Play one round with `mirror` (seat 0) holding the mirror at spine and `tagger` (seat 1) tagging from mouth, everyone
// else fighting hatchlings. Sidestep every tell in its last 500 ms, as a player on a phone would. `until` stops the
// loop early on a frame predicate (used to freeze a moment of the run for a differential). Returns the refused commands.
export async function playHunterRound(room, phones, round, { limitMs = 305_000, onTick, until } = {}) {
  const [mirror, tagger] = phones;
  const lead = phones[0];
  const began = lead.last.at;
  const refused = [];
  const noted = (phone, type, outcome) => {
    if (!outcome.ok) refused.push(`${phone.name}:${type}:${outcome.code}`);
    return outcome;
  };
  while (lead.last.haunt.phase === round) {
    assert.ok(lead.last.at - began < limitMs, `${round} did not finish in ${limitMs} ms`);
    await stepClock(room, phones);
    if (onTick) await onTick();
    if (until?.(lead.last)) break;
    for (const phone of phones) {
      const { you, haunt } = phone.last;
      if (haunt.phase !== round) break;
      if (you.downed || you.frozen || you.revive) continue;
      const hv = haunt.hunter;
      const aimed = haunt.attacks.filter((a) => a.targetId === phone.id && a.hitInMs <= 500 && a.kind !== 'hunter-beam');
      if (!you.hold && aimed.length) {
        noted(phone, 'sidestep', await attempt(phone, 'sidestep', {},
          (f) => !f.haunt.attacks.some((a) => aimed.some((x) => x.id === a.id))));
        continue;
      }
      if (phone !== mirror) {
        const down = phone.last.players.find((p) => p.id !== phone.id && p.downed && p.connected && hopsFrom(phone, you.nodeId, p.nodeId) <= 1);
        if (down && !you.hold) {
          noted(phone, 'revive', await attempt(phone, 'revive', { targetId: down.id }, (f) => f.you.revive !== null));
          continue;
        }
      }
      const finale = haunt.phase !== 'R1' && hv.present;
      if (finale && phone === mirror) {
        if (you.hold) {
          const lease = phone.last.at + 1_500;
          noted(phone, 'holdAck', await attempt(phone, 'holdAck', { channelId: you.hold.id }, (f) => f.you.hold?.leaseExpiresAt === lease));
        } else if (you.nodeId !== MIRROR_NODE) await stepToward(phone, MIRROR_NODE);
        else if (haunt.mirrorOpensInMs === null) {
          noted(phone, 'beginMirror', await attempt(phone, 'beginMirror', {}, (f) => f.you.hold?.kind === 'mirror'));
        }
        continue;
      }
      if (finale && phone === tagger) {
        const near = hv.revealed && hopsFrom(phone, TAG_NODE, hv.nodeId) <= 1;
        if (you.nodeId === TAG_NODE && near && round === 'R2' && !hv.practiceTagged) {
          noted(phone, 'tagHunter', await attempt(phone, 'tagHunter', { revealId: hv.revealId }, (f) => f.haunt.phase !== round || f.haunt.hunter.practiceTagged));
          continue;
        }
        if (round === 'R3' && hv.revealed && hv.pinned && you.nodeId === TAG_NODE && near && you.tagReadyInMs === 0) {
          const tags = hv.fall?.tags ?? 0;
          noted(phone, 'tagHunter', await attempt(phone, 'tagHunter', { revealId: hv.revealId },
            (f) => f.haunt.phase !== round || (f.haunt.hunter.fall?.tags ?? 0) > tags));
          continue;
        }
        if (round === 'R3' && hv.revealed && !hv.pinned && you.strikeReadyInMs === 0 && you.strikeTargets.includes('hunter')) {
          noted(phone, 'strike', await attempt(phone, 'strike', { targetId: 'hunter' },
            (f) => f.haunt.hunter.hp < hv.hp || f.haunt.hunter.pinned));
          continue;
        }
        const prey = you.strikeTargets.find((t) => t !== 'hunter');
        if (prey && you.strikeReadyInMs === 0) {
          noted(phone, 'strike', await attempt(phone, 'strike', { targetId: prey }, (f) => !f.haunt.enemies.some((e) => e.id === prey)));
        } else if (!prey && you.nodeId !== TAG_NODE) await stepToward(phone, TAG_NODE);
        continue;
      }
      // Everyone else, and everyone before the hunter arrives: strike what is in reach, else chase the nearest hatchling.
      const prey = you.strikeTargets.find((t) => t !== 'hunter');
      if (prey) {
        if (you.strikeReadyInMs === 0) {
          noted(phone, 'strike', await attempt(phone, 'strike', { targetId: prey }, (f) => !f.haunt.enemies.some((e) => e.id === prey)));
        }
        continue;
      }
      if (haunt.phase === 'R3') {
        if (you.nodeId !== MIRROR_NODE) await stepToward(phone, MIRROR_NODE);
        continue;
      }
      const nearest = haunt.enemies.slice().sort((a, b) =>
        hopsFrom(phone, you.nodeId, a.nodeId) - hopsFrom(phone, you.nodeId, b.nodeId))[0];
      if (nearest && hopsFrom(phone, you.nodeId, nearest.nodeId) > 1) await stepToward(phone, nearest.nodeId);
    }
  }
  return refused;
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H1-01 The Darkness. Same rules as the bots above: decisions come from frames the seat received, actions are
// public phone commands, the clock moves only through `stepClock`. `phones[0]` burns anchors; everyone else strikes
// shamblers and stays free within one hop of the burner (the Watcher). A port of the engine test's ordinary player.
export const DARKNESS_SCENARIO_ID = 'H1-01.burn-the-darkness';

const stepAway = (phone, from) => {
  const here = phone.last.you.nodeId;
  const near = (node) => Math.min(...from.map((f) => route(phone, node, new Set([f]), new Set())?.length ?? Infinity));
  const best = [...neighbours(phone, here)].filter((n) => graphOf(phone).has(n)).sort((x, y) => near(y) - near(x) || (x < y ? -1 : 1))[0];
  return best && near(best) >= 2 ? best : null;
};

export async function playDarknessRound(room, phones, round, { limitMs = 305_000, onTick, until } = {}) {
  const lead = phones[0];
  const began = lead.last.at;
  const refused = [];
  const noted = (phone, type, outcome) => {
    if (!outcome.ok) refused.push(`${phone.name}:${type}:${outcome.code}`);
    return outcome;
  };
  const move = (phone, to) => attempt(phone, 'move', { toNodeId: to }, (f) => f.you.nodeId === to);
  const strikeIfAble = async (phone) => {
    const { you } = phone.last;
    const prey = you.strikeTargets[0];
    if (you.hold || !prey || you.strikeReadyInMs !== 0) return false;
    noted(phone, 'strike', await attempt(phone, 'strike', { targetId: prey }, (f) => !f.haunt.enemies.some((e) => e.id === prey)));
    return true;
  };
  while (lead.last.haunt.phase === round) {
    assert.ok(lead.last.at - began < limitMs, `${round} did not finish in ${limitMs} ms`);
    await stepClock(room, phones);
    if (onTick) await onTick();
    if (until?.(lead.last)) break;
    // Watchers act first so the burner sees where they ended up.
    for (const phone of [...phones.slice(1), lead]) {
      const { you, haunt } = phone.last;
      if (haunt.phase !== round) break;
      if (you.downed || you.revive) continue;
      if (you.hold && you.hold.remainingMs === 0) {
        noted(phone, 'finishBurn', await attempt(phone, 'finishBurn', { channelId: you.hold.id }, (f) => f.you.hold === null));
        continue;
      }
      const ack = async () => {
        const lease = phone.last.at + 1_500;
        noted(phone, 'holdAck', await attempt(phone, 'holdAck', { channelId: phone.last.you.hold.id },
          (f) => f.you.hold === null || f.you.hold.leaseExpiresAt === lease));
      };
      const threats = haunt.attacks.filter((a) => a.targetId === phone.id);
      if (threats.length) {
        const soonest = Math.min(...threats.map((a) => a.hitInMs));
        if (you.hold) {
          if (you.hold.remainingMs <= soonest - 500) { await ack(); continue; }
          noted(phone, 'cancel', await attempt(phone, 'cancel', { channelId: you.hold.id }, (f) => f.you.hold === null));
        }
        const from = threats.map((a) => (a.sourceId === 'darkness' ? haunt.darkness.nodeId
          : haunt.enemies.find((e) => e.id === a.sourceId)?.nodeId)).filter(Boolean);
        const away = from.length ? stepAway(phone, from) : null;
        if (away) noted(phone, 'move', await move(phone, away));
        else if (soonest <= 500) {
          noted(phone, 'sidestep', await attempt(phone, 'sidestep', {},
            (f) => !f.haunt.attacks.some((a) => threats.some((t) => t.id === a.id))));
        }
        continue;
      }
      if (you.hold) { await ack(); continue; }
      if (await strikeIfAble(phone)) continue;
      const down = phone.last.players.find((p) => p.id !== phone.id && p.downed && p.connected &&
        (route(phone, you.nodeId, new Set([p.nodeId]), new Set())?.length ?? Infinity) <= 1);
      if (down) {
        noted(phone, 'revive', await attempt(phone, 'revive', { targetId: down.id }, (f) => f.you.revive !== null));
        continue;
      }
      if (phone !== lead) {
        const burner = phone.last.players.find((p) => p.id === lead.id);
        const path = route(phone, you.nodeId, new Set([burner.nodeId]), new Set()) ?? [];
        for (const to of path.slice(0, -1).slice(0, 3)) await move(phone, to);
        continue;
      }
      const wantBurn = (round === 'R3' && haunt.burnedCount < haunt.anchorsRequired) || (round === 'R2' && haunt.burnedCount < 1);
      const dist = (a, b) => route(phone, a, new Set([b]), new Set())?.length ?? Infinity;
      if (wantBurn) {
        const open = haunt.anchors.filter((a) => !a.burned).map((a) => a.nodeId);
        if (open.includes(you.nodeId)) {
          const { nextCheckInMs } = haunt.darkness;
          if (you.burnReadyInMs === 0 && (nextCheckInMs === null || nextCheckInMs >= 5_000)) {
            const begun = await attempt(phone, 'beginBurn', {}, (f) => f.you.hold?.kind === 'burn');
            if (!begun.ok && begun.code !== 'NO_WATCHER') noted(phone, 'beginBurn', begun);
          }
          continue;
        }
        const dark = haunt.darkness.nodeId;
        const goal = open.sort((x, y) => (dark ? dist(y, dark) - dist(x, dark) : 0) || dist(you.nodeId, x) - dist(you.nodeId, y))[0];
        for (const to of (route(phone, you.nodeId, new Set([goal]), new Set()) ?? []).slice(0, 3)) await move(phone, to);
        continue;
      }
      const near = haunt.enemies.slice().sort((a, b) => dist(you.nodeId, a.nodeId) - dist(you.nodeId, b.nodeId))[0];
      if (near && dist(you.nodeId, near.nodeId) > 1) await move(phone, route(phone, you.nodeId, new Set([near.nodeId]), new Set())[0]);
    }
  }
  return refused;
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H8-02 Pharaoh. Same rules as the bots above: frames in, public phone commands out, injected clock.
export const PHARAOH_SCENARIO_ID = 'H8-02.pharaoh-burn';

// One blow with the sword, after the 1000 ms cooldown. A mummy may have walked on; the caller simply looks again.
async function hit(room, phones, phone, targetId, done) {
  await stepClock(room, phones, 1_000);
  return attempt(phone, 'strike', { targetId }, done);
}

// Put down every mummy standing (the seats take turns).
export async function clearMummies(room, phones) {
  let turn = 0;
  while (phones[0].last.haunt.enemies.length > 0) {
    const phone = phones[turn++ % phones.length];
    assert.ok(turn < 60, 'mummies did not fall');
    if (phone.last.you.downed) continue;
    const enemy = phone.last.haunt.enemies[0];
    if (!enemy) return;
    await walk(phone, enemy.nodeId);
    const before = phone.last.haunt.enemies.find((e) => e.id === enemy.id);
    if (!before) continue;
    await hit(room, phones, phone, enemy.id, (f) => (f.haunt.enemies.find((e) => e.id === enemy.id)?.health ?? 0) < before.health);
  }
}

// Carry a torch (taking one from the floor if the bag is empty) to the brazier and hold the light.
export async function lightTorches(room, phones, lighters = phones) {
  for (const phone of lighters) {
    if (phone.last.you.torches.length === 0) {
      const row = phone.last.haunt.floorTorches.find((r) => r.count > 0);
      await walk(phone, row.nodeId);
      const itemId = phone.last.you.nearbyItems[0];
      await phone.command('pickupItem', { itemId }, (f) => f.you.inventory.includes(itemId));
    }
    await walk(phone, 'hall');
  }
  const holds = [];
  for (const phone of lighters) {
    const { itemId } = phone.last.you.torches[0];
    const frame = await phone.command('beginLight', { itemId }, (f) => f.you.hold?.kind === 'pharaoh-light');
    holds.push({ phone, channelId: frame.you.hold.id });
  }
  await sustain(room, 1_500, ...holds);
  for (const { phone, channelId } of holds) await phone.command('finishLight', { channelId }, (f) => f.you.hold === null);
}

export async function beginBurn(phone) {
  const frame = await phone.command('beginBurn', {}, (f) => f.you.hold?.kind === 'pharaoh-burn');
  return { phone, channelId: frame.you.hold.id };
}

// begin -> R1 -> R2 -> R3 -> procession -> stagger. Returns with three lit burners at the Pharaoh, window open.
export async function toPharaohStagger(room, phones) {
  const host = phones[0];
  const sync = () => stepClock(room, phones);
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  await sync();
  await clearMummies(room, phones);
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_1', 'R1 cleared');
  await host.phase('skipBreather', 'R2');
  await sync();
  await lightTorches(room, phones, phones.slice(0, 1));
  for (let guard = 0; guard < 4 && host.last.haunt.phase === 'R2'; guard += 1) {
    await clearMummies(room, phones);
    if (host.last.haunt.enemies.length === 0 && host.last.haunt.phase === 'R2') await sync(); // wave two rises
  }
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_2', 'R2 cleared');
  await host.phase('skipBreather', 'R3');
  await sync();
  for (let guard = 0; host.last.haunt.boss.shrouded; guard += 1) {
    assert.ok(guard < 120, 'the procession never ended');
    await clearMummies(room, phones);
    // Wait for the refill at the brazier, three hops out of the Pharaoh's reach.
    for (const phone of phones) await walk(phone, 'hall');
    if (host.last.haunt.boss.shrouded) await stepClock(room, phones, 2_000);
  }
  await clearMummies(room, phones);
  await lightTorches(room, phones);
  await staggerPharaoh(room, phones);
}

export async function staggerPharaoh(room, phones) {
  const host = phones[0];
  await clearMummies(room, phones);
  for (const phone of phones) await walk(phone, 'mouth');
  await stepClock(room, phones);
  for (let guard = 0; !host.last.haunt.boss.staggered; guard += 1) {
    assert.ok(guard < 6, 'the Pharaoh never fell');
    const phone = phones[guard % phones.length];
    const { hp } = phone.last.haunt.boss;
    await hit(room, phones, phone, 'pharaoh', (f) => f.haunt.boss.hp < hp || f.haunt.boss.staggered);
    await stepClock(room, phones);
  }
}

// All three hold together. A mummy may interrupt: the party puts the mummies down and lights up again.
export async function burnPharaoh(room, phones) {
  const host = phones[0];
  const seen = [];
  for (let round = 0; round < 6; round += 1) {
    if (phones.some((p) => !p.last.you.torches.some((t) => t.litRemainingMs > 6_000))) await lightTorches(room, phones);
    await staggerPharaoh(room, phones);
    const holds = [];
    for (const phone of phones) {
      const begun = await attempt(phone, 'beginBurn', {}, (f) => f.you.hold?.kind === 'pharaoh-burn');
      if (begun.ok) holds.push({ phone, channelId: begun.frame.you.hold.id });
    }
    seen.push(...holds);
    for (let tick = 0; holds.length === 3 && tick < 9; tick += 1) {
      await stepClock(room, phones);
      let alive = true;
      for (const { phone, channelId } of holds) {
        const lease = phone.last.at + 1_500;
        alive &&= (await attempt(phone, 'holdAck', { channelId }, (f) => f.you.hold?.leaseExpiresAt === lease)).ok;
      }
      if (!alive) break;
      const done = await attempt(host, 'finishBurn', { channelId: holds[0].channelId }, (f) => f.haunt.phase === 'COMPLETE');
      if (done.ok) return seen;
    }
    for (const { phone, channelId } of holds) {
      if (phone.last.you.hold) await attempt(phone, 'cancel', { channelId }, (f) => f.you.hold === null);
    }
  }
  assert.fail('the Pharaoh never burned');
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H10-03 Mech. Four ordinary seats: decisions come from public fields only, never from who the traitor is.
export const MECH_SCENARIO_ID = 'finale:H10-03';

async function clearDrones(room, phones, tick) {
  for (let guard = 0; phones[0].last.haunt.enemies.length > 0; guard += 1) {
    assert.ok(guard < 60, 'drones did not fall');
    const phone = phones[guard % phones.length];
    const enemy = phone.last.haunt.enemies[0];
    if (!enemy || phone.last.you.downed) continue;
    await walk(phone, enemy.nodeId);
    if (!phone.last.haunt.enemies.some((e) => e.id === enemy.id && e.nodeId === phone.last.you.nodeId)) continue;
    await tick();
    await tick();
    if (!phone.last.haunt.enemies.some((e) => e.id === enemy.id)) continue;
    await attempt(phone, 'strike', { targetId: enemy.id }, (f) => !f.haunt.enemies.some((e) => e.id === enemy.id && e.health === enemy.health));
  }
}

// begin -> R1 -> R2 -> the three core words -> the anchor. `onTick` sees every clock step before the finishing blow.
export async function winMech(room, phones, onTick = async () => {}) {
  const [a, b, c, d] = phones;
  const host = a;
  const tick = async (ms = 500) => {
    await stepClock(room, phones, ms);
    await onTick();
    for (const phone of phones) {
      const tell = phone.last.haunt.tells.find((t) => t.targetId === phone.id && t.hitInMs <= 500);
      if (tell && !phone.last.you.hold) await attempt(phone, 'sidestep', {}, (f) => !f.haunt.tells.some((t) => t.id === tell.id));
    }
  };
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  await tick();
  await clearDrones(room, phones, tick);
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_1', 'R1 cleared');
  await host.phase('skipBreather', 'R2');
  await tick();
  for (let guard = 0; guard < 4 && host.last.haunt.phase === 'R2'; guard += 1) {
    await clearDrones(room, phones, tick);
    if (host.last.haunt.phase === 'R2' && host.last.haunt.enemies.length === 0) await tick();
  }
  await host.snapshot((f) => f.haunt.phase === 'BREATHER_2', 'R2 cleared');
  await host.phase('skipBreather', 'R3');
  await tick();
  for (let word = 0; word < 3; word += 1) {
    await clearDrones(room, phones, tick);
    // Wait for a vent with room for all three blows.
    for (let guard = 0; !(host.last.haunt.mech.ventRemainingMs >= 3_000); guard += 1) {
      assert.ok(guard < 120, 'the plating never vented');
      for (const phone of phones) await walk(phone, 'hall');
      await tick();
      await clearDrones(room, phones, tick);
    }
    for (const phone of [a, b, c]) {
      await walk(phone, phone.last.haunt.mech.nodeId);
      const { hp } = phone.last.haunt.mech;
      await attempt(phone, 'strike', { targetId: 'mech' }, (f) => f.haunt.mech.hp < hp || f.haunt.mech.fallen);
    }
    await tick();
    assert.equal(host.last.haunt.mech.fallen, true, 'three blows from three seats bring it down');
    await walk(d, 'mouth');
    await walk(a, 'spine');
    await a.command('beginWatch', { targetId: d.id }, (f) => f.you.hold?.kind === 'mech-watch');
    const core = await d.command('beginCore', {}, (f) => f.you.hold?.kind === 'mech-core');
    const holds = [{ phone: a, channelId: a.last.you.hold.id }, { phone: d, channelId: core.you.hold.id }];
    await sustain(room, 3_000, ...holds);
    await onTick();
    await d.command('finishCore', { channelId: holds[1].channelId }, (f) => f.haunt.mech.wordsRemoved === word + 1);
    await tick();
    if (a.last.you.hold) await a.command('cancel', { channelId: a.last.you.hold.id }, (f) => f.you.hold === null);
  }
  for (let round = 0; round < 6; round += 1) {
    await clearDrones(room, phones, tick);
    for (const phone of phones) await walk(phone, 'spine');
    const holds = [];
    for (const phone of phones) {
      const begun = await attempt(phone, 'beginDefuse', {}, (f) => f.you.hold?.kind === 'mech-defuse');
      if (begun.ok) holds.push({ phone, channelId: begun.frame.you.hold.id });
    }
    for (let held = 0; holds.length === 4 && held < 11; held += 1) {
      await tick();
      let alive = true;
      for (const { phone, channelId } of holds) {
        const lease = phone.last.at + 1_500;
        alive &&= (await attempt(phone, 'holdAck', { channelId }, (f) => f.you.hold?.leaseExpiresAt === lease)).ok;
      }
      if (!alive) break;
      const done = await attempt(a, 'finishDefuse', { channelId: holds[0].channelId }, (f) => f.haunt.phase === 'COMPLETE');
      if (done.ok) return;
    }
    for (const { phone, channelId } of holds) {
      if (phone.last.you.hold) await attempt(phone, 'cancel', { channelId }, (f) => f.you.hold === null);
    }
  }
  assert.fail('the anchor never held');
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H4-02 Hanged. One or two ordinary seats that strike, sidestep, revive and cure from their own frames.
export const HANGED_SCENARIO_ID = 'H4-02.noose-cut';

export async function hangedTick(room, phones) {
  await stepClock(room, phones, 500);
  for (const phone of phones) {
    const { you, haunt } = phone.last;
    if (you.downed || you.hold || !['R1', 'R2', 'R3'].includes(haunt.phase)) continue;
    if (haunt.attacks.some((a) => a.targetId === you.id && a.hitInMs <= 500)) {
      await attempt(phone, 'sidestep', {}, (f) => !f.haunt.attacks.some((a) => a.targetId === you.id && a.hitInMs <= 500));
    }
    const fallen = phones.find((p) => p.last.you.downed);
    if (fallen) {
      if (!phone.last.haunt.revives.some((r) => r.reviverId === phone.id)) {
        await walk(phone, fallen.last.you.nodeId);
        await attempt(phone, 'revive', { targetId: fallen.id }, (f) => f.haunt.revives.some((r) => r.reviverId === phone.id));
      }
      continue;
    }
    const enemy = phone.last.haunt.enemies.find((e) => phone.last.haunt.strikeTargets.includes(e.id));
    if (enemy) {
      await attempt(phone, 'strike', { targetId: enemy.id },
        (f) => !f.haunt.enemies.some((e) => e.id === enemy.id && e.health === enemy.health));
    }
  }
}

async function hangedUntil(room, phones, done, label, extra = async () => {}) {
  for (let guard = 0; !done(phones[0].last); guard += 1) {
    assert.ok(guard < 600 && phones[0].last.haunt.phase !== 'FAILED', `${label} never happened`);
    await extra();
    await hangedTick(room, phones);
  }
}

// begin -> R1 -> R2 (drill cure) -> everyone at the noose, waiting until the rope has descended.
export async function toNoose(room, phones) {
  const [host] = phones;
  await host.phase('begin', 'PREP');
  await host.phase('start', 'R1');
  await hangedUntil(room, phones, (f) => f.haunt.phase === 'BREATHER_1', 'R1 clear');
  await host.phase('skipBreather', 'R2');
  await hangedUntil(room, phones, (f) => f.haunt.phase === 'BREATHER_2', 'R2 clear', async () => {
    const id = host.last.haunt.ritual.possessedId;
    if (!id) return;
    const possessed = phones.find((p) => p.id === id);
    const curer = phones.find((p) => p.id !== id);
    if (curer.last.you.downed || possessed.last.you.downed) return;
    await walk(curer, possessed.last.you.nodeId);
    await attempt(curer, 'cure', { targetId: id }, (f) => f.haunt.ritual.possessedId === null);
  });
  for (const phone of phones) await walk(phone, 'hall-fork');
  await host.phase('skipBreather', 'R3');
  await hangedUntil(room, phones, (f) => f.haunt.ritual.noose.lowered, 'the rope descending');
}

// Light, tap, cut and (in a duo) cure, from the lowered rope to COMPLETE.
export async function cutDown(room, phones) {
  const [host] = phones;
  const solo = phones.length === 1;
  const { attemptId, possessedId } = host.last.haunt.ritual;
  const holder = solo ? host : phones.find((p) => p.id === possessedId);
  const cutter = solo ? host : phones.find((p) => p.id !== possessedId);
  const light = await beginHold(holder, 'beginLight', 'hanged-light', 'light', { attemptId });
  await cutter.command('tapNoose', { attemptId }, (f) => f.haunt.ritual.armedBy === cutter.id);
  const holds = [light];
  if (solo) await cutter.command('beginCut', { attemptId }, (f) => f.you.hold?.cutting === true);
  else holds.push(await beginHold(cutter, 'beginCut', 'hanged-cut', 'cut', { attemptId }));
  await sustain(room, 5_000, ...holds);
  if (!solo) await cutter.command('cure', { targetId: possessedId, attemptId }, (f) => f.haunt.ritual.cureTappedAgoMs !== null);
  return cutter.command('finishCut', { channelId: holds.at(-1).channelId, attemptId }, (f) => f.haunt.phase === 'COMPLETE');
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H7-02 Kraken. Same rules: decisions come from each seat's own frames and every action is a public phone
// command. Seats 0 and 1 hold the lights; the others strike, clear crushed doors and take turns throwing the water.
export const KRAKEN_SCENARIO_ID = 'H7-02.kraken-head';
const WINDOW_NODE = 'mouth';
const STOCK = 'hall';

const carried = (phone) => phone.last.you.inventory.length;
const clearAt = (phone, denied) => new Set([...neighbours(phone, denied)]);

export async function krakenTick(room, phones, { onTick, idle } = {}) {
  await stepClock(room, phones);
  if (onTick) await onTick();
  const phase = phones[0].last.haunt.phase;
  for (const [seat, phone] of phones.entries()) {
    const { you, haunt } = phone.last;
    if (haunt.phase !== phase || you.downed) continue;
    const denied = haunt.deniedNode;
    const blocked = new Set([denied].filter(Boolean));
    if (you.hold) {
      const { hold } = you;
      if (hold.kind === 'kraken-clear' && phone.last.at - hold.startedAt >= CLEAR_MS) {
        await attempt(phone, 'finishClear', { channelId: hold.id }, (f) => f.you.hold === null);
        continue;
      }
      if (hold.kind === 'kraken-light' && haunt.window.overlapMs >= haunt.window.needMs && haunt.window.hits >= haunt.window.hitsNeeded) {
        const { burns } = haunt.boss;
        const done = await attempt(phone, 'finishLight', { channelId: hold.id },
          (f) => f.haunt.boss.burns > burns || f.haunt.phase !== phase);
        if (done.ok) continue;
      }
      const lease = phone.last.at + 1_500;
      await attempt(phone, 'holdAck', { channelId: hold.id }, (f) => f.you.hold?.leaseExpiresAt === lease);
      continue;
    }
    if (idle?.(phone, seat)) continue;
    const aimed = haunt.tells.filter((t) => t.targetId === phone.id && t.hitInMs <= 500);
    if (aimed.length) {
      await attempt(phone, 'sidestep', {}, (f) => !f.haunt.tells.some((t) => aimed.some((x) => x.id === t.id)));
    }
    const down = phone.last.players.find((p) => p.downed && p.connected && (p.nodeId === you.nodeId || neighbours(phone, you.nodeId).has(p.nodeId)));
    if (down && !haunt.revives.some((r) => r.reviverId === phone.id)) {
      await attempt(phone, 'revive', { targetId: down.id }, (f) => f.haunt.revives.some((r) => r.reviverId === phone.id));
    }
    if (phone.last.haunt.revives.some((r) => r.reviverId === phone.id)) continue;

    if (denied && !phones.some((p) => p.last.you.hold?.kind === 'kraken-clear') && (seat >= 2 || phase !== 'R3')) {
      if (await walkRoute(phone, clearAt(phone, denied), blocked)) {
        await attempt(phone, 'beginClear', { nodeId: denied }, (f) => f.you.hold?.kind === 'kraken-clear');
        continue;
      }
    }
    if (phase === 'R3' && seat < 2) {
      if (await walkRoute(phone, new Set([WINDOW_NODE]), blocked)) {
        await attempt(phone, 'beginLight', {}, (f) => f.you.hold?.kind === 'kraken-light');
      }
      continue;
    }

    const enemy = haunt.enemies.find((e) => e.stunnedMs === 0);
    if (enemy && await walkRoute(phone, new Set([enemy.nodeId, ...neighbours(phone, enemy.nodeId)]), blocked)) {
      await attempt(phone, 'strike', { targetId: enemy.id }, (f) => !f.haunt.enemies.some((e) => e.id === enemy.id && e.stunnedMs === 0));
    }
    if (phase !== 'R3') continue;

    const view = phone.last.haunt;
    const myTurn = !view.water.resting.includes(phone.id) && phones.filter((p, i) => i >= 2 && !p.last.you.downed &&
      !view.water.resting.includes(p.id))[0] === phone;
    if (carried(phone) === 0) {
      if (await walkRoute(phone, new Set([STOCK]), blocked)) {
        for (const itemId of phone.last.you.nearbyItems.slice(0, 3)) {
          await attempt(phone, 'pickupItem', { itemId }, (f) => f.you.inventory.includes(itemId));
        }
      }
    } else if (myTurn && view.window.lit && view.water.hits < view.water.needed && view.boss.state === 'UP' && !view.deniedNode) {
      if (await walkRoute(phone, new Set([WINDOW_NODE]), blocked)) {
        const { hits } = view.water;
        await attempt(phone, 'throwWater', {}, (f) => f.haunt.water.hits > hits);
      }
    }
  }
}

export async function toKrakenFinale(room, phones) {
  await phones[0].phase('begin', 'PREP');
  await phones[0].phase('start', 'R1');
  for (const [round, breather, next] of [['R1', 'BREATHER_1', 'R2'], ['R2', 'BREATHER_2', 'R3']]) {
    for (let guard = 0; phones[0].last.haunt.phase === round; guard += 1) {
      assert.ok(guard < 500, `${round} did not finish`);
      await krakenTick(room, phones);
    }
    assert.equal(phones[0].last.haunt.phase, breather);
    await phones[0].phase('skipBreather', next);
  }
}

export async function winKraken(room, phones, onTick) {
  await toKrakenFinale(room, phones);
  for (let guard = 0; phones[0].last.haunt.phase === 'R3'; guard += 1) {
    assert.ok(guard < 600, 'R3 did not finish');
    await krakenTick(room, phones, { onTick });
  }
  return phones[0].last;
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H2-02 Shoggoth. Free seats cut down shadows and revive; the Chosen yields while two others touch; then one
// seat speaks the name and holds the mirror while every other seat holds the circle.
export const SHOGGOTH_SCENARIO_ID = 'H2-02.shoggoth-banish';
const HOLD_KINDS = { touch: 'shoggoth-touch', yield: 'shoggoth-yield', circle: 'shoggoth-circle', mirror: 'shoggoth-mirror' };

async function shoggothTick(room, phones, onTick) {
  await stepClock(room, phones);
  if (onTick) await onTick();
  const phase = phones[0].last.haunt.phase;
  for (const phone of phones) {
    const { you, haunt } = phone.last;
    if (haunt.phase !== phase || you.downed) continue;
    const { ritual } = haunt;
    const { attemptId } = ritual;
    if (you.hold) {
      const channelId = you.hold.id;
      if (you.hold.kind === HOLD_KINDS.yield && ritual.cure.creditMs >= ritual.cure.durationMs) {
        const done = await attempt(phone, 'finishCure', { attemptId, channelId }, (f) => f.haunt.ritual.stage === 'banish');
        if (done.ok) continue;
      }
      if (you.hold.kind === HOLD_KINDS.mirror && ritual.creditMs >= ritual.durationMs) {
        const done = await attempt(phone, 'finishMirror', { attemptId, channelId }, (f) => f.haunt.phase === 'COMPLETE');
        if (done.ok) continue;
      }
      const lease = phone.last.at + 1_500;
      await attempt(phone, 'holdAck', { channelId }, (f) => f.you.hold?.leaseExpiresAt === lease);
      continue;
    }
    const aimed = haunt.attacks.filter((a) => a.targetId === phone.id && a.hitInMs <= 500);
    if (aimed.length) {
      await attempt(phone, 'sidestep', {}, (f) => !f.haunt.attacks.some((a) => aimed.some((x) => x.id === a.id)));
    }
    const chosen = ritual.chosenId === phone.id;
    const down = phone.last.players.find((p) => p.downed && p.connected && (p.nodeId === you.nodeId || neighbours(phone, you.nodeId).has(p.nodeId)));
    if (!chosen && down && !haunt.revives.some((r) => r.targetId === down.id)) {
      await attempt(phone, 'revive', { targetId: down.id }, (f) => f.haunt.revives.some((r) => r.reviverId === phone.id));
    }
    if (phone.last.haunt.revives.some((r) => r.reviverId === phone.id)) continue;

    if (phase === 'R3' && ritual.stage === 'possession' && ritual.chosenId) {
      const helpers = phones.filter((p) => p.id !== ritual.chosenId && !p.last.you.downed);
      if (chosen || helpers.indexOf(phone) < ritual.cure.required) {
        if (await walkRoute(phone, new Set([ritual.cure.nodeId]), new Set())) {
          await attempt(phone, chosen ? 'beginYield' : 'beginTouch', { attemptId }, (f) => f.you.hold !== null);
        }
        continue;
      }
    }
    if (phase === 'R3' && ritual.stage === 'banish') {
      const caller = ritual.callerId ? phones.find((p) => p.id === ritual.callerId) : phones[0];
      if (phone === caller) {
        if (await walkRoute(phone, new Set([ritual.mirrorNodeId]), new Set())) {
          if (ritual.step === 'idle') await attempt(phone, 'speakTrueName', { attemptId }, (f) => f.haunt.ritual.step === 'named');
          else if (ritual.circle.complete) await attempt(phone, 'beginMirror', { attemptId }, (f) => f.you.hold !== null);
        }
      } else if (await walkRoute(phone, new Set([ritual.circle.nodeId]), new Set())) {
        await attempt(phone, 'beginCircle', {}, (f) => f.you.hold !== null);
      }
      continue;
    }

    // Free seat: stand at hall (every spawn node's route ends there) and cut down whatever is in reach.
    if (!chosen) {
      // One seat alone never stuns it from four seats, and at 0 vestigial hp such a strike changes nothing, so no frame answers it.
      const [targetId] = phone.last.haunt.strikeTargets.filter((id) => id !== 'shoggoth' || phone.last.shoggoth.hp > 0);
      if (targetId) await attempt(phone, 'strike', { targetId }, (f) => targetId === 'shoggoth' || !f.haunt.enemies.some((e) => e.id === targetId));
      else {
        const [enemy] = phone.last.haunt.enemies;
        await walkRoute(phone, new Set(enemy ? [enemy.nodeId, ...neighbours(phone, enemy.nodeId)] : ['hall']), new Set());
      }
    }
  }
}

export async function winShoggoth(room, phones, onTick) {
  await phones[0].phase('begin', 'PREP');
  await phones[0].phase('start', 'R1');
  for (const [round, breather, next] of [['R1', 'BREATHER_1', 'R2'], ['R2', 'BREATHER_2', 'R3'], ['R3', 'COMPLETE']]) {
    for (let guard = 0; phones[0].last.haunt.phase === round; guard += 1) {
      assert.ok(guard < 600, `${round} did not finish`);
      await shoggothTick(room, phones, onTick);
    }
    assert.equal(phones[0].last.haunt.phase, breather);
    if (next) await phones[0].phase('skipBreather', next);
  }
  return phones[0].last;
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H6-02 Camazotz. Every living phone proves silence before each clock step; seat 0 holds the light under the
// vent and the others keep the bats off it. `sampledAtMs` is a marker the tests search outbound bytes for.
export const CAMAZOTZ_SCENARIO_ID = 'H6-02.light-ritual';
export const SOUND_STAMP = 987654321;

export const sound = (phone, level) => attempt(phone, 'reportSound', { level, sampledAtMs: SOUND_STAMP },
  // A loud sample is never proof, so it leaves no sample age behind.
  (f) => f.you.mic.lastSampleAgeMs === (level === 0 ? 0 : null));

export async function camazotzTick(room, phones, onTick) {
  for (const phone of phones) assert.ok((await sound(phone, 0)).ok);
  await stepClock(room, phones);
  if (onTick) await onTick();
  const phase = phones[0].last.haunt.phase;
  for (const [seat, phone] of phones.entries()) {
    const { you, haunt } = phone.last;
    if (haunt.phase !== phase || !['R1', 'R2', 'R3'].includes(phase) || you.downed) continue;
    const { ritual } = haunt;
    const aimed = haunt.attacks.filter((a) => a.targetId === phone.id && a.hitInMs <= 500);
    if (aimed.length) {
      await attempt(phone, 'sidestep', {}, (f) => !f.haunt.attacks.some((a) => aimed.some((x) => x.id === a.id)));
    }
    if (you.hold) {
      const channelId = you.hold.id;
      if (you.hold.remainingMs === 0) {
        const done = await attempt(phone, 'finishLight', { attemptId: ritual.attemptId, channelId },
          (f) => f.haunt.ritual.banked > ritual.banked || f.haunt.phase !== phase);
        if (done.ok) continue;
      }
      const lease = phone.last.at + 1_500;
      await attempt(phone, 'holdAck', { channelId }, (f) => f.you.hold?.leaseExpiresAt === lease);
      continue;
    }
    const down = phone.last.players.find((p) => p.downed && p.connected && (p.nodeId === you.nodeId || neighbours(phone, you.nodeId).has(p.nodeId)));
    if (down && !haunt.revives.some((r) => r.targetId === down.id)) {
      await attempt(phone, 'revive', { targetId: down.id }, (f) => f.haunt.revives.some((r) => r.reviverId === phone.id));
    }
    if (phone.last.haunt.revives.some((r) => r.reviverId === phone.id)) continue;
    const target = phone.last.haunt.strikeTargets.find((id) => id !== 'camazotz');
    const holder = seat === 0 && phase !== 'R1';
    if (holder) {
      if (you.nodeId !== 'mouth') await walkRoute(phone, new Set(['mouth']), new Set());
      else if (ritual.ventOpen && you.lightReadyInMs === 0 && ritual.banked < ritual.needed) {
        await attempt(phone, 'beginLight', { attemptId: ritual.attemptId }, (f) => f.you.hold !== null);
      } else if (target) await attempt(phone, 'strike', { targetId: target }, (f) => !f.haunt.enemies.some((e) => e.id === target));
    } else if (target) {
      await attempt(phone, 'strike', { targetId: target }, (f) => !f.haunt.enemies.some((e) => e.id === target));
    } else if (you.nodeId !== 'spine') await walkRoute(phone, new Set(['spine']), new Set());
  }
}

// Play rounds until `stop(frame)`; skips the breathers.
export async function playCamazotz(room, phones, stop, onTick) {
  for (let guard = 0; !stop(phones[0].last); guard += 1) {
    const { phase } = phones[0].last.haunt;
    assert.ok(guard < 900 && phase !== 'FAILED', `camazotz stalled or failed in ${phase}`);
    if (phase.startsWith('BREATHER')) await phones[0].phase('skipBreather', phase === 'BREATHER_1' ? 'R2' : 'R3');
    else await camazotzTick(room, phones, onTick);
  }
  return phones[0].last;
}

// ---------------------------------------------------------------------------------------------------------------
// Wave 14 / H3-03 Moult. Ordinary seats: thaw, sidestep, revive, collect the proof, vote, hold the beast off and speak the
// name. Only the ballot reads `you.taken` (the test plays a party that guesses right), so everything before the first
// ballot is played identically whoever was Taken. Every hold length comes from the engine's reply (`completeAt`).
export const MOULT_SCENARIO_ID = 'H3-03.the-moult';
const MOULT_FINISH = { 'moult-evidence': 'finishEvidence', 'moult-thaw': 'finishThaw', 'moult-name': 'finishTrueName' };

export async function moultTick(room, phones, onTick) {
  await stepClock(room, phones);
  if (onTick) await onTick();
  const phase = phones[0].last.haunt.phase;
  for (const [seat, phone] of phones.entries()) {
    if (phone.last.haunt.phase !== phase || !['R1', 'R2', 'R3'].includes(phase) || phone.last.you.downed) continue;
    const { vote } = phone.last.haunt;
    const taken = phones.find((p) => p.last.you.taken);
    if (phase === 'R3' && vote.open && !vote.namedTakenId && taken !== phone && !vote.ballots.some((b) => b.voterId === phone.id)) {
      await attempt(phone, 'voteTaken', { targetId: taken.id, attemptId: vote.attemptId },
        (f) => f.haunt.vote.namedTakenId !== null || f.haunt.vote.ballots.some((b) => b.voterId === phone.id));
    }
    const { you, haunt } = phone.last;
    if (you.frozen) continue;
    const near = (node) => node === you.nodeId || neighbours(phone, you.nodeId).has(node);
    const goTo = (node) => walkRoute(phone, new Set([node]), new Set());

    if (you.hold) {
      const channelId = you.hold.id;
      if (phone.last.at >= you.hold.completeAt) {
        const done = await attempt(phone, MOULT_FINISH[you.hold.kind], { channelId }, (f) => f.you.hold === null || f.haunt.phase !== phase);
        if (done.ok) continue;
      }
      const lease = phone.last.at + 1_500;
      await attempt(phone, 'holdAck', { channelId }, (f) => f.you.hold?.leaseExpiresAt === lease);
      continue;
    }
    if (haunt.revives.some((r) => r.reviverId === phone.id)) continue;
    const aimed = haunt.attacks.filter((a) => a.targetId === phone.id && a.hitInMs <= 500);
    const beamed = haunt.beam?.targetIds.includes(phone.id) && haunt.beam.resolveInMs <= 500;
    if (aimed.length || beamed) {
      await attempt(phone, 'sidestep', {}, (f) => !f.haunt.attacks.some((a) => aimed.some((x) => x.id === a.id)) &&
        !(beamed && f.haunt.beam?.targetIds.includes(phone.id)));
    }
    // The last free seat is the runner: it revives, thaws and hunts while the others work.
    const helper = phones.findLast((p) => !p.last.you.downed && !p.last.you.frozen && !p.last.you.hold);
    const down = phone.last.players.find((p) => p.downed && p.connected);
    if (down && !haunt.revives.some((r) => r.targetId === down.id) && (near(down.nodeId) || helper === phone)) {
      if (near(down.nodeId) || await goTo(down.nodeId)) {
        await attempt(phone, 'revive', { targetId: down.id }, (f) => f.haunt.revives.some((r) => r.reviverId === phone.id));
      }
      continue;
    }
    // Cut down whatever is in reach before picking up any task.
    const prey = phone.last.haunt.strikeTargets.find((t) => t !== 'beast');
    if (prey && (await attempt(phone, 'strike', { targetId: prey }, (f) => !f.haunt.enemies.some((e) => e.id === prey))).ok) continue;
    const frozen = phone.last.players.find((p) => p.frozen && p.connected);
    if (frozen && helper === phone && !phones.some((p) => p.last.you.hold?.kind === 'moult-thaw')) {
      if (await goTo(frozen.nodeId)) await attempt(phone, 'beginThaw', { targetId: frozen.id }, (f) => f.you.hold !== null);
      continue;
    }
    const staged = haunt.evidence.pieces.filter((p) => p.state === 'STAGED');
    const banish = phase === 'R3' && haunt.vote.namedTakenId !== null;
    if (phase === 'R3' && seat < 3 && staged.length) {
      const { nodeId } = staged[seat % staged.length];
      if (await goTo(nodeId)) await attempt(phone, 'beginEvidence', {}, (f) => f.you.hold !== null);
      continue;
    }
    if (banish) {
      if (you.nodeId !== 'spine') await goTo('spine');
      const { beast } = phone.last;
      const gathered = phone.last.players.every((p) => p.downed || !p.connected || (p.nodeId === 'spine' && !p.frozen));
      if (gathered && seat !== 0 && !beast.suppressed && phone.last.haunt.strikeTargets.includes('beast')) {
        await attempt(phone, 'strike', { targetId: 'beast' }, (f) => f.haunt.phase !== phase || f.beast.hp < beast.hp || f.beast.suppressed);
        continue;
      }
      if (gathered && seat === 0 && beast.suppressed && phone.last.haunt.finale.holderIds.length === 0) {
        await attempt(phone, 'beginTrueName', {}, (f) => f.you.hold !== null);
        continue;
      }
    }
    if (!banish) {
      const [enemy] = phone.last.haunt.enemies;
      await walkRoute(phone, new Set(enemy ? [enemy.nodeId, ...neighbours(phone, enemy.nodeId)] : ['hall']), new Set());
    }
  }
}

export async function winMoult(room, phones, onTick) {
  await phones[0].phase('begin', 'PREP');
  await phones[0].phase('start', 'R1');
  for (let guard = 0; phones[0].last.haunt.phase !== 'COMPLETE'; guard += 1) {
    const { phase } = phones[0].last.haunt;
    assert.ok(guard < 900 && phase !== 'FAILED', `moult stalled or failed in ${phase}: ${phones[0].last.beast.outcome}`);
    if (phase.startsWith('BREATHER')) await phones[0].phase('skipBreather', phase === 'BREATHER_1' ? 'R2' : 'R3');
    else await moultTick(room, phones, onTick);
  }
  return phones[0].last;
}
