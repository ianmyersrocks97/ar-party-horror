'use strict';

/*
 * Game-Type Rules Engine (B0-B10 + Haunt Math V2)
 *
 * Pure, deterministic, clock-injected (advanceTo(ms)), seeded PRNG.
 * No wall-clock reads and no non-deterministic random calls.
 * Designed for location-based phone AR play with minimal touchscreen input:
 * physical room movement, stillness/dwelling, sidestepping, and crouching drive
 * all 11 locked game types.
 */

const { buildGraph, bfsNextHop } = require('./engine.js');

// ---- Locked Haunt Math V2 tables (exact parity with sim/haunt-math/hauntMath.js) ----

const GENRES = Object.freeze([
  'Slasher Killer',
  'Zombies',
  'Lovecraft',
  'Alien',
  'Ghost Curse',
  'Demon',
  'Vampire / Werewolves',
  'Monster / Leviathan',
  'Historical / Real Events',
  'Fantasy Magic',
  'Robots Future',
]);

const ARCHETYPE_NAMES = Object.freeze([
  'Powerful Roamer',     // A1
  'Returning Killer',    // A2
  'Swarm',               // A3
  'Possessor/Body Swap', // A4
  'Curse/Environment',   // A5
  'Ritual/Banish/Proof', // A6
  'Hidden Traitor/Vote', // A7
  'Race/Treasure',       // A8
  'Timer Bomb',          // A9
  'Transformation',      // A10
  'Living House',        // A11
  'Hive Mind',           // A12
]);

// ---- Locked 11 Game Types (B0-B10) ----

const GAME_TYPES = Object.freeze([
  Object.freeze({
    index: 0,
    id: 'hide_and_seek',
    name: 'Hide and Seek / Prop Hunt',
    minPlayers: 1,
    arInputSummary: 'Hold still at a playable room anchor for 2s to auto-conceal; moving breaks concealment.',
  }),
  Object.freeze({
    index: 1,
    id: 'sardines',
    name: 'Sardines',
    minPlayers: 3,
    arInputSummary: 'Walk to the hidden hider (or hidden anchor in solo/2p fallback) and stay steady for 2s to join the huddle.',
  }),
  Object.freeze({
    index: 2,
    id: 'duck_duck_goose',
    name: 'Duck Duck Goose',
    minPlayers: 4,
    arInputSummary: 'When picked as Goose every 15s, physically reach the safe room anchor within 8s to avoid 15 HP damage.',
  }),
  Object.freeze({
    index: 3,
    id: 'freeze_tag',
    name: 'Freeze Tag',
    minPlayers: 3,
    arInputSummary: 'Hold position when frozen (movement warns); an unfrozen teammate dwelling on the same anchor for 2.5s auto-thaws.',
  }),
  Object.freeze({
    index: 4,
    id: 'zombie_lava',
    name: 'Zombie Tag / Floor is Lava',
    minPlayers: 1,
    arInputSummary: 'Step off telegraphed/erupting lava anchors (10 HP every 2s); downed players turn zombie and infect on same-anchor contact.',
  }),
  Object.freeze({
    index: 5,
    id: 'scavenger_hunt',
    name: 'Scavenger Hunt',
    minPlayers: 1,
    arInputSummary: 'Walk onto each of 3 room-anchor clues and hold steady for 1.5s to auto-collect without touching the screen.',
  }),
  Object.freeze({
    index: 6,
    id: 'obstacle_trap',
    name: 'Obstacle Trap',
    minPlayers: 1,
    arInputSummary: 'Avoid armed trap anchors every 10s, or physically sidestep or crouch within 1.5s to evade 15 HP damage.',
  }),
  Object.freeze({
    index: 7,
    id: 'spreading_gas',
    name: 'Spreading Gas',
    minPlayers: 2,
    arInputSummary: 'Gas BFS-spreads from a corner every 12s (8 HP every 2.5s); dwell on tribute-door or mouth for 3s to vent 1 ring.',
  }),
  Object.freeze({
    index: 8,
    id: 'tag',
    name: 'Tag',
    minPlayers: 2,
    arInputSummary: 'Share a room anchor with IT to transfer IT with a 4s tag-back immunity window (AI tagger in solo fallback).',
  }),
  Object.freeze({
    index: 9,
    id: 'mafia',
    name: 'Mafia / Among Us',
    minPlayers: 4,
    arInputSummary: 'Hidden traitor dwells alone at a sabotage anchor for 3s; 2+ living players dwell at hall for 2.5s to open a vote meeting.',
  }),
  Object.freeze({
    index: 10,
    id: 'red_light_green_light',
    name: 'Red Light Green Light',
    minPlayers: 1,
    arInputSummary: 'Move on GREEN (7s), brace on YELLOW (2s), freeze physically on RED (4s) or take 20 HP damage.',
  }),
]);

const GAME_TYPE_BY_ID = Object.freeze(
  GAME_TYPES.reduce((acc, gt) => {
    acc[gt.id] = gt;
    return acc;
  }, Object.create(null))
);

const DEFAULT_HAUNT_GAME_TYPE = Object.freeze({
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
  // Wave 12. demon: RLGL fits the Noise Dash (silence is the dodge, freeze physically on RED) and is
  // 1-player legal for the solo-hard Demon. troll: Scavenger Hunt mirrors the riddle node + circuit +
  // bridge walk-and-hold objectives and is 1-player legal for the soloMode Troll. Both reuse existing
  // games on purpose: B0-B10 is a locked set and no unused key fits better.
  demon: 'red_light_green_light',
  troll: 'scavenger_hunt',
  // Wave 13 reuses the solo-legal modes for webs, rising water, silence and fragment collection.
  guardian: 'obstacle_trap',
  flood: 'zombie_lava',
  brute: 'hide_and_seek',
  sage: 'scavenger_hunt',
  // Wave 14: carrying the keepsake to the mirror reuses the solo-legal walk-and-hold mode.
  llorona: 'scavenger_hunt',
  // Leviathan: scavenger_hunt is the quiet mode; obstacle_trap's own overlay telegraphs would sit beside the real crush tell.
  leviathan: 'scavenger_hunt',
  // Hunter: the quiet mode again. hide_and_seek's concealment would shadow the hunt's own private noise and stillness rules.
  hunter: 'scavenger_hunt',
  // Darkness: the spec's suggestion (H1-01 s4): solo-legal, and the dead walking toward the lit matches the fiction.
  darkness: 'zombie_lava',
  // Pharaoh: the quiet mode. It adds no hazard, hidden role or damage beside the torches and tells.
  pharaoh: 'scavenger_hunt',
  // Mech: the quiet mode. mafia would deal a second hidden role on top of the mech's own traitor.
  mech: 'scavenger_hunt',
  // Hanged: the quiet mode. The light must be held still, and the possession is already this haunt's party role.
  hanged: 'scavenger_hunt',
  // Kraken: the quiet mode. mafia would deal a second hidden role on top of the kraken's own traitor.
  kraken: 'scavenger_hunt',
  // Shoggoth: the quiet mode. Possession is already this haunt's party role and the circle must be held still.
  shoggoth: 'scavenger_hunt',
  // Camazotz: the quiet mode. Any mode that asks for noise would break the silence ritual.
  camazotz: 'scavenger_hunt',
  // Moult: the quiet mode. mafia would deal a second hidden role on top of the Taken.
  moult: 'scavenger_hunt',
  // Star-spawn: the quiet mode. The lamps and the circle must be held still.
  'star-spawn': 'scavenger_hunt',
  // Lamp: the quiet mode. The team must hear each other pool the trap words.
  lamp: 'scavenger_hunt',
  // Deep One: the quiet mode. The light and the circle must be held still.
  'deep-one': 'scavenger_hunt',
  // Mimic: the quiet mode. A second hidden role would blur who may capture.
  mimic: 'scavenger_hunt',
  // Spitter: the quiet mode. The bell and the bait already are the team game.
  spitter: 'scavenger_hunt',
  // Crimson Jack: the quiet mode. The Heir is already the one seat that stands out.
  'crimson-jack': 'scavenger_hunt',
  // Scarecrow: the quiet mode. Phones are already aimed and held still for the watch.
  scarecrow: 'scavenger_hunt',
});

// Modes with AI/solo fallback support when allowSoloFallback is explicitly enabled
const SOLO_FALLBACK_GAME_IDS = new Set([
  'spreading_gas',
  'freeze_tag',
  'tag',
  'sardines',
]);

// ---- Locked timing & threshold constants ----

const HIDE_STILL_SPEED_MPS = 0.15;
const HIDE_BREAK_SPEED_MPS = 0.35;
const HIDE_CONCEAL_MS = 2000;

const SARDINES_DWELL_MS = 2000;

const GOOSE_INTERVAL_MS = 15000;
const GOOSE_DURATION_MS = 8000;
const GOOSE_DAMAGE = 15;

const FREEZE_DRIFT_SPEED_MPS = 0.25;
const FREEZE_THAW_MS = 2500;

