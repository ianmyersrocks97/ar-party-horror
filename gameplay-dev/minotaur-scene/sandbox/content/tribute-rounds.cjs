'use strict';

const SOURCE = {
  path: 'sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md',
  sha256: '9C2F5AFA1502C37CB264EACD75DA6CA94F0549DD3D5938292510A3DCFED99052'
};
const fail = message => { throw new Error(message); };
const clone = x => JSON.parse(JSON.stringify(x));
const reporters = new WeakMap();
const laneValidators = new WeakMap();
const nowValue = n => { if (!Number.isSafeInteger(n) || n < 0) fail('Invalid time'); return n; };
const positive = (n, label) => { if (!Number.isSafeInteger(n) || n < 1) fail(`Invalid ${label}`); return n; };
const playerFor = (s, actorId) => {
  const p = s.players.find(x => x.id === actorId);
  if (!p) fail('Unknown participant');
  return p;
};
const creatureFor = (s, creatureId) => {
  const c = (s.creatures || []).find(x => x.id === creatureId);
  if (!c) fail('Unknown creature');
  return c;
};

function createRound(round, players, { seed, now, layoutId } = {}) {
  if (![1, 2].includes(round)) fail('Only R1 and R2 source mechanics are in this slice');
  nowValue(now);
  if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) fail('Invalid seed');
  if (!Array.isArray(players) || !players.length || players.some(p => !p || typeof p.id !== 'string' || !p.id || !Number.isSafeInteger(p.health) || p.health < 0)) fail('Invalid participants');
  if (new Set(players.map(p => p.id)).size !== players.length) fail('Duplicate participant');
  if (typeof layoutId !== 'string' || !layoutId) fail('Named room layout is required');
  const solo = players.length === 1;
  const count = round === 1 ? (solo ? 5 : 2 * players.length) : (solo ? 15 : 6 * players.length);
  const creatures = Array.from({ length: round === 1 ? count : 0 }, (_, i) => ({ id: `R1-calf-${String(i + 1).padStart(3, '0')}`, kind: 'labyrinth-calf', health: 20, damage: 10, status: 'READY' }));
  const waves = round === 2 ? Array.from({ length: Math.ceil(count / 10) }, (_, i) => {
    const start = i * 10, size = Math.min(10, count - start);
    return { id: `R2-wave-${String(i + 1).padStart(2, '0')}`, status: 'ACTIVE', creatureIds: Array.from({ length: size }, (_, j) => `R2-creature-${String(start + j + 1).padStart(3, '0')}`), minotaurPassCount: 0 };
  }) : [];
  if (round === 2) for (const wave of waves) for (const creatureId of wave.creatureIds) creatures.push({ id: creatureId, kind: 'labyrinth-creature', health: 20, damage: 10, status: 'READY' });
  return {
    schema: 'tribute-round/1', source: clone(SOURCE), round, layoutId,
    sourceStatus: { enemyCount: 'DRAFT', smallCreatureHealth: 'LOCKED', smallCreatureDamage: 'LOCKED', stumbleDuration: 'DRAFT', r2PassCount: 'DRAFT' },
    solo, playerCount: players.length, startedAt: now, seed: seed >>> 0, rngState: (seed >>> 0) || 0x6d2b79f5,
    count, players: players.map(p => ({ id: p.id, health: p.health })), creatures,
    waves, currentWaveIndex: 0, status: 'ACTIVE', events: [],
    parameters: { sidestepClassification: { value: null, status: 'REQUIRED_TYPED_INPUT', windowDurationMs: null }, waveClearPredicate: { value: null, status: 'PENDING_DEPENDENCY' }, r2StunAccumulation: { value: null, status: 'SPEC_BLOCKED_PROPOSED_RULE' } }
  };
}

function event(s, type, actor, data, now) { s.events.push({ at: now, type, actor, ...data }); }

function createLaneValidator(predicate) {
  if (typeof predicate !== 'function') fail('Named-room geometry resolver is required');
  const token = Object.freeze({}); laneValidators.set(token, predicate); return token;
}

function beginCalfCharge(s, calfId, { targetId, laneRoles, geometryValidator, now } = {}) {
  nowValue(now);
  if (s.round !== 1 || s.status !== 'ACTIVE') fail('Calf charge only runs in active R1');
  const calf = creatureFor(s, calfId); playerFor(s, targetId);
  if (!['READY', 'TURNED'].includes(calf.status)) fail('Calf cannot start a charge in its current state');
  const validateLane = laneValidators.get(geometryValidator);
  if (!validateLane || !Array.isArray(laneRoles) || laneRoles.length < 2 || laneRoles.some(x => typeof x !== 'string' || !x) || validateLane({ layoutId: s.layoutId, laneRoles: [...laneRoles], targetId, state: clone(s) }) !== true) fail('A geometry-validated named straight lane is required');
  calf.status = 'CHARGING'; calf.chargeTargetId = targetId; calf.chargeStartedAt = now; calf.laneRoles = [...laneRoles];
  event(s, 'calf-charge-started', targetId, { calfId, laneRoles: [...laneRoles], simulated: true }, now);
  return s;
}

