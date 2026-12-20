'use strict';

/*
 * The Guardian Wakes full-haunt authoritative loop director (H7-03.guardian-wakes — Arachne web + Talos stone guardian).
 * Engine slug `guardian`. Built on haunt-kit.js exactly like demon-haunt.js; the haunt owns state S, the kit owns the clock,
 * phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate and checkpoint core.
 *
 * Binding spec: wave13/reviewed/H7-03-guardian-wakes.md (reviewed text wins over the original spec; §1 fiction/slug/ids only).
 * Tags: LOCKED = owner lock, SOURCE = number in the scenario JSON, DESIGN DRAFT = chosen by the reviewed spec.
 *
 * Flow: LOBBY -> begin ("solo: hard" declared here, before start) -> PREP (a portable D286 waits at hall) -> start
 *   R1  three spiderlings + web-1 at hall-fork. Clear = spiderlings dead AND web-1 cut.
 *   R2  wave one: two spiderlings. Wave two (immediately after wave one clears): two spiderlings + web-2 at corner-a + a spider
 *       at corner-b + Talos at tribute-door (invulnerable). Clear = four spiderlings + spider dead AND web-2 cut.
 *   R3  web-3 at corner-b + fresh spider + N spiderlings + Talos. All three cuts, then speakTrueName{} (no argument, no text)
 *       at spine, then strikes count: 50 damage in 5 s drops Talos for a 12 s suppression, a DIFFERENT player (multiplayer)
 *       holds the wipe at mouth for 3 s. A failed fall is one recovery; the third is GUARDIAN_RECOVERED_X3.
 *
 * No true-name string exists anywhere: the name step is a node-bound tap carrying nothing, so there is nothing to leak.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const HAUNT_FINALES = require('../minotaur-scene/sandbox/content/haunt-finales.json');

const {
  createHauntKit, damageWindow, freshNonce, mixSeed32, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO = HAUNT_FINALES.scenarios.find((s) => s.id === 'H7-03.guardian-wakes');
const role = (name, fallback) => (SCENARIO && SCENARIO.roles && SCENARIO.roles[name]) || fallback;
const scnInt = (key, fallback) => (SCENARIO && Number.isInteger(SCENARIO[key]) ? SCENARIO[key] : fallback);

const SCENARIO_ID = SCENARIO ? SCENARIO.id : 'H7-03.guardian-wakes';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const UNMADE_OUTCOME = 'GUARDIAN_UNMADE';
const RECOVERED_X3_OUTCOME = 'GUARDIAN_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const WEB_IDS = ['web-1', 'web-2', 'web-3'];
const WEB_NODES = { 'web-1': role('web-1', 'hall-fork'), 'web-2': role('web-2', 'corner-a'), 'web-3': role('web-3', 'corner-b') };
const WIPE_NODE = role('guardian-wipe', 'mouth');
const NAME_NODE = 'spine'; // slice: the true name is spoken at the mirror (spine)
const DOOR_NODE = 'tribute-door';
const SPAWN_NODE = 'hall';
const SPIDER_NODE = 'corner-b';
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT: repeating support spawn order

const WEB_CUT_MS = scnInt('webCutDurationMs', 2000); // SOURCE
const WIPE_MS = scnInt('wipeDurationMs', 3000); // SOURCE
const SANDBOX_MIN_PLAYERS = scnInt('minPlayers', 2); // the sandbox slice says 2 ...
const MIN_PLAYERS = 1; // ... this engine (and its host registration) accepts 1: solo is "hard", not impossible

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED
const BOSS_DAMAGE = 20; // LOCKED
const SUPPRESS_DAMAGE = 50; // LOCKED stun threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s (the window is (now-5000, now])
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT overseer ruling (includes the 2 s stun, never 14 s)
const RECOVERY_HP_FRACTION = 0.5; // DESIGN DRAFT: recovery restores 50% of max boss HP
const MAX_RECOVERIES = 3; // DESIGN DRAFT (invented loss): third failed fall = GUARDIAN_RECOVERED_X3
const TALOS_DODGE = 0.1; // DESIGN DRAFT: R3 only
const SPIDER_DODGE = 0.25;
const TALOS_CYCLE_MS = 8000; // DESIGN DRAFT: repeating cycle per spawn / recovery
const TALOS_ANNOUNCE_AT_MS = 6500; // GUARDIAN_STEP / STONE_GRIND announced here ...
const TALOS_TELL_MS = TALOS_CYCLE_MS - TALOS_ANNOUNCE_AT_MS; // ... 1500 ms tell (>= 1000 LOCKED)

const SPIDERLING_HP = 20; // LOCKED swarm
const SPIDERLING_DAMAGE = 10; // LOCKED swarm
const SPIDER_HP = 100; // LOCKED secondary
const SPIDER_DAMAGE = 20; // LOCKED secondary
const ENEMY_MOVE_MS = 4000; // DESIGN DRAFT (shared)
const SPIDER_MOVE_MS = 2000; // DESIGN DRAFT: spider patrol step
const ENEMY_ATTACK_FIRST_MS = 6000; // DESIGN DRAFT: first attack check at spawn+6000, repeat every 6000
const ENEMY_ATTACK_EVERY_MS = 6000;
const ENEMY_TELL_MS = 1000; // LOCKED tells >= 1 s
const SIDESTEP_WINDOW_MS = 500; // one sidestep in the last 500 ms evades every targeted dodgeable attack within it
const STRIKE_DAMAGE = 20;
const STRIKE_COOLDOWN_MS = 1000;
const R3_REFILL_MS = 30000;
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0; // LOCKED: +50 HP, 0 Sanity
const HIT_RANGE_HOPS = 1;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const ITEM_CAPACITY = 2;

// D286 Athena's Shuttle (combat-and-meal-items.json): 3 uses, 20 s cooldown, 10 sanity, anchor:self, unweave_web.
const D286 = { typeId: 'D286', label: "Athena's Shuttle", uses: 3, cooldownMs: 20000, sanityCost: 10 };
const ITEM_ID = 'item-d286';

// A wipe hold that ends for one of these reasons is administrative (stop / pause / terminal / success): it NEVER counts as a recovery.
const ADMIN_END_REASONS = new Set(['all-stop', 'stop-generation', 'channels-cancelled', 'host-disconnected', 'host-expired',
  'failed', 'complete', 'wipe-complete', 'round-cleared', 'recovered']);
const KEEP_ATTACKS_REASONS = new Set(['all-stop', 'host-disconnected']); // interrupted attacks are re-telegraphed on resume
const KIND_WEB = 'guardian-web';
const KIND_WIPE = 'guardian-wipe';

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const numSuffix = (id) => Number(String(id).replace(/^\D+/, '')) || 0;

function createGuardianHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    homeNode: null, // Player nodes follow AR positions across phases.
    rosterGate: true,
    hooks: {
      timers,
      playStep: (dt) => advancePlayStep(dt),
      runCommand: (pid, cmd) => runCommand(pid, cmd),
      judge: judgeRun,
      judgeUnsettled: judgeRun,
      checkProgress: () => {
        kit.judge();
        progress();
      },
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      holdPriority: (ch) => (ch.kind === KIND_WIPE ? 1 : 0),
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled: (ch, pid, reason) => onHoldEnded(ch, pid, reason),
      onResume: () => retelegraph(),
      onPhaseEnter: (ph) => enterPhase(ph),
      onConnectionChanged: ({ player, connected, hostDrop }) => {
        if (!connected && !hostDrop) onSeatDisconnect(player);
      },
      onSeatStateChanged,
      releaseSeat,
      rebuildLobby,
      newPlayer: newSeat,
      afterJoin: (id) => afterJoin(id),
    },
  });
  const { phase, isPlay, log, player, playersSorted, isBusy, newHold, cancelHold, inventoryOf, setTrackingState,
    requireHold, advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, expireSeats } = kit;

  // ------------------------------------------------------------ state
  function build(opts) {
    const roomId = opts.roomId || 'minotaur-room-a';
    const layout = contract.layouts.find((l) => l.roomId === roomId);
    if (!layout) throw new TypeError(`unknown room ${roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };

    const items = new Map();
    items.set(ITEM_ID, { id: ITEM_ID, typeId: D286.typeId, label: D286.label, state: 'STAGED', nodeId: SPAWN_NODE, carriedBy: null, usesLeft: D286.uses, readyAt: 0 });

    const webs = {};
    for (const id of WEB_IDS) webs[id] = { id, nodeId: WEB_NODES[id], state: 'absent' };

    const D = DEFINITION_ID;
    const failPred = (e) => e.failed === true;
    const st = {
      opts: savedOpts,
      layout,
      graph: buildGraph(fixture.config().graph),
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      camp: null,
      preStopCamp: null,
      solo: false,
      webs,
      items,
      enemies: [],
      serialN: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      boss: {
        present: false, nodeId: DOOR_NODE, state: 'UP', hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY,
        recoveries: 0, nameSpoken: false, cycleAt: 0, announced: false, pending: null,
        hitWindow: [], fall: null, fallN: 0, defeated: false, outcome: null,
      },
      round: { startedAt: 0, deadlineAt: null, wave: 0, refillAt: null },
      revives: [],
      strikeAt: {},
      dodgeN: 0,
      holds: new Map(),
      holdN: 0,
      breatherElapsed: 0,
      stopped: false,
      stopGeneration: 0,
      stoppedAt: null,
      stoppedBy: null,
      hostPaused: false,
      pauseOnHostDisconnect,
      trackingImmunityDelayMs,
      seen: new Map(),
      log: [],
      privateLog: [],
      rep: null,
    };
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', (e) => e.complete === true),
      R2: CAMP.createPhaseReporter(D, 'R2', (e) => e.complete === true),
      R3: CAMP.createPhaseReporter(D, 'R3', (e) => e.complete === true),
      fail: {
        R1: CAMP.createPhaseReporter(D, 'R1', failPred),
        R2: CAMP.createPhaseReporter(D, 'R2', failPred),
        R3: CAMP.createPhaseReporter(D, 'R3', failPred),
      },
    };
    return st;
  }

  // ------------------------------------------------------------ small helpers
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const bossMax = () => (soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY);
  const partyN = () => (S.camp ? S.camp.partyAtStart.length : S.players.size);
  const able = (p) => Boolean(p) && !p.downed && p.connected && p.trackingState === 'tracking' && !p.stone;
  const ablePlayers = () => playersSorted().filter(able);
  const itemsSorted = () => Array.from(S.items.values()).sort((a, b) => cmpStr(a.id, b.id));
  const webAt = (nodeId) => WEB_IDS.map((id) => S.webs[id]).find((w) => w.state === 'intact' && w.nodeId === nodeId) || null;
  const allCut = () => WEB_IDS.every((id) => S.webs[id].state === 'cut');
  const webHold = (webId) => Array.from(S.holds.values()).find((c) => c.kind === KIND_WEB && c.typeId === webId) || null;
  const wipeHold = () => Array.from(S.holds.values()).find((c) => c.kind === KIND_WIPE) || null;
  const isFallen = () => S.boss.state === 'FALLEN';
  const fallActive = () => Boolean(S.boss.fall) && !S.boss.fall.resolved;
  const bossUp = () => S.boss.present && S.boss.state === 'UP';
  const bossBlocksDoor = () => bossUp() && S.boss.nodeId === DOOR_NODE;
  const draw = () => { S.dodgeN += 1; return mixSeed32(mixSeed32(S.opts.seed, S.opts.matchNonce), S.dodgeN) / 4294967296; };
  const liveEnemies = () => S.enemies.filter((e) => !e.dead);
  const enemyById = (id) => S.enemies.find((e) => e.id === id) || null;

  function neighbours(nodeId) {
    const n = S.graph.get(nodeId);
    return n ? n.connections.filter((c) => S.graph.get(c) && !S.graph.get(c).forbidden).slice().sort(cmpStr) : [];
  }

  // BFS distance map from a node over non-forbidden nodes (webs never block graph distance: enemies traverse them).
  function distMap(from) {
    const d = new Map([[from, 0]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of neighbours(c)) {
        if (d.has(n)) continue;
        d.set(n, d.get(c) + 1);
        q.push(n);
      }
    }
    return d;
  }
  const hops = (a, b) => { const d = distMap(a).get(b); return d === undefined ? Infinity : d; };

  // One shortest legal hop from `from` toward `to`; ties go to the ordinal-first neighbour.
  function nextHop(from, to) {
    if (from === to) return null;
    const d = distMap(to);
    const here = d.get(from);
    if (here === undefined) return null;
    return neighbours(from).find((n) => d.get(n) === here - 1) || null;
  }

  // Nearest of `heroes` to `from`: shortest-path distance, then hero node, then pid (ordinal).
  function nearestHero(from, heroes) {
    const d = distMap(from);
    const cand = heroes.map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity })).filter((c) => c.dist !== Infinity);
    cand.sort((a, b) => a.dist - b.dist || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
    return cand.length ? cand[0] : null;
  }

  // ------------------------------------------------------------ holds (ordered, hardened)
  // Equal-priority holds break ties by playerId, then holdId, so simultaneous expiry never depends on Map insertion order.
  function confirmHold(pid, kind, cmd, tooShort) {
    if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return { err: fail('INVALID_COMMAND', 'channelId required') };
    return requireHold(pid, kind, cmd, tooShort);
  }

  // ------------------------------------------------------------ enemies
  function spawnNode() {
    for (let k = 0; k < SPAWN_CYCLE.length; k += 1) {
      const node = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
      S.spawnCursor += 1;
      if (S.graph.get(node) && !S.graph.get(node).forbidden) return node;
    }
    return SPAWN_CYCLE[0];
  }

  function spawnEnemy(kind, nodeId, wave) {
    const spider = kind === 'spider';
    S.serialN += 1;
    const e = {
      id: `${kind}-${S.serialN}`,
      serial: S.serialN,
      kind,
      wave,
      nodeId,
      hp: spider ? SPIDER_HP : SPIDERLING_HP,
      maxHp: spider ? SPIDER_HP : SPIDERLING_HP,
      damage: spider ? SPIDER_DAMAGE : SPIDERLING_DAMAGE,
      moveEveryMs: spider ? SPIDER_MOVE_MS : ENEMY_MOVE_MS,
      dead: false,
      nextMoveAt: S.vt + (spider ? SPIDER_MOVE_MS : ENEMY_MOVE_MS),
      nextAttackAt: S.vt + ENEMY_ATTACK_FIRST_MS,
    };
    S.enemies.push(e);
    log('enemy-spawned', { enemyId: e.id, kind, nodeId });
    return e;
  }

  function spawnSpiderlings(count, wave) {
    for (let i = 0; i < count; i += 1) spawnEnemy('spiderling', spawnNode(), wave);
  }

  function killEnemy(e) {
    e.dead = true;
    e.hp = 0;
    for (const a of S.attacks.filter((x) => x.sourceId === e.id)) dropAttack(a, 'enemy-dead');
    log('enemy-died', { enemyId: e.id, kind: e.kind });
  }

  function spawnTalos() {
    S.boss.present = true;
    S.boss.nodeId = DOOR_NODE;
    S.boss.state = 'UP';
    S.boss.cycleAt = S.vt;
    S.boss.announced = false;
    S.boss.pending = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    log('guardian-woke', { nodeId: DOOR_NODE });
  }

  function placeWeb(webId) {
    const web = S.webs[webId];
    web.state = 'intact';
    // An occupant already present when the web spawns may retreat to any open neighbour (no entry edge).
    for (const p of playersSorted()) if (p.nodeId === web.nodeId) p.webEntry = null;
    log('web-spun', { webId, nodeId: web.nodeId });
    validateRevives();
  }

  function cutWeb(webId, source) {
    const web = S.webs[webId];
    web.state = 'cut';
    for (const p of playersSorted()) if (p.nodeId === web.nodeId) p.webEntry = null;
    log('web-cut', { webId, nodeId: web.nodeId, source });
  }

  // ------------------------------------------------------------ attacks
  function beginAttack(a) {
    const atk = Object.assign({ id: `atk-${++S.atkN}`, startedAt: S.vt, gen: S.stopGeneration }, a);
    atk.hitAt = S.vt + atk.tellMs;
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, kind: atk.kind, sourceId: atk.sourceId, targetId: atk.targetId, hitAt: atk.hitAt });
    return atk;
  }

  function removeAttack(a) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    if (S.boss.pending?.atkId === a.id) S.boss.pending = null;
  }

  function dropAttack(a, reason) {
    removeAttack(a);
    log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason });
  }

  function cancelAttacks(reason) {
    if (!S.attacks.length) return;
    log('attacks-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
    S.boss.pending = null;
  }

  function resolveAttack(a) {
    removeAttack(a);
    const isBoss = a.sourceId === 'talos';
    const src = isBoss ? null : enemyById(a.sourceId);
    if (isBoss ? !bossUp() : !src || src.dead) {
      log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason: 'source-gone' });
      return;
    }
    const t = player(a.targetId);
    const from = isBoss ? S.boss.nodeId : src.nodeId;
    // Hit only if the locked target is still damageable at its locked node and in range (a disconnected / downed / stone /
    // immune target, or one that walked away, takes nothing).
    const lands = Boolean(t) && t.connected && !t.downed && !t.stone && !t.trackingImmune && t.nodeId === a.targetNode && hops(from, a.targetNode) <= HIT_RANGE_HOPS;
    if (lands) damage(a.targetId, a.damage, a.kind);
    log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, outcome: lands ? 'hit' : 'missed' });
  }

  function resolveDueAttacks() {
    const due = S.attacks.filter((a) => a.hitAt <= S.vt).sort((x, y) => x.hitAt - y.hitAt || numSuffix(x.id) - numSuffix(y.id));
    for (const a of due) {
      if (!S.attacks.includes(a)) continue;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else resolveAttack(a);
      if (!PLAY.includes(phase())) return;
    }
  }

  // ------------------------------------------------------------ Talos cadence
  function announceTalos() {
    S.boss.announced = true;
    const hero = nearestHero(S.boss.nodeId, ablePlayers());
    if (!hero) return; // skip if no able target
    const resolveAt = S.boss.cycleAt + TALOS_CYCLE_MS;
    const tell = Math.max(0, resolveAt - S.vt);
    if (hero.dist <= HIT_RANGE_HOPS) {
      const atk = beginAttack({ kind: 'stone-grind', sourceId: 'talos', targetId: hero.p.id, targetNode: hero.p.nodeId, damage: BOSS_DAMAGE, tellMs: tell });
      S.boss.pending = { kind: 'grind', code: 'STONE_GRIND', targetId: hero.p.id, targetNode: hero.p.nodeId, resolveAt, tellMs: tell, atkId: atk.id };
    } else {
      S.boss.pending = { kind: 'step', code: 'GUARDIAN_STEP', targetId: hero.p.id, targetNode: hero.p.nodeId, resolveAt, tellMs: tell };
    }
    log('guardian-tell', { code: S.boss.pending.code, targetId: hero.p.id, targetNodeId: hero.p.nodeId, hitAt: resolveAt });
  }

  function talosTick() {
    if (!bossUp()) return;
    for (let guard = 0; guard < 4; guard += 1) {
      const b = S.boss;
      if (!b.announced && S.vt >= b.cycleAt + TALOS_ANNOUNCE_AT_MS) announceTalos();
      if (S.vt >= b.cycleAt + TALOS_CYCLE_MS) {
        if (b.pending && b.pending.kind === 'step') {
          const to = nextHop(b.nodeId, b.pending.targetNode);
          if (to) { b.nodeId = to; log('guardian-stepped', { nodeId: to }); }
        }
        b.pending = null;
        b.cycleAt += TALOS_CYCLE_MS;
        b.announced = false;
      } else break;
    }
  }

  // ------------------------------------------------------------ damage / down / revive / lose
  function cancelRevivesOf(pid, reason) {
    const before = S.revives.length;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    if (S.revives.length !== before) log('revive-cancelled', { reviverId: pid, reason });
  }

  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    S.revives = [];
    if (!KEEP_ATTACKS_REASONS.has(reason)) cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
  }

  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.trackingImmune) { log('damage-blocked-tracking-loss', { playerId: pid, amount, source }); return false; }
    p.hp = Math.max(0, p.hp - amount);
    log('damage', { playerId: pid, amount, source });
    if (p.hp === 0) kit.down(pid, { source });
    else {
      cancelHold(pid, 'bearer-damaged');
      cancelRevivesOf(pid, 'bearer-damaged');
    }
    return true;
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      dropAttacksAimedAt(p.id, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.hp = info.by ? REVIVE_HP : PLAYER_HP;
      p.sanity = info.by ? REVIVE_SANITY : PLAYER_SANITY;
      if (info.by) log('revived', { playerId: p.id, by: info.by });
    } else if (info.recovered) {
      log('tracking-recovered', { playerId: p.id });
    } else if (info.lost) {
      markFrozenWipeInterruption(p.id);
      log('tracking-lost', { playerId: p.id, state: info.state, immunityDelayMs: S.trackingImmunityDelayMs });
      if (S.trackingImmunityDelayMs === 0) enableTrackingImmunity(p);
    }
  }

  function validateRevives() {
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = r.gen === S.stopGeneration && able(a) && Boolean(b) && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= HIT_RANGE_HOPS && PLAY.includes(phase()) && !webAt(a.nodeId);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt).sort((x, y) => cmpStr(x.reviverId, y.reviverId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) kit.revive(r.targetId, { by: r.reviverId });
  }

  // ------------------------------------------------------------ the fall / wipe / recovery
  // The Striker is committed (no other channel) while a wipe is active; solo waives the distinct-actor rule entirely.
  const strikerCommitted = (pid) => !S.solo && fallActive() && S.boss.fall.wipePid !== null && S.boss.fall.strikerId === pid;

  function beginFall(pid, endAt) {
    const b = S.boss;
    b.fallN += 1;
    b.state = 'FALLEN';
    b.pending = null;
    b.fall = { id: `fall-${b.fallN}`, startAt: S.vt, endAt, strikerId: pid, wipePid: null, resolved: false };
    for (const a of S.attacks.filter((x) => x.sourceId === 'talos')) dropAttack(a, 'guardian-fell');
    log('guardian-fell', { strikerId: pid, durationMs: SUPPRESSED_DURATION_MS });
  }

  // The ONE place a fall is resolved as a recovery. Idempotent per fall: cancellation plus expiry never double-count.
  function recoverGuardian(cause) {
    const b = S.boss;
    if (!b.fall || b.fall.resolved) return;
    b.fall.resolved = true;
    const wh = wipeHold();
    if (wh) cancelHold(wh.playerId, 'recovered');
    b.fall = null;
    b.state = 'UP';
    b.recoveries += 1;
    const window = { hits: b.hitWindow, suppressedUntil: S.vt, striker: null };
    damageWindow.recover(window, S.vt, b);
    b.hitWindow = window.hits;
    b.cycleAt = S.vt;
    b.announced = false;
    b.pending = null;
    log('guardian-recovered', { cause, recoveries: b.recoveries, maxRecoveries: MAX_RECOVERIES });
  }

  function onHoldEnded(ch, _pid, reason) {
    if (ch.kind !== KIND_WIPE) return;
    const f = S.boss.fall;
    if (!f || f.resolved || f.id !== ch.typeId) return;
    if (ADMIN_END_REASONS.has(reason)) {
      f.wipePid = null;
      return;
    }
    if (S.hostPaused) {
      f.interrupted = true;
      return;
    }
    recoverGuardian(`wipe-${reason || 'interrupted'}`);
  }

  function markFrozenWipeInterruption(pid) {
    const f = S.boss.fall;
    if (S.hostPaused && fallActive() && f.wipePid !== null && (pid === f.wipePid || pid === f.strikerId)) {
      f.interrupted = true;
    }
  }

  function applyBossDamage(pid, amount) {
    const b = S.boss;
    b.hp = Math.max(1, b.hp - amount); // active boss HP floors at 1: no HP-only fall or win
    const window = { hits: b.hitWindow, suppressedUntil: null, striker: null };
    const result = damageWindow.record(window, S.vt, pid, amount, {
      windowMs: SUPPRESS_WINDOW_MS, threshold: SUPPRESS_DAMAGE, durationMs: SUPPRESSED_DURATION_MS,
    });
    b.hitWindow = window.hits;
    if (result.crossed) beginFall(result.striker, result.suppressedUntil);
    return { fell: result.crossed, windowDamage: result.total };
  }

  function updateFall() {
    const f = S.boss.fall;
    if (f && !f.resolved && S.vt >= f.endAt) recoverGuardian('window-expired');
  }

  // ------------------------------------------------------------ channels validation
  function wipePredicate(pid, ch) {
    const f = S.boss.fall;
    const p = player(pid);
    if (!(phase() === 'R3' && !S.boss.defeated && f && !f.resolved && f.id === ch.typeId && f.wipePid === pid)) return false;
    if (!(able(p) && p.nodeId === WIPE_NODE && S.boss.nameSpoken && allCut())) return false;
    if (S.solo) return true;
    const striker = player(f.strikerId);
    return able(striker) && f.strikerId !== pid;
  }

  function webPredicate(pid, ch) {
    const p = player(pid);
    const web = S.webs[ch.typeId];
    if (!web || web.state !== 'intact' || !p || p.nodeId !== ch.nodeId) return false;
    // Revalidate both endpoints: the actor stands on the web, or on an open node one edge from it.
    return p.nodeId === web.nodeId || (neighbours(web.nodeId).includes(p.nodeId) && !webAt(p.nodeId));
  }

  function validateChannels({ interrupted = [] } = {}) {
    if (S.stopped) return;
    const f = S.boss.fall;
    if (fallActive() && (f.interrupted || (f.wipePid !== null && !wipeHold()))) recoverGuardian('wipe-interrupted');
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      const p = player(pid);
      const baseOk = Boolean(p && able(p) && PLAY.includes(phase()) && !S.boss.defeated);
      let good = baseOk && ch.stopGeneration === S.stopGeneration;
      if (good && ch.kind === KIND_WEB) good = webPredicate(pid, ch);
      else if (good && ch.kind === KIND_WIPE) {
        good = wipePredicate(pid, ch) && !interrupted.includes(pid) && (S.solo || !interrupted.includes(f.strikerId));
      }
      else if (good) good = false;
      if (!good) cancelHold(pid, 'invalidated');
    }
    validateRevives();
  }

  // ------------------------------------------------------------ phases / progression
  function resetRoundMeters() {
    kit.batch(() => {
      for (const p of playersSorted()) {
        p.hp = PLAYER_HP;
        p.sanity = PLAYER_SANITY;
        kit.revive(p.id);
      }
    });
  }

  function startRound(n) {
    S.enemies = [];
    S.attacks = [];
    S.revives = [];
    S.strikeAt = {};
    S.boss.present = false;
    S.boss.state = 'UP';
    S.boss.pending = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    S.round = { startedAt: S.vt, deadlineAt: S.vt + ROUND_LIMIT_MS, wave: n === 2 ? 1 : 0, refillAt: null };
    if (n === 1) {
      placeWeb('web-1');
      spawnSpiderlings(3, 1);
    } else if (n === 2) {
      spawnSpiderlings(2, 1);
    } else if (n === 3) {
      placeWeb('web-3');
      spawnEnemy('spider', SPIDER_NODE, 3);
      spawnSpiderlings(partyN(), 3);
      spawnTalos();
      S.boss.nameSpoken = false;
      S.round.refillAt = S.vt + R3_REFILL_MS;
    }
    resetRoundMeters();
    log('round-started', { round: n });
  }

  function spawnWaveTwo() {
    S.round.wave = 2;
    spawnSpiderlings(2, 2);
    placeWeb('web-2');
    spawnEnemy('spider', SPIDER_NODE, 2);
    spawnTalos();
    log('wave-started', { round: 2, wave: 2 });
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.strikeAt = {};
    cancelChannels('round-cleared');
    S.enemies = [];
    S.boss.present = false;
    S.boss.state = 'UP';
    S.boss.pending = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    S.round.deadlineAt = null;
    S.round.refillAt = null;
    resetRoundMeters();
    log('round-cleared', { round });
  }

  function enterPhase(nextPhase) {
    if (nextPhase === 'R1') startRound(1);
    else if (nextPhase === 'R2') startRound(2);
    else if (nextPhase === 'R3') startRound(3);
  }

  function finalizeWin() {
    S.boss.outcome = UNMADE_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    S.round.deadlineAt = null;
    log('complete', { outcome: UNMADE_OUTCOME });
  }

  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, outcome }, S.real);
    cancelChannels('failed');
    log('failed', { outcome, recoveries: S.boss.recoveries });
  }

  // Timeout and failed falls apply even while expiry reconciliation is pending.
  function judgeRun(_ph, roster) {
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    if (roster.settled && roster.living === 0) { failRun(PARTY_WIPED_OUTCOME); return; }
    if (roster.settled && !S.solo && roster.size < 2) { failRun(INSUFFICIENT_ROSTER_OUTCOME); return; }
    if (S.boss.recoveries >= MAX_RECOVERIES) failRun(RECOVERED_X3_OUTCOME);
  }

  function progress() {
    const ph = phase();
    if (!PLAY.includes(ph) || !kit.rosterStatus().settled) return;
    if (ph === 'R1') {
      if (S.enemies.length > 0 && S.enemies.every((e) => e.dead) && S.webs['web-1'].state === 'cut') reportClear(1);
    } else if (ph === 'R2') {
      if (S.round.wave === 1 && S.enemies.filter((e) => e.wave === 1).every((e) => e.dead)) spawnWaveTwo();
      if (S.round.wave === 2 && S.enemies.every((e) => e.dead) && S.webs['web-2'].state === 'cut') reportClear(2);
    } else if (ph === 'R3') {
      if (S.boss.defeated) finalizeWin();
    }
  }

  // ------------------------------------------------------------ tracking loss & anti-cheat delay
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        enableTrackingImmunity(p);
      }
    }
  }

  function enableTrackingImmunity(p) {
    p.trackingImmune = true;
    dropAttacksAimedAt(p.id, 'target-tracking-immune');
    log('tracking-immunity-active', { playerId: p.id, state: p.trackingState, delayMs: S.trackingImmunityDelayMs });
  }

  // ------------------------------------------------------------ clock
  function enemyTick() {
    const enemies = liveEnemies().sort((a, b) => a.serial - b.serial);
    // 1) attack checks (first at spawn+6000, then every 6000): nearest able hero <= 1 hop away, locked pid + node, 1000 ms tell
    for (const e of enemies) {
      if (S.vt < e.nextAttackAt) continue;
      e.nextAttackAt = S.vt + ENEMY_ATTACK_EVERY_MS;
      if (S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, ablePlayers());
      if (hero && hero.dist <= HIT_RANGE_HOPS) {
        beginAttack({ kind: e.kind === 'spider' ? 'spider-bite' : 'spiderling-bite', sourceId: e.id, targetId: hero.p.id, targetNode: hero.p.nodeId, damage: e.damage, tellMs: ENEMY_TELL_MS });
      }
    }
    // 2) patrol: one shortest legal hop toward the nearest able hero unless attacking or co-located
    for (const e of enemies) {
      if (S.vt < e.nextMoveAt) continue;
      e.nextMoveAt = S.vt + e.moveEveryMs;
      if (S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, ablePlayers());
      if (!hero || hero.dist === 0) continue;
      const to = nextHop(e.nodeId, hero.p.nodeId);
      if (to) { e.nodeId = to; log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: to }); }
    }
  }

  function refillTick() {
    if (phase() !== 'R3' || S.round.refillAt === null || S.vt < S.round.refillAt) return;
    S.round.refillAt = S.vt + R3_REFILL_MS; // never accumulates missed waves
    if (!bossUp()) return; // refill only while Talos is up: a suppressed tick is skipped, not banked
    const live = liveEnemies().filter((e) => e.kind === 'spiderling').length;
    spawnSpiderlings(Math.max(0, partyN() - live), 3);
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) { kit.judge(); return; } // phase timeout first
    // Resolve simultaneous hits, hold losses and revives before the kit settles the verdict.
    kit.batch(() => {
      kit.expireHolds();
      updateFall();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      talosTick();
      enemyTick();
      refillTick();
      validateChannels();
      completeRevives();
    });
  }

  function timers({ edge }) {
    const ph = phase();
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
        const at = p.trackingLostAtVt + S.trackingImmunityDelayMs;
        edge(at);
      }
    }
    for (const r of S.revives) edge(r.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    if (PLAY.includes(ph)) {
      if (S.round.deadlineAt !== null) edge(S.round.deadlineAt);
      if (fallActive()) edge(S.boss.fall.endAt);
      if (bossUp()) {
        if (!S.boss.announced) edge(S.boss.cycleAt + TALOS_ANNOUNCE_AT_MS);
        edge(S.boss.cycleAt + TALOS_CYCLE_MS);
      }
      for (const e of S.enemies) {
        if (e.dead) continue;
        edge(e.nextMoveAt);
        edge(e.nextAttackAt);
      }
      if (ph === 'R3' && S.round.refillAt !== null) edge(S.round.refillAt);
    }
  }

  // ALL-STOP resume: interrupted attacks are re-telegraphed for their FULL tell (same target, same id, never duplicated).
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => a.tellMs);
    const pd = S.boss.pending;
    if (pd && bossUp()) {
      pd.resolveAt = S.vt + pd.tellMs;
      S.boss.cycleAt = pd.resolveAt - TALOS_CYCLE_MS;
    }
  }

  // ------------------------------------------------------------ commands
  function pickWeb(webId) {
    return typeof webId === 'string' && WEB_IDS.includes(webId) ? S.webs[webId] : null;
  }

  function startCutWeb(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'webs are cut during a round');
    const web = pickWeb(cmd.webId);
    if (!web) return fail('INVALID_COMMAND', 'webId (web-1, web-2 or web-3) required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (strikerCommitted(pid)) return fail('STRIKER_COMMITTED', 'the Striker keeps the fall; no other channel during the wipe');
    if (web.state !== 'intact') return fail('WEB_NOT_INTACT', `${web.id} is ${web.state}`);
    const near = p.nodeId === web.nodeId || (neighbours(web.nodeId).includes(p.nodeId) && !webAt(p.nodeId));
    if (!near) return fail('NOT_NEAR_WEB', `stand on ${web.id} or on an open node one edge away`);
    if (webHold(web.id)) return fail('WEB_RESERVED', `${web.id} already has a cutter`);
    const r = newHold(pid, KIND_WEB, p.nodeId, WEB_CUT_MS, null, web.id);
    if (r.err) return r.err;
    log('web-cut-started', { webId: web.id });
    return ok(kit.holdResult(r.ch, { webId: web.id }));
  }

  function finishCutWeb(pid, p, cmd) {
    const r = confirmHold(pid, KIND_WEB, cmd, 'two seconds of continuous web cutting required');
    if (r.err) return r.err;
    if (!webPredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the web cut was interrupted');
    }
    const webId = r.ch.typeId;
    cancelHold(pid, 'cut-complete');
    cutWeb(webId, 'hand');
    return ok({ completed: true, webId });
  }

  function useItem(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'items are used during an active round');
    if (typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return fail('INVALID_COMMAND', 'itemId required');
    if (cmd.targetId !== undefined && cmd.targetId !== pid) return fail('INVALID_TARGET', 'Athena\'s Shuttle targets only yourself (anchor:self)');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const item = S.items.get(cmd.itemId.trim());
    if (!item || item.state !== 'CARRIED' || item.carriedBy !== pid) return fail('ITEM_NOT_OWNED', 'you are not carrying that item');
    const web = webAt(p.nodeId);
    if (!web) return fail('NOT_ON_WEB', 'stand on the intact web to unweave it');
    if (webHold(web.id)) return fail('WEB_RESERVED', `${web.id} already has a cutter`);
    if (item.usesLeft <= 0) return fail('ITEM_SPENT', 'no uses left');
    if (S.vt < item.readyAt) return fail('ITEM_COOLDOWN', 'still cooling down');
    if (p.sanity < D286.sanityCost) return fail('INSUFFICIENT_SANITY', `needs ${D286.sanityCost} Sanity`);
    p.sanity = Math.max(0, Math.min(100, p.sanity - D286.sanityCost));
    item.usesLeft -= 1;
    item.readyAt = S.vt + D286.cooldownMs;
    cutWeb(web.id, 'd286');
    return ok({ itemId: item.id, webId: web.id, usesLeft: item.usesLeft, readyInMs: D286.cooldownMs });
  }

  function speakTrueName(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the name is spoken in R3');
    if (S.boss.defeated) return fail('ALREADY_COMPLETED', 'the guardian is already unmade');
    if (p.nodeId !== NAME_NODE) return fail('WRONG_NODE', `move to ${NAME_NODE} to speak the name`);
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (S.boss.nameSpoken) return ok({ nameSpoken: true, alreadySpoken: true });
    if (!allCut()) return fail('WEBS_NOT_CUT', 'cut all three webs first');
    S.boss.nameSpoken = true;
    log('name-spoken', { code: 'NAME_SPOKEN' });
    return ok({ nameSpoken: true, alreadySpoken: false });
  }

  // Validate the target first (a fallen Talos is GUARDIAN_DOWN whatever the cooldown), then the cooldown, then apply.
  function strikeTarget(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'strikes happen during a round');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (webAt(p.nodeId)) return fail('NODE_WEBBED', 'cut the web first (or retreat)');
    const tid = cmd.targetId.trim();
    const e = tid === 'talos' ? null : enemyById(tid);
    const bad = tid === 'talos' ? talosStrikeError(p) : (!e ? fail('UNKNOWN_TARGET', 'no such target')
      : e.dead ? fail('TARGET_DEAD', 'that target is already dead')
        : hops(p.nodeId, e.nodeId) > HIT_RANGE_HOPS ? fail('OUT_OF_RANGE', 'too far from the target') : null);
    if (bad) return bad;
    if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    S.strikeAt[pid] = S.vt; // an accepted legal strike (even a dodged one) spends the cooldown
    return tid === 'talos' ? strikeTalos(pid) : strikeEnemy(pid, e);
  }

  function strikeEnemy(pid, e) {
    if (e.kind === 'spider' && draw() < SPIDER_DODGE) {
      log('strike-dodged', { playerId: pid, targetId: e.id });
      return ok({ targetId: e.id, damage: 0, dodged: true, dead: false });
    }
    e.hp = Math.max(0, e.hp - STRIKE_DAMAGE);
    log('enemy-struck', { playerId: pid, targetId: e.id, damage: STRIKE_DAMAGE, dead: e.hp === 0 });
    if (e.hp === 0) killEnemy(e);
    return ok({ targetId: e.id, damage: STRIKE_DAMAGE, dodged: false, dead: e.dead, remainingHealth: e.hp });
  }

  function talosStrikeError(p) {
    if (!S.boss.present) return fail('NOT_IN_PLAY', 'the guardian has not woken');
    if (phase() === 'R2') return fail('TALOS_INVULNERABLE', 'the guardian cannot be hurt yet');
    if (!S.boss.nameSpoken) return fail('NAME_NOT_SPOKEN', 'speak the name first');
    if (isFallen()) return fail('GUARDIAN_DOWN', 'the guardian is already down');
    if (hops(p.nodeId, S.boss.nodeId) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the guardian');
    return null;
  }

  function strikeTalos(pid) {
    if (draw() < TALOS_DODGE) { // an independent server draw per legal strike; a dodge still consumes the cooldown
      log('strike-dodged', { playerId: pid, targetId: 'talos' });
      return ok({ targetId: 'talos', damage: 0, dodged: true, fell: false });
    }
    const r = applyBossDamage(pid, STRIKE_DAMAGE);
    log('guardian-struck', { playerId: pid, damage: STRIKE_DAMAGE, fell: r.fell });
    return ok({ targetId: 'talos', damage: STRIKE_DAMAGE, dodged: false, fell: r.fell, windowDamage: r.fell ? SUPPRESS_DAMAGE : r.windowDamage });
  }

  function runSidestep(pid) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'sidestep during a round');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (webAt(player(pid).nodeId)) return fail('NODE_WEBBED', 'cut the web first (or retreat)');
    const aimed = S.attacks.filter((a) => a.targetId === pid);
    if (!aimed.length) return fail('NO_CHARGE', 'no telegraphed attack is aimed at you');
    const inWindow = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
    if (!inWindow.length) return fail('SIDESTEP_TOO_EARLY', 'sidestep in the last 500 ms before impact');
    for (const a of inWindow) {
      removeAttack(a);
      log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: pid, outcome: 'dodged' });
    }
    return ok({ dodged: inWindow.length });
  }

  function startWipe(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the wipe happens in R3');
    if (S.boss.defeated) return fail('ALREADY_COMPLETED', 'the guardian is already unmade');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (p.nodeId !== WIPE_NODE) return fail('WRONG_NODE', `move to ${WIPE_NODE} to wipe the forehead`);
    if (!allCut()) return fail('WEBS_NOT_CUT', 'cut all three webs first');
    if (!S.boss.nameSpoken) return fail('NAME_NOT_SPOKEN', 'speak the name first');
    if (!fallActive()) return fail('GUARDIAN_NOT_DOWN', 'the guardian is not down');
    const f = S.boss.fall;
    if (f.wipePid !== null) return fail('WIPE_IN_PROGRESS', 'the forehead is already being wiped');
    if (f.endAt - S.vt <= WIPE_MS) return fail('WINDOW_TOO_SHORT', 'not enough of the fall is left for a full wipe');
    if (!S.solo) {
      if (f.strikerId === pid) return fail('WIPER_SAME_AS_STUNNER', 'a different player must wipe');
      const striker = player(f.strikerId);
      if (!able(striker)) return fail('STRIKER_UNAVAILABLE', 'the Striker is not able; the fall cannot be wiped');
      if (isBusy(f.strikerId)) return fail('STRIKER_BUSY', 'the Striker is busy');
    }
    const r = newHold(pid, KIND_WIPE, WIPE_NODE, WIPE_MS, null, f.id);
    if (r.err) return r.err;
    f.wipePid = pid;
    log('wipe-started', { wiperId: pid });
    return ok(kit.holdResult(r.ch));
  }

  function finishWipe(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the wipe happens in R3');
    const r = confirmHold(pid, KIND_WIPE, cmd, 'three seconds of continuous wiping required');
    if (r.err) return r.err;
    const f = S.boss.fall;
    if (!f || f.resolved || f.id !== r.ch.typeId || S.vt >= f.endAt) return fail('WINDOW_CLOSED', 'the fall has ended');
    if (!wipePredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the wipe was interrupted');
    }
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    f.resolved = true;
    f.wipePid = null;
    S.boss.defeated = true;
    cancelHold(pid, 'wipe-complete');
    log('guardian-unmade', { wiperId: pid, strikerId: f.strikerId });
    return ok({ completed: true, outcome: UNMADE_OUTCOME });
  }

  function startRevive(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'no revives outside a round');
    const target = typeof cmd.targetId === 'string' ? player(cmd.targetId) : null;
    if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
    if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (strikerCommitted(pid)) return fail('STRIKER_COMMITTED', 'the Striker keeps the fall; no other channel during the wipe');
    if (webAt(p.nodeId)) return fail('NODE_WEBBED', 'cut the web first (or retreat)');
    if (hops(p.nodeId, target.nodeId) > HIT_RANGE_HOPS) return fail('WRONG_NODE', 'reach the downed player first');
    if (S.revives.some((r) => r.targetId === target.id)) return fail('ALREADY_REVIVING', 'already being revived');
    S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS, gen: S.stopGeneration });
    log('revive-started', { reviverId: pid, targetId: target.id, completeAt: S.vt + REVIVE_MS });
    return ok({ completeAt: S.vt + REVIVE_MS });
  }

  function movePlayer(pid, p, cmd) {
    const ph = phase();
    if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
    if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
    if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
    if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId.trim()) return fail('INVALID_COMMAND', 'toNodeId required');
    const target = S.graph.get(cmd.toNodeId.trim());
    if (!target) return fail('UNKNOWN_NODE', `node ${cmd.toNodeId} does not exist`);
    if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is ${target.tags.join('/')}`);
    const from = S.graph.get(p.nodeId);
    if (!from.connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
    const fromWeb = webAt(p.nodeId);
    const toWeb = webAt(target.id);
    // An intact web denies through travel: you may step ONE edge onto it from an open node, and from it only retreat
    // (to the entry node, or to any open neighbour if you were already there when it spawned).
    if (fromWeb && (toWeb || (p.webEntry !== null && target.id !== p.webEntry))) return fail('NODE_WEBBED', `${p.nodeId} is webbed: cut it or retreat`);
    if (target.id === DOOR_NODE && bossBlocksDoor()) return fail('NODE_BLOCKED', 'the guardian stands in the doorway');
    cancelHold(pid, 'bearer-moved');
    cancelRevivesOf(pid, 'bearer-moved');
    p.webEntry = toWeb && !fromWeb ? p.nodeId : null;
    p.nodeId = target.id;
    log('player-moved', { playerId: pid, nodeId: target.id });
    return ok({ nodeId: target.id });
  }

  function itemGuard(pid, p) {
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (webAt(p.nodeId)) return fail('NODE_WEBBED', 'cut the web first (or retreat)');
    return null;
  }

  function pickup(pid, p, cmd) {
    const { item, err } = kit.pickupItem(pid, cmd, { capacity: ITEM_CAPACITY, guard: () => itemGuard(pid, p) });
    if (err) return err;
    log('item-picked-up', { typeId: item.typeId });
    return ok({ itemId: item.id, typeId: item.typeId });
  }

  function drop(pid, p, cmd) {
    const { item, err } = kit.dropItem(pid, cmd, { guard: () => itemGuard(pid, p) });
    if (err) return err;
    log('item-dropped', { typeId: item.typeId, nodeId: item.nodeId });
    return ok({ itemId: item.id, nodeId: item.nodeId });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const hold = () => {
      if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
      return null;
    };

    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        if (S.players.size < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS', `need ${MIN_PLAYERS} player`);
        if (playersSorted().some((x) => !x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
        const layout = kit.validateLayout(S.graph);
        if (!layout.ok) return layout;
        S.solo = S.players.size === 1;
        S.boss.maxHp = bossMax();
        S.boss.hp = bossMax();
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `guardian-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size, bossHpMax: bossMax(), soloHard: S.solo });
        return ok({ phase: phase(), bossHpMax: bossMax(), soloHard: S.solo, soloNotice: S.solo ? 'solo: hard' : null });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (playersSorted().some((x) => !x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        kit.syncPhase();
        log('start', {});
        return ok({ phase: phase() });
      }
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move': { const d = needUp(); return d || movePlayer(pid, p, cmd); }
      case 'pickupItem': { const d = needUp(); return d || pickup(pid, p, cmd); }
      case 'dropItem': { const d = needUp(); return d || drop(pid, p, cmd); }
      case 'useItem': { const d = needUp(); return d || useItem(pid, p, cmd); }
      case 'beginCutWeb': { const d = needUp(); return d || startCutWeb(pid, p, cmd); }
      case 'finishCutWeb': { const d = needUp(); return d || finishCutWeb(pid, p, cmd); }
      case 'speakTrueName': { const d = needUp(); return d || speakTrueName(pid, p); }
      case 'strike': { const d = needUp(); return d || strikeTarget(pid, p, cmd); }
      case 'sidestep': { const d = needUp(); return d || runSidestep(pid); }
      case 'beginWipe': { const d = needUp(); return d || startWipe(pid, p); }
      case 'finishWipe': { const d = needUp(); return d || finishWipe(pid, p, cmd); }
      case 'holdAck': { const d = needUp() || hold(); return d || kit.holdAck(pid, cmd); }
      case 'cancel': { const d = hold(); return d || kit.cancelCommand(pid, cmd); }
      case 'revive': { const d = needUp(); return d || startRevive(pid, p, cmd); }
      case 'cancelRevive': {
        const idx = S.revives.findIndex((r) => r.reviverId === pid);
        if (idx === -1) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        const [removed] = S.revives.splice(idx, 1);
        log('revive-cancelled', { reviverId: pid, targetId: removed.targetId, reason: 'cancelled-by-player' });
        return ok({ cancelled: true, targetId: removed.targetId });
      }
      default:
        return fail('UNKNOWN_COMMAND', `unknown command type ${String(cmd.type)}`);
    }
  }

  // Every result (success or error) echoes the commandId back to the sender only; a replay returns the stored result + replayed.
  function dispatch(pid, cmd, real) {
    const res = kit.dispatch(pid, cmd, real);
    if (res && cmd && typeof cmd.commandId === 'string' && res.commandId === undefined) return Object.assign({ commandId: cmd.commandId }, res);
    return res;
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function newSeat() {
    return { nodeId: SPAWN_NODE, hp: PLAYER_HP, sanity: PLAYER_SANITY, stone: false, webEntry: null };
  }

  function afterJoin(id) {
    S.boss.maxHp = bossMax();
    S.boss.hp = bossMax();
    return { playerId: id, nodeId: SPAWN_NODE, soloHard: soloHard() };
  }

  // A seat dropped its connection (the kit already flipped `connected`). A host drop FREEZES play and erases nothing.
  function onSeatDisconnect(p) {
    markFrozenWipeInterruption(p.id);
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'target-down');
  }

  // Cleanup for ONE expiring seat. NEVER judges here: the kit deletes the seat, promotes the host once and judges once.
  function releaseSeat(p) {
    const pid = p.id;
    cancelHold(pid, 'seat-expired');
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    dropAttacksAimedAt(pid, 'seat-expired');
  }

  function rebuildLobby(plan) {
    S = build(Object.assign({}, S.opts, {
      matchNonce: freshNonce(S.opts.matchNonce, plan.resetN),
      startAt: plan.startAt,
    }));
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ snapshot (public allowlist; self view in `you`)
  const { getLog, getRecentLog } = kit;

  function bossView() {
    const b = S.boss;
    const f = fallActive() ? b.fall : null;
    return {
      id: 'talos',
      species: 'stone-guardian',
      present: b.present,
      nodeId: b.present ? b.nodeId : null,
      state: !b.present ? 'ABSENT' : b.state,
      fallen: b.present && b.state === 'FALLEN',
      invulnerable: b.present && phase() !== 'R3',
      hp: b.hp,
      maxHp: b.maxHp,
      strikerId: f ? f.strikerId : null,
      suppressionRemainingMs: f ? Math.max(0, f.endAt - S.vt) : 0,
      suppressionThreshold: SUPPRESS_DAMAGE,
      recoveries: b.recoveries,
      maxRecoveries: MAX_RECOVERIES,
      tell: b.pending ? { code: b.pending.code, targetId: b.pending.targetId, targetNodeId: b.pending.targetNode, hitInMs: Math.max(0, b.pending.resolveAt - S.vt) } : null,
      outcome: b.outcome,
    };
  }

  function wipeView() {
    const f = fallActive() ? S.boss.fall : null;
    const wh = wipeHold();
    return {
      nodeId: WIPE_NODE,
      active: Boolean(wh),
      wiperId: wh ? wh.playerId : null,
      progressMs: wh ? Math.min(WIPE_MS, Math.max(0, S.vt - wh.startedAt)) : 0,
      durationMs: WIPE_MS,
      windowRemainingMs: f ? Math.max(0, f.endAt - S.vt) : 0,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const myRevive = me ? S.revives.find((r) => r.reviverId === me.id) || null : null;
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, stone: p.stone, trackingState: p.trackingState,
    }));
    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(), webbed: Boolean(webAt(n.id)),
    }));
    const enemies = liveEnemies().map((e) => ({ id: e.id, kind: e.kind, nodeId: e.nodeId, health: e.hp, maxHealth: e.maxHp, alive: true }));
    const items = itemsSorted().map((it) => ({ typeId: it.typeId, label: it.label, nodeId: it.nodeId, carried: it.state === 'CARRIED' }));
    const sanityNow = (p) => p.sanity;
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'GUARDIAN', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        hp: me.hp,
        sanity: sanityNow(me),
        downed: me.downed,
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        webEntry: me.webEntry,
        inventory: inventoryOf(me.id),
        nearbyItems: itemsSorted().filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id),
        items: itemsSorted().filter((it) => it.state === 'CARRIED' && it.carriedBy === me.id)
          .map((it) => ({ id: it.id, typeId: it.typeId, label: it.label, usesLeft: it.usesLeft, readyInMs: Math.max(0, it.readyAt - S.vt) })),
        hold: myHold ? kit.holdView(myHold) : null,
        revive: myRevive ? { targetId: myRevive.targetId, remainingMs: Math.max(0, myRevive.completeAt - S.vt) } : null,
      } : null,
      players,
      nodes,
      creature: { species: 'stone-guardian', nodeId: S.boss.present ? S.boss.nodeId : null, frozen: S.stopped || S.hostPaused || !isPlay() || isFallen() },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        sandboxMinPlayers: SANDBOX_MIN_PLAYERS,
        partyN: partyN(),
        soloHard: soloHard(),
        soloNotice: soloHard() ? 'solo: hard' : null,
        soloAdaptations: soloHard() ? { bossHp: BOSS_HP_SOLO, supportSpiderlings: 1, sameActorMayStrikeAndWipe: true, suppressionNotExtended: true } : null,
        webs: WEB_IDS.map((id) => ({ id, nodeId: S.webs[id].nodeId, state: S.webs[id].state, reserved: Boolean(webHold(id)) })),
        webCutDurationMs: WEB_CUT_MS,
        nameSpoken: S.boss.nameSpoken,
        boss: bossView(),
        wipe: wipeView(),
        enemies,
        spawnSerial: S.serialN,
        tells: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        items,
        wave: ph === 'R2' ? { index: S.round.wave, total: 2 } : null,
        roundRemainingMs: S.round.deadlineAt === null ? null : Math.max(0, S.round.deadlineAt - S.vt),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        recentEvents: getRecentLog(12),
      },
    };
    if (opts && opts.director === true) {
      snap.director = { privateLog: clone(S.privateLog), fall: clone(S.boss.fall), hitWindow: clone(S.boss.hitWindow), dodgeDraws: S.dodgeN };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // SERVER-PRIVATE full state (carries matchNonce). Deep-cloned: a checkpoint never changes while the engine keeps running.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      solo: S.solo,
      webs: S.webs,
      items: itemsSorted(),
      enemies: S.enemies,
      serialN: S.serialN,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      boss: S.boss,
      round: S.round,
      revives: S.revives,
      strikeAt: S.strikeAt,
      dodgeN: S.dodgeN,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    c.lobbyResets ??= c.resetN; // Older Guardian checkpoints used resetN.
    kit.restoreCore(c, () => ({ connected: true, goneMs: 0, downed: false, ...newSeat() }), realNow);
    S.solo = Boolean(c.solo);
    S.webs = Object.assign({}, S.webs, c.webs || {});
    S.items = new Map((c.items || []).map((it) => [it.id, it]));
    S.enemies = c.enemies || [];
    S.serialN = c.serialN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.boss = Object.assign({}, S.boss, c.boss || {});
    const pending = S.boss.pending;
    if (pending?.kind === 'grind' && !S.attacks.some((a) => a.id === pending.atkId)) S.boss.pending = null;
    S.round = Object.assign({}, S.round, c.round || {});
    S.revives = c.revives || [];
    S.strikeAt = c.strikeAt || {};
    S.dodgeN = c.dodgeN || 0;
    return api;
  }

  S = build(options);
  const api = {
    addPlayer,
    join: addPlayer,
    setConnected,
    leave: (pid, real) => setConnected(pid, false, real),
    setTrackingState,
    dispatch,
    command: dispatch,
    forceAllStop,
    expireSeat,
    expireSeats,
    advanceTo,
    getSnapshot,
    snapshot: getSnapshot,
    getDirectorSnapshot: () => getSnapshot(null, { director: true }),
    getPrivateLog: kit.getPrivateLog,
    checkpoint,
    restore,
    reset: (opts) => { S = build(Object.assign({}, S.opts, opts || {})); return api; },
    getPhase: phase,
    phase,
    getLog,
    getRecentLog,
    getNow: () => S.vt,
    getHost: () => S.host,
    getStopGeneration: () => S.stopGeneration,
    getCampaign: () => clone(S.camp),
    getGraph: () => S.graph,
    isHostPaused: () => S.hostPaused,
    get layout() { return S.layout; },
  };
  if (options.checkpoint) restore(options.checkpoint, options.startAt);
  return api;
}

module.exports = {
  createGuardianHaunt,
  createHaunt: createGuardianHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  UNMADE_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  WEB_IDS,
  WEB_NODES,
  WIPE_NODE,
  NAME_NODE,
  DOOR_NODE,
  SPAWN_NODE,
  SPAWN_CYCLE,
  WEB_CUT_MS,
  WIPE_MS,
  MIN_PLAYERS,
  SANDBOX_MIN_PLAYERS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  BOSS_DAMAGE,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  RECOVERY_HP_FRACTION,
  MAX_RECOVERIES,
  TALOS_DODGE,
  SPIDER_DODGE,
  TALOS_CYCLE_MS,
  TALOS_ANNOUNCE_AT_MS,
  TALOS_TELL_MS,
  SPIDERLING_HP,
  SPIDERLING_DAMAGE,
  SPIDER_HP,
  SPIDER_DAMAGE,
  ENEMY_MOVE_MS,
  SPIDER_MOVE_MS,
  ENEMY_ATTACK_FIRST_MS,
  ENEMY_ATTACK_EVERY_MS,
  ENEMY_TELL_MS,
  SIDESTEP_WINDOW_MS,
  STRIKE_DAMAGE,
  STRIKE_COOLDOWN_MS,
  R3_REFILL_MS,
  ROUND_LIMIT_MS,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  HIT_RANGE_HOPS,
  TRACKING_IMMUNITY_DELAY_MS,
  ITEM_CAPACITY,
  ITEM_ID,
  D286,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_CATCHUP_MS,
  KIND_WEB,
  KIND_WIPE,
  HAUNT_FINALES,
};
