'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const fixture = require('./fixture.js');
const { buildGraph } = require('./engine.js');
const { hauntMath } = require('../../sim/haunt-math/hauntMath.js');
const {
  GAME_TYPES,
  DEFAULT_HAUNT_GAME_TYPE,
  isGameLegal,
  resolveGameType,
  createGameTypeOverlay,
} = require('./game-types.js');

function makeGraph() {
  return buildGraph(fixture.NODES);
}

// ---- 1. Metadata, constants & purity ----

test('exports all 11 locked GAME_TYPES and DEFAULT_HAUNT_GAME_TYPE', () => {
  assert.equal(GAME_TYPES.length, 11);
  const expected = [
    [0, 'hide_and_seek', 'Hide and Seek / Prop Hunt', 1],
    [1, 'sardines', 'Sardines', 3],
    [2, 'duck_duck_goose', 'Duck Duck Goose', 4],
    [3, 'freeze_tag', 'Freeze Tag', 3],
    [4, 'zombie_lava', 'Zombie Tag / Floor is Lava', 1],
    [5, 'scavenger_hunt', 'Scavenger Hunt', 1],
    [6, 'obstacle_trap', 'Obstacle Trap', 1],
    [7, 'spreading_gas', 'Spreading Gas', 2],
    [8, 'tag', 'Tag', 2],
    [9, 'mafia', 'Mafia / Among Us', 4],
    [10, 'red_light_green_light', 'Red Light Green Light', 1],
  ];
  for (const [index, id, name, minPlayers] of expected) {
    const gt = GAME_TYPES[index];
    assert.equal(gt.index, index);
    assert.equal(gt.id, id);
    assert.equal(gt.name, name);
    assert.equal(gt.minPlayers, minPlayers);
    assert.equal(typeof gt.arInputSummary, 'string');
    assert.ok(gt.arInputSummary.length > 10);
  }

  assert.deepEqual(DEFAULT_HAUNT_GAME_TYPE, {
    minotaur: 'scavenger_hunt',
    dracula: 'hide_and_seek',
    queen: 'freeze_tag',
    talos: 'obstacle_trap',
    golem: 'red_light_green_light',
    drowned: 'spreading_gas',
    clown: 'tag',
    werewolf: 'sardines',
    cerberus: 'zombie_lava',
    fairy: 'mafia',
    demon: 'red_light_green_light',
    troll: 'scavenger_hunt',
    guardian: 'obstacle_trap',
    flood: 'zombie_lava',
    brute: 'hide_and_seek',
    sage: 'scavenger_hunt',
    llorona: 'scavenger_hunt',
    leviathan: 'scavenger_hunt',
    hunter: 'scavenger_hunt',
    darkness: 'zombie_lava',
    pharaoh: 'scavenger_hunt',
    mech: 'scavenger_hunt',
    hanged: 'scavenger_hunt',
    kraken: 'scavenger_hunt',
    shoggoth: 'scavenger_hunt',
    camazotz: 'scavenger_hunt',
    moult: 'scavenger_hunt',
    'star-spawn': 'scavenger_hunt',
    lamp: 'scavenger_hunt',
    'deep-one': 'scavenger_hunt',
    mimic: 'scavenger_hunt',
    spitter: 'scavenger_hunt',
    'crimson-jack': 'scavenger_hunt',
    scarecrow: 'scavenger_hunt',
  });
  assert.equal(DEFAULT_HAUNT_GAME_TYPE.clown, 'tag');
  assert.equal(DEFAULT_HAUNT_GAME_TYPE.werewolf, 'sardines');
  assert.equal(DEFAULT_HAUNT_GAME_TYPE.cerberus, 'zombie_lava');
  assert.equal(DEFAULT_HAUNT_GAME_TYPE.fairy, 'mafia');
  assert.equal(DEFAULT_HAUNT_GAME_TYPE.demon, 'red_light_green_light');
  assert.equal(DEFAULT_HAUNT_GAME_TYPE.troll, 'scavenger_hunt');
});

test('Wave 13 and 14 defaults work for solo and full parties without fallback or auto-walk', () => {
  for (const hauntType of ['guardian', 'flood', 'brute', 'sage', 'llorona', 'leviathan', 'hunter', 'darkness', 'pharaoh', 'mech', 'hanged', 'kraken', 'shoggoth', 'camazotz', 'moult', 'star-spawn', 'lamp', 'deep-one', 'mimic', 'spitter', 'crimson-jack', 'scarecrow']) {
    for (const playerCount of [1, 2, 8]) {
      const resolved = resolveGameType({ hauntType, playerCount, allowSoloFallback: false });
      assert.equal(resolved.gameTypeId, DEFAULT_HAUNT_GAME_TYPE[hauntType]);
      assert.equal(resolved.walked, false);
    }
  }
});