function resolveCalfSidestep(s, calfId, actorId, timing, now) {
  nowValue(now);
  if (s.round !== 1 || s.status !== 'ACTIVE') fail('Sidestep only runs in active R1');
  if (!['TOO_EARLY', 'LAST_MOMENT', 'TOO_LATE'].includes(timing)) fail('Sidestep timing classification is required');
  const calf = creatureFor(s, calfId), player = playerFor(s, actorId);
  if (calf.status !== 'CHARGING' || calf.chargeTargetId !== actorId) fail('No charge targets this participant');
  if (now < calf.chargeStartedAt) fail('Sidestep precedes the charge');
  if (timing === 'TOO_EARLY') {
    calf.status = 'TURNED'; delete calf.chargeTargetId; delete calf.chargeStartedAt;
    event(s, 'calf-turns-with-sidestep', actorId, { calfId, laneRoles: calf.laneRoles, simulated: true }, now);
  } else if (timing === 'LAST_MOMENT') {
    calf.status = 'STUMBLED'; calf.stunnedUntil = now + 2000; delete calf.chargeTargetId; delete calf.chargeStartedAt;
    event(s, 'calf-stumbles', actorId, { calfId, until: calf.stunnedUntil, simulated: true }, now);
  } else {
    player.health = Math.max(0, player.health - calf.damage);
    calf.status = 'PASSED'; delete calf.chargeTargetId; delete calf.chargeStartedAt;
    event(s, 'calf-charge-hit', actorId, { calfId, damage: calf.damage, health: player.health, simulated: true }, now);
  }
  return s;
}

function calfCanAttack(s, calfId, now) {
  nowValue(now);
  const calf = creatureFor(s, calfId);
  if (calf.status === 'STUMBLED' && now < calf.stunnedUntil) return false;
  if (calf.status === 'STUMBLED' && now >= calf.stunnedUntil) { calf.status = 'READY'; delete calf.stunnedUntil; }
  return ['READY', 'TURNED', 'PASSED'].includes(calf.status);
}

function damageCreature(s, creatureId, amount, now) {
  nowValue(now); positive(amount, 'damage');
  const c = creatureFor(s, creatureId);
  if (c.status === 'DEAD') fail('Creature is already dead');
  c.health = Math.max(0, c.health - amount);
  if (c.health === 0) c.status = 'DEAD';
  event(s, 'tribute-creature-damaged', null, { creatureId, amount, remainingHealth: c.health }, now);
  return s;
}

function createWaveReporter(predicate) {
  if (typeof predicate !== 'function') fail('Wave completion handler predicate is required');
  const token = Object.freeze({}); reporters.set(token, predicate); return token;
}

function markMinotaurPass(s, waveId, now) {
  nowValue(now);
  if (s.round !== 2 || s.status !== 'ACTIVE') fail('Minotaur passes only run in active R2');
  const wave = s.waves[s.currentWaveIndex];
  if (!wave || wave.id !== waveId || wave.status !== 'ACTIVE') fail('Minotaur pass is for the active wave only');
  if (wave.minotaurPassCount >= 1) fail('This wave already has its Minotaur pass');
  wave.minotaurPassCount = 1;
  event(s, 'minotaur-charge-pass', null, { waveId, passCount: 1, canBeFelled: false, simulated: true }, now);
  return s;
}

function recordR2MinotaurHit(s, amount, now) {
  nowValue(now); positive(amount, 'damage');
  if (s.round !== 2 || s.status !== 'ACTIVE') fail('Minotaur R2 damage only applies in active R2');
  s.minotaurDamageWindow = (s.minotaurDamageWindow || []).filter(x => now - x.at <= 5000);
  s.minotaurDamageWindow.push({ at: now, amount });
  const total = s.minotaurDamageWindow.reduce((sum, x) => sum + x.amount, 0);
  if (total >= 50) s.minotaurStunnedUntil = now + 2000;
  event(s, 'minotaur-r2-hit', null, { amount, windowDamage: total, ...(s.minotaurStunnedUntil > now ? { stunnedUntil: s.minotaurStunnedUntil } : {}) }, now);
  return s;
}

function minotaurCanCharge(s, now) {
  nowValue(now);
  if (s.round !== 2) fail('This Minotaur state is R2-only');
  return !(s.minotaurStunnedUntil > now);
}

function advanceWave(s, reporter, evidence, now) {
  nowValue(now);
  const predicate = reporters.get(reporter);
  if (!predicate) fail('A registered wave-handler reporter is required');
  if (s.round !== 2 || s.status !== 'ACTIVE') fail('Only active R2 waves can advance');
  const wave = s.waves[s.currentWaveIndex];
  if (!wave || wave.minotaurPassCount !== 1) fail('Each source-draft wave needs one Minotaur pass');
  if (predicate(clone(evidence), clone(s)) !== true) fail('Wave completion predicate was not satisfied');
  wave.status = 'COMPLETED'; wave.completedAt = now;
  s.currentWaveIndex++;
  if (s.currentWaveIndex === s.waves.length) s.status = 'WAVES_COMPLETE';
  else s.waves[s.currentWaveIndex].status = 'ACTIVE';
  event(s, 'tribute-wave-advanced', null, { waveId: wave.id, remainingWaves: s.waves.length - s.currentWaveIndex }, now);
  return s;
}

function nextRandom(s) {
  if (!s || s.schema !== 'tribute-round/1' || !Number.isSafeInteger(s.rngState)) fail('Invalid tribute round state');
  s.rngState = (Math.imul(s.rngState, 1664525) + 1013904223) >>> 0;
  return s.rngState / 0x100000000;
}

module.exports = { SOURCE, createRound, createLaneValidator, beginCalfCharge, resolveCalfSidestep, calfCanAttack, damageCreature, createWaveReporter, markMinotaurPass, recordR2MinotaurHit, minotaurCanCharge, advanceWave, nextRandom };