const LAVA_TELEGRAPH_MS = 4000;
const LAVA_ERUPT_MS = 6000;
const LAVA_COOL_MS = 4000;
const LAVA_BURN_INTERVAL_MS = 2000;
const LAVA_BURN_DAMAGE = 10;
const LAVA_NODE_COUNT = 2;

const SCAVENGER_CLUE_COUNT = 3;
const SCAVENGER_DWELL_MS = 1500;

const TRAP_TELEGRAPH_MS = 2500;
const TRAP_ARMED_MS = 5000;
const TRAP_COOL_MS = 2500; // 2500 + 5000 + 2500 = 10000ms period
const TRAP_NODE_COUNT = 2;
const TRAP_DAMAGE = 15;
const TRAP_EVADE_WINDOW_MS = 1500;
const TRAP_SIDESTEP_THRESHOLD = 0.45;
const TRAP_CROUCH_THRESHOLD = 0.25;

const GAS_SPREAD_INTERVAL_MS = 12000;
const GAS_TICK_INTERVAL_MS = 2500;
const GAS_TICK_DAMAGE = 8;
const GAS_VENT_DWELL_MS = 3000;

const TAG_IMMUNITY_MS = 4000;
const TAG_AI_STEP_MS = 4000;
const TAG_AI_DAMAGE = 10;

const MAFIA_SABOTAGE_DWELL_MS = 3000;
const MAFIA_MEETING_DWELL_MS = 2500;
const MAFIA_MEETING_DURATION_MS = 20000;
const MAFIA_MEETING_COOLDOWN_MS = 10000;

const RLGL_GREEN_MS = 7000;
const RLGL_YELLOW_MS = 2000;
const RLGL_RED_MS = 4000;
const RED_LIGHT_MOVE_SPEED_MPS = 0.35;
const RLGL_RED_SPEED_THRESHOLD = RED_LIGHT_MOVE_SPEED_MPS;
const RLGL_RED_DAMAGE = 20;

// ---- Helpers ----

function posMod(n, m) {
  return ((n % m) + m) % m;
}

function mixSeed32(seed, nonce = 0) {
  let x = ((Number.isInteger(seed) ? seed : 1) ^ Math.imul(Number.isInteger(nonce) ? nonce : 0, 0x9e3779b1)) >>> 0;
  x = (x + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function createRng(seed, matchNonce = 0) {
  let state = mixSeed32(seed, matchNonce);
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
    },
    int(max) {
      if (max <= 1) return 0;
      return Math.floor(this.next() * max);
    },
    pick(list) {
      if (!list || list.length === 0) return null;
      return list[this.int(list.length)];
    },
    sample(list, count) {
      const pool = list.slice();
      const out = [];
      const n = Math.min(count, pool.length);
      for (let i = 0; i < n; i += 1) {
        const idx = this.int(pool.length);
        out.push(pool.splice(idx, 1)[0]);
      }
      return out;
    },
    getState() {
      return state;
    },
  };
}

/**
 * Locked player-count legality check (exact parity with sim/haunt-math/hauntMath.js).
 */
function isGameLegal(gameIndex, genreIndex, playerCount) {
  const count = Number.isFinite(playerCount) ? playerCount : 1;
  if (gameIndex === 9 || gameIndex === 2) return count >= 4;
  if (gameIndex === 1 || gameIndex === 3) return count >= 3;
  if (gameIndex === 8) return count >= 2;
  if (gameIndex === 7) {
    if (count === 1 && genreIndex === 0) return true; // solo Slasher -> AI obstacle
    return count >= 2;
  }
  return true;
}

function lookupGameType(input) {
  if (typeof input === 'number' && Number.isInteger(input)) {
    if (input >= 0 && input < GAME_TYPES.length) return GAME_TYPES[input];
    return null;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim().toLowerCase();
    if (!trimmed) return null;
    if (GAME_TYPE_BY_ID[trimmed]) return GAME_TYPE_BY_ID[trimmed];
    // Allow B0..B10 shorthand
    const bMatch = /^b(\d+)$/.exec(trimmed);
    if (bMatch) {
      const idx = Number(bMatch[1]);
      if (idx >= 0 && idx < GAME_TYPES.length) return GAME_TYPES[idx];
    }
    // Allow numeric string '0'..'10'
    if (/^\d+$/.test(trimmed)) {
      const idx = Number(trimmed);
      if (idx >= 0 && idx < GAME_TYPES.length) return GAME_TYPES[idx];
    }
  }
  return null;
}

/**
 * Resolves a game type from Haunt Math V2 ('auto' / 'haunt_math'), explicit request,
 * or haunt default, applying player-count legality walking as configured.
 */
function resolveGameType(params = {}) {
  const {
    requestedGameType,
    hauntType,
    playerCount = 1,
    sumS = 0,
    genreIndex,
    enforcePlayerGate = true,
    allowSoloFallback = false,
  } = params || {};

  const count = Number.isFinite(playerCount) && playerCount >= 1 ? Math.trunc(playerCount) : 1;
  const reqNorm = typeof requestedGameType === 'string'
    ? requestedGameType.trim().toLowerCase()
    : requestedGameType;

  // Mode 1: Haunt Math V2 ('auto' or 'haunt_math')
  if (reqNorm === 'auto' || reqNorm === 'haunt_math') {
    const G = Number.isFinite(sumS) ? Math.trunc(sumS) : 0;
    const genre = posMod(G, 11);
    const archetypeIndex = posMod(Math.floor(G / 11), 12);
    const originalGame = posMod(Math.floor(G / 132), 11);

    let game = originalGame;
    let walkCount = 0;
    while (!isGameLegal(game, genre, count) && walkCount < 11) {
      game = (game + 1) % 11;
      walkCount += 1;
    }
    if (!isGameLegal(game, genre, count)) {
      game = 0; // hide_and_seek fallback
    }

    const walked = walkCount > 0;
    const walkLog = walked
      ? `walked +${walkCount} mod 11 from ${originalGame} to ${game}`
      : 'no walk needed';
    const descriptor = GAME_TYPES[game];

    return {
      G,
      gameTypeId: descriptor.id,
      gameIndex: descriptor.index,
      gameName: descriptor.name,
      genre,
      genreName: GENRES[genre],
      archetypeIndex,
      archetypeName: `${ARCHETYPE_NAMES[archetypeIndex]} UNVERIFIED`,
      archetypeVerified: false,
      originalGameIndex: originalGame,
      walked,
      walkCount,
      walkLog,
      source: 'haunt_math_v2',
    };
  }

  // Mode 2: Explicit requestedGameType or hauntType default
  let descriptor = null;
  let source = 'explicit';
  const hauntKey = typeof hauntType === 'string' ? hauntType.trim().toLowerCase() : '';
  const hauntDefaultId = hauntKey && DEFAULT_HAUNT_GAME_TYPE[hauntKey]
    ? DEFAULT_HAUNT_GAME_TYPE[hauntKey]
    : null;

  if (reqNorm !== undefined && reqNorm !== null && reqNorm !== '') {
    descriptor = lookupGameType(reqNorm);
    if (!descriptor) {
      throw new TypeError(`unknown requestedGameType: ${String(requestedGameType)}`);
    }
    source = 'explicit';
  } else if (hauntDefaultId) {
    descriptor = GAME_TYPE_BY_ID[hauntDefaultId];
    source = 'haunt_default';
  } else {
    descriptor = GAME_TYPES[0]; // hide_and_seek
    source = 'fallback';
  }

  const resolvedGenre = Number.isInteger(genreIndex) ? posMod(genreIndex, 11) : null;
  const originalGame = descriptor.index;
  let game = originalGame;
  let walkCount = 0;
  let walkLog = 'no walk needed';

  const soloFallbackAllowed = Boolean(allowSoloFallback) && (
    SOLO_FALLBACK_GAME_IDS.has(descriptor.id) ||
    (hauntDefaultId !== null && hauntDefaultId === descriptor.id)
  );

  if (enforcePlayerGate !== false && !soloFallbackAllowed) {
    while (!isGameLegal(game, resolvedGenre, count) && walkCount < 11) {
      game = (game + 1) % 11;
      walkCount += 1;
    }
    if (!isGameLegal(game, resolvedGenre, count)) {
      game = 0;
    }
    if (walkCount > 0) {
      walkLog = `walked +${walkCount} mod 11 from ${originalGame} to ${game}`;
    }
  } else if (soloFallbackAllowed && !isGameLegal(game, resolvedGenre, count)) {
    walkLog = `solo AI fallback allowed for ${descriptor.id}`;
  }

  const finalDesc = GAME_TYPES[game];
  return {
    gameTypeId: finalDesc.id,
    gameIndex: finalDesc.index,
    gameName: finalDesc.name,
    genre: resolvedGenre,
    archetypeIndex: null,
    originalGameIndex: originalGame,
    walked: walkCount > 0,
    walkCount,
    walkLog,
    source,
  };
}

// ---- Graph helpers ----