test('game-types.js is pure: zero Date.now and zero Math.random', () => {
  const src = fs.readFileSync(path.join(__dirname, 'game-types.js'), 'utf8');
  assert.equal(/\bDate\.now\s*\(/.test(src), false, 'must not call Date.now()');
  assert.equal(/\bMath\.random\s*\(/.test(src), false, 'must not call Math.random()');
});

// ---- 2. Haunt Math V2 & player-count gate walking ----

test('Haunt Math V2 matches sim/haunt-math/hauntMath.js across residues and player counts', () => {
  // Worked example S=98
  const worked = resolveGameType({ requestedGameType: 'auto', sumS: 98, playerCount: 1 });
  assert.equal(worked.source, 'haunt_math_v2');
  assert.equal(worked.genre, 10);
  assert.equal(worked.archetypeIndex, 8);
  assert.equal(worked.gameIndex, 0);
  assert.equal(worked.gameTypeId, 'hide_and_seek');
  assert.equal(worked.walked, false);

  // Exact parity against hauntMath.js across a full 11 * 12 * 11 = 1452 period for player counts 1..4
  const seenGenres = new Set();
  const seenArchetypes = new Set();
  const seenGames4p = new Set();

  for (let s = 0; s < 1452; s += 7) {
    for (const pc of [1, 2, 3, 4]) {
      const ref = hauntMath(s, pc);
      const got = resolveGameType({ requestedGameType: 'haunt_math', sumS: s, playerCount: pc });
      assert.equal(got.source, 'haunt_math_v2');
      assert.equal(got.genre, ref.genre);
      assert.equal(got.archetypeIndex, ref.archetypeIndex);
      assert.equal(got.gameIndex, ref.game);
      assert.equal(got.gameName, ref.gameName);
      assert.equal(got.walked, ref.walked);
      assert.equal(got.walkLog, ref.walkLog);
      if (pc === 4) {
        seenGenres.add(got.genre);
        seenArchetypes.add(got.archetypeIndex);
        seenGames4p.add(got.gameIndex);
      }
    }
  }

  // Verify full residue coverage across all 11 genres, 12 archetypes, 11 games
  assert.equal(seenGenres.size, 11);
  assert.equal(seenArchetypes.size, 12);
  assert.equal(seenGames4p.size, 11);
});

test('Haunt Math V2 player-count gate walking covers all 11 games and solo Slasher exception', () => {
  // game 7 (spreading_gas) + genre 0 (Slasher) at 1 player -> legal!
  // G = 7 * 132 + 0 = 924 -> genre = 924 mod 11 = 0, game = floor(924/132) mod 11 = 7
  const soloSlasherGas = resolveGameType({ requestedGameType: 'auto', sumS: 924, playerCount: 1 });
  assert.equal(soloSlasherGas.genre, 0);
  assert.equal(soloSlasherGas.gameIndex, 7);
  assert.equal(soloSlasherGas.gameTypeId, 'spreading_gas');
  assert.equal(soloSlasherGas.walked, false);

  // game 7 (spreading_gas) + genre 1 (Zombies) at 1 player -> walks +3 mod 11 to 10 (red_light_green_light)
  const soloZombieGas = resolveGameType({ requestedGameType: 'auto', sumS: 925, playerCount: 1 });
  assert.equal(soloZombieGas.genre, 1);
  assert.equal(soloZombieGas.gameIndex, 10);
  assert.equal(soloZombieGas.gameTypeId, 'red_light_green_light');
  assert.equal(soloZombieGas.walked, true);
  assert.match(soloZombieGas.walkLog, /walked \+3 mod 11 from 7 to 10/);

  // Explicit request validation & walking
  assert.throws(() => resolveGameType({ requestedGameType: 'not_a_game' }), /unknown requestedGameType/);

  const walkedMafia = resolveGameType({ requestedGameType: 'mafia', playerCount: 2 });
  assert.equal(walkedMafia.gameTypeId, 'red_light_green_light');
  assert.equal(walkedMafia.walked, true);

  const forcedMafia = resolveGameType({ requestedGameType: 'mafia', playerCount: 2, enforcePlayerGate: false });
  assert.equal(forcedMafia.gameTypeId, 'mafia');
  assert.equal(forcedMafia.walked, false);

  // Haunt defaults with allowSoloFallback
  const soloDrowned = resolveGameType({ hauntType: 'drowned', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloDrowned.gameTypeId, 'spreading_gas');
  assert.equal(soloDrowned.walked, false);

  const soloQueen = resolveGameType({ hauntType: 'queen', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloQueen.gameTypeId, 'freeze_tag');
  assert.equal(soloQueen.walked, false);

  const soloClown = resolveGameType({ hauntType: 'clown', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloClown.gameTypeId, 'tag');
  assert.equal(soloClown.walked, false);

  const soloWerewolf = resolveGameType({ hauntType: 'werewolf', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloWerewolf.gameTypeId, 'sardines');
  assert.equal(soloWerewolf.walked, false);

  const soloCerberus = resolveGameType({ hauntType: 'cerberus', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloCerberus.gameTypeId, 'zombie_lava');
  assert.equal(soloCerberus.walked, false);

  const soloFairy = resolveGameType({ hauntType: 'fairy', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloFairy.gameTypeId, 'mafia');
  assert.equal(soloFairy.walked, false);

  const soloDemon = resolveGameType({ hauntType: 'demon', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloDemon.gameTypeId, 'red_light_green_light');
  assert.equal(soloDemon.walked, false);

  const soloTroll = resolveGameType({ hauntType: 'troll', playerCount: 1, allowSoloFallback: true });
  assert.equal(soloTroll.gameTypeId, 'scavenger_hunt');
  assert.equal(soloTroll.walked, false);

  // Verify isGameLegal directly
  assert.equal(isGameLegal(7, 0, 1), true);
  assert.equal(isGameLegal(7, 3, 1), false);
  assert.equal(isGameLegal(9, 0, 3), false);
  assert.equal(isGameLegal(9, 0, 4), true);
  assert.equal(isGameLegal(2, 0, 3), false);
  assert.equal(isGameLegal(2, 0, 4), true);
  assert.equal(isGameLegal(1, 0, 2), false);
  assert.equal(isGameLegal(1, 0, 3), true);
});

// ---- 3. Determinism & Pause/Freeze ----

test('seeded determinism produces identical state and event streams across instances', () => {
  function runScenario() {
    const ov = createGameTypeOverlay({
      gameType: 'zombie_lava',
      graph: makeGraph(),
      seed: 42,
      nowMs: 0,
      playerIds: ['p1', 'p2'],
    });
    const events = [];
    events.push(...ov.advanceTo(4000, { active: true }));
    const erupting = ov.getPublicState().lavaNodes;
    ov.onPlayerMoved('p1', 'hall', erupting[0], 4100);
    events.push(...ov.advanceTo(6100, { active: true }));
    events.push(...ov.advanceTo(14500, { active: true }));
    return { events, pub: ov.getPublicState(), v1: ov.getViewerState('p1') };
  }

  assert.deepEqual(runScenario(), runScenario());
});

test('advanceTo freezes cleanly during LOBBY/inactive and hostPaused', () => {
  const ov = createGameTypeOverlay({
    gameType: 'red_light_green_light',
    graph: makeGraph(),
    seed: 7,
    nowMs: 0,
    playerIds: ['p1'],
  });

  // 10s in LOBBY (active: false) -> light timer MUST stay at 7000ms GREEN
  assert.deepEqual(ov.advanceTo(10000, { active: false }), []);
  assert.equal(ov.getPublicState().active, false);
  assert.equal(ov.getPublicState().lightState, 'GREEN');
  assert.equal(ov.getPublicState().lightRemainingMs, 7000);

  // Start active at 10000, advance 9000ms -> enters RED at 19000 with 4000ms left
  ov.advanceTo(10000, { active: true });
  ov.advanceTo(19000, { active: true });
  assert.equal(ov.getPublicState().lightState, 'RED');
  assert.equal(ov.getPublicState().lightRemainingMs, 4000);

  // Pause at 19000 -> move wildly during 15s pause -> zero events & timer stays frozen at 4000ms
  ov.advanceTo(19000, { active: true, paused: true });
  ov.onPlayerPoseMotion('p1', { speedMps: 2.5, nodeChanged: true }, 25000);
  assert.deepEqual(ov.advanceTo(34000, { active: true, paused: true }), []);
  assert.equal(ov.getPublicState().active, false);
  assert.equal(ov.getPublicState().lightState, 'RED');
  assert.equal(ov.getPublicState().lightRemainingMs, 4000);

  // Unpause at 34000 while still -> stale paused motion does NOT hit player
  ov.onPlayerPoseMotion('p1', { speedMps: 0.0, nodeChanged: false }, 34000);
  const unpauseEvents = ov.advanceTo(34500, { active: true, paused: false });
  assert.equal(unpauseEvents.filter((e) => e.type === 'red-light-caught').length, 0);
  assert.equal(ov.getPublicState().lightRemainingMs, 3500);
});

// ---- 4. B0: Hide and Seek / Prop Hunt ----

test('B0 hide_and_seek: 2000ms stillness auto-conceals; movement >0.35 m/s or node change breaks concealment', () => {
  const ov = createGameTypeOverlay({
    gameType: 'hide_and_seek',
    graph: makeGraph(),
    seed: 1,
    nowMs: 0,
    playerIds: ['p1'],
  });

  ov.advanceTo(0, { active: true });
  ov.onPlayerPoseMotion('p1', { speedMps: 0.10, isStill: true }, 0);

  // 1500ms -> not yet concealed, dwellProgress = 0.75
  ov.advanceTo(1500, { active: true });
  assert.equal(ov.getViewerState('p1').you.concealed, false);
  assert.equal(ov.getViewerState('p1').you.dwellProgress, 0.75);

  // 2000ms -> concealed!
  const concealEvents = ov.advanceTo(2000, { active: true });
  assert.ok(concealEvents.some((e) => e.type === 'player-concealed' && e.playerId === 'p1'));
  assert.deepEqual(ov.getPublicState().concealedPlayerIds, ['p1']);
  assert.equal(ov.getViewerState('p1').you.concealed, true);

  // Small shift within tolerance (0.25 <= 0.35) keeps concealment
  ov.onPlayerPoseMotion('p1', { speedMps: 0.25, isStill: false }, 2500);
  const holdEvents = ov.advanceTo(2500, { active: true });
  assert.equal(holdEvents.length, 0);
  assert.equal(ov.getViewerState('p1').you.concealed, true);

  // Moving > 0.35 m/s breaks concealment
  ov.onPlayerPoseMotion('p1', { speedMps: 0.50, isStill: false }, 3000);
  const breakEvents = ov.advanceTo(3000, { active: true });
  assert.ok(breakEvents.some((e) => e.type === 'concealment-broken' && e.playerId === 'p1'));
  assert.deepEqual(ov.getPublicState().concealedPlayerIds, []);
  assert.equal(ov.getViewerState('p1').you.concealed, false);

  // Re-conceal then break via nodeChanged
  ov.onPlayerPoseMotion('p1', { speedMps: 0.05, isStill: true }, 3000);
  ov.advanceTo(5000, { active: true });
  assert.equal(ov.getViewerState('p1').you.concealed, true);
  ov.onPlayerMoved('p1', 'hall', 'corner-a', 5200);
  const moveBreak = ov.advanceTo(5200, { active: true });
  assert.ok(moveBreak.some((e) => e.type === 'concealment-broken' && e.reason === 'node-changed'));
  assert.equal(ov.getViewerState('p1').you.concealed, false);
});

// ---- 5. B1: Sardines ----

test('B1 sardines: 3p hidden hider and solo hidden anchor fallback huddle after 2000ms steady dwell', () => {
  // 3-player mode
  const ov = createGameTypeOverlay({
    gameType: 'sardines',
    graph: makeGraph(),
    seed: 11,
    nowMs: 0,
  });
  ov.syncPlayers([
    { id: 'p1', nodeId: 'hall', connected: true },
    { id: 'p2', nodeId: 'corner-a', connected: true },
    { id: 'p3', nodeId: 'mouth', connected: true },
  ], 0);
  ov.advanceTo(0, { active: true });

  const anchor = ov.getPublicState().sardinesAnchorId;
  assert.ok(anchor, 'sardinesAnchorId should be selected');

  // Move all players to the anchor node and hold steady for 2000ms
  for (const id of ['p1', 'p2', 'p3']) {
    ov.onPlayerMoved(id, null, anchor, 100);
    ov.onPlayerPoseMotion(id, { speedMps: 0.05, isStill: true }, 100);
  }
  ov.advanceTo(100, { active: true });
  const events = ov.advanceTo(2100, { active: true });
  const joined = events.filter((e) => e.type === 'sardines-joined');
  assert.equal(joined.length, 2, 'both non-hider teammates should join the huddle');
  assert.ok(events.some((e) => e.type === 'sardines-complete'));
  assert.equal(ov.getPublicState().foundBy.length, 2);

  // Solo fallback mode
  const solo = createGameTypeOverlay({
    gameType: 'sardines',
    graph: makeGraph(),
    seed: 3,
    nowMs: 0,
    playerIds: ['solo1'],
    allowSoloFallback: true,
  });
  solo.advanceTo(0, { active: true });
  const soloAnchor = solo.getPublicState().sardinesAnchorId;
  assert.ok(soloAnchor && soloAnchor !== 'hall');
  solo.onPlayerMoved('solo1', 'hall', soloAnchor, 500);
  solo.onPlayerPoseMotion('solo1', { speedMps: 0.0, isStill: true }, 500);
  solo.advanceTo(500, { active: true });
  const soloEvents = solo.advanceTo(2500, { active: true });
  assert.ok(soloEvents.some((e) => e.type === 'sardines-joined' && e.playerId === 'solo1'));
});

// ---- 6. B2: Duck Duck Goose ----

test('B2 duck_duck_goose: picks goose every 15000ms; safe arrival clears, 8000ms timeout deals 15 HP', () => {
  const ov = createGameTypeOverlay({
    gameType: 'duck_duck_goose',
    graph: makeGraph(),
    seed: 5,
    nowMs: 0,
    playerIds: ['p1', 'p2', 'p3', 'p4'],
  });

  ov.advanceTo(0, { active: true });
  const pick1 = ov.advanceTo(15000, { active: true });
  const sel1 = pick1.find((e) => e.type === 'goose-selected');
  assert.ok(sel1);
  assert.equal(ov.getPublicState().gooseTargetId, sel1.gooseTargetId);
  assert.ok(sel1.gooseSafeNodeId && sel1.gooseSafeNodeId !== 'hall', 'safe node must be >= 1 hop away');
  assert.equal(ov.getViewerState(sel1.gooseTargetId).you.isGoose, true);

  // Reach safe node before 8000ms -> goose-safe
  ov.onPlayerMoved(sel1.gooseTargetId, 'hall', sel1.gooseSafeNodeId, 18000);
  const safeEvents = ov.advanceTo(18000, { active: true });
  assert.ok(safeEvents.some((e) => e.type === 'goose-safe' && e.playerId === sel1.gooseTargetId));
  assert.equal(ov.getPublicState().gooseTargetId, null);

  // Next goose at 30000ms -> fail to reach safe node within 8000ms -> goose-caught (15 HP)
  const pick2 = ov.advanceTo(30000, { active: true });
  const sel2 = pick2.find((e) => e.type === 'goose-selected');
  assert.ok(sel2);
  const caughtEvents = ov.advanceTo(38000, { active: true });
  const caught = caughtEvents.find((e) => e.type === 'goose-caught');
  assert.ok(caught);
  assert.equal(caught.playerId, sel2.gooseTargetId);
  assert.equal(caught.damage, 15);
});

// ---- 7. B3: Freeze Tag ----

test('B3 freeze_tag: tagFreeze freezes, movement emits drift warning, teammate 2500ms dwell auto-thaws', () => {
  const ov = createGameTypeOverlay({
    gameType: 'freeze_tag',
    graph: makeGraph(),
    seed: 2,
    nowMs: 0,
  });
  ov.syncPlayers([
    { id: 'p1', nodeId: 'spine', connected: true },
    { id: 'p2', nodeId: 'hall', connected: true },
    { id: 'p3', nodeId: 'corner-a', connected: true },
  ], 0);
  ov.advanceTo(0, { active: true });

  const res = ov.tagFreeze('p1', 1000);
  assert.equal(res.ok, true);
  assert.deepEqual(ov.getPublicState().frozenPlayerIds, ['p1']);
  assert.equal(ov.getViewerState('p1').you.frozen, true);

  // Moving while frozen triggers frozen-drift-warning
  ov.onPlayerPoseMotion('p1', { speedMps: 0.6 }, 1200);
  const warnEvents = ov.advanceTo(1200, { active: true });
  assert.ok(warnEvents.some((e) => e.type === 'frozen-drift-warning' && e.playerId === 'p1'));

  // Teammate p2 moves to p1's node ('spine') and dwells for 2500ms
  ov.onPlayerPoseMotion('p1', { speedMps: 0.0 }, 1500);
  ov.onPlayerMoved('p2', 'hall', 'spine', 1500);
  ov.advanceTo(1500, { active: true });
  ov.advanceTo(3500, { active: true }); // 2000ms -> still frozen
  assert.equal(ov.getViewerState('p1').you.frozen, true);

  const thawEvents = ov.advanceTo(4000, { active: true }); // 2500ms -> auto-thaw!
  assert.ok(thawEvents.some((e) => e.type === 'freeze-thawed' && e.playerId === 'p1' && e.thawedBy === 'p2'));
  assert.deepEqual(ov.getPublicState().frozenPlayerIds, []);
  assert.equal(ov.getViewerState('p1').you.frozen, false);
});

// ---- 8. B4: Zombie Tag / Floor is Lava ----

test('B4 zombie_lava: 4s/6s/4s lava cycle ticks 10 HP every 2s; downed players turn zombie and infect on contact', () => {
  const ov = createGameTypeOverlay({
    gameType: 'zombie_lava',
    graph: makeGraph(),
    seed: 9,
    nowMs: 0,
  });
  ov.syncPlayers([
    { id: 'p1', nodeId: 'hall', connected: true, downed: false },
    { id: 'p2', nodeId: 'corner-a', connected: true, downed: false },
  ], 0);
  ov.advanceTo(0, { active: true });

  // Initially in telegraph (4000ms) -> 2 non-start nodes telegraphed, 0 erupting
  assert.equal(ov.getPublicState().lavaPhase, 'telegraph');
  assert.equal(ov.getPublicState().lavaNodes.length, 0);
  assert.equal(ov.getPublicState().telegraphNodes.length, 2);
  assert.equal(ov.getPublicState().telegraphNodes.includes('hall'), false);

  // Move p1 onto one of the telegraphed lava nodes before eruption
  const lavaNode = ov.getPublicState().telegraphNodes[0];
  ov.onPlayerMoved('p1', 'hall', lavaNode, 2000);
  const preErupt = ov.advanceTo(3999, { active: true });
  assert.equal(preErupt.filter((e) => e.type === 'lava-burn').length, 0);

  // Erupt at 4000ms -> 6000ms duration -> staying for 4000ms yields 2 burn ticks of 10 HP each
  ov.advanceTo(4000, { active: true });
  assert.equal(ov.getPublicState().lavaPhase, 'erupting');
  assert.equal(ov.getViewerState('p1').you.inHazard, true);

  const burnEvents = ov.advanceTo(8000, { active: true });
  const burns = burnEvents.filter((e) => e.type === 'lava-burn' && e.playerId === 'p1');
  assert.equal(burns.length, 2);
  assert.equal(burns[0].damage, 10);

  // Cools at 10000ms
  ov.advanceTo(10000, { active: true });
  assert.equal(ov.getPublicState().lavaPhase, 'cool');
  assert.equal(ov.getPublicState().lavaNodes.length, 0);

  // Down p1 -> turns zombie -> shares node with p2 -> infects p2
  ov.syncPlayers([
    { id: 'p1', nodeId: 'corner-a', connected: true, downed: true },
    { id: 'p2', nodeId: 'corner-a', connected: true, downed: false },
  ], 10500);
  const zEvents = ov.advanceTo(10500, { active: true });
  assert.ok(zEvents.some((e) => e.type === 'zombie-turned' && e.playerId === 'p1'));
  assert.ok(zEvents.some((e) => e.type === 'zombie-infected' && e.playerId === 'p2' && e.infectedBy === 'p1'));
  assert.deepEqual(ov.getPublicState().zombiePlayerIds, ['p1', 'p2']);
  assert.equal(ov.getViewerState('p2').you.isZombie, true);
});

// ---- 9. B5: Scavenger Hunt ----

test('B5 scavenger_hunt: spawns 3 playable clue anchors and auto-collects each after 1500ms steady dwell', () => {
  const ov = createGameTypeOverlay({
    gameType: 'scavenger_hunt',
    graph: makeGraph(),
    seed: 13,
    nowMs: 0,
    playerIds: ['p1'],
  });
  ov.advanceTo(0, { active: true });
  const clues = ov.getPublicState().relicNodes.slice();
  assert.equal(clues.length, 3);

  let clock = 0;
  let allEvents = [];
  for (const clueNode of clues) {
    clock += 200;
    ov.onPlayerMoved('p1', null, clueNode, clock);
    ov.onPlayerPoseMotion('p1', { speedMps: 0.05, isStill: true }, clock);
    ov.advanceTo(clock, { active: true });
    clock += 1500;
    allEvents.push(...ov.advanceTo(clock, { active: true }));
  }

  const collected = allEvents.filter((e) => e.type === 'relic-collected');
  assert.equal(collected.length, 3);
  assert.ok(allEvents.some((e) => e.type === 'scavenger-complete'));
  assert.deepEqual(ov.getPublicState().relicNodes, []);
});

// ---- 10. B6: Obstacle Trap ----

test('B6 obstacle_trap: arms 2 traps every 10s; triggers 15 HP unless sidestep or crouch within 1500ms', () => {
  const ov = createGameTypeOverlay({
    gameType: 'obstacle_trap',
    graph: makeGraph(),
    seed: 19,
    nowMs: 0,
  });
  ov.syncPlayers([
    { id: 'p1', nodeId: 'hall', connected: true },
    { id: 'p2', nodeId: 'hall', connected: true },
    { id: 'p3', nodeId: 'hall', connected: true },
  ], 0);
  ov.advanceTo(0, { active: true });

  const [trapA, trapB] = ov.getPublicState().telegraphNodes;
  assert.ok(trapA && trapB);

  // Move p1 (no evade), p2 (sidestep within 1500ms), p3 (crouch within 1500ms) onto trap nodes
  ov.onPlayerMoved('p1', 'hall', trapA, 1500);
  ov.onPlayerMoved('p2', 'hall', trapA, 1500);
  ov.onPlayerMoved('p3', 'hall', trapB, 1500);
  ov.advanceTo(1500, { active: true });

  // p2 sidesteps at 1800ms (700ms before arm at 2500ms); p3 crouches at 2000ms (500ms before arm)
  ov.onPlayerPoseMotion('p2', { lateralImpulse: 0.50 }, 1800);
  ov.onPlayerPoseMotion('p3', { verticalDipM: 0.30 }, 2000);

  // Arms at 2500ms
  const armEvents = ov.advanceTo(2500, { active: true });
  assert.equal(ov.getPublicState().trapPhase, 'armed');
  assert.equal(ov.getPublicState().trapNodes.length, 2);

  const hit1 = armEvents.find((e) => e.type === 'trap-triggered' && e.playerId === 'p1');
  assert.ok(hit1);
  assert.equal(hit1.damage, 15);

  const evade2 = armEvents.find((e) => e.type === 'trap-evaded' && e.playerId === 'p2');
  assert.ok(evade2);
  assert.equal(evade2.evadeType, 'sidestep');

  const evade3 = armEvents.find((e) => e.type === 'trap-evaded' && e.playerId === 'p3');
  assert.ok(evade3);
  assert.equal(evade3.evadeType, 'crouch');

  // Disarms at 7500ms, next telegraph cycle starts at 10000ms
  ov.advanceTo(7500, { active: true });
  assert.equal(ov.getPublicState().trapPhase, 'cool');
  assert.equal(ov.getPublicState().trapNodes.length, 0);

  ov.advanceTo(10000, { active: true });
  assert.equal(ov.getPublicState().trapPhase, 'telegraph');
});

// ---- 11. B7: Spreading Gas ----

test('B7 spreading_gas: BFS-spreads every 12s up to half graph, ticks 8 HP / 2.5s, vents 1 ring on 3s dwell', () => {
  const ov = createGameTypeOverlay({
    gameType: 'spreading_gas',
    graph: makeGraph(),
    seed: 4,
    nowMs: 0,
    playerIds: ['p1', 'p2'],
  });
  ov.advanceTo(0, { active: true });

  const initialGas = ov.getPublicState().gasNodes;
  assert.equal(initialGas.length, 1);
  assert.ok(initialGas[0].includes('corner'));

  // Stand p1 in gas for 5000ms -> 2 ticks of 8 HP
  ov.onPlayerMoved('p1', 'hall', initialGas[0], 0);
  const dmgEvents = ov.advanceTo(5000, { active: true });
  const gasHits = dmgEvents.filter((e) => e.type === 'gas-damage' && e.playerId === 'p1');
  assert.equal(gasHits.length, 2);
  assert.equal(gasHits[0].damage, 8);

  // Move p1 out, let gas spread at 12s, 24s, 36s, 48s -> max half playable graph (floor(7/2) = 3)
  ov.onPlayerMoved('p1', initialGas[0], 'hall', 5000);
  ov.advanceTo(48000, { active: true });
  assert.equal(ov.getPublicState().gasNodes.length, 3, 'gas capped at half the playable graph');

  // Dwell on 'tribute-door' for 3000ms -> gas-vented recedes 1 ring
  ov.onPlayerMoved('p2', 'hall', 'tribute-door', 48000);
  ov.advanceTo(48000, { active: true });
  const ventEvents = ov.advanceTo(51000, { active: true });
  const vented = ventEvents.find((e) => e.type === 'gas-vented' && e.playerId === 'p2');
  assert.ok(vented);
  assert.ok(vented.removedNodes.length >= 1);
  assert.ok(ov.getPublicState().gasNodes.length < 3);
});

// ---- 12. B8: Tag ----

test('B8 tag: transfers IT on same-node contact with 4000ms tag-back immunity + solo AI tagger fallback', () => {
  const ov = createGameTypeOverlay({
    gameType: 'tag',
    graph: makeGraph(),
    seed: 6,
    nowMs: 0,
  });
  ov.syncPlayers([
    { id: 'p1', nodeId: 'hall', connected: true },
    { id: 'p2', nodeId: 'corner-a', connected: true },
  ], 0);
  ov.advanceTo(0, { active: true });

  const initialIt = ov.getPublicState().itPlayerId;
  const other = initialIt === 'p1' ? 'p2' : 'p1';
  assert.equal(ov.getViewerState(initialIt).you.isIt, true);
  assert.equal(ov.getViewerState(other).you.isIt, false);

  // Move both onto 'spine' -> IT transfers to other, initialIt gets 4000ms immunity
  ov.onPlayerMoved(initialIt, null, 'spine', 1000);
  ov.onPlayerMoved(other, null, 'spine', 1000);
  const transfer1 = ov.advanceTo(1000, { active: true });
  const ev1 = transfer1.find((e) => e.type === 'tag-transfer');
  assert.ok(ev1);
  assert.equal(ev1.fromPlayerId, initialIt);
  assert.equal(ev1.toPlayerId, other);
  assert.equal(ov.getPublicState().itPlayerId, other);

  // Stay on same node at 3000ms (only 2000ms elapsed < 4000ms immunity) -> NO tag-back
  const blocked = ov.advanceTo(3000, { active: true });
  assert.equal(blocked.filter((e) => e.type === 'tag-transfer').length, 0);
  assert.equal(ov.getPublicState().itPlayerId, other);

  // At 5000ms (4000ms immunity expired) -> tag-back transfers back to initialIt
  const transfer2 = ov.advanceTo(5000, { active: true });
  assert.ok(transfer2.some((e) => e.type === 'tag-transfer' && e.toPlayerId === initialIt));
  assert.equal(ov.getPublicState().itPlayerId, initialIt);

  // Solo AI tagger fallback
  const solo = createGameTypeOverlay({
    gameType: 'tag',
    graph: makeGraph(),
    seed: 1,
    nowMs: 0,
    playerIds: ['solo1'],
    allowSoloFallback: true,
  });
  solo.advanceTo(0, { active: true });
  assert.equal(solo.getPublicState().itPlayerId, 'ai-tagger');
  assert.equal(solo.getPublicState().hazardNodes.length, 1);
});

// ---- 13. B9: Mafia / Among Us (including strict traitor privacy redaction) ----

test('Mafia corrections survive repeated deliveries and vote IDs are scoped to each player', () => {
  const ov = createGameTypeOverlay({ gameType: 'mafia', graph: makeGraph(), seed: 33, nowMs: 0,
    playerIds: ['a', 'b', 'c', 'd'] });
  ov.advanceTo(2500, { active: true });
  assert.equal(ov.castVote('a', 'b', 2501, 'first').ok, true);
  assert.equal(ov.castVote('a', 'c', 2502, 'correction').ok, true);
  assert.equal(ov.castVote('a', 'b', 2503, 'first').replayed, true);
  assert.equal(ov.castVote('b', 'c', 2504, 'first').votesCast, 2);
  ov.castVote('c', 'b', 2505, 'first');
  assert.equal(ov.castVote('d', 'b', 2506, 'first').ejectedId, null);
  assert.equal(ov.castVote('d', 'b', 2507, 'first').replayed, true);
  assert.equal(ov.advanceTo(2507, { active: true }).filter((e) => e.type === 'mafia-meeting-resolved').length, 1);
  assert.equal(JSON.stringify(ov.getPublicState()).includes('correction'), false);
});

test('Mafia rejects a vote on the exact closing millisecond before the next clock step', () => {
  const ov = createGameTypeOverlay({ gameType: 'mafia', graph: makeGraph(), seed: 33, nowMs: 0,
    playerIds: ['a', 'b', 'c', 'd'] });
  const opened = ov.advanceTo(2500, { active: true }).find(e => e.type === 'mafia-meeting-started');
  const end = opened.atMs + opened.durationMs;
  assert.equal(ov.castVote('a', 'b', end - 1, 'a1').ok, true);
  assert.equal(ov.castVote('b', 'skip', end, 'b1').ok, false);
  const result = ov.advanceTo(end, { active: true }).find(e => e.type === 'mafia-meeting-resolved');
  assert.equal(result.ejectedId, 'b');
});

test('B9 mafia: strict traitor redaction, solo sabotage dwell, hall meeting dwell, and vote ejection', () => {
  const ov = createGameTypeOverlay({
    gameType: 'mafia',
    graph: makeGraph(),
    seed: 21,
    nowMs: 0,
  });
  ov.syncPlayers([
    { id: 'alice', nodeId: 'hall', connected: true },
    { id: 'bob', nodeId: 'hall', connected: true },
    { id: 'carol', nodeId: 'hall', connected: true },
    { id: 'dave', nodeId: 'hall', connected: true },
  ], 0);
  ov.advanceTo(0, { active: true });

  const allIds = ['alice', 'bob', 'carol', 'dave'];
  const traitors = allIds.filter((id) => ov.getViewerState(id).you.isTraitor === true);
  assert.equal(traitors.length, 1, 'exactly one traitor must be selected');
  const traitorId = traitors[0];
  const survivors = allIds.filter((id) => id !== traitorId);

  // STRICT PRIVACY CHECKS: getPublicState() must NEVER leak traitorId
  const pub = ov.getPublicState();
  assert.equal('traitorId' in pub, false);
  assert.equal('isTraitor' in pub, false);
  assert.equal('role' in pub, false);
  assert.equal(JSON.stringify(pub).includes(traitorId), false, 'public state JSON must never contain traitorId');

  // Non-traitor viewer states must NEVER leak traitorId
  for (const sid of survivors) {
    const vs = ov.getViewerState(sid);
    assert.equal(vs.you.isTraitor, false);
    assert.equal(vs.you.role, 'survivor');
    assert.equal('traitorId' in vs, false);
    assert.equal(JSON.stringify(vs).includes(traitorId), false, 'non-traitor viewer state must never leak traitorId');
  }

  // Traitor's own viewer state knows their role
  assert.equal(ov.getViewerState(traitorId).you.isTraitor, true);
  assert.equal(ov.getViewerState(traitorId).you.role, 'traitor');

  // Traitor + survivor at sabotage node 'mouth' -> NOT alone -> no sabotage
  ov.onPlayerMoved(traitorId, 'hall', 'mouth', 1000);
  ov.onPlayerMoved(survivors[0], 'hall', 'mouth', 1000);
  ov.onPlayerMoved(survivors[1], 'hall', 'corner-a', 1000);
  ov.onPlayerMoved(survivors[2], 'hall', 'corner-b', 1000);
  ov.advanceTo(1000, { active: true });
  const notAloneEvents = ov.advanceTo(5000, { active: true });
  assert.equal(notAloneEvents.filter((e) => e.type === 'mafia-sabotage').length, 0);

  // Survivor leaves 'mouth' -> traitor alone for 3000ms -> triggers mafia-sabotage WITHOUT leaking traitorId or nodeId
  ov.onPlayerMoved(survivors[0], 'mouth', 'spine', 5000);
  ov.advanceTo(5000, { active: true });
  const sabEvents = ov.advanceTo(8000, { active: true });
  const sab = sabEvents.find((e) => e.type === 'mafia-sabotage');
  assert.ok(sab);
  assert.equal(sab.sabotageCount, 1);
  assert.equal('nodeId' in sab, false, 'sabotage event must NEVER expose nodeId (prevents lone-player traitor inference)');
  assert.equal(JSON.stringify(sab).includes(traitorId), false, 'sabotage event must NEVER leak traitorId');
  assert.equal(ov.getPublicState().sabotageCount, 1);

  // 2+ living players dwell at 'hall' for 2500ms -> meeting opens
  ov.onPlayerMoved(survivors[0], 'spine', 'hall', 9000);
  ov.onPlayerMoved(survivors[1], 'corner-a', 'hall', 9000);
  ov.advanceTo(9000, { active: true });
  const meetEvents = ov.advanceTo(11500, { active: true });
  assert.ok(meetEvents.some((e) => e.type === 'mafia-meeting-started'));
  assert.equal(ov.getPublicState().meetingActive, true);

  // Vote to eject the traitor
  assert.equal(ov.castVote(survivors[0], traitorId, 12000).ok, true);
  assert.equal(ov.castVote(survivors[1], traitorId, 12100).ok, true);
  assert.equal(ov.castVote(survivors[2], traitorId, 12200).ok, true);
  const finalVote = ov.castVote(traitorId, survivors[0], 12300);
  assert.equal(finalVote.ok, true);
  assert.equal(finalVote.resolved, true);
  assert.equal(finalVote.ejectedId, traitorId);
  assert.equal(finalVote.wasTraitor, true);
  assert.equal(finalVote.outcome, 'survivors-win');
  assert.equal(ov.getPublicState().meetingActive, false);

  const drained = ov.advanceTo(12300, { active: true });
  assert.ok(drained.some((e) => e.type === 'mafia-meeting-resolved' && e.ejectedId === traitorId));
});

// ---- 14. B10: Red Light Green Light ----

test('B10 red_light_green_light: GREEN 7s -> YELLOW 2s -> RED 4s; catches >0.35 m/s once per RED phase and tolerates 0.30 m/s jitter', () => {
  const ov = createGameTypeOverlay({
    gameType: 'red_light_green_light',
    graph: makeGraph(),
    seed: 1,
    nowMs: 0,
  });
  ov.syncPlayers([
    { id: 'mover', nodeId: 'hall', connected: true, downed: false },
    { id: 'still', nodeId: 'hall', connected: true, downed: false },
    { id: 'downed', nodeId: 'hall', connected: true, downed: true },
    { id: 'dc', nodeId: 'hall', connected: false, downed: false },
    { id: 'lost', nodeId: 'hall', connected: true, downed: false, trackingState: 'lost' },
  ], 0);
  ov.advanceTo(0, { active: true });

  assert.equal(ov.getPublicState().lightState, 'GREEN');
  assert.equal(ov.getPublicState().lightRemainingMs, 7000);

  // Moving during GREEN & YELLOW is safe
  ov.onPlayerPoseMotion('mover', { speedMps: 1.2 }, 3000);
  const gEvents = ov.advanceTo(7000, { active: true });
  assert.ok(gEvents.some((e) => e.type === 'light-changed' && e.lightState === 'YELLOW'));
  assert.equal(gEvents.filter((e) => e.type === 'red-light-caught').length, 0);

  ov.onPlayerPoseMotion('mover', { speedMps: 0.0 }, 8500);
  const yEvents = ov.advanceTo(9000, { active: true });
  assert.ok(yEvents.some((e) => e.type === 'light-changed' && e.lightState === 'RED'));
  assert.equal(ov.getPublicState().lightState, 'RED');
  assert.equal(ov.getPublicState().lightRemainingMs, 4000);

  // During RED: 0.30 m/s AR jitter is tolerated (<= 0.35 m/s); >0.35 m/s catches ONLY tracked living connected mover
  ov.onPlayerPoseMotion('still', { speedMps: 0.30 }, 9300);
  ov.onPlayerPoseMotion('mover', { speedMps: 0.50 }, 9500);
  ov.onPlayerPoseMotion('downed', { speedMps: 1.5 }, 9500);
  ov.onPlayerPoseMotion('dc', { speedMps: 1.5 }, 9500);
  ov.onPlayerPoseMotion('lost', { speedMps: 2.0 }, 9500);
  const red1 = ov.advanceTo(9500, { active: true });
  const hits1 = red1.filter((e) => e.type === 'red-light-caught');
  assert.equal(hits1.length, 1);
  assert.equal(hits1[0].playerId, 'mover');
  assert.equal(hits1[0].damage, 20);

  // Second move during SAME RED phase -> capped at 1 hit per RED phase
  ov.onPlayerPoseMotion('mover', { speedMps: 0.90, nodeChanged: true }, 10500);
  const red2 = ov.advanceTo(10500, { active: true });
  assert.equal(red2.filter((e) => e.type === 'red-light-caught').length, 0);

  // Cycle back to GREEN at 13000, YELLOW at 20000, next RED at 22000 -> mover can be hit again
  ov.onPlayerPoseMotion('mover', { speedMps: 0.0, nodeChanged: false }, 12000);
  ov.advanceTo(22000, { active: true });
  assert.equal(ov.getPublicState().lightState, 'RED');

  ov.onPlayerMoved('mover', 'hall', 'corner-a', 22500);
  const nextRed = ov.advanceTo(22500, { active: true });
  const hitsNext = nextRed.filter((e) => e.type === 'red-light-caught');
  assert.equal(hitsNext.length, 1);
  assert.equal(hitsNext[0].playerId, 'mover');
  assert.equal(hitsNext[0].damage, 20);
});

// ---- 15. Additional edge cases ----

test('edge cases: forbidden hide node, expired trap evade, mouth vent, mafia tie/skip, auto overlay walkLog', () => {
  // Forbidden node cannot conceal in hide_and_seek
  const hideOv = createGameTypeOverlay({
    gameType: 'hide_and_seek',
    graph: makeGraph(),
    seed: 1,
    nowMs: 0,
  });
  hideOv.syncPlayers([{ id: 'p1', nodeId: 'cellar-mouth', connected: true }], 0);
  hideOv.advanceTo(0, { active: true });
  hideOv.onPlayerPoseMotion('p1', { speedMps: 0.0, isStill: true }, 0);
  hideOv.advanceTo(3000, { active: true });
  assert.equal(hideOv.getViewerState('p1').you.concealed, false);

  // Obstacle trap: expired evade (> 1500ms ago) still triggers 15 HP damage
  const trapOv = createGameTypeOverlay({
    gameType: 'obstacle_trap',
    graph: makeGraph(),
    seed: 19,
    nowMs: 0,
    playerIds: ['p1'],
  });
  trapOv.advanceTo(0, { active: true });
  const targetTrap = trapOv.getPublicState().telegraphNodes[0];
  trapOv.onPlayerMoved('p1', 'hall', targetTrap, 100);
  trapOv.onPlayerPoseMotion('p1', { lateralImpulse: 0.6 }, 500); // 2000ms before arm at 2500ms -> expired!
  const trapEvents = trapOv.advanceTo(2500, { active: true });
  assert.ok(trapEvents.some((e) => e.type === 'trap-triggered' && e.playerId === 'p1' && e.damage === 15));

  // Spreading gas: venting on 'mouth' works as well as 'tribute-door'
  const gasOv = createGameTypeOverlay({
    gameType: 'spreading_gas',
    graph: makeGraph(),
    seed: 4,
    nowMs: 0,
    playerIds: ['p1'],
  });
  gasOv.advanceTo(0, { active: true });
  gasOv.advanceTo(12000, { active: true });
  const beforeVent = gasOv.getPublicState().gasNodes.length;
  assert.equal(beforeVent, 2);
  gasOv.onPlayerMoved('p1', 'hall', 'mouth', 12000);
  gasOv.advanceTo(12000, { active: true });
  const mouthVent = gasOv.advanceTo(15000, { active: true });
  assert.ok(mouthVent.some((e) => e.type === 'gas-vented' && e.nodeId === 'mouth'));
  assert.ok(gasOv.getPublicState().gasNodes.length < beforeVent);

  // Mafia: castVote rejected when no meeting active; tie vote produces no-ejection and still hides traitor
  const mafiaOv = createGameTypeOverlay({
    gameType: 'mafia',
    graph: makeGraph(),
    seed: 33,
    nowMs: 0,
    playerIds: ['p1', 'p2', 'p3', 'p4'],
  });
  mafiaOv.advanceTo(0, { active: true });
  assert.equal(mafiaOv.castVote('p1', 'p2', 100).ok, false);
  mafiaOv.advanceTo(2500, { active: true }); // all 4 at hall -> meeting opens
  assert.equal(mafiaOv.getPublicState().meetingActive, true);
  mafiaOv.castVote('p1', 'p2', 2600);
  mafiaOv.castVote('p2', 'p1', 2700);
  mafiaOv.castVote('p3', 'skip', 2800);
  const tieRes = mafiaOv.castVote('p4', 'skip', 2900);
  assert.equal(tieRes.ok, true);
  assert.equal(tieRes.resolved, true);
  assert.equal(tieRes.ejectedId, null);
  assert.equal(tieRes.outcome, 'no-ejection');

  const traitorId = ['p1', 'p2', 'p3', 'p4'].find((id) => mafiaOv.getViewerState(id).you.isTraitor);
  assert.equal(JSON.stringify(mafiaOv.getPublicState()).includes(traitorId), false);

  // Overlay with gameType: 'auto' uses Haunt Math V2 and exposes walkLog
  const autoOv = createGameTypeOverlay({
    gameType: 'auto',
    sumS: 925, // genre 1, original game 7 (spreading_gas), solo -> walks to 10 (red_light_green_light)
    playerCount: 1,
    graph: makeGraph(),
    seed: 1,
    nowMs: 0,
    playerIds: ['solo'],
  });
  assert.equal(autoOv.getPublicState().gameType, 'red_light_green_light');
  assert.equal(autoOv.getPublicState().gameIndex, 10);
  assert.match(autoOv.getPublicState().walkLog, /walked \+3 mod 11 from 7 to 10/);
});

test('P1/P2 regressions: Mafia matchNonce varies traitor across seats & reassigns on traitor seat removal', () => {
  const picked = new Set();
  for (let nonce = 1; nonce <= 20; nonce += 1) {
    const ov = createGameTypeOverlay({
      gameType: 'mafia',
      graph: makeGraph(),
      seed: 1,
      matchNonce: nonce,
      nowMs: 0,
      playerIds: ['p1', 'p2', 'p3', 'p4'],
    });
    const t = ['p1', 'p2', 'p3', 'p4'].find((id) => ov.getViewerState(id).you.isTraitor);
    picked.add(t);
  }
  assert.ok(picked.size >= 3, `expected non-degenerate traitor distribution across matchNonces, got ${Array.from(picked)}`);

  // If traitor's seat expires (removed from roster), a new living player becomes traitor so Mafia cannot stall
  const ov = createGameTypeOverlay({
    gameType: 'mafia',
    graph: makeGraph(),
    seed: 1,
    matchNonce: 5,
    nowMs: 0,
    playerIds: ['p1', 'p2', 'p3', 'p4'],
  });
  const firstTraitor = ['p1', 'p2', 'p3', 'p4'].find((id) => ov.getViewerState(id).you.isTraitor);
  const remaining = ['p1', 'p2', 'p3', 'p4'].filter((id) => id !== firstTraitor);
  ov.syncPlayers(remaining.map((id) => ({ id, nodeId: 'hall', connected: true, downed: false })), 5000);
  const newTraitor = remaining.find((id) => ov.getViewerState(id).you.isTraitor);
  assert.ok(newTraitor && newTraitor !== firstTraitor, 'a remaining living player must inherit traitor role');
});
