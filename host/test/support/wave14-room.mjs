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