function bfsDistances(nodes, fromId) {
  const dist = new Map();
  if (!nodes.has(fromId) || nodes.get(fromId).forbidden) return dist;
  dist.set(fromId, 0);
  const queue = [fromId];
  while (queue.length > 0) {
    const cur = queue.shift();
    const d = dist.get(cur);
    for (const next of nodes.get(cur).connections) {
      const node = nodes.get(next);
      if (!node || node.forbidden || dist.has(next)) continue;
      dist.set(next, d + 1);
      queue.push(next);
    }
  }
  return dist;
}

function getPlayableNodeIds(nodes) {
  const out = [];
  for (const node of nodes.values()) {
    if (!node.forbidden) out.push(node.id);
  }
  if (out.length === 0) {
    throw new TypeError('graph must contain at least one playable (non-forbidden) node');
  }
  return out;
}

function findStartNodeId(nodes, playableIds) {
  if (nodes.has('hall') && !nodes.get('hall').forbidden) return 'hall';
  for (const id of playableIds) {
    if (nodes.get(id).tags.includes('safe')) return id;
  }
  return playableIds[0];
}

function findCornerNodeIds(nodes, playableIds, startNodeId) {
  const named = playableIds.filter((id) => id.includes('corner'));
  if (named.length > 0) return named;
  const dists = bfsDistances(nodes, startNodeId);
  let maxDist = 0;
  for (const d of dists.values()) {
    if (d > maxDist) maxDist = d;
  }
  const farthest = playableIds.filter((id) => (dists.get(id) || 0) === maxDist);
  return farthest.length > 0 ? farthest : [playableIds[playableIds.length - 1]];
}

function findVentNodeIds(nodes, playableIds, startNodeId) {
  const vents = [];
  for (const id of playableIds) {
    const node = nodes.get(id);
    if (id === 'tribute-door' || id === 'mouth' || node.tags.includes('tribute-door') || node.tags.includes('vent')) {
      vents.push(id);
    }
  }
  return vents.length > 0 ? vents : [startNodeId];
}

// ---- Overlay Engine ----

