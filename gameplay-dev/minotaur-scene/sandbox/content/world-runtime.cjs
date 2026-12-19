'use strict';

const C = require('./catalog.cjs');
const W = require('./world-effects.cjs');
const P = require('./profession-actions.cjs');
const Professions = require('./professions.cjs');
const Wards = require('./ward-items.cjs');
const Hooks = require('./profession-event-hooks.cjs');
const Crossing = require('./crossing-ward-items.cjs');
const Robots = require('./robot-runtime.cjs');
const Truth = require('./truth-reveal-items.cjs');
const Spatial = require('./spatial-items.cjs');
const PlayerSupport = require('./player-support-items.cjs');
const TattooWarning = require('./profession-warning.cjs');
const Tracking = require('./profession-tracking.cjs');
const Cleanse = require('./status-cleanse-items.cjs');
const Garment = require('./garment-ward-items.cjs');
const MonsterControl = require('./monster-control-items.cjs');
const MonsterControlRuntime = require('./monster-control-runtime.cjs');
const CombatMeals = require('./combat-and-meal-items.cjs');
const TacticalWards = require('./tactical-ward-items.cjs');
const Arsenal = require('./arsenal-items.cjs');
const LureCeasefire = require('./lure-ceasefire-items.cjs');
const BondUtility = require('./bond-utility-items.cjs');
const SacredWards = require('./sacred-ward-items.cjs');
const RelicCounters = require('./relic-counter-items.cjs');
const FolkArsenal = require('./folk-arsenal-items.cjs');
const RitualBlessings = require('./ritual-blessing-items.cjs');
const MysticCharms = require('./mystic-charm-items.cjs');
const ProfessionWave4 = require('./profession-wave4.cjs');
const OccultAstral = require('./occult-astral-items.cjs');
const ScienceFringe = require('./science-fringe-items.cjs');
const ProfessionWave5 = require('./profession-wave5.cjs');
const CommunityEveryday = require('./community-everyday-items.cjs');
const ProfessionWave6a = require('./profession-wave6a.cjs');
const ProfessionWave6b = require('./profession-wave6b.cjs');

