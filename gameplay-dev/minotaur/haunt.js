'use strict';

/*
 * Minotaur full-haunt loop director (spec: ops/haunt-build/minotaur-full-haunt-spec.md s1, s5 lane C).
 *
 * Wraps engine.js (holds / witness / ALL-STOP, brain seam) + brain.js (monster) +
 * campaign-lifecycle.cjs (phases) + tribute-rounds.cjs (R2 waves, 50/5s stun).
 * Pure and clock-injected: the only time input is the `real` ms passed to
 * advanceTo/dispatch. Play time (`vt`) only runs in R1/R2/R3 and never while
 * ALL-STOPped, so breathers and stops freeze the brain, fell windows and timers.
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3
 *       -> (10 true tributes + thread at exit door) COMPLETE | (all downed) FAILED.
 */

const { guard, force } = require('./haunt-guard.js');
const { expireLegacySeats, legacyPartyWiped } = require('./legacy-seat-expiry.js');
const { createEngine, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const TR = require('../minotaur-scene/sandbox/content/tribute-rounds.cjs');

const DEFINITION_ID = 'campaign.tribute-is-due.draft';

// ---- constants. LOCKED = user lock; OPEN = default chosen for the lane, Ian may override.
const FELL_DOWN_MS = 10000;        // OPEN: haunt exception (OQ-L07-07); generic stun is 2000
const FELL_DAMAGE = 50;            // LOCKED: 50 damage ...
const FELL_WINDOW_MS = 5000;       // LOCKED: ... in 5 s
const R1_CLEAR_DELIVERIES = 2;     // OPEN: R1 clears at 2 true deliveries
const R2_WAVES = 3;                // OPEN: R2 clears when 3 waves are cleared
const BREATHER_MS = 45000;         // OPEN: 30-60 s source range
const FALSE_OFFERINGS = 2;         // OPEN: 2 of the 10 base offerings are false (L07:97-113)
const TRIBUTES_TO_WIN = 10;        // DRAFT L07: 10 true tributes
const PREP_FOUND_MIN = 3;          // PROPOSED L07:543; OPEN: "found" = picked up at least once
const PLAYER_HP = 100;             // OPEN: no source number
const REVIVE_MS = 3000;            // OPEN: no source number
const REVIVE_HP = 50;              // OPEN: no source number
const THREAD_NODE = 'corner-a';    // DRAFT L07:146: thread spawns at a corner anchor
const EXIT_NODE = 'hall';          // OPEN: exit door anchor; the fixture has no named exit
const THREAD_LAY_MS = 5000;        // PROPOSED: 5 s hold at the exit door
const WAVE_PASS_AFTER_MS = 12000;  // OPEN: Director fires each wave's Minotaur pass this long after the wave starts
const HIT_RANGE_HOPS = 1;          // OPEN: hit/throw reach, in graph hops
const R2_STUN_MS = 2000;           // LOCKED: R2 stun buys 2 s, no fell
const MAX_PLAYERS = 8;
const DISCONNECT_GRACE_MS = 60000; // OPEN: a lost game ends this long after the last live player is downed/gone; play clock, ALL-STOP and breathers pause it
const TRACKING_IMMUNITY_DELAY_MS = 2500; // OPEN: anti-cheat delay before tracking-loss grants damage immunity (actions pause immediately)
const BREATHER_FULL_HEAL = true;   // OPEN: breather restores everyone to full hp and revives the downed

const PLAY = ['R1', 'R2', 'R3'];
const MOVING = ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'];
const TERMINAL = ['COMPLETE', 'FAILED', 'STOPPED'];
const VALID_TRACKING_STATES = new Set(['tracking', 'limited', 'lost']);
const TRACKING_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState', 'resume']);
const HOST_PAUSED_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState']);
const HAUNT_CMDS = new Set([
  'begin', 'start', 'pickThread', 'layThread', 'strike', 'sidestep', 'hitMinotaur',
  'revive', 'cancelRevive', 'resume', 'trackingState',
  'selectProfession', 'shopBuy', 'useItem', 'skipBreather',
]);

const SHOP_CATALOG = [
  { id: 'brick', sourceId: 'D209', name: 'The Brick', cost: 20, uses: 2, target: 'enemy', effect: 'Deal 20 damage to a creature or Minotaur within 1 hop' },
  { id: 'medkit', sourceId: 'D198', name: 'Meal Prep Box', cost: 25, uses: 1, target: 'self', effect: 'Restore 30 HP' },
  { id: 'snack', sourceId: 'D255', name: 'Snack Pack', cost: 25, uses: 1, target: 'self_or_teammate', effect: 'Restore 20 HP to self or a connected living teammate at your node' },
  { id: 'shield', sourceId: 'D199', name: 'Spotter Handshake', cost: 30, uses: 1, target: 'self_or_teammate', effect: 'Prevent one lethal hit (leaves target at 10 HP)' },
];
const SHOP_BY_ID = new Map(SHOP_CATALOG.map((item) => [item.id, item]));

const HAUNT_PROFESSIONS = [
  { id: 'karen', sourceId: 'profession-1', name: 'Karen', capacity: 3, effect: 'Carry up to 3 shop items (base 2)' },
  { id: 'locksmith', sourceId: 'profession-4', name: 'Locksmith', capacity: 2, effect: 'Revive holds complete 10% faster (2.7s)' },
  { id: 'tattoo-artist', sourceId: 'profession-5', name: 'Tattoo Artist', capacity: 2, effect: 'Absorb first 10 HP damage per haunt' },
  { id: 'entrepreneur', sourceId: 'profession-69', name: 'Entrepreneur', capacity: 2, effect: '+10 bonus coins on first discovery of each offering' },
  { id: 'investor', sourceId: 'profession-70', name: 'Investor', capacity: 2, effect: '+10 starting coins when haunt begins' },
];
const PROFESSION_BY_ID = new Map(HAUNT_PROFESSIONS.map((prof) => [prof.id, prof]));

// Attack consumers + strike boundary. One object so Ian can tune it in one place.
// Tags: LOCKED = user lock, DRAFT = source number not locked, OPEN = no source number.
const ATTACK_CONFIG = {
  STRIKE_DAMAGE: 20,               // LOCKED: base gun 20 (applied through TR.damageCreature)
  MINOTAUR_CHARGE_DAMAGE: 50,      // DRAFT L02 3.3: charge hit, only when a sidestep window existed
  MINOTAUR_CHARGES_PER_SERIES: 2,  // DRAFT: R3 chains up to 2 charges; R2 pass is one
  STUMBLE_MS: 2000,                // DRAFT (TR calf stumble): LAST_MOMENT sidestep stuns the Minotaur this long
  // OPEN: no source number
  CHARGE_TELEGRAPH_MS: 1500,       // OPEN: telegraph before the hit (floor >= 1000, L02 3.4)
  SIDESTEP_EARLY_MS: 500,          // OPEN: a sidestep earlier than this into the telegraph is TOO_EARLY
  CALF_CHARGE_EVERY_MS: 6000,      // OPEN: Director starts one calf/creature charge per interval
  STRIKE_COOLDOWN_MS: 1000,        // OPEN: per-player strike cooldown
  STRIKE_RANGE_HOPS: 1,            // OPEN: strike and creature charge reach, in graph hops
  MINOTAUR_LANE_HOPS: 1,           // OPEN: longest straight lane (graph hops from his node) a Minotaur charge may target
  CHARGE_SERIES_COOLDOWN_MS: 12000, // OPEN: R3 pause between charge series
  R3_SUPPORT_HEALTH: 20,           // LOCKED: smallCreatureHealth 20 (tunable with R3 support balance)
  R3_SUPPORT_DAMAGE: 10,           // LOCKED: smallCreatureDamage 10 (tunable with R3 support balance)
};
const CFG = ATTACK_CONFIG;

const OFFERINGS = fixture.OFFERINGS.map((o) => Object.assign({}, o)).concat([
  { id: 'off-11', label: 'DEV offering 11 (replacement)', nodeId: 'hall-fork' },
  { id: 'off-12', label: 'DEV offering 12 (replacement)', nodeId: 'corner-b' },
]);

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});