function createGameTypeOverlay(options = {}) {
  if (!options || !options.graph) {
    throw new TypeError('createGameTypeOverlay requires a graph');
  }
  const nodes = options.graph instanceof Map ? options.graph : buildGraph(options.graph);
  const playableIds = getPlayableNodeIds(nodes);
  const startNodeId = findStartNodeId(nodes, playableIds);
  const nonStartPlayableIds = playableIds.filter((id) => id !== startNodeId);
  const hazardPool = nonStartPlayableIds.length > 0 ? nonStartPlayableIds : playableIds.slice();
  const cornerIds = findCornerNodeIds(nodes, playableIds, startNodeId);
  const ventIds = findVentNodeIds(nodes, playableIds, startNodeId);
  const meetingAnchorId = startNodeId;
  const sabotageNodeIds = nonStartPlayableIds.length > 0 ? nonStartPlayableIds.slice() : playableIds.slice();

  const initialPlayerIds = Array.isArray(options.playerIds) ? options.playerIds.slice() : [];
  const allowSoloFallback = options.allowSoloFallback !== false;

  const rawGameType = options.gameType;
  const isAuto = typeof rawGameType === 'string' && (
    rawGameType.trim().toLowerCase() === 'auto' ||
    rawGameType.trim().toLowerCase() === 'haunt_math'
  );

  const resolved = resolveGameType({
    requestedGameType: rawGameType,
    hauntType: options.hauntType,
    playerCount: Number.isInteger(options.playerCount)
      ? options.playerCount
      : Math.max(1, initialPlayerIds.length),
    sumS: options.sumS,
    genreIndex: options.genreIndex,
    enforcePlayerGate: isAuto ? true : options.enforcePlayerGate === true,
    allowSoloFallback,
  });

  const gameType = resolved.gameTypeId;
  const gameIndex = resolved.gameIndex;
  const gameName = resolved.gameName;
  const walkLog = typeof options.walkLog === 'string' ? options.walkLog : resolved.walkLog;
  const theme = options.theme !== undefined ? options.theme : null;

  const rng = createRng(
    Number.isInteger(options.seed) ? options.seed : 1,
    Number.isInteger(options.matchNonce) ? options.matchNonce : 0,
  );

  // Clock & lifecycle state
  let wallClock = Number.isFinite(options.nowMs) ? options.nowMs : 0;
  let activeElapsedMs = 0;
  let isActive = false;
  let isPaused = false;
  let pendingEvents = [];

  // Per-player state map: playerId -> state
  const players = new Map();

  function makePlayer(id, overrides = {}) {
    const nodeId = overrides.nodeId && nodes.has(overrides.nodeId)
      ? overrides.nodeId
      : startNodeId;
    return {
      id,
      nodeId,
      prevNodeId: null,
      connected: overrides.connected !== false,
      downed: overrides.downed === true,
      trackingState: overrides.trackingState || 'tracking',
      // Motion telemetry
      speedMps: 0,
      lateralImpulse: 0,
      verticalDipM: 0,
      isStill: true,
      hasMotionSinceTick: false,
      peakSpeedSinceTick: 0,
      nodeChangedSinceTick: false,
      // Evade tracking (obstacle_trap)
      evadeRemainingMs: 0,
      lastEvadeType: null,
      evadeSetAtWallMs: null,
      // Dwell / stillness trackers
      stillnessMs: 0,
      concealed: false,
      sardinesDwellMs: 0,
      frozen: false,
      frozenNodeId: null,
      thawDwellMs: 0,
      lavaExposureMs: 0,
      relicDwellMs: 0,
      gasExposureMs: 0,
      ventDwellMs: 0,
      sabotageDwellMs: 0,
      // Tag immunity
      tagImmunityMs: 0,
    };
  }

  for (const pid of initialPlayerIds) {
    if (typeof pid === 'string' && pid.trim() !== '' && !players.has(pid)) {
      players.set(pid, makePlayer(pid));
    }
  }

  function sortedPlayerIds() {
    return Array.from(players.keys()).sort();
  }

  function livingConnectedPlayers() {
    const out = [];
    for (const id of sortedPlayerIds()) {
      const p = players.get(id);
      if (p && p.connected && !p.downed && !ejectedSet.has(id)) {
        out.push(p);
      }
    }
    return out;
  }

  function emit(evt) {
    pendingEvents.push(evt);
  }

  // ---- Per-game-type state ----

  // B1: Sardines
  let sardinesHiderId = null;
  let sardinesAnchorId = null;
  const sardinesFoundBy = new Set();
  let sardinesCompleteEmitted = false;
  let sardinesInitialized = false;

  // B2: Duck Duck Goose
  let gooseNextPickInMs = GOOSE_INTERVAL_MS;
  let gooseTargetId = null;
  let gooseSafeNodeId = null;
  let gooseRemainingMs = 0;

  // B4: Zombie Tag / Floor is Lava
  let lavaPhase = gameType === 'zombie_lava' ? 'telegraph' : null;
  let lavaPhaseRemainingMs = gameType === 'zombie_lava' ? LAVA_TELEGRAPH_MS : 0;
  let lavaTelegraphNodes = gameType === 'zombie_lava' ? rng.sample(hazardPool, LAVA_NODE_COUNT) : [];
  let lavaNodes = [];
  const zombieSet = new Set();

  // B5: Scavenger Hunt
  const relicPool = nonStartPlayableIds.length >= SCAVENGER_CLUE_COUNT
    ? nonStartPlayableIds
    : playableIds;
  let relicNodes = gameType === 'scavenger_hunt' ? rng.sample(relicPool, SCAVENGER_CLUE_COUNT) : [];
  const collectedRelicNodes = [];

  // B6: Obstacle Trap
  let trapPhase = gameType === 'obstacle_trap' ? 'telegraph' : null;
  let trapPhaseRemainingMs = gameType === 'obstacle_trap' ? TRAP_TELEGRAPH_MS : 0;
  let trapTelegraphNodes = gameType === 'obstacle_trap' ? rng.sample(hazardPool, TRAP_NODE_COUNT) : [];
  let trapNodes = [];
  let trapResolvedThisCycle = new Set();

  // B7: Spreading Gas
  const gasOriginNodeId = gameType === 'spreading_gas' ? rng.pick(cornerIds) : null;
  const gasOriginDists = gasOriginNodeId ? bfsDistances(nodes, gasOriginNodeId) : new Map();
  const maxGasNodes = Math.max(1, Math.floor(playableIds.length / 2));
  let gasNodes = gameType === 'spreading_gas' && gasOriginNodeId ? [gasOriginNodeId] : [];
  let gasSpreadTimerMs = GAS_SPREAD_INTERVAL_MS;

  // B8: Tag
  let itPlayerId = null;
  let aiTaggerNodeId = null;
  let aiTaggerStepMs = TAG_AI_STEP_MS;
  let tagInitialized = false;

  // B9: Mafia / Among Us (traitorId is strictly private closure state!)
  let traitorId = null;
  let meetingActive = false;
  let meetingDwellMs = 0;
  let meetingRemainingMs = 0;
  let meetingCooldownMs = 0;
  let meetingVotes = new Map();
  // A corrected vote must survive a delayed copy of an earlier choice, even after a rejoin.
  const voteReceipts = new Map();
  let sabotageCount = 0;
  const ejectedSet = new Set();

  // B10: Red Light Green Light
  let lightState = gameType === 'red_light_green_light' ? 'GREEN' : null;
  let lightRemainingMs = gameType === 'red_light_green_light' ? RLGL_GREEN_MS : 0;
  let caughtThisRedPhase = new Set();

  // ---- Lazy / dynamic role initialization ----

  function ensureRolesInitialized() {
    const living = livingConnectedPlayers();

    if (gameType === 'sardines' && !sardinesInitialized) {
      if (living.length >= 3) {
        const picked = rng.pick(living);
        sardinesHiderId = picked.id;
        sardinesAnchorId = picked.nodeId;
        sardinesInitialized = true;
      } else if (living.length > 0 || allowSoloFallback) {
        sardinesHiderId = null;
        sardinesAnchorId = rng.pick(hazardPool);
        sardinesInitialized = true;
      }
    }

    if (gameType === 'tag' && !tagInitialized) {
      if (living.length >= 2) {
        const picked = rng.pick(living);
        itPlayerId = picked.id;
        aiTaggerNodeId = null;
        tagInitialized = true;
      } else if (living.length === 1 && allowSoloFallback) {
        itPlayerId = 'ai-tagger';
        const dists = bfsDistances(nodes, living[0].nodeId);
        let farNode = hazardPool[0];
        let maxD = -1;
        for (const nid of playableIds) {
          const d = dists.get(nid) || 0;
          if (d > maxD) {
            maxD = d;
            farNode = nid;
          }
        }
        aiTaggerNodeId = farNode;
        aiTaggerStepMs = TAG_AI_STEP_MS;
        tagInitialized = true;
      }
    }

    if (gameType === 'mafia' && (traitorId === null || !players.has(traitorId)) && living.length > 0) {
      const picked = rng.pick(living);
      traitorId = picked.id;
    }
  }

  // Initialize immediately if playerIds were supplied at creation
  if (players.size > 0) {
    ensureRolesInitialized();
  }

  // ---- Input handlers ----

  function handleNodeTransition(p, fromNodeId, toNodeId) {
    p.prevNodeId = fromNodeId;
    p.nodeId = toNodeId;
    if (fromNodeId === toNodeId) return;

    p.nodeChangedSinceTick = true;
    p.stillnessMs = 0;
    p.sardinesDwellMs = 0;
    p.relicDwellMs = 0;
    p.ventDwellMs = 0;
    p.sabotageDwellMs = 0;

    if (gameType === 'sardines' && p.id === sardinesHiderId) {
      sardinesAnchorId = toNodeId;
    }
  }

  function syncPlayers(playersArray, atMs) {
    if (!Array.isArray(playersArray)) return;
    const t = Number.isFinite(atMs) ? atMs : wallClock;
    const seen = new Set();

    for (const raw of playersArray) {
      if (!raw || typeof raw.id !== 'string' || raw.id.trim() === '') continue;
      const id = raw.id.trim();
      seen.add(id);

      const nextNodeId = raw.nodeId && nodes.has(raw.nodeId) ? raw.nodeId : startNodeId;
      const existing = players.get(id);
      if (!existing) {
        const created = makePlayer(id, raw);
        players.set(id, created);
        if (gameType === 'zombie_lava' && created.downed && !zombieSet.has(id)) {
          zombieSet.add(id);
          emit({ type: 'zombie-turned', playerId: id, nodeId: created.nodeId, reason: 'downed', atMs: t });
        }
      } else {
        const oldNodeId = existing.nodeId;
        existing.connected = raw.connected !== false;
        existing.downed = raw.downed === true || ejectedSet.has(id);
        if (typeof raw.trackingState === 'string') {
          existing.trackingState = raw.trackingState;
        }
        if (raw.nodeId && nodes.has(raw.nodeId) && oldNodeId !== nextNodeId) {
          handleNodeTransition(existing, oldNodeId, nextNodeId, t);
        }
        if (!existing.connected || existing.downed) {
          existing.concealed = false;
          existing.stillnessMs = 0;
        }
        if (gameType === 'zombie_lava' && existing.downed && !zombieSet.has(id)) {
          zombieSet.add(id);
          emit({ type: 'zombie-turned', playerId: id, nodeId: existing.nodeId, reason: 'downed', atMs: t });
        }
      }
    }

    // Remove players no longer present in authoritative roster
    for (const id of Array.from(players.keys())) {
      if (!seen.has(id)) {
        players.delete(id);
        voteReceipts.delete(id);
      }
    }

    // Re-evaluate role initialization (e.g., if sardines transitioned from 0 -> 3+ players before active)
    if (gameType === 'sardines' && !sardinesHiderId && livingConnectedPlayers().length >= 3 && activeElapsedMs === 0) {
      sardinesInitialized = false;
    }
    if (gameType === 'tag' && itPlayerId === 'ai-tagger' && livingConnectedPlayers().length >= 2 && activeElapsedMs === 0) {
      tagInitialized = false;
    }
    ensureRolesInitialized();

    // Keep sardinesAnchorId synced to hider's node if hider exists
    if (gameType === 'sardines' && sardinesHiderId && players.has(sardinesHiderId)) {
      sardinesAnchorId = players.get(sardinesHiderId).nodeId;
    }
  }

  function onPlayerMoved(playerId, fromNodeId, toNodeId, atMs) {
    const p = players.get(playerId);
    if (!p) return { ok: false, error: 'unknown-player' };
    if (!nodes.has(toNodeId)) return { ok: false, error: 'unknown-node' };
    const from = fromNodeId && nodes.has(fromNodeId) ? fromNodeId : p.nodeId;
    handleNodeTransition(p, from, toNodeId, atMs);
    return { ok: true, playerId, fromNodeId: from, toNodeId };
  }

  function onPlayerPoseMotion(playerId, motion, atMs) {
    const p = players.get(playerId);
    if (!p || !motion || typeof motion !== 'object') return { ok: false };
    if (p.trackingState !== 'tracking') {
      p.speedMps = 0;
      p.lateralImpulse = 0;
      p.verticalDipM = 0;
      p.isStill = true;
      p.stillnessMs = 0;
      return { ok: true, ignored: 'tracking-not-ready' };
    }
    const t = Number.isFinite(atMs) ? atMs : wallClock;

    const speedMps = Number.isFinite(motion.speedMps) ? Math.max(0, motion.speedMps) : 0;
    const lateralImpulse = Number.isFinite(motion.lateralImpulse) ? Math.abs(motion.lateralImpulse) : 0;
    const verticalDipM = Number.isFinite(motion.verticalDipM) ? Math.abs(motion.verticalDipM) : 0;
    const nodeChanged = motion.nodeChanged === true;
    const isStill = typeof motion.isStill === 'boolean'
      ? motion.isStill
      : (speedMps <= HIDE_STILL_SPEED_MPS && !nodeChanged);

    p.speedMps = speedMps;
    p.lateralImpulse = lateralImpulse;
    p.verticalDipM = verticalDipM;
    p.isStill = isStill;

    if (!p.hasMotionSinceTick) {
      p.peakSpeedSinceTick = speedMps;
      p.hasMotionSinceTick = true;
    } else if (speedMps > p.peakSpeedSinceTick) {
      p.peakSpeedSinceTick = speedMps;
    }
    if (nodeChanged) {
      p.nodeChangedSinceTick = true;
    }

    // Physical evasion gesture (sidestep or crouch) for obstacle_trap
    if (!isPaused) {
      if (lateralImpulse >= TRAP_SIDESTEP_THRESHOLD) {
        p.evadeRemainingMs = TRAP_EVADE_WINDOW_MS;
        p.lastEvadeType = 'sidestep';
        p.evadeSetAtWallMs = t;
      } else if (verticalDipM >= TRAP_CROUCH_THRESHOLD) {
        p.evadeRemainingMs = TRAP_EVADE_WINDOW_MS;
        p.lastEvadeType = 'crouch';
        p.evadeSetAtWallMs = t;
      }
    }

    return { ok: true };
  }

  // Freeze Tag manual/host trigger
  function tagFreeze(playerId, atMs) {
    const p = players.get(playerId);
    if (!p) return { ok: false, error: 'unknown-player' };
    if (p.downed) return { ok: false, error: 'player-downed' };
    const t = Number.isFinite(atMs) ? atMs : wallClock;
    p.frozen = true;
    p.frozenNodeId = p.nodeId;
    p.thawDwellMs = 0;
    emit({
      type: 'player-frozen',
      playerId: p.id,
      nodeId: p.nodeId,
      atMs: t,
    });
    return { ok: true, playerId: p.id, nodeId: p.nodeId, frozen: true };
  }

  // Mafia vote resolution
  function resolveMeeting(atMs) {
    const tally = Object.create(null);
    let skipCount = 0;
    for (const target of meetingVotes.values()) {
      if (!target || target === 'skip') {
        skipCount += 1;
      } else {
        tally[target] = (tally[target] || 0) + 1;
      }
    }

    let topTarget = null;
    let topVotes = 0;
    let tied = false;
    for (const [targetId, votes] of Object.entries(tally)) {
      if (votes > topVotes) {
        topTarget = targetId;
        topVotes = votes;
        tied = false;
      } else if (votes === topVotes) {
        tied = true;
      }
    }

    let ejectedId = null;
    let wasTraitor = false;
    let outcome = 'no-ejection';

    if (topTarget && !tied && topVotes > skipCount) {
      ejectedId = topTarget;
      ejectedSet.add(ejectedId);
      const targetPlayer = players.get(ejectedId);
      if (targetPlayer) {
        targetPlayer.downed = true;
      }
      wasTraitor = ejectedId === traitorId;
      outcome = wasTraitor ? 'survivors-win' : 'ejected';
    }

    meetingActive = false;
    meetingRemainingMs = 0;
    meetingCooldownMs = MAFIA_MEETING_COOLDOWN_MS;
    meetingVotes = new Map();

    const plainTally = Object.assign({}, tally, skipCount > 0 ? { skip: skipCount } : {});
    emit({
      type: 'mafia-meeting-resolved',
      ejectedId,
      wasTraitor,
      outcome,
      tally: plainTally,
      atMs,
    });

    return { resolved: true, ejectedId, wasTraitor, outcome, tally: plainTally };
  }

  function castVote(voterId, targetId, atMs, commandId) {
    if (gameType !== 'mafia') {
      return { ok: false, error: 'not-mafia-mode' };
    }
    const t = Number.isFinite(atMs) ? atMs : wallClock;
    if (commandId && voteReceipts.get(voterId)?.has(commandId)) return { ok: true, replayed: true };
    if (!meetingActive || isPaused || !isActive || t >= wallClock + meetingRemainingMs) {
      return { ok: false, error: 'no-active-meeting' };
    }
    const voter = players.get(voterId);
    if (!voter || !voter.connected || voter.downed || ejectedSet.has(voterId)) {
      return { ok: false, error: 'ineligible-voter' };
    }

    const normalizedTarget = targetId === null || targetId === undefined || targetId === 'skip'
      ? 'skip'
      : String(targetId);

    if (normalizedTarget !== 'skip') {
      const target = players.get(normalizedTarget);
      if (!target || !target.connected || target.downed || ejectedSet.has(normalizedTarget)) {
        return { ok: false, error: 'invalid-target' };
      }
    }

    meetingVotes.set(voterId, normalizedTarget);
    if (commandId) {
      const receipts = voteReceipts.get(voterId) ?? new Set();
      receipts.add(commandId);
      voteReceipts.set(voterId, receipts);
    }

    const eligible = livingConnectedPlayers();
    if (eligible.length > 0 && eligible.every((p) => meetingVotes.has(p.id))) {
      const result = resolveMeeting(t);
      return Object.assign({ ok: true }, result);
    }

    return { ok: true, resolved: false, votesCast: meetingVotes.size, eligibleCount: eligible.length };
  }

  // ---- Per-mode active tick steppers ----

  function stepHideAndSeek(dt, atMs) {
    for (const id of sortedPlayerIds()) {
      const p = players.get(id);
      if (!p.connected || p.downed) {
        p.concealed = false;
        p.stillnessMs = 0;
        continue;
      }
      const node = nodes.get(p.nodeId);
      const forbidden = !node || node.forbidden;
      if (forbidden || p.nodeChangedSinceTick || p.peakSpeedSinceTick > HIDE_BREAK_SPEED_MPS) {
        p.stillnessMs = 0;
        if (p.concealed) {
          p.concealed = false;
          emit({
            type: 'concealment-broken',
            playerId: p.id,
            nodeId: p.nodeId,
            reason: forbidden ? 'forbidden-node' : (p.nodeChangedSinceTick ? 'node-changed' : 'moved'),
            atMs,
          });
        }
      } else if (p.speedMps <= HIDE_STILL_SPEED_MPS && p.peakSpeedSinceTick <= HIDE_STILL_SPEED_MPS) {
        p.stillnessMs += dt;
        if (!p.concealed && p.stillnessMs >= HIDE_CONCEAL_MS) {
          p.concealed = true;
          emit({
            type: 'player-concealed',
            playerId: p.id,
            nodeId: p.nodeId,
            atMs,
          });
        }
      } else if (!p.concealed) {
        p.stillnessMs = 0;
      }
    }
  }

  function stepSardines(dt, atMs) {
    ensureRolesInitialized();
    if (sardinesHiderId && players.has(sardinesHiderId)) {
      sardinesAnchorId = players.get(sardinesHiderId).nodeId;
    }
    if (!sardinesAnchorId) return;

    const seekers = livingConnectedPlayers().filter((p) => p.id !== sardinesHiderId);
    for (const p of seekers) {
      if (sardinesFoundBy.has(p.id)) continue;
      if (p.nodeId === sardinesAnchorId && !p.nodeChangedSinceTick && p.speedMps <= HIDE_STILL_SPEED_MPS && p.peakSpeedSinceTick <= HIDE_STILL_SPEED_MPS) {
        p.sardinesDwellMs += dt;
        if (p.sardinesDwellMs >= SARDINES_DWELL_MS) {
          sardinesFoundBy.add(p.id);
          const foundList = Array.from(sardinesFoundBy).sort();
          const allFound = seekers.length > 0 && seekers.every((s) => sardinesFoundBy.has(s.id));
          emit({
            type: 'sardines-joined',
            playerId: p.id,
            nodeId: sardinesAnchorId,
            foundBy: foundList,
            allFound,
            atMs,
          });
          if (allFound && !sardinesCompleteEmitted) {
            sardinesCompleteEmitted = true;
            emit({
              type: 'sardines-complete',
              nodeId: sardinesAnchorId,
              foundBy: foundList,
              atMs,
            });
          }
        }
      } else {
        p.sardinesDwellMs = 0;
      }
    }
  }

  function pickGoose(atMs) {
    const living = livingConnectedPlayers();
    if (living.length === 0) return;
    const target = rng.pick(living);
    const dists = bfsDistances(nodes, target.nodeId);
    const safeCandidates = playableIds.filter((nid) => {
      const d = dists.get(nid);
      return Number.isInteger(d) && d >= 1;
    });
    const safeNode = safeCandidates.length > 0
      ? rng.pick(safeCandidates)
      : target.nodeId;

    gooseTargetId = target.id;
    gooseSafeNodeId = safeNode;
    gooseRemainingMs = GOOSE_DURATION_MS;
    emit({
      type: 'goose-selected',
      playerId: gooseTargetId,
      gooseTargetId,
      nodeId: gooseSafeNodeId,
      gooseSafeNodeId,
      durationMs: GOOSE_DURATION_MS,
      atMs,
    });
  }

  function stepDuckDuckGoose(dt, atMs) {
    let remaining = dt;
    let curMs = atMs - dt;
    let guard = 0;

    while (remaining >= 0 && guard < 100) {
      guard += 1;

      // Check immediate safe arrival if goose is active
      if (gooseTargetId) {
        const target = players.get(gooseTargetId);
        if (!target || !target.connected || target.downed) {
          gooseTargetId = null;
          gooseSafeNodeId = null;
          gooseRemainingMs = 0;
        } else if (target.nodeId === gooseSafeNodeId) {
          emit({
            type: 'goose-safe',
            playerId: gooseTargetId,
            nodeId: gooseSafeNodeId,
            atMs: curMs,
          });
          gooseTargetId = null;
          gooseSafeNodeId = null;
          gooseRemainingMs = 0;
        }
      }

      if (remaining === 0) break;

      const nextBoundary = Math.min(
        remaining,
        gooseNextPickInMs > 0 ? gooseNextPickInMs : remaining,
        gooseTargetId && gooseRemainingMs > 0 ? gooseRemainingMs : remaining
      );

      curMs += nextBoundary;
      remaining -= nextBoundary;
      gooseNextPickInMs -= nextBoundary;

      if (gooseTargetId) {
        gooseRemainingMs -= nextBoundary;
        const target = players.get(gooseTargetId);
        if (target && target.connected && !target.downed && target.nodeId === gooseSafeNodeId) {
          emit({
            type: 'goose-safe',
            playerId: gooseTargetId,
            nodeId: gooseSafeNodeId,
            atMs: curMs,
          });
          gooseTargetId = null;
          gooseSafeNodeId = null;
          gooseRemainingMs = 0;
        } else if (gooseRemainingMs <= 0) {
          emit({
            type: 'goose-caught',
            playerId: gooseTargetId,
            nodeId: target ? target.nodeId : null,
            gooseSafeNodeId,
            damage: GOOSE_DAMAGE,
            reason: 'goose-timeout',
            atMs: curMs,
          });
          gooseTargetId = null;
          gooseSafeNodeId = null;
          gooseRemainingMs = 0;
        }
      }

      if (gooseNextPickInMs <= 0) {
        gooseNextPickInMs += GOOSE_INTERVAL_MS;
        pickGoose(curMs);
      }
    }
  }

  function stepFreezeTag(dt, atMs) {
    const living = livingConnectedPlayers();
    for (const p of living) {
      if (!p.frozen) continue;

      if (p.nodeChangedSinceTick || p.peakSpeedSinceTick > FREEZE_DRIFT_SPEED_MPS) {
        emit({
          type: 'frozen-drift-warning',
          playerId: p.id,
          nodeId: p.nodeId,
          frozenNodeId: p.frozenNodeId,
          reason: p.nodeChangedSinceTick ? 'left-frozen-node' : 'moved-while-frozen',
          atMs,
        });
      }

      // Look for an unfrozen living teammate at the exact same node
      const rescuer = living.find(
        (other) => other.id !== p.id && !other.frozen && other.nodeId === p.nodeId && !other.nodeChangedSinceTick
      );
      if (rescuer) {
        p.thawDwellMs += dt;
        if (p.thawDwellMs >= FREEZE_THAW_MS) {
          p.frozen = false;
          p.frozenNodeId = null;
          p.thawDwellMs = 0;
          emit({
            type: 'freeze-thawed',
            playerId: p.id,
            thawedBy: rescuer.id,
            nodeId: p.nodeId,
            atMs,
          });
        }
      } else {
        p.thawDwellMs = 0;
      }
    }
  }

  function stepZombieLava(dt, atMs) {
    let remaining = dt;
    let curMs = atMs - dt;
    let guard = 0;

    while (remaining >= 0 && guard < 100) {
      guard += 1;
      const step = remaining === 0 ? 0 : Math.min(remaining, Math.max(1, lavaPhaseRemainingMs));

      if (step > 0) {
        curMs += step;
        remaining -= step;
        lavaPhaseRemainingMs -= step;

        // Burn damage while erupting
        if (lavaPhase === 'erupting') {
          for (const id of sortedPlayerIds()) {
            const p = players.get(id);
            if (!p.connected || p.downed || zombieSet.has(id)) {
              p.lavaExposureMs = 0;
              continue;
            }
            if (lavaNodes.includes(p.nodeId)) {
              p.lavaExposureMs += step;
              while (p.lavaExposureMs >= LAVA_BURN_INTERVAL_MS) {
                p.lavaExposureMs -= LAVA_BURN_INTERVAL_MS;
                emit({
                  type: 'lava-burn',
                  playerId: id,
                  nodeId: p.nodeId,
                  damage: LAVA_BURN_DAMAGE,
                  reason: 'erupting-lava',
                  atMs: curMs,
                });
              }
            } else {
              p.lavaExposureMs = 0;
            }
          }
        } else {
          for (const p of players.values()) {
            p.lavaExposureMs = 0;
          }
        }

        // Advance lava phase when timer hits 0
        if (lavaPhaseRemainingMs <= 0) {
          if (lavaPhase === 'telegraph') {
            lavaPhase = 'erupting';
            lavaPhaseRemainingMs = LAVA_ERUPT_MS;
            lavaNodes = lavaTelegraphNodes.slice();
            emit({ type: 'lava-erupting', nodes: lavaNodes.slice(), atMs: curMs });
          } else if (lavaPhase === 'erupting') {
            lavaPhase = 'cool';
            lavaPhaseRemainingMs = LAVA_COOL_MS;
            lavaNodes = [];
            lavaTelegraphNodes = [];
            for (const p of players.values()) p.lavaExposureMs = 0;
            emit({ type: 'lava-cooled', nodes: [], atMs: curMs });
          } else {
            lavaPhase = 'telegraph';
            lavaPhaseRemainingMs = LAVA_TELEGRAPH_MS;
            lavaTelegraphNodes = rng.sample(hazardPool, LAVA_NODE_COUNT);
            lavaNodes = [];
            emit({ type: 'lava-telegraph', nodes: lavaTelegraphNodes.slice(), atMs: curMs });
          }
        }
      }

      if (remaining === 0) break;
    }

    // Zombie contact infection (downed players turned zombie infect healthy players on same node)
    const activeZombies = sortedPlayerIds()
      .map((id) => players.get(id))
      .filter((p) => p && p.connected && zombieSet.has(p.id));

    if (activeZombies.length > 0) {
      for (const id of sortedPlayerIds()) {
        const p = players.get(id);
        if (!p.connected || p.downed || zombieSet.has(id)) continue;
        const infector = activeZombies.find((z) => z.nodeId === p.nodeId);
        if (infector) {
          zombieSet.add(p.id);
          emit({
            type: 'zombie-infected',
            playerId: p.id,
            infectedBy: infector.id,
            nodeId: p.nodeId,
            atMs,
          });
        }
      }
    }
  }

  function stepScavengerHunt(dt, atMs) {
    for (const p of livingConnectedPlayers()) {
      if (relicNodes.includes(p.nodeId) && !p.nodeChangedSinceTick && p.speedMps <= HIDE_STILL_SPEED_MPS && p.peakSpeedSinceTick <= HIDE_STILL_SPEED_MPS) {
        p.relicDwellMs += dt;
        if (p.relicDwellMs >= SCAVENGER_DWELL_MS) {
          const collectedNode = p.nodeId;
          relicNodes = relicNodes.filter((nid) => nid !== collectedNode);
          collectedRelicNodes.push(collectedNode);
          for (const other of players.values()) {
            if (other.nodeId === collectedNode) other.relicDwellMs = 0;
          }
          emit({
            type: 'relic-collected',
            playerId: p.id,
            nodeId: collectedNode,
            collectedCount: collectedRelicNodes.length,
            totalCount: collectedRelicNodes.length + relicNodes.length,
            remainingCount: relicNodes.length,
            atMs,
          });
          if (relicNodes.length === 0) {
            emit({
              type: 'scavenger-complete',
              playerId: p.id,
              collectedCount: collectedRelicNodes.length,
              atMs,
            });
          }
        }
      } else {
        p.relicDwellMs = 0;
      }
    }
  }

  function checkArmedTraps(atMs) {
    if (trapPhase !== 'armed' || trapNodes.length === 0) return;
    for (const p of livingConnectedPlayers()) {
      if (!trapNodes.includes(p.nodeId)) continue;
      const key = `${p.id}@${p.nodeId}`;
      if (trapResolvedThisCycle.has(key)) continue;
      trapResolvedThisCycle.add(key);

      if (p.evadeRemainingMs > 0) {
        emit({
          type: 'trap-evaded',
          playerId: p.id,
          nodeId: p.nodeId,
          evadeType: p.lastEvadeType || 'sidestep',
          atMs,
        });
      } else {
        emit({
          type: 'trap-triggered',
          playerId: p.id,
          nodeId: p.nodeId,
          damage: TRAP_DAMAGE,
          reason: 'armed-trap',
          atMs,
        });
      }
    }
  }

  function decrementEvadeTimers(stepDt, curMs) {
    for (const p of players.values()) {
      if (p.evadeRemainingMs <= 0) continue;
      if (p.evadeSetAtWallMs !== null && p.evadeSetAtWallMs > curMs - stepDt) {
        const elapsedSinceSet = Math.max(0, curMs - p.evadeSetAtWallMs);
        p.evadeRemainingMs = Math.max(0, TRAP_EVADE_WINDOW_MS - elapsedSinceSet);
        p.evadeSetAtWallMs = null;
      } else {
        p.evadeRemainingMs = Math.max(0, p.evadeRemainingMs - stepDt);
      }
      if (p.evadeRemainingMs === 0) {
        p.lastEvadeType = null;
      }
    }
  }

  function stepObstacleTrap(dt, atMs) {
    let remaining = dt;
    let curMs = atMs - dt;
    let guard = 0;

    if (dt === 0) {
      checkArmedTraps(atMs);
      return;
    }

    while (remaining > 0 && guard < 100) {
      guard += 1;
      const step = Math.min(remaining, Math.max(1, trapPhaseRemainingMs));
      curMs += step;
      remaining -= step;
      trapPhaseRemainingMs -= step;

      decrementEvadeTimers(step, curMs);
      checkArmedTraps(curMs);

      if (trapPhaseRemainingMs <= 0) {
        if (trapPhase === 'telegraph') {
          trapPhase = 'armed';
          trapPhaseRemainingMs = TRAP_ARMED_MS;
          trapNodes = trapTelegraphNodes.slice();
          trapResolvedThisCycle = new Set();
          emit({ type: 'trap-armed', nodes: trapNodes.slice(), atMs: curMs });
          checkArmedTraps(curMs);
        } else if (trapPhase === 'armed') {
          trapPhase = 'cool';
          trapPhaseRemainingMs = TRAP_COOL_MS;
          trapNodes = [];
          trapTelegraphNodes = [];
          trapResolvedThisCycle = new Set();
          emit({ type: 'trap-disarmed', nodes: [], atMs: curMs });
        } else {
          trapPhase = 'telegraph';
          trapPhaseRemainingMs = TRAP_TELEGRAPH_MS;
          trapTelegraphNodes = rng.sample(hazardPool, TRAP_NODE_COUNT);
          trapNodes = [];
          trapResolvedThisCycle = new Set();
          emit({ type: 'trap-telegraph', nodes: trapTelegraphNodes.slice(), atMs: curMs });
        }
      }
    }
  }

  function spreadGasOneNode(atMs) {
    if (gasNodes.length >= maxGasNodes) return;
    if (gasNodes.length === 0 && gasOriginNodeId) {
      gasNodes = [gasOriginNodeId];
      emit({ type: 'gas-spread', nodeId: gasOriginNodeId, gasNodes: gasNodes.slice(), atMs });
      return;
    }
    const currentSet = new Set(gasNodes);
    const frontier = [];
    const seen = new Set();
    for (const gid of gasNodes) {
      const node = nodes.get(gid);
      if (!node) continue;
      for (const nb of node.connections) {
        const nbNode = nodes.get(nb);
        if (!nbNode || nbNode.forbidden || currentSet.has(nb) || seen.has(nb)) continue;
        seen.add(nb);
        frontier.push(nb);
      }
    }
    if (frontier.length === 0) return;
    // Order by BFS distance from gas origin, then node id for deterministic BFS ring growth
    frontier.sort((a, b) => {
      const da = gasOriginDists.has(a) ? gasOriginDists.get(a) : 999;
      const db = gasOriginDists.has(b) ? gasOriginDists.get(b) : 999;
      if (da !== db) return da - db;
      return a.localeCompare(b);
    });
    const nextNode = frontier[0];
    gasNodes.push(nextNode);
    emit({ type: 'gas-spread', nodeId: nextNode, gasNodes: gasNodes.slice(), atMs });
  }

  function stepSpreadingGas(dt, atMs) {
    let remaining = dt;
    let curMs = atMs - dt;
    let guard = 0;

    while (remaining > 0 && guard < 100) {
      guard += 1;
      const step = Math.min(remaining, Math.max(1, gasSpreadTimerMs));
      curMs += step;
      remaining -= step;
      gasSpreadTimerMs -= step;

      // Gas damage tick
      for (const p of livingConnectedPlayers()) {
        if (gasNodes.includes(p.nodeId)) {
          p.gasExposureMs += step;
          while (p.gasExposureMs >= GAS_TICK_INTERVAL_MS) {
            p.gasExposureMs -= GAS_TICK_INTERVAL_MS;
            emit({
              type: 'gas-damage',
              playerId: p.id,
              nodeId: p.nodeId,
              damage: GAS_TICK_DAMAGE,
              reason: 'spreading-gas',
              atMs: curMs,
            });
          }
        } else {
          p.gasExposureMs = 0;
        }

        // Venting gas by dwelling at tribute-door or mouth
        if (ventIds.includes(p.nodeId) && !p.nodeChangedSinceTick) {
          p.ventDwellMs += step;
          if (p.ventDwellMs >= GAS_VENT_DWELL_MS) {
            p.ventDwellMs = 0;
            let removedNodes = [];
            if (gasNodes.length > 0) {
              let maxRing = -1;
              for (const gid of gasNodes) {
                const ring = gasOriginDists.has(gid) ? gasOriginDists.get(gid) : 0;
                if (ring > maxRing) maxRing = ring;
              }
              removedNodes = gasNodes.filter((gid) => {
                const ring = gasOriginDists.has(gid) ? gasOriginDists.get(gid) : 0;
                return ring === maxRing;
              });
              gasNodes = gasNodes.filter((gid) => !removedNodes.includes(gid));
            }
            emit({
              type: 'gas-vented',
              playerId: p.id,
              nodeId: p.nodeId,
              removedNodes,
              gasNodes: gasNodes.slice(),
              atMs: curMs,
            });
          }
        } else {
          p.ventDwellMs = 0;
        }
      }

      if (gasSpreadTimerMs <= 0) {
        gasSpreadTimerMs += GAS_SPREAD_INTERVAL_MS;
        spreadGasOneNode(curMs);
      }
    }
  }

  function stepTag(dt, atMs) {
    ensureRolesInitialized();

    for (const p of players.values()) {
      if (p.tagImmunityMs > 0) {
        p.tagImmunityMs = Math.max(0, p.tagImmunityMs - dt);
      }
    }

    const living = livingConnectedPlayers();
    if (living.length === 0) return;

    // Solo AI tagger fallback
    if (itPlayerId === 'ai-tagger') {
      const target = living[0];
      aiTaggerStepMs -= dt;
      while (aiTaggerStepMs <= 0) {
        aiTaggerStepMs += TAG_AI_STEP_MS;
        if (aiTaggerNodeId && aiTaggerNodeId !== target.nodeId) {
          const hop = bfsNextHop(nodes, aiTaggerNodeId, target.nodeId);
          if (hop) aiTaggerNodeId = hop;
        }
      }
      if (aiTaggerNodeId === target.nodeId && target.tagImmunityMs <= 0) {
        target.tagImmunityMs = TAG_IMMUNITY_MS;
        emit({
          type: 'tag-transfer',
          fromPlayerId: 'ai-tagger',
          toPlayerId: target.id,
          playerId: target.id,
          nodeId: target.nodeId,
          damage: TAG_AI_DAMAGE,
          immunityMs: TAG_IMMUNITY_MS,
          atMs,
        });
      }
      return;
    }

    // Multiplayer Tag
    if (!itPlayerId || !players.has(itPlayerId) || !players.get(itPlayerId).connected || players.get(itPlayerId).downed) {
      itPlayerId = living[0].id;
    }
    const itPlayer = players.get(itPlayerId);
    if (!itPlayer) return;

    const victim = living.find(
      (p) => p.id !== itPlayerId && p.nodeId === itPlayer.nodeId && p.tagImmunityMs <= 0
    );
    if (victim) {
      const previousIt = itPlayerId;
      itPlayerId = victim.id;
      itPlayer.tagImmunityMs = TAG_IMMUNITY_MS;
      emit({
        type: 'tag-transfer',
        fromPlayerId: previousIt,
        toPlayerId: victim.id,
        playerId: victim.id,
        nodeId: victim.nodeId,
        immunityMs: TAG_IMMUNITY_MS,
        atMs,
      });
    }
  }

  function stepMafia(dt, atMs) {
    ensureRolesInitialized();

    if (meetingCooldownMs > 0) {
      meetingCooldownMs = Math.max(0, meetingCooldownMs - dt);
    }

    if (meetingActive) {
      meetingRemainingMs = Math.max(0, meetingRemainingMs - dt);
      if (meetingRemainingMs <= 0) {
        resolveMeeting(atMs);
      }
      return;
    }

    const living = livingConnectedPlayers();

    // 1. Traitor dwelling alone at a sabotage node for 3000ms triggers sabotage
    const traitor = traitorId ? players.get(traitorId) : null;
    if (traitor && traitor.connected && !traitor.downed && !ejectedSet.has(traitor.id)) {
      const onSabotageNode = sabotageNodeIds.includes(traitor.nodeId);
      const playersAtNode = living.filter((p) => p.nodeId === traitor.nodeId);
      const alone = playersAtNode.length === 1 && playersAtNode[0].id === traitor.id;

      if (onSabotageNode && alone && !traitor.nodeChangedSinceTick) {
        traitor.sabotageDwellMs += dt;
        if (traitor.sabotageDwellMs >= MAFIA_SABOTAGE_DWELL_MS) {
          traitor.sabotageDwellMs = 0;
          sabotageCount += 1;
          // PRIVACY: Never include traitorId, playerId, or nodeId in public sabotage event!
          emit({
            type: 'mafia-sabotage',
            sabotageCount,
            atMs,
          });
        }
      } else {
        traitor.sabotageDwellMs = 0;
      }
    }

    // 2. 2+ living players dwelling at hall (meeting anchor) for 2500ms opens meeting
    if (meetingCooldownMs <= 0) {
      const atMeetingAnchor = living.filter((p) => p.nodeId === meetingAnchorId && !p.nodeChangedSinceTick);
      if (atMeetingAnchor.length >= 2) {
        meetingDwellMs += dt;
        if (meetingDwellMs >= MAFIA_MEETING_DWELL_MS) {
          meetingDwellMs = 0;
          meetingActive = true;
          meetingVotes = new Map();
          meetingRemainingMs = MAFIA_MEETING_DURATION_MS;
          emit({
            type: 'mafia-meeting-started',
            nodeId: meetingAnchorId,
            participantIds: atMeetingAnchor.map((p) => p.id),
            durationMs: MAFIA_MEETING_DURATION_MS,
            atMs,
          });
        }
      } else {
        meetingDwellMs = 0;
      }
    }
  }

  function checkRedLightMotion(atMs) {
    if (lightState !== 'RED') return;
    for (const id of sortedPlayerIds()) {
      const p = players.get(id);
      if (!p.connected || p.downed || p.trackingState !== 'tracking' || caughtThisRedPhase.has(id)) continue;
      if (p.peakSpeedSinceTick > RLGL_RED_SPEED_THRESHOLD || p.nodeChangedSinceTick) {
        caughtThisRedPhase.add(id);
        emit({
          type: 'red-light-caught',
          playerId: id,
          nodeId: p.nodeId,
          damage: RLGL_RED_DAMAGE,
          speedMps: p.peakSpeedSinceTick,
          reason: p.nodeChangedSinceTick ? 'node-changed-on-red' : 'moved-on-red',
          atMs,
        });
      }
    }
  }

  function stepRedLightGreenLight(dt, atMs) {
    let remaining = dt;
    let curMs = atMs - dt;
    let guard = 0;

    if (dt === 0) {
      checkRedLightMotion(atMs);
      return;
    }

    while (remaining > 0 && guard < 100) {
      guard += 1;
      const step = Math.min(remaining, Math.max(1, lightRemainingMs));
      curMs += step;
      remaining -= step;
      lightRemainingMs -= step;

      // Check motion during RED before transitioning out
      if (lightState === 'RED') {
        checkRedLightMotion(curMs);
      }

      if (lightRemainingMs <= 0) {
        if (lightState === 'GREEN') {
          lightState = 'YELLOW';
          lightRemainingMs = RLGL_YELLOW_MS;
        } else if (lightState === 'YELLOW') {
          lightState = 'RED';
          lightRemainingMs = RLGL_RED_MS;
          caughtThisRedPhase = new Set();
        } else {
          lightState = 'GREEN';
          lightRemainingMs = RLGL_GREEN_MS;
          caughtThisRedPhase = new Set();
        }
        emit({
          type: 'light-changed',
          lightState,
          lightRemainingMs,
          atMs: curMs,
        });
      }
    }
  }

  function clearPerTickLatches() {
    for (const p of players.values()) {
      p.hasMotionSinceTick = false;
      p.peakSpeedSinceTick = p.speedMps;
      p.nodeChangedSinceTick = false;
    }
  }

  // ---- Main clock step ----

  function advanceTo(atMs, flags = {}) {
    const nextMs = Number.isFinite(atMs) ? atMs : wallClock;
    const active = Boolean(flags && flags.active === true);
    const paused = Boolean(flags && flags.paused === true);

    const prevWall = wallClock;
    if (nextMs > wallClock) {
      wallClock = nextMs;
    }

    isActive = active;
    isPaused = paused;

    // Freeze cleanly whenever not active or paused (LOBBY, BREATHER_*, hostPaused, STOPPED)
    if (!active || paused) {
      // Discard any stale per-tick motion bursts accumulated while paused/inactive
      for (const p of players.values()) {
        p.hasMotionSinceTick = false;
        p.peakSpeedSinceTick = 0;
        p.nodeChangedSinceTick = false;
        p.evadeSetAtWallMs = null;
      }
      return [];
    }

    const dt = Math.max(0, wallClock - prevWall);
    activeElapsedMs += dt;

    switch (gameType) {
      case 'hide_and_seek':
        stepHideAndSeek(dt, wallClock);
        break;
      case 'sardines':
        stepSardines(dt, wallClock);
        break;
      case 'duck_duck_goose':
        stepDuckDuckGoose(dt, wallClock);
        break;
      case 'freeze_tag':
        stepFreezeTag(dt, wallClock);
        break;
      case 'zombie_lava':
        stepZombieLava(dt, wallClock);
        break;
      case 'scavenger_hunt':
        stepScavengerHunt(dt, wallClock);
        break;
      case 'obstacle_trap':
        stepObstacleTrap(dt, wallClock);
        break;
      case 'spreading_gas':
        stepSpreadingGas(dt, wallClock);
        break;
      case 'tag':
        stepTag(dt, wallClock);
        break;
      case 'mafia':
        stepMafia(dt, wallClock);
        break;
      case 'red_light_green_light':
        stepRedLightGreenLight(dt, wallClock);
        break;
      default:
        break;
    }

    clearPerTickLatches();

    const drained = pendingEvents;
    pendingEvents = [];
    return drained;
  }

  // ---- Telemetry views (strict privacy separation for Mafia) ----

  function computeHazardNodes() {
    if (gameType === 'zombie_lava') return lavaNodes.slice();
    if (gameType === 'obstacle_trap') return trapNodes.slice();
    if (gameType === 'spreading_gas') return gasNodes.slice();
    if (gameType === 'tag' && itPlayerId === 'ai-tagger' && aiTaggerNodeId) return [aiTaggerNodeId];
    return [];
  }

  function computeSafeNodes() {
    if (gameType === 'duck_duck_goose') return gooseSafeNodeId ? [gooseSafeNodeId] : [];
    if (gameType === 'spreading_gas') return ventIds.slice();
    if (gameType === 'mafia') return [meetingAnchorId];
    return [];
  }

  function computeTelegraphNodes() {
    if (gameType === 'zombie_lava' && lavaPhase === 'telegraph') return lavaTelegraphNodes.slice();
    if (gameType === 'obstacle_trap' && trapPhase === 'telegraph') return trapTelegraphNodes.slice();
    return [];
  }

  function getPublicState() {
    const concealedPlayerIds = sortedPlayerIds().filter((id) => players.get(id).concealed);
    const frozenPlayerIds = sortedPlayerIds().filter((id) => players.get(id).frozen);
    const zombiePlayerIds = Array.from(zombieSet).sort();
    const hazardNodes = computeHazardNodes();
    const safeNodes = computeSafeNodes();

    // STRICT REDACTION: traitorId is NEVER included in public state!
    return {
      gameType,
      gameIndex,
      gameName,
      active: isActive && !isPaused,
      paused: isPaused,
      theme,
      lightState,
      lightRemainingMs,
      hazardNodes,
      safeNodes,
      trapNodes: trapNodes.slice(),
      gasNodes: gasNodes.slice(),
      lavaNodes: lavaNodes.slice(),
      relicNodes: relicNodes.slice(),
      gooseTargetId,
      gooseSafeNodeId,
      itPlayerId,
      sardinesAnchorId,
      concealedPlayerIds,
      frozenPlayerIds,
      zombiePlayerIds,
      meetingActive,
      sabotageCount,
      walkLog,
      foundBy: Array.from(sardinesFoundBy).sort(),
      ejectedPlayerIds: Array.from(ejectedSet).sort(),
      lavaPhase,
      trapPhase,
      telegraphNodes: computeTelegraphNodes(),
      sabotageNodes: gameType === 'mafia' ? sabotageNodeIds.slice() : [],
    };
  }

  function computeDwellProgress(viewerId) {
    const p = players.get(viewerId);
    if (!p) return 0;
    switch (gameType) {
      case 'hide_and_seek':
        return Math.min(1, p.stillnessMs / HIDE_CONCEAL_MS);
      case 'sardines':
        return sardinesFoundBy.has(viewerId) ? 1 : Math.min(1, p.sardinesDwellMs / SARDINES_DWELL_MS);
      case 'freeze_tag': {
        if (p.frozen) return Math.min(1, p.thawDwellMs / FREEZE_THAW_MS);
        const frozenHere = Array.from(players.values()).find((o) => o.frozen && o.nodeId === p.nodeId);
        return frozenHere ? Math.min(1, frozenHere.thawDwellMs / FREEZE_THAW_MS) : 0;
      }
      case 'scavenger_hunt':
        return Math.min(1, p.relicDwellMs / SCAVENGER_DWELL_MS);
      case 'spreading_gas':
        return Math.min(1, p.ventDwellMs / GAS_VENT_DWELL_MS);
      case 'mafia': {
        if (viewerId === traitorId && p.sabotageDwellMs > 0) {
          return Math.min(1, p.sabotageDwellMs / MAFIA_SABOTAGE_DWELL_MS);
        }
        if (p.nodeId === meetingAnchorId && meetingDwellMs > 0) {
          return Math.min(1, meetingDwellMs / MAFIA_MEETING_DWELL_MS);
        }
        return 0;
      }
      default:
        return 0;
    }
  }

  function getViewerState(viewerId) {
    const pub = getPublicState();
    const p = players.get(viewerId);

    const you = {
      playerId: viewerId,
      concealed: Boolean(p && p.concealed),
      frozen: Boolean(p && p.frozen),
      isIt: gameType === 'tag' && itPlayerId === viewerId,
      isZombie: gameType === 'zombie_lava' && zombieSet.has(viewerId),
      isGoose: gameType === 'duck_duck_goose' && gooseTargetId === viewerId,
      inHazard: Boolean(p && pub.hazardNodes.includes(p.nodeId)),
      stillnessMs: p ? p.stillnessMs : 0,
      dwellProgress: computeDwellProgress(viewerId),
    };

    if (gameType === 'mafia') {
      const isTraitor = Boolean(traitorId && viewerId === traitorId);
      you.isTraitor = isTraitor;
      you.role = isTraitor ? 'traitor' : 'survivor';
    }

    return Object.assign({}, pub, { you });
  }

  return {
    syncPlayers,
    onPlayerPoseMotion,
    onPlayerMoved,
    advanceTo,
    tagFreeze,
    castVote,
    getPublicState,
    getViewerState,
    getResolvedMeta: () => Object.assign({}, resolved),
  };
}

module.exports = {
  GAME_TYPES,
  GAME_TYPE_BY_ID,
  DEFAULT_HAUNT_GAME_TYPE,
  GENRES,
  ARCHETYPE_NAMES,
  RED_LIGHT_MOVE_SPEED_MPS,
  isGameLegal,
  resolveGameType,
  createGameTypeOverlay,
};