const DEV_MONSTER_ID = 'dev-haunt';
const DEV_MONSTER_KIND = Object.freeze(['swarm-weakling','normal','boss']);
const DEV_MONSTER_SPECIES = Object.freeze(['minotaur','ghost','demon','spirit']);
const DEV_EXTERNAL_STATUS_TYPES = Object.freeze(['hallucination','bleed','tracking']);
const DEV_STATUS_TYPES = Object.freeze([...new Set([...W.STATUS_TYPES, ...DEV_EXTERNAL_STATUS_TYPES, ...Cleanse.STATUS_TYPES])]);
const DEV_STATUS_SUBJECTS = Object.freeze({
  player: Object.freeze(['fear','curse','whisper','fake-view','confusion','panic','hallucination','bleed','tracking','unnoticed','audio-muted-whisper','audio-muted-taunt','movement-quiet','light','sanity-drain-half','dread-sanity-half','panic-guard','fake-noise','garbled-director-message','poison','infection','rot','possession','taunt']),
  anchor: Object.freeze(['curse','fog','whisper','anchor-clean','fire','fake-noise']),
  room: Object.freeze(['curse','fake-noise']),
  monster: Object.freeze([])
});
const DEV_MOVEMENT_MODES = Object.freeze(['standing','calm-walking','running']);
const DEV_COMMANDS = Object.freeze([
  'movement-mode','wear-item','unwear-item','darkness-on','darkness-off','apply-status',
  'monster-fixture','monster-target','monster-cross','fake-cue','capture','scare'
]);
const COMMAND_FIELDS = Object.freeze({
  'movement-mode': ['mode'], 'wear-item': ['itemId'], 'unwear-item': ['itemId'],
  'darkness-on': [], 'darkness-off': [],
  'apply-status': ['subjectType','subjectId','type','durationMs'],
  'monster-fixture': ['monsterId','kind','species','nodeRole','previousNode','nextNode'],
  'monster-target': ['monsterId','targetId'],
  'monster-cross': ['monsterId','anchorId','nodeRole','nextNode'], 'fake-cue': ['kind','anchorId'],
  capture: ['monsterId'], scare: []
});
const DEV_WORLD_CONFIG = Object.freeze({
  version: 'world-effects-dev/1',
  enabled: true,
  monsterId: DEV_MONSTER_ID,
  monsterKinds: DEV_MONSTER_KIND,
  monsterSpecies: DEV_MONSTER_SPECIES,
  movementModes: DEV_MOVEMENT_MODES,
  statusTypes: DEV_STATUS_TYPES,
  statusSubjects: DEV_STATUS_SUBJECTS,
  externalStatusTypes: DEV_EXTERNAL_STATUS_TYPES,
  commands: DEV_COMMANDS
});
const fail = message => { throw new Error(message); };
const clone = value => JSON.parse(JSON.stringify(value));
function running(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Runtime world hooks are incomplete');
}
function validateCommand(action, payload = {}) {
  if (!DEV_COMMANDS.includes(action)) fail('Unknown DEV world command');
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) fail('DEV command data must be an object');
  const allowed = COMMAND_FIELDS[action];
  if (Object.keys(payload).some(key => !allowed.includes(key))) fail('DEV command data has an unknown field');
  const required = {
    'movement-mode': ['mode'], 'wear-item': ['itemId'], 'unwear-item': ['itemId'],
    'darkness-on': [], 'darkness-off': [], 'apply-status': ['type'],
    'monster-fixture': ['nodeRole','previousNode','nextNode'], 'monster-target': ['targetId'],
    'monster-cross': ['anchorId','nodeRole'], 'fake-cue': ['kind','anchorId'], capture: ['monsterId'], scare: []
  }[action];
  if (required.some(key => payload[key] === undefined)) fail('DEV command data is missing a required field');
  return true;
}
function player(rt, id) {
  const value = rt.state.players?.[id];
  if (!value || !value.connected) fail('Connected participant required');
  if (value.health <= 0) fail('Downed participants cannot act');
  return value;
}
function config(rt) {
  if (!rt.state.worldEffectsDev) rt.state.worldEffectsDev = {
    ...clone(DEV_WORLD_CONFIG), darkness: false, stimulusSequence: 0, externalStatuses: []
  };
  const current = rt.state.worldEffectsDev;
  if (!Array.isArray(current.externalStatuses)) current.externalStatuses = [];
  if (!Number.isSafeInteger(current.stimulusSequence)) current.stimulusSequence = 0;
  return current;
}
function setup(rt) {
  if (!rt?.state || !rt.room || typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Runtime world setup hooks are incomplete');
  rt.state.anchorIds = C.roles.slice();
  rt.state.monsters ??= {};
  rt.state.monsters[DEV_MONSTER_ID] ??= {
    id: DEV_MONSTER_ID, kind: 'normal', species: 'minotaur', previousNode: 'spine', nodeRole: 'mouth', nextNode: 'spine', targetId: null
  };
  config(rt);
  P.createProfessionActionState(rt.state);
  W.ensureWorldEffects(rt);
  Wards.setup(rt);
  Cleanse.setup(rt);
  if (Object.hasOwn(rt.state,'garmentWardItems') || Object.values(rt.state.items||{}).some(item=>item?.typeId===Garment.ROW.id)) Garment.setup(rt);
  return { anchorIds: rt.state.anchorIds, monsters: rt.state.monsters, world: rt.state.worldEffectsDev };
}
function tick(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return 0;
  const worldRemoved = (rt.state[ProfessionWave6b.STORE_KEY] ? ProfessionWave6b.tick(rt) : 0) + (rt.state[ProfessionWave6a.STORE_KEY] ? ProfessionWave6a.tick(rt) : 0) + (rt.state[CommunityEveryday.STORE_KEY] ? CommunityEveryday.tick(rt) : 0) + (rt.state[ProfessionWave5.STORE_KEY] ? ProfessionWave5.tick(rt) : 0) + (rt.state[ScienceFringe.STORE_KEY] ? ScienceFringe.tick(rt) : 0) + (rt.state[OccultAstral.STORE_KEY] ? OccultAstral.tick(rt) : 0) + (rt.state[ProfessionWave4.STORE_KEY] ? ProfessionWave4.tick(rt) : 0) + (rt.state[MysticCharms.STORE_KEY] ? MysticCharms.tick(rt) : 0) + (rt.state[RitualBlessings.STORE_KEY] ? RitualBlessings.tick(rt) : 0) + (rt.state[FolkArsenal.STORE_KEY] ? FolkArsenal.tick(rt) : 0) + (rt.state[RelicCounters.STORE_KEY] ? RelicCounters.tick(rt) : 0) + (rt.state[SacredWards.STORE_KEY] ? SacredWards.tick(rt) : 0) + (rt.state[BondUtility.STORE_KEY] ? BondUtility.tick(rt) : 0) + (rt.state[LureCeasefire.STORE_KEY] ? LureCeasefire.tick(rt) : 0) + (rt.state[Arsenal.STORE_KEY] ? Arsenal.tick(rt) : 0) + (rt.state[TacticalWards.STORE_KEY] ? TacticalWards.tick(rt) : 0) + (rt.state[CombatMeals.STORE_KEY] ? CombatMeals.tick(rt) : 0) + (rt.state[MonsterControl.STORE_KEY] ? MonsterControl.tick(rt) : 0) + (rt.state.crossingWardItemsI010 ? Crossing.tick(rt) : 0) + W.tickWorldEffects(rt) + Wards.tick(rt) + Cleanse.tick(rt) + Truth.tick(rt) + Spatial.tick(rt) + (rt.state.playerSupportI008 ? PlayerSupport.tick(rt) : 0);
  Hooks.prune(rt);
  const state = config(rt), before = state.externalStatuses.length;
  state.externalStatuses = state.externalStatuses.filter(x => !Number.isFinite(x.expiresAt) || rt.now() < x.expiresAt);
  return worldRemoved + before - state.externalStatuses.length;
}
function temporaryClear(rt) {
  if (!rt?.state) return;
  const progress = Object.fromEntries(Object.entries(rt.state.items || {}).filter(([, item]) => item.worldEffectState).map(([id, item]) => [id, clone(item.worldEffectState)]));
  W.resetWorldEffects(rt);
  if (rt.state.wardItemsI004) rt.state.wardItemsI004.effects = [];
  Cleanse.reset(rt);
  if (rt.state.garmentWardItems) Garment.reset(rt);
  if (rt.state.truthRevealItems) Truth.reset(rt);
  if (rt.state.spatialItemsI007) Spatial.reset(rt);
  if (rt.state.playerSupportI008) PlayerSupport.reset(rt);
  if (rt.state.crossingWardItemsI010) Crossing.reset(rt);
  if (rt.state[MonsterControl.STORE_KEY]) MonsterControl.reset(rt);
  if (rt.state[CombatMeals.STORE_KEY]) CombatMeals.reset(rt);
  if (rt.state[TacticalWards.STORE_KEY]) TacticalWards.reset(rt);
  if (rt.state[Arsenal.STORE_KEY]) Arsenal.reset(rt);
  if (rt.state[LureCeasefire.STORE_KEY]) LureCeasefire.reset(rt);
  if (rt.state[BondUtility.STORE_KEY]) BondUtility.reset(rt);
  if (rt.state[SacredWards.STORE_KEY]) SacredWards.reset(rt);
  if (rt.state[RelicCounters.STORE_KEY]) RelicCounters.reset(rt);
  if (rt.state[FolkArsenal.STORE_KEY]) FolkArsenal.reset(rt);
  if (rt.state[RitualBlessings.STORE_KEY]) RitualBlessings.reset(rt);
  if (rt.state[MysticCharms.STORE_KEY]) MysticCharms.reset(rt);
  if (rt.state[ProfessionWave4.STORE_KEY]) ProfessionWave4.reset(rt);
  if (rt.state[OccultAstral.STORE_KEY]) OccultAstral.reset(rt);
  if (rt.state[ScienceFringe.STORE_KEY]) ScienceFringe.reset(rt);
  if (rt.state[ProfessionWave5.STORE_KEY]) ProfessionWave5.reset(rt);
  if (rt.state[CommunityEveryday.STORE_KEY]) CommunityEveryday.reset(rt);
  if (rt.state[ProfessionWave6a.STORE_KEY]) ProfessionWave6a.reset(rt);
  if (rt.state[ProfessionWave6b.STORE_KEY]) ProfessionWave6b.reset(rt);
  if (rt.state.professionTracking) Tracking.reset(rt);
  Hooks.reset(rt);
  for (const [id, state] of Object.entries(progress)) rt.state.items[id].worldEffectState = state;
  const state = config(rt);
  state.darkness = false;
  state.externalStatuses = [];
  for (const p of Object.values(rt.state.players || {})) if (p.movementMode) p.movementMode = 'standing';
  for (const monster of Object.values(rt.state.monsters || {})) monster.targetId = null;
}
function beforeMove(rt, id, fromNodeRole, toNodeRole) {
  running(rt); player(rt, id);
  if (!C.roles.includes(fromNodeRole) || !C.roles.includes(toNodeRole)) fail('Movement must use an allowed spatial role');
  if (rt.state.players[id].nodeRole !== fromNodeRole) fail('Movement origin no longer matches participant position');
  return { allowed: true, actorId: id, fromNodeRole, toNodeRole };
}
function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(edge => edge[0] === from && edge[1] === to || edge[0] === to && edge[1] === from);
}
function isVanished(rt, id) {
  return P.isProfessionVanished({ state: rt.state }, { actorId: id, nowMs: rt.now() });
}
function distraction(rt, monsterId) {
  return P.monsterDistraction(rt.state, monsterId, rt.now());
}
function canTarget(rt, monsterId, actorId) {
  if (!rt.state.monsters?.[monsterId]) fail('Unknown monster');
  if (Robots.machineDisabled(rt, monsterId) || distraction(rt, monsterId)) return false;
  const forcedTarget = rt.state.lifecycle === 'RUNNING' ? ProfessionWave6b.getForcedMonsterTarget(rt, monsterId) : null;
  if (forcedTarget && forcedTarget !== actorId) return false;
  return W.monsterCanTarget(rt, actorId) && !isVanished(rt, actorId) && (rt.state.lifecycle !== 'RUNNING' || (!ProfessionWave4.isActorIgnored(rt, actorId) && !ProfessionWave4.isMonsterStunned(rt, monsterId) && ProfessionWave5.canMonsterTarget(rt, actorId) && ProfessionWave6a.canSupportingMonsterTarget(rt, monsterId, actorId) && !ProfessionWave6a.isMonsterOnPatrol(rt, monsterId))) && (rt.state.lifecycle !== 'RUNNING' || Wards.canTarget(rt, actorId)) && (rt.state.lifecycle !== 'RUNNING' || !rt.state[MonsterControl.STORE_KEY] || MonsterControl.canTarget(rt, monsterId, actorId, { at: rt.now() })) && (rt.state.lifecycle !== 'RUNNING' || CombatMeals.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || TacticalWards.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || Arsenal.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || LureCeasefire.canTarget(rt, monsterId)) && (rt.state.lifecycle !== 'RUNNING' || BondUtility.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || SacredWards.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || RelicCounters.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || FolkArsenal.canTarget(rt, monsterId)) && (rt.state.lifecycle !== 'RUNNING' || RitualBlessings.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || MysticCharms.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || OccultAstral.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || ScienceFringe.canTarget(rt, monsterId, actorId)) && (rt.state.lifecycle !== 'RUNNING' || CommunityEveryday.canTarget(rt, monsterId, actorId));
}
function trackNode(rt, monsterId, actorId) {
  if (!rt.state.monsters?.[monsterId]) fail('Unknown monster');
  const activeDistraction = distraction(rt, monsterId);
  if (activeDistraction) return activeDistraction.phoneNode;
  const lureAnchor = rt.state.lifecycle === 'RUNNING' ? (LureCeasefire.activeLureAnchor(rt) || FolkArsenal.activeLureAnchor(rt) || RitualBlessings.activeLureAnchor(rt) || MysticCharms.activeLureAnchor(rt) || OccultAstral.activeLureAnchor(rt) || ScienceFringe.activeLureAnchor(rt) || ProfessionWave5.activeDecoyLureNode(rt) || ProfessionWave6a.activeDecoyLureNode(rt, monsterId)) : null;
  if (lureAnchor) return lureAnchor;
  if (rt.state.lifecycle === 'RUNNING' && (TacticalWards.isHidden(rt, actorId) || BondUtility.isHidden(rt, actorId) || SacredWards.isHidden(rt, actorId) || RelicCounters.isHidden(rt, actorId))) return null;
  if (rt.state.lifecycle === 'RUNNING' && rt.state[MonsterControl.STORE_KEY] && MonsterControl.losesNode(rt, monsterId, actorId, { at: rt.now() })) return null;
  if (glowing(rt, actorId)) return rt.state.players[actorId].nodeRole;
  if (isVanished(rt, actorId)) return null;
  return W.monsterTrackNode(rt, actorId);
}
// A crossing uses one checked clock sample. No observer can replace its
// authority between the predicates, movement, trail and alarm writes.
function crossingCommit(rt, monsterId, operation) {
  const state = rt.state, room = rt.room, monsters = state.monsters, monster = monsters[monsterId];
  const clock = rt.now, event = rt.event, ward = state.crossingWardItemsI010;
  const placements = ward?.placements, records = placements?.slice();
  const authority = () => JSON.stringify({ id: state.id, generation: state.generation,
    lifecycle: state.lifecycle, scenarioId: state.scenarioId, phaseId: state.phaseId,
    campaign: state.extensions?.campaign ?? state.campaign, roomId: state.roomId,
    physicalRoomId: state.physicalRoomId, frameId: state.frameId,
    roomRevision: state.roomRevision, anchorIds: state.anchorIds, room });
  const bound = authority(), wardValue = JSON.stringify(ward);
  let expectedMonster = JSON.stringify(monster), expectedClock = clock, expectedEvent = event;
  const check = () => {
    if (rt.state !== state || rt.room !== room || state.monsters !== monsters || monsters[monsterId] !== monster
      || rt.now !== expectedClock || rt.event !== expectedEvent || authority() !== bound
      || JSON.stringify(monster) !== expectedMonster || state.crossingWardItemsI010 !== ward
      || ward?.placements !== placements || JSON.stringify(ward) !== wardValue
      || records && (records.length !== placements.length || records.some((record, i) => placements[i] !== record))) {
      fail('Monster crossing context changed');
    }
  };
  // These predicate inputs may legitimately change during commit (one-use
  // wards, for example), but never during the initial external clock callback.
  const predicateInputs = () => JSON.stringify([state.worldEffects, state.wardItemsI004,
    state.professionActions, state.extensions, state.effects, state.robotHaunt, state[MonsterControl.STORE_KEY], state[CombatMeals.STORE_KEY], state[TacticalWards.STORE_KEY], state[Arsenal.STORE_KEY], state[LureCeasefire.STORE_KEY], state[SacredWards.STORE_KEY], state[RelicCounters.STORE_KEY], state[FolkArsenal.STORE_KEY], state[RitualBlessings.STORE_KEY], state[MysticCharms.STORE_KEY], state[ProfessionWave4.STORE_KEY], state[OccultAstral.STORE_KEY], state[ScienceFringe.STORE_KEY], state[ProfessionWave5.STORE_KEY], state[CommunityEveryday.STORE_KEY], state[ProfessionWave6a.STORE_KEY], state[ProfessionWave6b.STORE_KEY]]);
  const before = predicateInputs();
  check();
  const now = clock.call(rt);
  check();
  if (!Number.isSafeInteger(now) || now < 0 || predicateInputs() !== before) fail('Monster crossing clock or predicates changed');
  const events = [], fixedClock = () => { check(); return now; };
  const deferEvent = (...args) => { check(); events.push(args); };
  rt.now = expectedClock = fixedClock;
  rt.event = expectedEvent = deferEvent;
  try {
    const result = operation(() => { expectedMonster = JSON.stringify(monster); check(); });
    check();
    for (const args of events) { check(); event.apply(rt, args); check(); }
    return result;
  } finally {
    // Preserve replacements made by an observer; never roll back its state.
    if (rt.now === fixedClock) rt.now = clock;
    if (rt.event === deferEvent) rt.event = event;
  }
}
function blockReasonForMonsterStep(rt, monsterId, fromNode, toNode, { readOnly = false, onMonsterMutated = null } = {}) {
  if (!C.roles.includes(toNode) || !Array.isArray(rt.state.anchorIds) || !rt.state.anchorIds.includes(toNode)) return 'non-anchor';
  if (Robots.machineDisabled(rt, monsterId)) return 'machine-disabled';
  if (rt.state.crossingWardItemsI010 && !Crossing.canCross(rt,{monsterId,fromAnchorId:fromNode,toAnchorId:toNode})) return 'crossing-ward';
  if (rt.state[MonsterControl.STORE_KEY] && !MonsterControl.canMoveNode(rt, { monsterId, fromNode, toNode, at: rt.now() })) return 'monster-bound';
  if (rt.state[CombatMeals.STORE_KEY] && !CombatMeals.canCross(rt, monsterId, fromNode)) return 'combat-meal-ward';
  if (rt.state[TacticalWards.STORE_KEY] && !TacticalWards.canCross(rt, monsterId, fromNode, toNode)) return 'tactical-ward';
  if (rt.state[Arsenal.STORE_KEY] && !Arsenal.canCross(rt, monsterId, fromNode)) return 'arsenal-stun';
  if (rt.state[LureCeasefire.STORE_KEY] && !LureCeasefire.canCross(rt, monsterId, fromNode, toNode)) return 'lure-ceasefire';
  if (rt.state[SacredWards.STORE_KEY] && !SacredWards.canCross(rt, monsterId, fromNode, toNode)) return 'sacred-ward';
  if (rt.state[RelicCounters.STORE_KEY] && !RelicCounters.canCross(rt, monsterId, fromNode, toNode)) return 'relic-counter';
  if (rt.state[FolkArsenal.STORE_KEY] && !FolkArsenal.canCross(rt, monsterId, fromNode, toNode)) return 'folk-arsenal';
  if (rt.state[RitualBlessings.STORE_KEY] && !RitualBlessings.canCross(rt, monsterId, fromNode, toNode)) return 'ritual-blessing';
  if (rt.state[MysticCharms.STORE_KEY] && !MysticCharms.canCross(rt, monsterId, fromNode, toNode)) return 'mystic-charm';
  if (rt.state[OccultAstral.STORE_KEY] && !OccultAstral.canCross(rt, monsterId, fromNode, toNode)) return 'occult-astral';
  if (rt.state[ScienceFringe.STORE_KEY] && !ScienceFringe.canCross(rt, monsterId, fromNode, toNode)) return 'science-fringe';
  if (rt.state[CommunityEveryday.STORE_KEY] && !CommunityEveryday.canCross(rt, monsterId, fromNode, toNode)) return 'community-everyday';
  if (rt.state[ProfessionWave5.STORE_KEY] && ProfessionWave5.isMonsterMoveDelayed(rt, monsterId)) return 'profession-wave5';
  if (rt.state[ProfessionWave6b.STORE_KEY]) {
    if (!ProfessionWave6b.canMonsterLeaveNode(rt, monsterId, fromNode, toNode)) return 'profession-wave6b';
    if (rt.state.monsters?.[monsterId]?.kind === 'swarm-weakling' && ProfessionWave6b.isSwarmClearedFromRoom(rt, toNode)) return 'profession-wave6b';
  }
  if (rt.state[ProfessionWave4.STORE_KEY]) {
    if (ProfessionWave4.isMonsterStunned(rt, monsterId)) return 'profession-wave4';
    if (ProfessionWave4.isDoorSealed(rt, toNode) && !RitualBlessings.isDoorUnlocked(rt, toNode)) return 'profession-wave4';
    if (ProfessionWave4.isBarricadeBlocking(rt, toNode)) {
      if (!readOnly) {
        ProfessionWave4.consumeBarricadeOnStep(rt, toNode, monsterId);
        onMonsterMutated?.();
      }
      return 'profession-wave4';
    }
  }
  if (!Wards.canCross(rt, monsterId, toNode)) return 'warded';
  if (!(readOnly ? W.canMonsterCrossReadOnly(rt, toNode, fromNode) : W.monsterCanCross(rt, toNode, fromNode))) return 'warded';
  return null;
}
function canMonsterStep(rt, monsterId, fromNode, toNode) {
  return blockReasonForMonsterStep(rt, monsterId, fromNode, toNode, { readOnly: true }) === null;
}
function crossMonster(rt, monsterId, anchorId, nodeRole, nextNode) {
  running(rt);
  const monster = rt.state.monsters?.[monsterId];
  if (!monster || !rt.state.anchorIds.includes(anchorId) || !C.roles.includes(nodeRole) || (nextNode !== undefined && !C.roles.includes(nextNode))) fail('Invalid DEV monster crossing');
  if (anchorId !== nodeRole) fail('Crossing anchor must match its destination');
  if (!isAdjacent(rt, monster.nodeRole, nodeRole)) fail('Monster crossing must follow an adjacent spatial role');
  if (nextNode !== undefined && !isAdjacent(rt, nodeRole, nextNode)) fail('Monster next node must be adjacent to its current node');
  return crossingCommit(rt, monsterId, acceptMovement => {
  if (Robots.machineDisabled(rt, monsterId)) return { crossed: false, reason: 'machine-disabled', monsterId, anchorId };
  const active = distraction(rt, monsterId);
  if (active) {
    monster.targetId = null;
    monster.nextNode = active.phoneNode;
    acceptMovement();
    Spatial.tick(rt);
    return { crossed: false, reason: 'distracted', monsterId, anchorId, nextNode: active.phoneNode };
  }
  const blockReason = blockReasonForMonsterStep(rt, monsterId, monster.nodeRole, nodeRole, { onMonsterMutated: acceptMovement });
  if (blockReason) return { crossed: false, reason: blockReason, monsterId, anchorId };
  // Record only this accepted crossing; blocked moves and fixture placement leave no new trail.
  const departure = Tracking.prepareDeparture(rt, monsterId, nodeRole);
  const previousNode = monster.nodeRole;
  monster.previousNode = previousNode;
  monster.nodeRole = nodeRole;
  if (nextNode !== undefined) {
    monster.nextNode = nextNode;
  }
  acceptMovement();
  Spatial.tick(rt);
  if (departure) Tracking.commitDeparture(rt, departure);
  if (rt.state[ScienceFringe.STORE_KEY]) ScienceFringe.onMonsterCross(rt, { monsterId, fromNode: previousNode, toNode: nodeRole });
  if (rt.state[CommunityEveryday.STORE_KEY]) CommunityEveryday.onMonsterCross(rt, { monsterId, fromNode: previousNode, toNode: nodeRole });
  const alarms = W.onMonsterCross(rt, { monsterId, anchorId, nodeRole });
  return { crossed: true, monsterId, anchorId, previousNode, nodeRole, alarms };
  });
}
function afterMove(rt, id, fromNodeRole, toNodeRole) {
  running(rt); player(rt, id);
  if (!C.roles.includes(fromNodeRole) || !C.roles.includes(toNodeRole) || rt.state.players[id].nodeRole !== toNodeRole) fail('Movement result does not match participant position');
  if (fromNodeRole === toNodeRole) return { moved: false, noise: false, knownNode: trackNode(rt, DEV_MONSTER_ID, id) };
  const vanished = isVanished(rt, id);
  const multiplier = P.vanishedNoiseRadiusMultiplier({ state: rt.state }, { actorId: id, nowMs: rt.now() });
  const mysticSilenced = MysticCharms.isNoiseMasked(rt, id);
  const silenced = P.roomNoiseSilenced({ state: rt.state }, rt.state.players[id].roomId || rt.state.roomId, rt.now()) || BondUtility.isNoiseMasked(rt) || SacredWards.isNoiseMasked(rt, id) || RitualBlessings.isNoiseMasked(rt, id) || mysticSilenced;
  if (mysticSilenced) MysticCharms.consumeSilentStep(rt, id);
  RitualBlessings.onMove(rt, id, fromNodeRole, toNodeRole);
  if (rt.state.players[id]?.classId === 'profession-18') ProfessionWave4.markVisitedNode(rt, id, fromNodeRole);
  const noise = silenced ? { emitted: false, reason: 'room-silenced' } : W.emitMovementNoise(rt, { actorId: id, nodeRole: toNodeRole });
  if (noise.emitted && Array.isArray(rt.state.events)) {
    const emitted = rt.state.events.slice().reverse().find(event => event.type === 'movement-noise' && event.actor === id);
    if (emitted) emitted.radiusMultiplier = multiplier;
  }
  const knownNode = vanished ? null : W.recordPlayerMovement(rt, { actorId: id, fromNodeRole, toNodeRole });
  if (vanished) delete rt.state.worldEffects?.lastKnownNodes?.[id];
  rt.event('world-player-moved', id, { fromNodeRole, toNodeRole, noise: noise.emitted, noiseReason: noise.reason || null, radiusMultiplier: multiplier, knownNode });
  return { moved: true, noise: noise.emitted, noiseReason: noise.reason || null, radiusMultiplier: multiplier, knownNode };
}
function modifySanityDamage(rt, id, amount, cause) {
  running(rt);
  player(rt, id);
  return Wards.modifySanityDamage(rt, id, W.modifyIncomingSanityDamage(rt, id, amount, cause).amount, cause).amount;
}
function use(rt, id, itemId, target, onCommitted) {
  running(rt);
  const actor = player(rt, id), item = rt.state.items?.[itemId];
  if (!item || item.id !== itemId || item.owner !== id || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Item not owned');
  if (C.itemDefinition(item.typeId)?.crossingWardEffect) {
    require('./crossing-ward-runtime.cjs').apply(rt,{actorId:id,itemId,target},onCommitted);
    return true;
  }
  if (C.itemDefinition(item.typeId)?.combatMealEffect) {
    CombatMeals.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.tacticalWardEffect) {
    TacticalWards.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.arsenalEffect) {
    Arsenal.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.lureCeasefireEffect) {
    LureCeasefire.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.bondUtilityEffect) {
    BondUtility.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.sacredWardEffect) {
    SacredWards.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.relicCounterEffect) {
    RelicCounters.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.folkArsenalEffect) {
    FolkArsenal.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.ritualBlessingEffect) {
    RitualBlessings.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.mysticCharmEffect) {
    MysticCharms.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.occultAstralEffect) {
    OccultAstral.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.scienceFringeEffect) {
    ScienceFringe.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.communityEverydayEffect) {
    CommunityEveryday.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.playerSupportEffect) {
    PlayerSupport.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.spatialEffect) {
    Spatial.use(rt, { actorId: id, itemId, target });
    return true;
  }
  if (C.itemDefinition(item.typeId)?.truthRevealEffect) {
    Truth.use(rt, id, itemId, target);
    return true;
  }
  if (C.itemDefinition(item.typeId)?.cleanseEffect) {
    const transactionAt = rt.now(), transaction = Object.create(rt);
    transaction.now = () => transactionAt;
    const result = Cleanse.use(transaction, id, itemId, target);
    if (result.sourceId === 'D92') rt.event('cleanse-rally', id, { anchorId: result.anchorId, simulated: true });
    return true;
  }
  if (Wards.ITEMS.has(item.typeId)) {
    const transactionAt = rt.now(), transaction = Object.create(rt);
    transaction.now = () => transactionAt;
    Wards.use(transaction, id, itemId, target);
    if (!Wards.canTarget(transaction, id)) for (const monster of Object.values(rt.state.monsters || {})) monster.targetId = null;
    return true;
  }
  if (C.itemDefinition(item.typeId)?.garmentWardEffect) fail('Passive item must be worn through the DEV wear-item command');
  const definition = W.ITEMS.get(item.typeId);
  if (!definition) return false;
  if (definition.operation === 'first_dread_hit_half') fail('Passive item must be worn through the DEV wear-item command');
  if (definition.target.startsWith('anchor:')) {
    const targetAnchor = typeof target === 'string' && target.startsWith('anchor:') ? target.slice(7) : null;
    if (!targetAnchor || targetAnchor !== actor.nodeRole) fail('Stand at the selected anchor before using this item');
    if (['D238','D249','D208','D212'].includes(definition.id) && targetAnchor !== 'tribute-door') fail('Door wards must be placed at the tribute-door anchor');
  }
  // A synchronous transaction uses one instant without changing the shared runtime clock.
  const transactionAt = rt.now();
  const transaction = Object.create(rt);
  transaction.now = () => transactionAt;
  const plan = W.prepareWorldItemEffect(transaction, { actorId: id, itemId, target, definition });
  const oldSanity = actor.sanity, oldUses = item.uses, oldSpent = item.spent, oldReadyAt = item.readyAt;
  const hadProgress = Object.hasOwn(item, 'worldEffectState'), oldProgress = hadProgress ? clone(item.worldEffectState) : undefined;
  const oldWorld = clone(rt.state.worldEffects), oldEventCount = rt.state.events?.length;
  try {
    actor.sanity -= definition.sanityCost;
    W.applyWorldItemEffect(transaction, plan);
    const healing = Professions.healingBonuses(actor, actor, definition, Math.max(0, definition.healthDelta || 0), Math.max(0, definition.sanityDelta || 0));
    if (healing.health > 0) actor.health = Math.min(100, actor.health + healing.health);
    if (healing.sanity > 0) actor.sanity = Math.min(100, actor.sanity + healing.sanity);
    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = transactionAt + (definition.cooldownMs ?? 0);
    transaction.event('world-item-used', id, { itemId, sourceId: definition.id, target, sanityCost: definition.sanityCost, usesRemaining: item.uses, readyAt: item.readyAt });
    return true;
  } catch (error) {
    actor.sanity = oldSanity;
    item.uses = oldUses;
    item.spent = oldSpent;
    item.readyAt = oldReadyAt;
    if (hadProgress) item.worldEffectState = oldProgress; else delete item.worldEffectState;
    rt.state.worldEffects = oldWorld;
    if (Number.isSafeInteger(oldEventCount) && Array.isArray(rt.state.events)) rt.state.events.length = oldEventCount;
    throw error;
  }
}
function subjectExists(rt, subjectType, subjectId) {
  if (typeof subjectId !== 'string' || !subjectId) return false;
  if (subjectType === 'player') return Boolean(rt.state.players?.[subjectId]);
  if (subjectType === 'monster') return Boolean(rt.state.monsters?.[subjectId]);
  if (subjectType === 'anchor') return rt.state.anchorIds.includes(subjectId);
  if (subjectType === 'room') return subjectId === rt.state.roomId;
  return false;
}
function stimulus(rt, id, action, payload = {}, context = {}) {
  const Inbound=require('./garment-ward-runtime.cjs');
  const incomingContext=context.context??(action==='apply-status'?Inbound.capture(rt,{subjectType:payload.subjectType??'player',subjectId:payload.subjectId??id,type:payload.type},id):null);
  return Inbound.run(rt,incomingContext,()=>stimulusBound(rt,id,action,payload,{...context,context:incomingContext}));
}
function stimulusBound(rt, id, action, payload = {}, context = {}) {
  running(rt);
  validateCommand(action, payload);
  // These three world controls are voluntary actions, unlike inbound DEV stimuli.
  // Tick first so direct adapter callers cannot act on a just-frozen participant.
  if (['movement-mode', 'wear-item', 'unwear-item'].includes(action) && rt.webActive?.()) {
    rt.tick();
    rt.requireWebFree(id);
  }
  const actor = player(rt, id), dev = config(rt);
  switch (action) {
    case 'movement-mode': {
      if (!DEV_MOVEMENT_MODES.includes(payload.mode)) fail('Unknown movement mode');
      actor.movementMode = payload.mode;
      rt.event('dev-world-stimulus', id, { action, mode: payload.mode, simulated: true });
      return { action, mode: payload.mode };
    }
    case 'wear-item': case 'unwear-item': {
      const item = rt.state.items?.[payload.itemId];
      if (!item || item.owner !== id || !['D56','D67','D147','D150'].includes(item.typeId) || !actor.inventory.includes(payload.itemId)) fail('Owned wearable item required');
      if (action === 'wear-item' && (item.spent || item.uses <= 0)) fail('Item exhausted');
      item.worn = action === 'wear-item';
      rt.event('dev-world-stimulus', id, { action, itemId: payload.itemId, worn: item.worn, simulated: true });
      return { action, itemId: payload.itemId, worn: item.worn };
    }
    case 'darkness-on': case 'darkness-off': {
      dev.darkness = action === 'darkness-on';
      rt.event('dev-world-stimulus', id, { action, darkness: dev.darkness, simulated: true });
      return { action, darkness: dev.darkness };
    }
    case 'apply-status': {
      const { subjectType = 'player', subjectId = id, type, durationMs } = payload;
      if (!DEV_STATUS_TYPES.includes(type)) fail('Unknown DEV status type');
      if (!DEV_STATUS_SUBJECTS[subjectType]?.includes(type)) fail('DEV status type is not valid for that subject');
      if (!subjectExists(rt, subjectType, subjectId)) fail('Unknown DEV status subject');
      if (durationMs !== undefined && (!Number.isSafeInteger(durationMs) || durationMs < 1 || durationMs > 600000)) fail('DEV status duration must be 1..600000ms');
      if (type === 'fake-view' && subjectType === 'player' && (Wards.blocksFakeView(rt, rt.state.players[subjectId].nodeRole) || SacredWards.blocksFakeView(rt, subjectId) || RitualBlessings.blocksFakeView(rt, subjectId, rt.state.players[subjectId].nodeRole) || ScienceFringe.blocksFakeView(rt, subjectId))) return { action, applied: false, reason: (SacredWards.blocksFakeView(rt, subjectId) || RitualBlessings.isIdentityProtected(rt, subjectId)) ? 'identity-guard' : 'truth-ward' };
      if (type === 'fake-noise' && (Wards.blocksFakeNoise(rt, { anchorId: subjectType === 'anchor' ? subjectId : rt.state.players[subjectId]?.nodeRole || actor.nodeRole }) || SacredWards.blocksFakeNoise(rt, subjectType === 'anchor' ? subjectId : rt.state.players[subjectId]?.nodeRole || actor.nodeRole) || RelicCounters.blocksFakeNoise(rt, subjectType === 'anchor' ? subjectId : rt.state.players[subjectId]?.nodeRole || actor.nodeRole) || RitualBlessings.blocksFakeNoise(rt, subjectType === 'anchor' ? subjectId : rt.state.players[subjectId]?.nodeRole || actor.nodeRole))) return { action, applied: false, reason: 'noise-ward' };
      if (type === 'garbled-director-message' && (Cleanse.interceptMessage(rt, { recipientId: subjectId, kind: type }).cleared || RitualBlessings.blocksGarbledMessage(rt, subjectId))) return { action, applied: false, reason: 'clear-message' };
      if (type === 'whisper' && subjectType === 'player' && ScienceFringe.interceptMindEvent(rt, { recipientId: subjectId, kind: 'whisper' })) return { action, applied: false, reason: 'mind-shield' };
      if (!OccultAstral.canApplyStatus(rt, { subjectType, subjectId, type }) || !ScienceFringe.canApplyStatus(rt, { subjectType, subjectId, type }) || !CommunityEveryday.canApplyStatus(rt, { subjectType, subjectId, type })) return { action, applied: false, reason: 'protected' };
      if (subjectType !== 'room' && W.STATUS_TYPES.has(type) && !W.canApplyStatus(rt, { subjectType, subjectId, type })) return { action, applied: false, reason: 'protected' };
      dev.stimulusSequence++;
      const stimulusId = context.incomingId ?? `dev-${rt.state.generation}-${dev.stimulusSequence}`;
      if (subjectType !== 'room' && W.STATUS_TYPES.has(type)) {
        if (subjectType === 'player' && Cleanse.STATUS_TYPES.has(type)) {
          const guard = Cleanse.beforeIncomingStatus(rt, { subjectId, type, sourceId: 'DEV-STIMULUS' });
          if (guard.blocked) return { action, applied: false, ...guard };
        }
        const result = W.applyStatus(rt, { subjectType, subjectId, type, incomingId: stimulusId, ...(durationMs !== undefined ? { durationMs } : {}), origin: { kind: 'dev-stimulus', id: stimulusId } }, {onCommitted:context.onCommitted,context:context.context});
        rt.event('dev-world-stimulus', id, { action, stimulusId, subjectType, subjectId, statusType: type, applied: result.applied, simulated: true });
        return { action, stimulusId, ...result };
      }
      if (Cleanse.STATUS_TYPES.has(type)) {
        const effect = Cleanse.recordStatus(rt, { subjectType, subjectId, type, sourceId: 'DEV-STIMULUS', roomId: rt.state.roomId, durationMs, metadata: { stimulusId } });
        rt.event('dev-world-stimulus', id, { action, stimulusId, subjectType, subjectId, statusType: type, applied: effect.applied !== false, simulated: true });
        return { action, stimulusId, applied: effect.applied !== false, effect };
      }
      const entry = { subjectType, subjectId, type, sourceId: 'DEV-STIMULUS', stimulusId };
      if (durationMs !== undefined) entry.expiresAt = rt.now() + durationMs;
      dev.externalStatuses.push(entry);
      rt.event('dev-world-stimulus', id, { action, stimulusId, subjectType, subjectId, statusType: type, sourceId: 'DEV-STIMULUS', simulated: true });
      return { action, stimulusId, applied: true, effect: entry };
    }
    case 'fake-cue': {
      const { kind, anchorId } = payload;
      if (!['fake-whisper','fake-noise'].includes(kind) || !C.roles.includes(anchorId) || actor.nodeRole !== anchorId) fail('Invalid DEV fake cue');
      const blocked = Wards.blocksFakeNoise(rt, { kind, anchorId }) || SacredWards.blocksFakeNoise(rt, anchorId) || RelicCounters.blocksFakeNoise(rt, anchorId) || RitualBlessings.blocksFakeNoise(rt, anchorId);
      dev.stimulusSequence++;
      rt.event('dev-fake-cue', id, { kind, anchorId, blocked, stimulusId:`dev-${rt.state.generation}-${dev.stimulusSequence}`, simulated: true });
      return { action, kind, anchorId, blocked };
    }
    case 'capture': return Hooks.capture(rt, id, payload.monsterId, isAdjacent);
    case 'scare': return Hooks.scare(rt, id);
    case 'monster-fixture': {
      const { monsterId = DEV_MONSTER_ID, kind = 'normal', species = 'minotaur', nodeRole, previousNode, nextNode } = payload;
      if (monsterId !== DEV_MONSTER_ID || !DEV_MONSTER_KIND.includes(kind) || !DEV_MONSTER_SPECIES.includes(species) || ![nodeRole, previousNode, nextNode].every(x => C.roles.includes(x)) || !isAdjacent(rt, previousNode, nodeRole) || !isAdjacent(rt, nodeRole, nextNode)) fail('Invalid DEV monster fixture');
      Object.assign(rt.state.monsters[DEV_MONSTER_ID], { kind, species, nodeRole, previousNode, nextNode, targetId: null });
      Spatial.tick(rt);
      rt.event('dev-world-stimulus', id, { action, monsterId, kind, species, nodeRole, previousNode, nextNode, simulated: true });
      return { action, monster: rt.state.monsters[DEV_MONSTER_ID] };
    }
    case 'monster-target': {
      const { monsterId = DEV_MONSTER_ID, targetId } = payload, monster = rt.state.monsters?.[monsterId];
      if (!monster || !rt.state.players?.[targetId]?.connected || rt.state.players[targetId].health <= 0) fail('Connected living target required');
      const active = distraction(rt, monsterId);
      const allowed = canTarget(rt, monsterId, targetId);
      monster.targetId = allowed ? targetId : null;
      const knownNode = trackNode(rt, monsterId, targetId);
      rt.event(allowed ? 'dev-monster-targeted' : 'dev-monster-target-blocked', id, { monsterId, targetId, reason: active ? 'distracted' : isVanished(rt, targetId) ? 'vanished' : 'unnoticed', knownNode, simulated: true });
      return { action, allowed, monsterId, targetId, reason: active ? 'distracted' : isVanished(rt, targetId) ? 'vanished' : 'unnoticed', knownNode };
    }
    case 'monster-cross': {
      const { monsterId = DEV_MONSTER_ID, anchorId, nodeRole, nextNode } = payload;
      const result = crossMonster(rt, monsterId, anchorId, nodeRole, nextNode);
      rt.event(result.crossed ? 'dev-monster-crossed' : 'dev-monster-cross-blocked', id, { ...result, simulated: true });
      return { action, ...result };
    }
  }
}
function glowing(rt, actorId) {
  return Boolean(Cleanse.snapshot(rt, actorId)?.effects.some(effect => effect.kind === 'glow-scent' && effect.subjectId === actorId));
}
function playerSupportSnapshot(rt, id) {
  const data = rt.state.playerSupportI008, actor = rt.state.players?.[id], empty = { panicGuard: null, selfCurseAvailable: false };
  if (actor?.id !== id || actor.connected !== true || rt.state.lifecycle !== 'RUNNING') return empty;
  const hasGrinder = actor.inventory?.some(itemId => rt.state.items?.[itemId]?.typeId === 'D245' && rt.state.items[itemId].owner === id);
  if (!data && !hasGrinder) return empty;
  const now = rt.now();
  if (!PlayerSupport.validateState({ state: rt.state, room: rt.room, now: () => now }, data)) return empty;
  const phase = rt.state.extensions?.campaign?.phaseId ?? rt.state.campaign?.phaseId ?? rt.state.phaseId ?? rt.state.id;
  const statuses = [...(rt.state.worldEffects?.statuses || []), ...(rt.state.statusCleanseItems?.statuses || [])];
  const selfCurseAvailable = Boolean(hasGrinder && statuses.some(s => s.subjectType === 'player' && s.subjectId === id && s.type === 'curse' && (!s.phaseId || s.phaseId === phase) && (!Number.isFinite(s.expiresAt) || now < s.expiresAt)));
  const expiresAt = Math.max(0, ...(data?.guards || []).filter(g => g.subjectId === id).map(g => g.expiresAt));
  return { panicGuard: expiresAt > now ? { sourceId: 'D202', remainingMs: expiresAt - now } : null, selfCurseAvailable };
}
function publicSnapshot(rt, state, viewerId) {
  delete state.statusCleanseItems;
  delete state.truthRevealItems;
  delete state.spatialItemsI007;
  delete state.playerSupportI008;
  delete state.garmentWardItems;
  delete state.crossingWardItemsI010;
  delete state[CombatMeals.STORE_KEY];
  delete state[TacticalWards.STORE_KEY];
  delete state[Arsenal.STORE_KEY];
  delete state[LureCeasefire.STORE_KEY];
  delete state[BondUtility.STORE_KEY];
  delete state[SacredWards.STORE_KEY];
  delete state[RelicCounters.STORE_KEY];
  delete state[FolkArsenal.STORE_KEY];
  delete state[RitualBlessings.STORE_KEY];
  delete state[MysticCharms.STORE_KEY];
  delete state[ProfessionWave4.STORE_KEY];
  delete state[OccultAstral.STORE_KEY];
  delete state[ScienceFringe.STORE_KEY];
  delete state[ProfessionWave5.STORE_KEY];
  delete state[CommunityEveryday.STORE_KEY];
  delete state[ProfessionWave6a.STORE_KEY];
  delete state[ProfessionWave6b.STORE_KEY];
  delete state.professionFaithLeader;
  delete state.professionTracking;
  delete state.professionFisherman;
  delete state.professionEventHooks;
  delete state.queenVent;
  delete state.draculaMirrorOutcome;
  delete state.overlayTruth;
  if (state.worldEffects) {
    delete state.worldEffects.overlayTruth;
    if (Array.isArray(state.worldEffects.statuses)) state.worldEffects.statuses = state.worldEffects.statuses.flatMap(s => {
      if (s.subjectType !== 'player' || s.subjectId === viewerId) return [s];
      // Existing teammate cleanses share eligibility, not private status provenance.
      if (s.type === 'curse' || s.type === 'panic') return [{ subjectType: 'player', subjectId: s.subjectId, type: s.type }];
      return [];
    });
  }
  for (const actor of Object.values(state.players || {})) {
    delete actor.cleanse;
    delete actor.truthReveal;
    delete actor.spatialReveal;
    delete actor.playerSupport;
    delete actor.garmentWard;
    delete actor.tattooWarning;
    delete actor.hunterTrail;
    delete actor.fisherman;
    delete actor.faithLeader;
    delete actor.eventHooks;
    delete actor.queenVent;
    delete actor.draculaMirror;
    delete actor.floodWarning;
    if (actor.id !== viewerId && actor.world) {
      delete actor.world.directorMessage;
      delete actor.world.devStatuses;
      delete actor.world.relicCounter;
      delete actor.world.ritualBlessing;
      delete actor.world.mysticCharm;
      delete actor.world.professionWave4;
      delete actor.world.occultAstral;
      delete actor.world.scienceFringe;
      delete actor.world.professionWave5;
      delete actor.world.communityEveryday;
      delete actor.world.professionWave6a;
      delete actor.world.professionWave6b;
    }
  }
  if (state.objective && Object.hasOwn(state.objective, 'watchmanId') && viewerId !== rt.state.objective?.watchmanId) {
    delete state.objective.watchmanId;
  }
  if (state.objective?.holds) for (const [id,h] of Object.entries(state.objective.holds)) {
    if (h.role?.startsWith('pastoral-care:') && id !== viewerId && h.role.slice('pastoral-care:'.length) !== viewerId) delete state.objective.holds[id];
  }
  if (state.events) state.events = state.events.filter(event => {
    if (event.type === 'flood-rise-planned') return viewerId === rt.state.objective?.watchmanId;
    if (event.type === 'wave4-podcaster-node-reveal') return event.actor === viewerId;
    if (ProfessionWave5.isPrivateEvent(event) || ProfessionWave6a.isPrivateEvent(event) || ProfessionWave6b.isPrivateEvent(event)) return event.actor === viewerId;
    if (event.role?.startsWith('pastoral-care:')) return event.actor === viewerId || event.role.slice('pastoral-care:'.length) === viewerId;
    if (event.action === 'apply-status' && event.subjectType === 'player') return event.subjectId === viewerId;
    if (event.type === 'queen-vent-ward-used') return event.actor === viewerId;
    if (event.type?.startsWith('profession-fisherman-')) return event.actor === viewerId;
    if (event.type === 'status-cleanse-passive-consumed') return event.actor === viewerId;
    // world-effects previously overwrote the envelope with the status type. Its actor is the subject.
    if (event.type === 'world-status-applied' || (W.STATUS_TYPES.has(event.type) && event.sourceId)) {
      return !state.players?.[event.actor] || event.actor === viewerId;
    }
    return true;
  }).map(event => {
    if (event.type === 'relic-counter-item-used' && event.actor !== viewerId && (event.sourceId === 'D28' || event.sourceId === 'D94' || Object.hasOwn(event, 'monsterNodes') || Object.hasOwn(event, 'safeAnchor'))) {
      const redacted = { ...event };
      delete redacted.monsterNodes;
      delete redacted.safeAnchor;
      return redacted;
    }
    const r1 = RitualBlessings.redactEvent(event, viewerId);
    const r2 = OccultAstral.redactEvent(r1, viewerId);
    const r3 = ScienceFringe.redactEvent(r2, viewerId);
    const r4 = ProfessionWave5.redactEvent(r3, viewerId);
    const r5 = CommunityEveryday.redactEvent(r4, viewerId);
    const r6 = ProfessionWave6a.redactEvent(r5, viewerId);
    return ProfessionWave6b.redactEvent(r6, viewerId);
  }).filter(Boolean);
  if (viewerId && state.players?.[viewerId]) {
    if (rt.state.professionFaithLeader || rt.state.players[viewerId].classId === 'profession-91') state.players[viewerId].faithLeader = require('./profession-faith-leader-runtime.cjs').snapshot(rt, viewerId);
    if (rt.state.scenarioId === 'H6-01.dracula') state.players[viewerId].draculaMirror = require('./dracula-mirror-runtime.cjs').snapshot(rt, viewerId);
    if (rt.state.scenarioId === 'H3-01.the-queen') state.players[viewerId].queenVent = require('./queen-vent-runtime.cjs').snapshot(rt, viewerId);
    state.players[viewerId].cleanse = Cleanse.snapshot(rt, viewerId);
    state.players[viewerId].truthReveal = { lastResult: Truth.snapshot(rt, viewerId).lastResult };
    state.players[viewerId].tattooWarning = TattooWarning.snapshot(rt, viewerId);
    state.players[viewerId].eventHooks = Hooks.snapshot(rt, viewerId);
    state.players[viewerId].hunterTrail = Tracking.snapshot(rt, viewerId);
    state.players[viewerId].spatialReveal = Spatial.snapshot(rt, viewerId);
    state.players[viewerId].playerSupport = playerSupportSnapshot(rt, viewerId);
    state.players[viewerId].garmentWard = require('./garment-ward-runtime.cjs').snapshot(rt, viewerId);
    if(rt.state.scenarioId==='H8-03.high-water')state.players[viewerId].floodWarning = require('./flood-rise-warning-runtime.cjs').snapshot(rt, viewerId);
    if(rt.state.players[viewerId]?.classId==='profession-38')state.players[viewerId].fisherman = require('./profession-action-runtime.cjs').fishermanSnapshot(rt, viewerId);
  }
  MonsterControlRuntime.project(rt, state, viewerId, { at: rt.now() });
  return state;
}
function snapshot(rt, participant) {
  if (!rt?.state) fail('Runtime world state is unavailable');
  const id = typeof participant === 'string' ? participant : participant?.id;
  const subject = rt.state.players?.[id];
  if (!subject) fail('Unknown participant');
  const monsters = Object.values(rt.state.monsters || {}).map(monster => ({
    id: monster.id, kind: monster.kind, species: monster.species, nodeRole: monster.nodeRole,
    nextNode: monster.nextNode, canTarget: canTarget(rt, monster.id, id), knownNode: trackNode(rt, monster.id, id)
  }));
  return {
    playerId: id,
    movementMode: subject.movementMode || 'standing',
    darkness: Boolean(rt.state.worldEffectsDev?.darkness),
    light: W.hasLight(rt, id),
    glowing: glowing(rt, id),
    directorMessage: (Cleanse.snapshot(rt, id)?.statuses.some(x => x.type === 'garbled-director-message') && !RitualBlessings.blocksGarbledMessage(rt, id)) ? '[garbled Director message]' : (C.scenarios.find(x => x.id === rt.state.scenarioId)?.instructions || C.scenarios.find(x => x.id === rt.state.scenarioId)?.title || ''),
    litAnchors: C.roles.filter(anchor => Wards.lightAt(rt, anchor) || rt.state.crossingWardItemsI010 && Crossing.lightAt(rt,anchor) || CombatMeals.lightAt(rt, anchor) || TacticalWards.lightAt(rt, anchor) || LureCeasefire.lightAt(rt, anchor) || SacredWards.lightAt(rt, anchor) || ProfessionWave4.isRoomLitByWeld(rt, anchor)),
    bunkerActive: CombatMeals.bunkerActive(rt),
    ceasefireActive: LureCeasefire.ceasefireActive(rt),
    tacticalWard: TacticalWards.snapshot(rt, id),
    arsenal: Arsenal.snapshot(rt, id),
    lureCeasefire: LureCeasefire.snapshot(rt),
    bondUtility: BondUtility.snapshot(rt, id),
    sacredWard: SacredWards.snapshot(rt, id),
    relicCounter: RelicCounters.snapshot(rt, id),
    folkArsenal: FolkArsenal.snapshot(rt, id),
    ritualBlessing: RitualBlessings.publicSummary(rt, id),
    mysticCharm: MysticCharms.publicSummary(rt, id),
    professionWave4: ProfessionWave4.snapshot(rt, id),
    occultAstral: OccultAstral.publicSummary(rt, id),
    scienceFringe: ScienceFringe.publicSummary(rt, id),
    professionWave5: ProfessionWave5.snapshot(rt, id),
    communityEveryday: CommunityEveryday.publicSummary(rt, id),
    professionWave6a: ProfessionWave6a.snapshot(rt, id),
    professionWave6b: ProfessionWave6b.snapshot(rt, id),
    crossingWards: rt.state.crossingWardItemsI010 ? Crossing.snapshot(rt).placements : [],
    checkedAnchors: C.roles.filter(anchor => Wards.anchorChecked(rt, anchor)),
    fakeView: W.statusActive(rt, 'player', id, 'fake-view') && !Wards.blocksFakeView(rt, subject.nodeRole) && !SacredWards.blocksFakeView(rt, id) && !RitualBlessings.blocksFakeView(rt, id, subject.nodeRole) && !ScienceFringe.blocksFakeView(rt, id),
    audio: { whisperMuted: W.audioIsMuted(rt, id, 'whisper'), tauntMuted: W.audioIsMuted(rt, id, 'taunt') },
    knownNode: Object.values(rt.state.monsters || {}).map(monster => trackNode(rt, monster.id, id)).find(x => x !== null) ?? (isVanished(rt, id) ? null : W.monsterTrackNode(rt, id)),
    revealed: W.vision(rt, { viewerId: id }),
    targetable: Object.values(rt.state.monsters || {}).every(monster => canTarget(rt, monster.id, id)),
    monsters,
    devStatuses: (rt.state.worldEffectsDev?.externalStatuses || []).filter(x => x.subjectType === 'player' && x.subjectId === id).map(x => clone(x))
  };
}

module.exports = {
  DEV_MONSTER_ID, DEV_MONSTER_KIND, DEV_MONSTER_SPECIES, DEV_EXTERNAL_STATUS_TYPES, DEV_STATUS_TYPES, DEV_STATUS_SUBJECTS, DEV_MOVEMENT_MODES,
  DEV_COMMANDS, DEV_WORLD_CONFIG, setup, tick, temporaryClear, beforeMove, afterMove,
  modifySanityDamage, use, canTarget, canMonsterStep, trackNode, crossMonster, validateCommand, stimulus, command: stimulus, snapshot, publicSnapshot
};