function createHaunt(options = {}) {
  let S;

  // ------------------------------------------------------------ build / state
  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const startAt = Number.isInteger(opts.startAt) ? opts.startAt : 0;
    const trackingImmunityDelayMs = Number.isFinite(opts.trackingImmunityDelayMs) && opts.trackingImmunityDelayMs >= 0
      ? opts.trackingImmunityDelayMs
      : TRACKING_IMMUNITY_DELAY_MS;
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const r3SupportCreatures = opts.r3SupportCreatures === true;
    const savedOpts = { roomId: opts.roomId, seed, startAt };
    if (!pauseOnHostDisconnect) savedOpts.pauseOnHostDisconnect = false;
    if (opts.positions && typeof opts.positions === 'object') savedOpts.positions = clone(opts.positions);
    if (r3SupportCreatures) savedOpts.r3SupportCreatures = true;
    const positions = opts.positions && typeof opts.positions === 'object'
      ? Object.assign(brainLib.positionsFromLayout(layout), clone(opts.positions))
      : brainLib.positionsFromLayout(layout);
    const st = {
      opts: savedOpts, layout,
      graph: fixture.config().graph, positions,
      real: startAt, lastReal: startAt, vt: 0, host: null, players: new Map(),
      camp: null, preStopCamp: null, tr: null, falseIds: [], found: [], delivered: [], falseLays: 0,
      thread: { nodeId: THREAD_NODE, carriedBy: null, laid: false, channel: null },
      fell: null, fells: 0, hitWindow: [], revives: [], breatherElapsed: 0, wavePassAt: null,
      stopped: false, hostPaused: false, pauseOnHostDisconnect, trackingImmunityDelayMs,
      r3SupportCreatures, r3Creatures: [],
      log: [], engSeq: 0, cmdN: 0, itemN: 0, cur: null, savedBrain: null, eng: null, rep: null,
      attacks: [], atkN: 0, cnodes: {}, nextCreatureAt: 0, chargeReadyAt: 0, strikeAt: {}, seen: new Map(),
    };
    // lane = [creature node, target node]: both placed in the layout and joined by real graph adjacency within reach
    st.laneOk = TR.createLaneValidator((x) => x.laneRoles.every((r) => !!st.positions[r]) && hops(x.laneRoles[0], x.laneRoles[1]) <= CFG.STRIKE_RANGE_HOPS);
    st.cur = brainLib.createBrain({
      graph: st.graph, positions: st.positions, seed, startNodeId: fixture.CREATURE.startNodeId, startAt: 0,
    });
    const proxy = {
      getState: () => st.cur.getState(),
      setPlayers: (l) => st.cur.setPlayers(l),
      advanceTo: (t) => st.cur.advanceTo(t),
      // the monster hears nothing in LOBBY/PREP/breathers/stop/terminal
      noise: (n, r, src) => (isPlay(st) ? st.cur.noise(n, r, src) : { heard: false, reason: 'inactive' }),
      stop: () => { st.savedBrain = st.cur.toJSON(); st.cur.stop(); },
    };
    st.eng = createEngine({
      graph: st.graph, offerings: OFFERINGS.map((o) => Object.assign({}, o)),
      round: { id: 'HAUNT', deliveriesTarget: 1000, channelMs: 3000, doorNodeId: 'tribute-door', requireWitness: true },
      creature: fixture.CREATURE, brain: proxy, startAt: 0, devLabel: 'HAUNT FULL LOOP (DEV)',
    });
    const D = DEFINITION_ID;
    const done = (e) => e.complete === true;
    const down = (e) => e.allDowned === true;
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', done), R2: CAMP.createPhaseReporter(D, 'R2', done), R3: CAMP.createPhaseReporter(D, 'R3', done),
      fail: { R1: CAMP.createPhaseReporter(D, 'R1', down), R2: CAMP.createPhaseReporter(D, 'R2', down), R3: CAMP.createPhaseReporter(D, 'R3', down) },
      wave: TR.createWaveReporter((e) => e.allDead === true),
    };
    return st;
  }
  function isPlay(st) { return !st.stopped && !!st.camp && PLAY.includes(st.camp.phase); }

  const phase = () => (S.stopped ? 'STOPPED' : S.camp ? S.camp.phase : 'LOBBY');
  const log = (type, data) => S.log.push(Object.assign({ t: S.vt, phase: phase(), type }, data || {}));
  const player = (id) => S.players.get(id) || null;
  const playersSorted = () => Array.from(S.players.values()).sort((a, b) => (a.id < b.id ? -1 : 1));
  const trueDelivered = () => S.delivered.length;
  const brainState = () => S.cur.getCreatureState();

  // ------------------------------------------------------------ engine seam
  const engConnected = (p) => p.connected && !p.downed; // downed = off the engine (no witness, no channel, ignored by brain)
  function cancelChannels(reason) {
    for (const [pid, ch] of Array.from(S.eng._state.channels.entries())) {
      S.eng.dispatch(pid, { type: 'cancel', commandId: `hc-${++S.cmdN}`, stopGeneration: S.eng._state.stopGeneration, channelId: ch.id }, S.vt);
      if (S.eng._state.channels.has(pid)) {
        S.eng.forceCancelChannel(pid, reason || 'channels-cancelled');
      }
    }
    S.thread.channel = null; S.revives = [];
    cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
  }

  function process() {
    for (let guard = 0; guard < 50; guard += 1) {
      const fresh = S.eng.getEvents().filter((e) => e.seq > S.engSeq);
      if (!fresh.length) return;
      for (const ev of fresh) {
        S.engSeq = ev.seq;
        if (ev.type === 'creature-attack') damage(ev.targetId, ev.damage, 'minotaur-melee');
        else if (ev.type === 'offering-picked-up' && !S.found.includes(ev.offeringId)) {
          S.found.push(ev.offeringId);
          const picker = player(ev.playerId);
          if (picker) picker.coins += 10 + (picker.professionId === 'entrepreneur' ? 10 : 0);
        } else if (ev.type === 'delivery-completed') onDelivery(ev);
      }
    }
  }

  function onDelivery(ev) {
    const fh = S.fell && S.fell.holder;
    if (fh && fh.kind === 'deliver' && fh.pid === ev.playerId) { S.fell.used = true; S.fell.holder = null; } // only a COMPLETED delivery spends the window
    if (S.falseIds.includes(ev.offeringId)) {
      S.falseLays += 1;
      log('false-offering', { offeringId: ev.offeringId, playerId: ev.playerId });
      // wrong lay wakes him: whole-house loud noise at the tribute door
      S.eng.noteNoise('tribute-door', { realOrFake: 'real', loud: true, radius: null }); // the tribute wakes him, not the player
      return;
    }
    S.delivered.push(ev.offeringId);
    const deliverer = player(ev.playerId);
    if (deliverer) deliverer.coins += 15;
    if (ev.witnessId && ev.witnessId !== ev.playerId) {
      const witness = player(ev.witnessId);
      if (witness) witness.coins += 10;
    }
    log('tribute-delivered', { offeringId: ev.offeringId, playerId: ev.playerId, witnessId: ev.witnessId, count: S.delivered.length });
  }

  // ------------------------------------------------------------ players: damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay(S) || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.trackingImmune) {
      log('damage-blocked-tracking-loss', { playerId: pid, amount, source });
      return false;
    }
    let remaining = guard(p, amount);
    let absorbed = 0;
    if (p.tattooPool > 0) {
      absorbed = Math.min(p.tattooPool, remaining);
      p.tattooPool -= absorbed;
      remaining -= absorbed;
    }
    if (remaining <= 0) {
      log('damage', { playerId: pid, amount: 0, absorbed, hp: p.hp, source });
      return true;
    }
    if (p.hp - remaining <= 0 && p.spotterArmed) {
      p.spotterArmed = false;
      p.hp = 10;
      log('spotter-saved', { playerId: pid, amount: remaining, hp: p.hp, source });
      return true;
    }
    p.hp = Math.max(0, p.hp - remaining);
    log('damage', Object.assign({ playerId: pid, amount: remaining, hp: p.hp, source }, absorbed > 0 ? { absorbed } : {}));
    if (p.hp === 0) goDown(p, source);
    return true;
  }
  function goDown(p, source) {
    p.downed = true; p.downedBy = source;
    S.eng.setConnected(p.id, false);
    if (S.thread.carriedBy === p.id) { S.thread.carriedBy = null; S.thread.nodeId = S.eng._state.players.get(p.id).nodeId; }
    S.thread.channel = S.thread.channel && S.thread.channel.playerId === p.id ? null : S.thread.channel;
    S.revives = S.revives.filter((r) => r.reviverId !== p.id);
    log('downed', { playerId: p.id, source });
    checkLose();
  }
  function revive(p, source) {
    p.downed = false; p.downedBy = null; p.hp = REVIVE_HP;
    S.eng.setConnected(p.id, p.connected);
    log('revived', { playerId: p.id, source });
  }
  function checkLose() {
    const ph = phase();
    if (!PLAY.includes(ph) || S.players.size === 0) return;
    // lost when nobody can still play: every player is downed, or gone past the grace (a reconnect resets goneMs)
    if (legacyPartyWiped(S, DISCONNECT_GRACE_MS)) {
      S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { allDowned: true }, S.real);
      cancelChannels('failed');
      log('failed', { delivered: trueDelivered() });
    }
  }

  // ------------------------------------------------------------ phases
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0; S.fell = null; S.hitWindow = [];
    cancelChannels();
    S.cur.dropTarget();
    if (BREATHER_FULL_HEAL) for (const p of playersSorted()) { p.hp = PLAYER_HP; if (p.downed) { p.downed = false; p.downedBy = null; S.eng.setConnected(p.id, p.connected); } }
    for (const p of playersSorted()) if (p.connected) p.coins += 20;
    log('round-cleared', { round, delivered: trueDelivered() });
  }
  function endBreather() {
    if (S.players.size === 0) return;
    S.camp = CAMP.advanceBreather(S.camp, { actorId: S.camp.hostActorId, now: S.real });
    log('breather-ended', {});
    if (S.camp.phase === 'R2') {
      S.tr = TR.createRound(2, playersSorted().map((p) => ({ id: p.id, health: p.hp })), { seed: S.opts.seed, now: S.vt, layoutId: S.opts.roomId });
      ensureWaves(S.tr, R2_WAVES);
      placeCreatures(S.tr);
      S.wavePassAt = S.vt + WAVE_PASS_AFTER_MS;
    } else if (S.camp.phase === 'R3' && S.r3SupportCreatures) {
      spawnR3SupportCreatures();
    }
  }
  function nextRand() {
    if (S.tr) return TR.nextRandom(S.tr);
    if (S.camp) return CAMP.nextRandom(S.camp);
    return 0;
  }
  function spawnR3SupportCreatures() {
    const count = Math.max(2, S.players.size);
    const pad = (v, w) => String(v).padStart(w, '0');
    const ids = Array.from(S.eng.getGraph().values()).filter((n) => !n.forbidden).map((n) => n.id);
    S.r3Creatures = [];
    for (let i = 0; i < count; i += 1) {
      const id = `R3-support-${pad(i + 1, 3)}`;
      S.r3Creatures.push({ id, kind: 'labyrinth-support', health: CFG.R3_SUPPORT_HEALTH, damage: CFG.R3_SUPPORT_DAMAGE, status: 'READY' });
      S.cnodes[id] = ids[Math.floor(nextRand() * ids.length)];
    }
    S.nextCreatureAt = S.vt + CFG.CALF_CHARGE_EVERY_MS;
    log('r3-support-spawned', { count, creatureIds: S.r3Creatures.map((c) => c.id) });
  }
  // ponytail: TR sizes waves from player count (3 players -> 2 waves); pad to R2_WAVES so the default "3 waves" holds.
  function ensureWaves(tr, n) {
    const pad = (v, w) => String(v).padStart(w, '0');
    while (tr.waves.length < n) {
      const start = tr.creatures.length;
      const ids = Array.from({ length: 10 }, (_, j) => `R2-creature-${pad(start + j + 1, 3)}`);
      for (const id of ids) tr.creatures.push({ id, kind: 'labyrinth-creature', health: 20, damage: 10, status: 'READY' });
      tr.waves.push({ id: `R2-wave-${pad(tr.waves.length + 1, 2)}`, status: 'ACTIVE', creatureIds: ids, minotaurPassCount: 0 });
      tr.count += 10;
    }
  }
  function waveLogic() {
    const tr = S.tr;
    if (!tr || tr.status !== 'ACTIVE') return;
    const wave = tr.waves[tr.currentWaveIndex];
    if (wave.minotaurPassCount === 0 && S.vt >= S.wavePassAt) {
      TR.markMinotaurPass(tr, wave.id, S.vt);
      S.eng.noteNoise('tribute-door', { realOrFake: 'real', loud: true, radius: null });
      log('minotaur-pass', { waveId: wave.id });
      startMinotaurCharge(CFG.MINOTAUR_CHARGES_PER_SERIES); // the R2 pass is one charge
    }
    if (wave.minotaurPassCount === 1 && wave.creatureIds.every((id) => tr.creatures.find((c) => c.id === id).status === 'DEAD')) {
      TR.advanceWave(tr, S.rep.wave, { allDead: true }, S.vt);
      S.wavePassAt = S.vt + WAVE_PASS_AFTER_MS;
      log('wave-cleared', { waveId: wave.id });
    }
  }
  function checkProgress() {
    const ph = phase();
    if (ph === 'R1' && trueDelivered() >= R1_CLEAR_DELIVERIES) reportClear(1);
    else if (ph === 'R2' && S.tr && S.tr.status === 'WAVES_COMPLETE') reportClear(2);
    else if (ph === 'R3' && trueDelivered() >= TRIBUTES_TO_WIN && S.thread.laid) {
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      cancelChannels();
      log('complete', { delivered: trueDelivered(), thread: true });
    }
  }

  // ------------------------------------------------------------ channels owned by the haunt
  const nodeOf = (pid) => S.eng._state.players.get(pid).nodeId;
  const occupiedByHaunt = (pid) => S.thread.channel?.playerId === pid || S.revives.some((r) => r.reviverId === pid);
  const isChannelling = (pid) => occupiedByHaunt(pid) || S.eng._state.channels.has(pid);
  const busy = () => fail('ALREADY_CHANNELLING', 'finish or cancel your current action first');
  function validateChannels() {
    const t = S.thread.channel;
    if (t) {
      const p = player(t.playerId);
      if (!p || !p.connected || p.downed || nodeOf(p.id) !== EXIT_NODE || S.thread.carriedBy !== p.id) { S.thread.channel = null; log('thread-cancelled', { playerId: t.playerId }); }
    }
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId); const b = player(r.targetId);
      const good = a && b && a.connected && !a.downed && b.downed && nodeOf(a.id) === nodeOf(b.id);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId });
      return good;
    });
    // a cancelled/aborted hold releases its claim on the fell window
    const fh = S.fell && S.fell.holder;
    if (fh && !(fh.kind === 'thread' ? S.thread.channel : S.eng._state.channels.has(fh.pid))) S.fell.holder = null;
  }
  function completeChannels() {
    const t = S.thread.channel;
    if (t && S.vt >= t.completeAt) {
      if (S.fell && S.fell.holder && S.fell.holder.kind === 'thread') { S.fell.used = true; S.fell.holder = null; }
      S.thread.channel = null; S.thread.laid = true; S.thread.carriedBy = null; S.thread.nodeId = EXIT_NODE;
      log('thread-laid', { playerId: t.playerId });
    }
    for (const r of S.revives.slice()) {
      if (S.vt < r.completeAt || !S.revives.includes(r)) continue;
      S.revives = S.revives.filter((x) => x.targetId !== r.targetId); // first to finish wins
      revive(player(r.targetId), `revive:${r.reviverId}`);
    }
  }

  // ------------------------------------------------------------ attack consumers (calves, creatures, Minotaur charge)
  // Every attack is a telegraphed charge the target must sidestep. Classification TOO_EARLY / LAST_MOMENT /
  // TOO_LATE feeds TR.resolveCalfSidestep for calves; creatures and the Minotaur reuse the same classification.
  const creatureOf = (id) => (S.r3Creatures && S.r3Creatures.find((c) => c.id === id)) || (S.tr && S.tr.creatures.find((c) => c.id === id)) || null;
  const upPlayers = () => playersSorted().filter((p) => p.connected && !p.downed);
  const curGen = () => S.eng._state.stopGeneration;
  function placeCreatures(tr) { // seeded node for every creature (TR has no positions)
    const ids = Array.from(S.eng.getGraph().values()).filter((n) => !n.forbidden).map((n) => n.id);
    for (const c of tr.creatures) if (!S.cnodes[c.id]) S.cnodes[c.id] = ids[Math.floor(TR.nextRandom(tr) * ids.length)];
    S.nextCreatureAt = S.vt + CFG.CALF_CHARGE_EVERY_MS;
  }
  function strikePool() { // R1: every calf; R2: the current wave only; R3: spawned support creatures when enabled
    const ph = phase();
    const activePhase = S.stopped && S.preStopCamp ? S.preStopCamp.phase : ph;
    if (activePhase === 'R3') return S.r3SupportCreatures ? S.r3Creatures.map((c) => c.id) : [];
    if (!S.tr || S.tr.status !== 'ACTIVE') return [];
    if (S.tr.round === 1) return S.tr.creatures.map((c) => c.id);
    const w = S.tr.waves[S.tr.currentWaveIndex];
    return w ? w.creatureIds.slice() : [];
  }
  function releaseCalf(a) {
    const c = a.kind === 'calf' && creatureOf(a.creatureId);
    if (c && c.status === 'CHARGING') { c.status = 'READY'; delete c.chargeTargetId; delete c.chargeStartedAt; delete c.laneRoles; }
  }
  function dropAttack(a, reason) {
    S.attacks.splice(S.attacks.indexOf(a), 1);
    releaseCalf(a);
    log('charge-cancelled', { id: a.id, kind: a.kind, targetId: a.targetId, reason });
    if (a.kind === 'minotaur') endSeries();
  }
  function cancelAttacks(reason) {
    if (!S.attacks.length) return;
    for (const a of S.attacks) releaseCalf(a);
    log('charges-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
  }
  function beginAttack(a) {
    const atk = Object.assign({ id: `atk-${++S.atkN}`, startedAt: S.vt, hitAt: S.vt + CFG.CHARGE_TELEGRAPH_MS, gen: curGen() }, a);
    if (a.kind === 'calf') {
      TR.beginCalfCharge(S.tr, a.creatureId, { targetId: a.targetId, laneRoles: [S.cnodes[a.creatureId], nodeOf(a.targetId)], geometryValidator: S.laneOk, now: S.vt });
    }
    S.attacks.push(atk);
    log('charge-started', { id: atk.id, kind: a.kind, chain: a.chain || null, targetId: a.targetId, creatureId: a.creatureId || null, hitAt: atk.hitAt });
  }
  // Straight-line charge along the graph from his node (spec s2.5). OPEN: the door/corner sidestep anchors are not
  // implemented; a sidestep is judged by timing alone.
  const lane = () => upPlayers().filter((p) => hops(S.cur.getNodeId(), nodeOf(p.id)) <= CFG.MINOTAUR_LANE_HOPS);
  const minotaurBusy = () => ['Down', 'Stunned', 'Stopped'].includes(brainState());
  function endSeries() { if (phase() === 'R3') S.chargeReadyAt = S.vt + CFG.CHARGE_SERIES_COOLDOWN_MS; }
  function startMinotaurCharge(chain, only) {
    const up = only ? [only] : lane();
    if (!up.length || !S.tr || minotaurBusy()) return false;
    beginAttack({ kind: 'minotaur', targetId: up[Math.floor(TR.nextRandom(S.tr) * up.length)].id, chain });
    return true;
  }
  function resolveAttack(a, timing) { // false = the charge no longer exists (dropped), never a throw
    const c0 = a.creatureId && creatureOf(a.creatureId);
    if (a.creatureId && (!c0 || c0.status === 'DEAD' || (a.kind === 'calf' && (c0.status !== 'CHARGING' || c0.chargeTargetId !== a.targetId)))) { dropAttack(a, 'charge-gone'); return false; }
    S.attacks.splice(S.attacks.indexOf(a), 1);
    const p = player(a.targetId);
    let outcome = timing === 'TOO_LATE' ? 'hit' : timing === 'LAST_MOMENT' ? 'stumble' : 'turned';
    if (a.kind === 'calf') {
      S.tr.players.find((x) => x.id === a.targetId).health = p.hp; // haunt hp is authoritative
      TR.resolveCalfSidestep(S.tr, a.creatureId, a.targetId, timing, S.vt);
      const c = creatureOf(a.creatureId);
      if (timing === 'TOO_LATE') { c.status = 'READY'; damage(a.targetId, c.damage, 'calf-charge'); }
    } else if (a.kind === 'creature') {
      if (timing === 'TOO_LATE') damage(a.targetId, creatureOf(a.creatureId).damage, 'creature-charge');
    } else {
      if (timing === 'TOO_LATE') damage(a.targetId, CFG.MINOTAUR_CHARGE_DAMAGE, 'minotaur-charge');
      else if (timing === 'LAST_MOMENT' && S.cur.stun(CFG.STUMBLE_MS)) S.tr.minotaurStunnedUntil = Math.max(S.tr.minotaurStunnedUntil || 0, S.vt + CFG.STUMBLE_MS); // keep TR's stun record in step
    }
    log('charge-resolved', { id: a.id, kind: a.kind, targetId: a.targetId, timing, outcome });
    if (a.kind === 'minotaur' && phase() === 'R3') {
      if (a.chain >= CFG.MINOTAUR_CHARGES_PER_SERIES || !startMinotaurCharge(a.chain + 1)) endSeries(); // no chain while stunned/down or with nobody in the lane
    }
    return true;
  }
  function attackLogic() {
    const ph = phase();
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || (x.id < y.id ? -1 : 1))) {
      const p = player(a.targetId); const c = a.creatureId && creatureOf(a.creatureId);
      if (a.gen !== curGen()) dropAttack(a, 'stop-generation');
      else if (!p || !p.connected || p.downed) dropAttack(a, 'target-down');
      else if (c && c.status === 'DEAD') dropAttack(a, 'creature-dead');
      else if (a.kind === 'minotaur' && minotaurBusy()) dropAttack(a, 'minotaur-interrupted');
      else if (S.vt >= a.hitAt) resolveAttack(a, 'TOO_LATE');
    }
    const canCreatureCharge =
      ((ph === 'R1' || ph === 'R2') && S.tr && S.tr.status === 'ACTIVE') ||
      (ph === 'R3' && S.r3SupportCreatures && S.r3Creatures.length > 0);
    if (canCreatureCharge && S.vt >= S.nextCreatureAt) {
      S.nextCreatureAt = S.vt + CFG.CALF_CHARGE_EVERY_MS;
      const busy = new Set(S.attacks.map((a) => a.creatureId));
      const reach = (c) => upPlayers().filter((p) => hops(nodeOf(p.id), S.cnodes[c.id]) <= CFG.STRIKE_RANGE_HOPS);
      const isR1 = ph === 'R1';
      const pool = strikePool().map(creatureOf).filter((c) => c && c.status !== 'DEAD' && !busy.has(c.id) &&
        (!isR1 || (TR.calfCanAttack(S.tr, c.id, S.vt) && ['READY', 'TURNED'].includes(c.status))) && reach(c).length);
      if (pool.length) {
        const c = pool[Math.floor(nextRand() * pool.length)];
        const targets = reach(c);
        beginAttack({ kind: isR1 ? 'calf' : 'creature', creatureId: c.id, targetId: targets[Math.floor(nextRand() * targets.length)].id });
      }
    }
    if (ph === 'R3' && S.tr && S.vt >= S.chargeReadyAt && brainState() === 'Chase' && !S.attacks.some((a) => a.kind === 'minotaur')) {
      const t = player(S.cur.getState().chase.targetId);
      if (t && t.connected && !t.downed && lane().some((p) => p.id === t.id)) startMinotaurCharge(1, t);
    }
  }

  function cancelPlayerChannels(pid, reason) {
    const ch = S.eng._state.channels.get(pid);
    if (ch) {
      S.eng.dispatch(pid, { type: 'cancel', commandId: `tl-${++S.cmdN}`, stopGeneration: S.eng._state.stopGeneration, channelId: ch.id }, S.vt);
    }
    if (S.thread.channel && S.thread.channel.playerId === pid) {
      S.thread.channel = null;
      log('thread-cancelled', { playerId: pid, reason });
    }
    const before = S.revives.length;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    if (S.revives.length !== before) log('revive-cancelled', { reviverId: pid, reason });
  }
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null && S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        S.cur.ignorePlayer(p.id);
        for (const a of S.attacks.slice()) {
          if (a.targetId === p.id) dropAttack(a, 'target-tracking-immune');
        }
        log('tracking-immunity-active', { playerId: p.id, state: p.trackingState, delayMs: S.trackingImmunityDelayMs });
      }
    }
  }
  function applyTrackingState(p, state) {
    if (!VALID_TRACKING_STATES.has(state)) return fail('INVALID_TRACKING_STATE', `invalid tracking state ${String(state)}`);
    if (state === 'tracking') {
      const wasLost = p.trackingState !== 'tracking';
      p.trackingState = 'tracking';
      p.trackingLostAtVt = null;
      p.trackingImmune = false;
      S.cur.unignorePlayer(p.id);
      if (wasLost) log('tracking-recovered', { playerId: p.id });
      return ok({ state: 'tracking', trackingImmune: false });
    }
    const wasTracking = p.trackingState === 'tracking';
    p.trackingState = state;
    if (wasTracking) {
      p.trackingLostAtVt = S.vt;
      cancelPlayerChannels(p.id, 'tracking-lost');
      log('tracking-lost', { playerId: p.id, state, immunityDelayMs: S.trackingImmunityDelayMs });
      if (S.trackingImmunityDelayMs === 0) {
        p.trackingImmune = true;
        S.cur.ignorePlayer(p.id);
        for (const a of S.attacks.slice()) {
          if (a.targetId === p.id) dropAttack(a, 'target-tracking-immune');
        }
        log('tracking-immunity-active', { playerId: p.id, state, delayMs: 0 });
      }
    }
    return ok({ state: p.trackingState, trackingImmune: p.trackingImmune });
  }
  function setTrackingState(pid, state, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    return applyTrackingState(p, state);
  }
  // ------------------------------------------------------------ clock
  function advancePlayStep(dt) {
    S.vt += dt;
    for (const p of S.players.values()) if (!p.connected && !p.downed) p.goneMs = (p.goneMs || 0) + dt;
    S.eng.advanceTo(S.vt);
    process();
    if (S.fell && S.vt >= S.fell.until) S.fell = null;
    S.hitWindow = S.hitWindow.filter((h) => S.vt - h.at <= FELL_WINDOW_MS);
    validateChannels();
    completeChannels();
    if (phase() === 'R2') waveLogic();
    attackLogic();
    activateDueTrackingImmunities();
    checkProgress();
    checkLose();
  }
  function advanceTo(real) {
    if (!Number.isFinite(real) || real < S.lastReal) return false;
    const totalDt = real - S.lastReal;
    S.lastReal = real; S.real = real;
    if (S.stopped || S.hostPaused || !S.camp || S.players.size === 0 || totalDt === 0) return true;
    const ph = S.camp.phase;
    if (ph === 'BREATHER_1' || ph === 'BREATHER_2') {
      S.breatherElapsed += totalDt;
      if (S.breatherElapsed >= BREATHER_MS) endBreather();
      return true;
    }
    if (!PLAY.includes(ph)) return true;
    let remaining = totalDt;
    while (remaining > 0 && !S.stopped && !S.hostPaused && PLAY.includes(phase())) {
      const targetVt = S.vt + remaining;
      let nextDue = Infinity;
      for (const p of S.players.values()) {
        if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
          const due = p.trackingLostAtVt + S.trackingImmunityDelayMs;
          if (due > S.vt && due < targetVt && due < nextDue) nextDue = due;
        }
      }
      const stepDt = nextDue < targetVt ? nextDue - S.vt : remaining;
      advancePlayStep(stepDt);
      remaining -= stepDt;
    }
    return true;
  }

  // ------------------------------------------------------------ commands
  function envelope(pid, cmd) {
    if (typeof cmd.commandId !== 'string' || !cmd.commandId.trim()) return fail('INVALID_COMMAND', 'commandId required');
    if (!Number.isInteger(cmd.stopGeneration)) return fail('INVALID_COMMAND', 'stopGeneration required');
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    if (!p.connected) return fail('NOT_CONNECTED', 'player is not connected');
    if (cmd.stopGeneration !== S.eng._state.stopGeneration) return fail('STALE_GENERATION', 'command belongs to an older stop generation');
    if (S.hostPaused && !HOST_PAUSED_ALLOWED_CMDS.has(cmd.type)) return fail('HOST_PAUSED', 'match is paused until the host reconnects');
    if (S.stopped && cmd.type !== 'resume' && cmd.type !== 'trackingState' && cmd.type !== 'allStop') return fail('STOPPED', 'the session is latched STOPPED');
    if (p.trackingState !== 'tracking' && !TRACKING_ALLOWED_CMDS.has(cmd.type)) return fail('TRACKING_LOST', 'AR tracking lost; outgoing actions paused');
    return null;
  }
  function hops(a, b) { // BFS over allowed nodes: real graph distance (Infinity if unreachable)
    if (a === b) return 0;
    const g = S.eng.getGraph(); const seen = new Map([[a, 0]]); const q = [a];
    while (q.length) {
      const c = q.shift();
      for (const n of g.get(c).connections) {
        if (g.get(n).forbidden || seen.has(n)) continue;
        seen.set(n, seen.get(c) + 1);
        if (n === b) return seen.get(n);
        q.push(n);
      }
    }
    return Infinity;
  }

  // Haunt commands are idempotent per player+commandId, like the engine's (a replay returns the first result).
  function hauntCommand(pid, cmd) {
    const bad = envelope(pid, cmd);
    if (bad) return bad;
    const key = `${pid}:${cmd.commandId}`;
    if (S.seen.has(key)) return Object.assign({}, S.seen.get(key), { replayed: true });
    const res = hauntRun(pid, cmd);
    S.seen.set(key, res);
    if (S.seen.size > MAX_SEEN) S.seen.delete(S.seen.keys().next().value);
    return res;
  }
  function applyMinotaurHit(pid, amount) {
    const ph = phase();
    if (ph === 'R2') {
      TR.recordR2MinotaurHit(S.tr, amount, S.vt);
      if (S.tr.minotaurStunnedUntil === S.vt + R2_STUN_MS) S.cur.stun(R2_STUN_MS); // stuns only; R2 never fells, no banking
    } else {
      S.hitWindow.push({ at: S.vt, amount });
      const sum = S.hitWindow.reduce((a, h) => a + h.amount, 0);
      if (sum >= FELL_DAMAGE && brainState() !== 'Down' && S.cur.fell(FELL_DOWN_MS)) {
        S.hitWindow = []; S.fells += 1;
        S.fell = { startedAt: S.vt, until: S.vt + FELL_DOWN_MS, used: false, holder: null };
        log('fell', { by: pid, fells: S.fells });
      }
    }
    log('minotaur-hit', { playerId: pid, amount });
  }

  function hauntRun(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const isHost = pid === S.host;
    switch (cmd.type) {
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `haunt-${S.opts.roomId}-${S.opts.seed}`, hostActorId: S.host, layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id), seed: S.opts.seed, now: S.real,
        });
        // 2 of the 10 base offerings (never a Starting Hall find) are false, seeded from the campaign rng
        const pool = fixture.OFFERINGS.filter((o) => o.nodeId !== 'hall').map((o) => o.id);
        while (S.falseIds.length < FALSE_OFFERINGS) S.falseIds.push(pool.splice(Math.floor(CAMP.nextRandom(S.camp) * pool.length), 1)[0]);
        S.falseIds.sort();
        if (S.players.size === 1) S.eng.getRound().requireWitness = false; // solo: the Director is the witness
        for (const pl of playersSorted()) {
          if (pl.professionId === 'investor') pl.coins += 10;
          if (pl.professionId === 'tattoo-artist') pl.tattooPool = 10;
        }
        log('begin', { players: S.players.size, falseCount: S.falseIds.length });
        return ok();
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can open the final room');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} offerings first`);
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        S.tr = TR.createRound(1, playersSorted().map((p) => ({ id: p.id, health: p.hp })), { seed: S.opts.seed, now: S.vt, layoutId: S.opts.roomId });
        placeCreatures(S.tr);
        log('start', {});
        return ok();
      }
      case 'resume': {
        if (!isHost) return fail('NOT_HOST', 'only the host can resume');
        if (!S.stopped) return fail('NOT_STOPPED', 'not stopped');
        S.stopped = false;
        if (S.preStopCamp) { S.camp = S.preStopCamp; S.preStopCamp = null; }
        const st = S.eng._state;
        st.stopped = false; st.stoppedAt = null; st.stoppedBy = null; st.roundState = S.eng.getRound().id; st.creature.frozen = false;
        S.cur = brainLib.restoreBrain(S.savedBrain, { graph: S.graph, positions: S.positions });
        S.cur.dropTarget(); // a clean resume: he does not pick up mid-charge
        S.savedBrain = null;
        log('resume', {});
        return ok({ stopGeneration: st.stopGeneration });
      }
      case 'pickThread': {
        const d = needUp(); if (d) return d;
        if (!MOVING.includes(ph) || ph === 'PREP') return fail('WRONG_PHASE', 'thread is not in play');
        if (S.thread.laid || S.thread.carriedBy) return fail('THREAD_TAKEN', 'thread is already carried or laid');
        if (S.thread.nodeId !== nodeOf(pid)) return fail('WRONG_NODE', `thread is at ${S.thread.nodeId}`);
        S.thread.carriedBy = pid; S.thread.nodeId = null;
        log('thread-picked', { playerId: pid });
        return ok();
      }
      case 'layThread': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the thread is laid in R3');
        if (S.thread.carriedBy !== pid) return fail('THREAD_NOT_CARRIED', 'you are not carrying the thread');
        if (nodeOf(pid) !== EXIT_NODE) return fail('WRONG_NODE', `lay the thread at ${EXIT_NODE}`);
        if (S.thread.channel || isChannelling(pid)) return busy();
        const w = useFellWindow(pid); if (w) return w;
        S.thread.channel = { playerId: pid, startedAt: S.vt, completeAt: S.vt + THREAD_LAY_MS };
        S.eng.noteNoise(EXIT_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('thread-lay-started', { playerId: pid });
        return ok({ completeAt: S.thread.channel.completeAt });
      }
      case 'strike': { // semantic boundary: the phone (or a debug adapter) names a target, the server decides
        const d = needUp(); if (d) return d;
        const r3Allowed = ph === 'R3' && S.r3SupportCreatures;
        const r12Allowed = (ph === 'R1' || ph === 'R2') && S.tr && S.tr.status === 'ACTIVE';
        if (!r12Allowed && !r3Allowed) return fail('WRONG_PHASE', 'nothing to strike right now');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId) return fail('INVALID_COMMAND', 'targetId required');
        if (!strikePool().includes(cmd.targetId)) return fail('NOT_IN_WAVE', 'that target is not in the current wave');
        const c = creatureOf(cmd.targetId);
        if (c.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
        if (hops(nodeOf(pid), S.cnodes[c.id]) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
        if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        S.strikeAt[pid] = S.vt;
        if (ph === 'R3') {
          c.health = Math.max(0, c.health - force(S, CFG.STRIKE_DAMAGE));
          if (c.health === 0) c.status = 'DEAD';
        } else {
          TR.damageCreature(S.tr, c.id, force(S, CFG.STRIKE_DAMAGE), S.vt);
        }
        log('creature-struck', { playerId: pid, targetId: c.id, damage: force(S, CFG.STRIKE_DAMAGE), remainingHealth: c.health });
        if (c.status === 'DEAD') for (const a of S.attacks.filter((x) => x.creatureId === c.id)) dropAttack(a, 'creature-dead');
        return ok();
      }
      case 'sidestep': { // answers the earliest charge aimed at this player; the server classifies the timing
        const d = needUp(); if (d) return d;
        const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0];
        if (!a) return fail('NO_CHARGE', 'no charge is aimed at you');
        if (a.gen !== curGen()) { dropAttack(a, 'stop-generation'); return fail('STALE_GENERATION', 'that charge belongs to an older stop generation'); }
        // OPEN: too-early cost undefined in source (spec: "cannot turn fast"), so a too-early dodge is free
        const timing = S.vt - a.startedAt < CFG.SIDESTEP_EARLY_MS ? 'TOO_EARLY' : 'LAST_MOMENT';
        if (!resolveAttack(a, timing)) return fail('NO_CHARGE', 'that charge is gone');
        return ok({ timing });
      }
      case 'hitMinotaur': {
        const d = needUp(); if (d) return d;
        if (!Number.isInteger(cmd.amount) || cmd.amount < 1 || cmd.amount > 200) return fail('INVALID_COMMAND', 'amount 1..200 required');
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Minotaur can only be hit in R2/R3');
        if (hops(nodeOf(pid), S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Minotaur');
        applyMinotaurHit(pid, cmd.amount);
        return ok();
      }
      case 'trackingState': {
        return applyTrackingState(p, cmd.state);
      }
      case 'revive': {
        const d = needUp(); if (d) return d;
        const target = player(cmd.targetId);
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
        if (nodeOf(pid) !== nodeOf(target.id)) return fail('WRONG_NODE', 'reach the downed player first');
        if (isChannelling(pid)) return busy();
        const reviveMs = p.professionId === 'locksmith' ? Math.round(REVIVE_MS * 0.9) : REVIVE_MS;
        S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + reviveMs });
        return ok({ completeAt: S.vt + reviveMs });
      }
      case 'cancelRevive': {
        const idx = S.revives.findIndex((r) => r.reviverId === pid);
        if (idx === -1) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        const [removed] = S.revives.splice(idx, 1);
        log('revive-cancelled', { reviverId: pid, targetId: removed.targetId, reason: 'cancelled-by-player' });
        return ok({ cancelled: true, targetId: removed.targetId });
      }
      case 'selectProfession': {
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot select profession from ${ph}`);
        if (cmd.professionId !== 'none' && !PROFESSION_BY_ID.has(cmd.professionId)) { // 'none' = one of the 100 professions without a power
          return fail('INVALID_PROFESSION', `unknown profession ${String(cmd.professionId)}`);
        }
        p.professionId = cmd.professionId === 'none' ? null : cmd.professionId;
        log('profession-selected', { playerId: pid, professionId: cmd.professionId });
        return ok({ professionId: cmd.professionId });
      }
      case 'shopBuy': {
        if (ph !== 'BREATHER_1' && ph !== 'BREATHER_2') return fail('WRONG_PHASE', 'shop is only open during breathers');
        const d = needUp(); if (d) return d;
        const item = typeof cmd.itemId === 'string' ? SHOP_BY_ID.get(cmd.itemId) : null;
        if (!item) return fail('INVALID_ITEM', `unknown shop item ${String(cmd.itemId)}`);
        const capacity = p.bagRoom ?? (p.professionId === 'karen' ? 3 : 2);
        if (p.items.length >= capacity) return fail('BAG_FULL', `bag capacity (${capacity}) reached`);
        if (p.coins < item.cost) return fail('INSUFFICIENT_COINS', `need ${item.cost} coins, have ${p.coins}`);
        p.coins -= item.cost;
        const owned = { instanceId: `item-${++S.itemN}`, id: item.id, sourceId: item.sourceId, name: item.name, uses: item.uses };
        p.items.push(owned);
        log('shop-buy', { playerId: pid, itemId: item.id, instanceId: owned.instanceId, cost: item.cost, coins: p.coins });
        return ok({ item: clone(owned), coins: p.coins });
      }
      case 'useItem': {
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'items can only be used during an active round');
        const d = needUp(); if (d) return d;
        if (typeof cmd.itemId !== 'string' || !cmd.itemId) return fail('INVALID_COMMAND', 'itemId required');
        const ownedIdx = p.items.findIndex((it) => it.uses > 0 && (it.instanceId === cmd.itemId || it.id === cmd.itemId));
        if (ownedIdx === -1) return fail('ITEM_NOT_OWNED', `you do not have item ${cmd.itemId}`);
        const owned = p.items[ownedIdx];
        let effectInfo = {};
        if (owned.id === 'brick') {
          const hitMinoImplicit = !cmd.targetId && (ph === 'R2' || ph === 'R3') && hops(nodeOf(pid), S.cur.getNodeId()) <= HIT_RANGE_HOPS;
          if (cmd.targetId === 'minotaur' || hitMinoImplicit) {
            if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Minotaur can only be hit in R2/R3');
            if (hops(nodeOf(pid), S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Minotaur');
            applyMinotaurHit(pid, 20);
            effectInfo = { targetId: 'minotaur', damage: 20 };
          } else if (typeof cmd.targetId === 'string' && cmd.targetId) {
            if (!strikePool().includes(cmd.targetId)) return fail('NOT_IN_WAVE', 'that target is not in the current wave');
            const c = creatureOf(cmd.targetId);
            if (!c || c.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
            if (hops(nodeOf(pid), S.cnodes[c.id]) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
            if (ph === 'R3') {
              c.health = Math.max(0, c.health - 20);
              if (c.health === 0) c.status = 'DEAD';
            } else {
              TR.damageCreature(S.tr, c.id, 20, S.vt);
            }
            log('creature-struck', { playerId: pid, targetId: c.id, damage: 20, remainingHealth: c.health, itemId: 'brick' });
            if (c.status === 'DEAD') for (const a of S.attacks.filter((x) => x.creatureId === c.id)) dropAttack(a, 'creature-dead');
            effectInfo = { targetId: c.id, damage: 20, remainingHealth: c.health };
          } else {
            return (ph === 'R2' || ph === 'R3')
              ? fail('OUT_OF_RANGE', 'too far from the Minotaur')
              : fail('INVALID_TARGET', 'targetId required');
          }
        } else if (owned.id === 'medkit') {
          if (p.hp >= PLAYER_HP) return fail('FULL_HP', 'already at full HP');
          const before = p.hp;
          p.hp = Math.min(PLAYER_HP, p.hp + 30);
          effectInfo = { targetId: pid, healed: p.hp - before, hp: p.hp };
        } else if (owned.id === 'snack') {
          const targetId = cmd.targetId || pid;
          const target = player(targetId);
          if (!target) return fail('UNKNOWN_PLAYER', `unknown player ${targetId}`);
          if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
          if (target.downed) return fail('PLAYER_DOWNED', 'target player is down');
          if (target.id !== pid && nodeOf(pid) !== nodeOf(target.id)) return fail('WRONG_NODE', 'target player must be at your node');
          if (target.hp >= PLAYER_HP) return fail('FULL_HP', 'target is already at full HP');
          const before = target.hp;
          target.hp = Math.min(PLAYER_HP, target.hp + 20);
          effectInfo = { targetId: target.id, healed: target.hp - before, hp: target.hp };
        } else if (owned.id === 'shield') {
          const targetId = cmd.targetId || pid;
          const target = player(targetId);
          if (!target) return fail('UNKNOWN_PLAYER', `unknown player ${targetId}`);
          if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
          if (target.downed) return fail('PLAYER_DOWNED', 'target player is down');
          if (target.id !== pid && nodeOf(pid) !== nodeOf(target.id)) return fail('WRONG_NODE', 'target player must be at your node');
          if (target.spotterArmed) return fail('ALREADY_ARMED', 'target already has Spotter Handshake armed');
          target.spotterArmed = true;
          effectInfo = { targetId: target.id, spotterArmed: true };
        } else {
          return fail('INVALID_ITEM', `unsupported item ${owned.id}`);
        }
        owned.uses -= 1;
        const remainingUses = owned.uses;
        if (owned.uses <= 0) p.items.splice(ownedIdx, 1);
        log('item-used', Object.assign({ playerId: pid, itemId: owned.id, instanceId: owned.instanceId, remainingUses }, effectInfo));
        return ok(Object.assign({ itemId: owned.id, instanceId: owned.instanceId, remainingUses }, effectInfo));
      }
      case 'skipBreather': {
        if (!isHost) return fail('NOT_HOST', 'only the host can skip the breather');
        if (ph !== 'BREATHER_1' && ph !== 'BREATHER_2') return fail('WRONG_PHASE', `cannot skip breather from ${ph}`);
        endBreather();
        return ok({ phase: phase() });
      }
      default: return fail('UNKNOWN_COMMAND', `unknown command type ${String(cmd.type)}`);
    }
  }
  // One delivery OR one thread-lay per fell window (L07:200): the window is spent when a channel starts in it.
  // A claim is held while the hold runs; a cancelled hold frees it, only a completed one sets used.
  function useFellWindow(pid) {
    if (!S.fell) return null;
    if (S.fell.used || S.fell.holder) return fail('FELL_WINDOW_USED', 'this fell window already has its delivery or thread-lay');
    S.fell.holder = { kind: 'thread', pid };
    return null;
  }

  function dispatch(pid, cmd, real) {
    if (Number.isFinite(real)) advanceTo(real);
    if (!cmd || typeof cmd !== 'object') return fail('INVALID_COMMAND', 'command object required');
    const ph = phase();
    let result;
    if (cmd.type === 'allStop') {
      const bad = envelope(pid, cmd);
      if (bad) return bad;
      const key = `${pid}:${cmd.commandId}`;
      if (S.seen.has(key)) return Object.assign({}, S.seen.get(key), { replayed: true });
      result = S.eng.forceAllStop(pid, S.vt);
      if (result.ok && !result.alreadyStopped) onAllStop(pid);
      S.seen.set(key, result);
      if (S.seen.size > MAX_SEEN) S.seen.delete(S.seen.keys().next().value);
      process();
      validateChannels();
      return result;
    }
    if (HAUNT_CMDS.has(cmd.type)) {
      result = hauntCommand(pid, cmd);
    } else {
      const p = player(pid);
      const t = cmd.type;
      if (p && S.hostPaused && !HOST_PAUSED_ALLOWED_CMDS.has(t)) {
        return fail('HOST_PAUSED', 'match is paused until the host reconnects');
      }
      if (p && !S.stopped && p.trackingState !== 'tracking' && !TRACKING_ALLOWED_CMDS.has(t)) {
        return fail('TRACKING_LOST', 'AR tracking lost; outgoing actions paused');
      }
      if (p && ['move', 'pickup', 'deliver'].includes(t) && !S.stopped) {
        if (p.downed) return fail('PLAYER_DOWNED', 'you are down');
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (t === 'deliver') {
          if (!PLAY.includes(ph)) return fail('ROUND_INACTIVE', 'tributes are delivered during a round');
          if (occupiedByHaunt(pid)) return busy();
          if (S.fell && (S.fell.used || S.fell.holder)) return fail('FELL_WINDOW_USED', 'this fell window already has its delivery or thread-lay');
        }
      }
      result = S.eng.dispatch(pid, cmd, S.vt);
      if (cmd.type === 'deliver' && result.ok && S.fell && S.eng._state.channels.has(pid)) S.fell.holder = { kind: 'deliver', pid };
      if (cmd.type === 'allStop' && result.ok && !result.alreadyStopped) onAllStop(pid);
    }
    process();
    validateChannels();
    if (!S.stopped) checkProgress();
    return result;
  }

  function forceAllStop(by, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const actorId = String(by || S.host || 'server');
    const res = S.eng.forceAllStop(actorId, S.vt);
    if (res.ok && !res.alreadyStopped) onAllStop(actorId);
    process();
    validateChannels();
    return res;
  }

  function releaseExpiredSeat(p) {
    const pid = p.id;
    const engP = S.eng._state.players.get(pid);
    if (engP && engP.carryingOfferingId) {
      const off = S.eng._state.offerings.get(engP.carryingOfferingId);
      if (off && off.carriedBy === pid) {
        off.state = 'STAGED';
        off.carriedBy = null;
        off.nodeId = engP.nodeId;
      }
      engP.carryingOfferingId = null;
    }
    S.eng._state.channels.delete(pid);
    if (S.thread.carriedBy === pid) {
      S.thread.carriedBy = null;
      S.thread.nodeId = engP ? engP.nodeId : THREAD_NODE;
    }
    if (S.thread.channel && S.thread.channel.playerId === pid) S.thread.channel = null;
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    S.eng._state.players.delete(pid);
  }

  function expireSeats(ids, real) {
    return expireLegacySeats(S, ids, real, {
      advanceTo, playersSorted, releaseSeat: releaseExpiredSeat, terminal: TERMINAL, log,
      cancelChannels, validateChannels, checkLose,
    });
  }

  function expireSeat(pid, real) {
    return expireSeats([pid], real);
  }

  function onAllStop(pid) {
    S.stopped = true;
    if (S.camp && !TERMINAL.includes(S.camp.phase)) {
      const campActor = S.camp.partyAtStart.includes(pid)
        ? pid
        : (S.host && S.camp.partyAtStart.includes(S.host) ? S.host : S.camp.partyAtStart[0]);
      S.preStopCamp = S.camp;
      S.camp = CAMP.allStop(S.camp, campActor, S.real);
    }
    for (const r of S.revives) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'all-stop' });
    S.thread.channel = null; S.revives = [];
    cancelAttacks('all-stop');
    log('all-stop', { by: pid });
  }

  // ------------------------------------------------------------ public api
  function addPlayer(input) {
    if (S.camp) return fail('HAUNT_STARTED', 'the haunt has begun');
    if (S.players.size >= MAX_PLAYERS) return fail('FULL', 'party is full');
    const id = String((input && input.id) || '').trim();
    const added = S.eng.addPlayer({ id, name: input && input.name, nodeId: 'hall' });
    if (!added.ok) return added;
    S.players.set(id, {
      id,
      hp: PLAYER_HP,
      downed: false,
      downedBy: null,
      connected: true,
      goneMs: 0,
      trackingState: 'tracking',
      trackingLostAtVt: null,
      trackingImmune: false,
      coins: 0,
      professionId: null,
      items: [],
      spotterArmed: false,
      tattooPool: 0,
    });
    if (!S.host) S.host = id;
    return added;
  }

  function setConnected(pid, connected, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    p.connected = !!connected;
    if (connected) {
      p.goneMs = 0;
      p.trackingState = 'tracking';
      p.trackingLostAtVt = null;
      p.trackingImmune = false;
      S.cur.unignorePlayer(pid);
      if (pid === S.host && S.hostPaused) {
        S.hostPaused = false;
        log('host-resumed', { playerId: pid });
      }
    }
    const res = S.eng.setConnected(pid, engConnected(p));
    if (!connected) { // a stripped bearer loses the thread and any haunt-owned hold
      if (S.thread.carriedBy === pid) { S.thread.carriedBy = null; S.thread.nodeId = nodeOf(pid); }
      if (pid === S.host && S.pauseOnHostDisconnect && S.camp && !TERMINAL.includes(S.camp.phase) && !S.stopped && !S.hostPaused) {
        S.hostPaused = true;
        cancelChannels('host-disconnected');
        log('host-paused', { playerId: pid });
      } else {
        validateChannels();
      }
    }
    log(connected ? 'reconnected' : 'disconnected', { playerId: pid });
    process();
    return res;
  }

  function getSnapshot(pid) {
    const snap = S.eng.getSnapshot(pid);
    const ph = phase();
    const delivered = trueDelivered();
    const me = player(pid);
    snap.round = Object.assign(snap.round, {
      id: 'HAUNT', state: ph, deliveries: delivered, target: TRIBUTES_TO_WIN, complete: TERMINAL.includes(ph) && ph !== 'STOPPED',
    });
    for (const sp of snap.players) {
      const hp = player(sp.id);
      sp.connected = hp.connected;
      sp.hp = hp.hp;
      sp.downed = hp.downed;
      sp.trackingState = hp.trackingState;
      sp.trackingImmune = hp.trackingImmune;
      sp.coins = hp.coins;
      sp.professionId = hp.professionId;
      sp.items = clone(hp.items);
      sp.spotterArmed = hp.spotterArmed;
    }
    if (snap.you && me) {
      snap.you.hp = me.hp;
      snap.you.downed = me.downed;
      snap.you.connected = me.connected;
      snap.you.trackingState = me.trackingState;
      snap.you.trackingImmune = me.trackingImmune;
      snap.you.coins = me.coins;
      snap.you.professionId = me.professionId;
      snap.you.items = clone(me.items);
      snap.you.spotterArmed = me.spotterArmed;
    }
    snap.haunt = {
      phase: ph,
      hostPaused: S.hostPaused,
      pauseReason: S.hostPaused ? 'host-disconnected' : null,
      tributesDelivered: delivered,
      tributesTarget: TRIBUTES_TO_WIN,
      tributesRemaining: Math.max(0, TRIBUTES_TO_WIN - delivered),
      thread: { laid: S.thread.laid, carriedBy: S.thread.carriedBy, nodeId: S.thread.nodeId, exitNodeId: EXIT_NODE, layingMs: S.thread.channel ? Math.max(0, S.thread.channel.completeAt - S.vt) : 0 },
      fell: S.fell ? { active: true, remainingMs: Math.max(0, S.fell.until - S.vt), used: S.fell.used } : { active: false, remainingMs: 0, used: false },
      breather: phase().startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
      wave: S.tr && S.tr.round === 2 ? { index: Math.min(S.tr.currentWaveIndex + 1, S.tr.waves.length), total: S.tr.waves.length } : null,
      prep: { found: S.found.length, need: PREP_FOUND_MIN },
      host: S.host,
      shop: { open: ph === 'BREATHER_1' || ph === 'BREATHER_2', catalog: clone(SHOP_CATALOG) },
      professions: clone(HAUNT_PROFESSIONS),
      attacks: S.attacks.map((a) => ({ id: a.id, kind: a.kind, creatureId: a.creatureId || null, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
      creatures: strikePool().map((id) => ({ id, nodeId: S.cnodes[id], health: creatureOf(id).health, alive: creatureOf(id).status !== 'DEAD' })),
      revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
    };
    snap.haunt.strikeTargets = me && !me.downed && PLAY.includes(ph) ? snap.haunt.creatures.filter((c) => c.alive && hops(nodeOf(pid), c.nodeId) <= CFG.STRIKE_RANGE_HOPS).map((c) => c.id) : [];
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  function checkpoint() {
    const st = S.eng._state;
    return clone({
      v: 1, opts: S.opts, real: S.real, lastReal: S.lastReal, vt: S.vt, host: S.host,
      players: Array.from(S.players.values()), camp: S.camp, preStopCamp: S.preStopCamp, tr: S.tr,
      falseIds: S.falseIds, found: S.found, delivered: S.delivered, falseLays: S.falseLays, thread: S.thread,
      fell: S.fell, fells: S.fells, hitWindow: S.hitWindow, revives: S.revives, breatherElapsed: S.breatherElapsed,
      wavePassAt: S.wavePassAt, stopped: S.stopped, hostPaused: S.hostPaused,
      trackingImmunityDelayMs: S.trackingImmunityDelayMs,
      r3SupportCreatures: S.r3SupportCreatures, r3Creatures: S.r3Creatures,
      log: S.log, cmdN: S.cmdN, itemN: S.itemN,
      attacks: S.attacks, atkN: S.atkN, cnodes: S.cnodes, nextCreatureAt: S.nextCreatureAt, chargeReadyAt: S.chargeReadyAt, strikeAt: S.strikeAt, seen: Array.from(S.seen),
      brain: S.cur.toJSON(), savedBrain: S.savedBrain,
      engine: {
        players: Array.from(st.players.values()), offerings: Array.from(st.offerings.values()),
        channels: Array.from(st.channels.values()), deliveries: st.deliveries, stopGeneration: st.stopGeneration,
        stopped: st.stopped, stoppedAt: st.stoppedAt, stoppedBy: st.stoppedBy, roundState: st.roundState,
        roundCompleted: st.roundCompleted, creature: st.creature, requireWitness: S.eng.getRound().requireWitness,
      },
    });
  }

  function restore(cp) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    S.real = c.real; S.lastReal = c.lastReal; S.vt = c.vt; S.host = c.host;
    S.players = new Map(c.players.map((p) => [p.id, Object.assign({}, p, {
      trackingState: p.trackingState || 'tracking',
      trackingLostAtVt: p.trackingLostAtVt ?? null,
      trackingImmune: Boolean(p.trackingImmune),
      coins: Number.isInteger(p.coins) ? p.coins : 0,
      professionId: typeof p.professionId === 'string' && PROFESSION_BY_ID.has(p.professionId) ? p.professionId : null,
      items: Array.isArray(p.items) ? clone(p.items) : [],
      spotterArmed: Boolean(p.spotterArmed),
      tattooPool: Number.isInteger(p.tattooPool) && p.tattooPool >= 0 ? p.tattooPool : 0,
    })]));
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.tr = c.tr;
    for (const k of ['falseIds', 'found', 'delivered', 'falseLays', 'thread', 'fell', 'fells', 'hitWindow', 'revives', 'breatherElapsed', 'wavePassAt', 'stopped', 'log', 'cmdN', 'savedBrain', 'attacks', 'atkN', 'cnodes', 'nextCreatureAt', 'chargeReadyAt', 'strikeAt']) S[k] = c[k];
    S.itemN = Number.isInteger(c.itemN) && c.itemN >= 0 ? c.itemN : 0;
    S.hostPaused = Boolean(c.hostPaused);
    if (Number.isFinite(c.trackingImmunityDelayMs) && c.trackingImmunityDelayMs >= 0) {
      S.trackingImmunityDelayMs = c.trackingImmunityDelayMs;
    }
    S.r3SupportCreatures = Boolean(c.r3SupportCreatures || (c.opts && c.opts.r3SupportCreatures));
    S.r3Creatures = Array.isArray(c.r3Creatures) ? c.r3Creatures : [];
    S.seen = new Map(c.seen || []);
    // brain continuity from toJSON; engine state overlaid (the engine has no serializer of its own)
    S.eng.advanceTo(S.vt);
    S.cur = brainLib.restoreBrain(c.brain, { graph: S.graph, positions: S.positions });
    const st = S.eng._state; const e = c.engine;
    st.players = new Map(e.players.map((p) => [p.id, p]));
    st.offerings = new Map(e.offerings.map((o) => [o.id, o]));
    st.channels = new Map(e.channels.filter((ch) =>
      ch.leaseExpiresAt > S.vt && ch.stopGeneration === e.stopGeneration).map((ch) => [ch.playerId, ch]));
    for (const k of ['deliveries', 'stopGeneration', 'stopped', 'stoppedAt', 'stoppedBy', 'roundState', 'roundCompleted']) st[k] = e[k];
    st.creature = e.creature;
    S.eng.getRound().requireWitness = e.requireWitness;
    // Old saves could contain a revive in addition to a delivery or thread
    // placement. Preserve the objective and the first remaining valid revive
    // for each player. A stale delivery also releases its fell-window claim.
    validateChannels();
    const busySeats = new Set(st.channels.keys());
    if (S.thread.channel) busySeats.add(S.thread.channel.playerId);
    S.revives = S.revives.filter((r) => {
      if (busySeats.has(r.reviverId)) return false;
      busySeats.add(r.reviverId);
      return true;
    });
    S.engSeq = S.eng.getEvents().reduce((m, ev) => Math.max(m, ev.seq), 0);
    return api;
  }

  S = build(options);
  const api = {
    _core: () => S, // haunt-bag.js only (it has its own shop, so no _live)
    _drop: dropAttack,
    addPlayer, setConnected, setTrackingState, dispatch, forceAllStop, expireSeat, expireSeats, advanceTo, getSnapshot, checkpoint,
    restore: (cp) => restore(cp),
    reset: (opts) => { S = build(Object.assign({}, S.opts, opts || {})); return api; },
    getPhase: phase,
    getLog: () => clone(S.log),
    getRecentLog: (n = 12) => clone(S.log.slice(-Math.max(0, Math.floor(Number(n) || 0)))),
    getNow: () => S.vt,
    getHost: () => S.host,
    getBrain: () => S.cur, getCampaign: () => clone(S.camp), getTribute: () => clone(S.tr),
    isHostPaused: () => S.hostPaused,
    setPositions: (pos) => { if (pos && typeof pos === 'object') Object.assign(S.positions, clone(pos)); },
    // test/Director only: which offerings are false (never in a snapshot)
    _secret: () => ({ falseIds: S.falseIds.slice() }),
    get engine() { return S.eng; },
    get layout() { return S.layout; },
  };
  if (options.checkpoint) restore(options.checkpoint);
  return api;
}

module.exports = {
  createHaunt, DEFINITION_ID,
  FELL_DOWN_MS, FELL_DAMAGE, FELL_WINDOW_MS, R1_CLEAR_DELIVERIES, R2_WAVES, BREATHER_MS, FALSE_OFFERINGS, TRIBUTES_TO_WIN,
  PREP_FOUND_MIN, DISCONNECT_GRACE_MS, TRACKING_IMMUNITY_DELAY_MS, PLAYER_HP, REVIVE_MS, REVIVE_HP, THREAD_NODE, EXIT_NODE, THREAD_LAY_MS, WAVE_PASS_AFTER_MS,
  HIT_RANGE_HOPS, R2_STUN_MS, MAX_PLAYERS, BREATHER_FULL_HEAL, OFFERINGS, ATTACK_CONFIG,
  SHOP_CATALOG, HAUNT_PROFESSIONS,
};
