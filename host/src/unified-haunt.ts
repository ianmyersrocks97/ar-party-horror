import { ATMOSPHERE_EFFECTS, LightSampleSchema, createAtmosphere, type AtmosphereEffect } from './atmosphere.js';
import { registerTvCalibration } from './tv-calibration.js';
import { createGoreBridge } from './gore-bridge.js';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server as HttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type Request, type Response } from 'express';
import { Server as IoServer, type Socket } from 'socket.io';
import { z } from 'zod';
import {
  roomPackageV2FromSandboxLayout,
  roomPackageV2FromScan,
  validateRoomPackageV2,
  type RoomLandmarkV2,
  type RoomNodeBindingV2,
  type RoomPackageV2,
} from './room-package-v2.js';
import { SPATIAL_CONFIG, checkClearance, dist, distribute, distributeAcrossHouse, drawSpace, scannedHouse, scannedRoom, shortageWords } from './play-space.js';
import type { RoomGeometryProvider, ScannedSpace, Space, Spot, XZ } from './play-space.js';
import {
  buildHouseFloorPlan,
  HouseScanInputSchema,
  renderHouseSvg,
  type HouseFloorPlan,
  type HouseScanInput,
} from './house-plan.js';
import { solveHousePlacements, type HousePlacement } from './placement-rules.js';
import { allWallStyles, allowedTiersForRound, getWallStyleById } from './wall-styles.js';
import { createStyleRoutes } from './style-textures.js';
import { isAdultCopy, TelemetryBatchSchema, type RoundTelemetrySummary } from './hive-mind/schema.js';
import { HiveStore } from './hive-mind/store.js';
import { HiveTelemetryCollector } from './hive-mind/telemetry.js';
import { SlmRunner } from './hive-mind/slm-runner.js';
import { NemesisDirector } from './hive-mind/nemesis-director.js';
import { resolveSpatialNode } from './spatial-node-resolver.js';
import { createRoomEyes, EyesBusy, type RoomEyes } from './room-eyes.js';
import { createLanDiscoveryBeacon, type LanDiscoveryBeacon } from './lan-discovery.js';
import { MotionBricksBridge, type MonsterMotionInput } from './motionbricks-bridge.js';
import { investigationFor } from './investigation.js';
import { CaseDirector } from './case-director.js';

const require = createRequire(import.meta.url);

export const MAX_FRAME_BYTES = 4096;
export const DEFAULT_REJOIN_TTL_MS = 10 * 60 * 1000;
export const DEFAULT_MAX_CLIENTS = 8;
export const DEFAULT_POSE_BROADCAST_INTERVAL_MS = 100;

function findRepoRoot(explicitRoot?: string): string {
  if (explicitRoot) return resolve(explicitRoot);
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, 'gameplay-dev', 'minotaur', 'haunt.js'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
}

const commandId = z.string().min(1).max(128);
const stopGenerationSchema = z.number().int().min(0);
const lit = <T extends string>(name: T) => z.literal(name);

// This order is the public lobby order, including before the first player joins.
const HAUNT_SCENARIOS = {
  minotaur: 'minotaur',
  dracula: 'H6-01.dracula',
  queen: 'H3-01.the-queen',
  talos: 'H10-01.talos',
  golem: 'H8-01.golem-wipe',
  drowned: 'H4-03.drowned-seal',
  clown: 'H0-03.humming-clown',
  werewolf: 'H6-03.werewolf-restraint',
  cerberus: 'H5-03.cerberus-gate',
  fairy: 'H9-02.fairy-vote',
  demon: 'H5-01.demon-banish',
  troll: 'H9-03.troll-toll',
  guardian: 'H7-03.guardian-wakes',
  flood: 'H8-03.high-water',
  brute: 'H1-02.lay-them-to-rest',
  sage: 'H9-01.name-and-wards',
  llorona: 'H4-01.seance-banish',
  leviathan: 'H7-01.three-seals',
  hunter: 'H3-02.no-more-hiding',
  darkness: 'H1-01.burn-the-darkness',
  pharaoh: 'H8-02.pharaoh-burn',
  mech: 'finale:H10-03',
  hanged: 'H4-02.noose-cut',
  kraken: 'H7-02.kraken-head',
  shoggoth: 'H2-02.shoggoth-banish',
  camazotz: 'H6-02.light-ritual',
  moult: 'H3-03.the-moult',
  'star-spawn': 'H2-03.star-spawn-clock',
  lamp: 'H5-02.lamp-wish',
  'deep-one': 'H2-01.deep-one-name',
  mimic: 'H10-02.third-call',
  spitter: 'H1-03.own-mess',
  'crimson-jack': 'H0-02.lay-him-right',
  scarecrow: 'H0-04.dont-look-away',
} as const;
export type HauntType = keyof typeof HAUNT_SCENARIOS;
export const AVAILABLE_HAUNTS = Object.keys(HAUNT_SCENARIOS) as HauntType[];
const defaultScenarioId = (type: HauntType) => HAUNT_SCENARIOS[type];

const CommandSchema = z.discriminatedUnion('type', [
  z.object({ type: lit('move'), commandId, stopGeneration: stopGenerationSchema, toNodeId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('pickup'), commandId, stopGeneration: stopGenerationSchema, offeringId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('deliver'), commandId, stopGeneration: stopGenerationSchema, offeringId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('cancel'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('allStop'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('holdAck'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('finishDelivery'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId }).strict(),
]);

const HauntSchema = z.discriminatedUnion('type', [
  z.object({ type: lit('begin'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('start'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('resume'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('pickThread'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('layThread'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('sidestep'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('hitMinotaur'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('strike'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('revive'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('cancelRevive'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('trackingState'), commandId, stopGeneration: stopGenerationSchema, state: z.enum(['tracking', 'limited', 'lost']) }).strict(),
  z.object({ type: lit('selectProfession'), commandId, stopGeneration: stopGenerationSchema, professionId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('shopBuy'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('useItem'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64), targetId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('skipBreather'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('pickupItem'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('dropItem'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64) }).strict(),
  z.object({
    type: lit('placeGarlic'),
    commandId,
    stopGeneration: stopGenerationSchema,
    wardNodeId: z.string().min(1).max(64).optional(),
    itemId: z.string().min(1).max(64).optional(),
  }).strict(),
  z.object({ type: lit('finishGarlic'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('applyHolyWater'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('beginCrucifixHold'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishCrucifixHold'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('hitDracula'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({
    type: lit('beginSeal'),
    commandId,
    stopGeneration: stopGenerationSchema,
    anchorNodeId: z.string().min(1).max(64).optional(),
    itemId: z.string().min(1).max(64).optional(),
  }).strict(),
  z.object({ type: lit('finishSeal'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('thawTouch'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('cancelThaw'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('cutWeb'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('hitQueen'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('hitTalos'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('strikeAnkle'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('useEmp'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('beginDefuse'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishDefuse'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  // Golem (H8-01.golem-wipe)
  z.object({ type: lit('hitGolem'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('useMezuzah'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('beginWipe'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishWipe'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({
    type: lit('reportMotion'),
    commandId,
    stopGeneration: stopGenerationSchema,
    speedMps: z.number().finite().min(0).max(50).optional(),
    lateralImpulse: z.number().finite().min(0).max(50).optional(),
    verticalDipM: z.number().finite().min(0).max(5).optional(),
    isStill: z.boolean().optional(),
    steadyMs: z.number().finite().min(0).max(600000).optional(),
    gazeNodeId: z.string().min(1).max(64).optional(),
    gazeTargetId: z.string().min(1).max(64).optional(),
    gazeLocked: z.boolean().optional(),
    gazeDwellMs: z.number().finite().min(0).max(600000).optional(),
    moving: z.boolean().optional(),
    sidestep: z.boolean().optional(),
    gazingAtMouth: z.boolean().optional(),
    wiping: z.boolean().optional(),
    wipeDwell: z.boolean().optional(),
    target: z.string().min(1).max(64).optional(),
    itemId: z.string().min(1).max(64).optional(),
  }).strict(),
  // Drowned Ghost (H4-03.drowned-seal)
  z.object({ type: lit('hitDrowned'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('beginSalt'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishSalt'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginPour'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishPour'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginPlace'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishPlace'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  // Humming Clown (H0-03.humming-clown)
  z.object({ type: lit('dodgeThrow'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('hitClown'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('useFlashBulb'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('beginClownStrike'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishClownStrike'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  // Werewolf (H6-03.werewolf-restraint)
  z.object({ type: lit('hitWerewolf'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200), silver: z.boolean().optional() }).strict(),
  z.object({ type: lit('silverStrike'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('calmBowl'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('beginRestraint'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('finishRestraint'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  // Cerberus (H5-03.cerberus-gate)
  z.object({ type: lit('hitCerberus'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('speakTrueName'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('beginCerberusTribute'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishCerberusTribute'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginGatePass'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('finishGatePass'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginMirrorBanish'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishMirrorBanish'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  // Sidhe Fairy Queen (H9-02.fairy-vote)
  z.object({ type: lit('hitFairy'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200), itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('useRowanCharm'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('voteChangeling'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('beginFairyWard'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('beginFairyBanish'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('finishFairyBanish'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  // Demon Lord (H5-01.demon-banish). speakTrueName is shared with Cerberus/Fairy above.
  // signBargain/refuseBargain answer the PRIVATE whisper: only the whispered player's own `you.bargain` carries it.
  z.object({ type: lit('signBargain'), commandId, stopGeneration: stopGenerationSchema, offerId: z.string().min(1).max(32) }).strict(),
  z.object({ type: lit('refuseBargain'), commandId, stopGeneration: stopGenerationSchema, offerId: z.string().min(1).max(32) }).strict(),
  z.object({ type: lit('beginCircle'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('beginBanish'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('finishBanish'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginLoophole'), commandId, stopGeneration: stopGenerationSchema, itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishLoophole'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  // No palm pose signal exists in PoseUpdateSchema (position/rotation only), so RIGHT PALM UP is a normal command from the phone.
  z.object({ type: lit('raiseShield'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('hitDemon'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200).optional() }).strict(),
  // Jotunn Troll (H9-03.troll-toll)
  z.object({ type: lit('answerRiddle'), commandId, stopGeneration: stopGenerationSchema, part: z.number().int().min(1).max(3), choice: z.number().int().min(0) }).strict(),
  z.object({ type: lit('blessStone'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64), itemId: z.string().min(1).max(64).optional() }).strict(),
  z.object({ type: lit('finishBlessStone'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginTrollCircuit'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('finishTrollCircuit'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginTrollCrossing'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('finishTrollCrossing'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId.optional() }).strict(),
  z.object({ type: lit('beginTrollWard'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('hitTroll'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200).optional() }).strict(),
  // Game-type Mafia emergency meeting vote
  z.object({ type: lit('castGameVote'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64) }).strict(),
]);

const LegacyCommandSchema = z.union([HauntSchema, CommandSchema]);

// Wave 13 has a per-scenario wire allowlist. In particular, a client cannot submit the
// host's reportMotion/reportPose observations or omit a lease id on a shared verb.
const opaqueId = commandId.regex(/\S/);
const entityId = z.string().min(1).max(64).regex(/\S/);
const kitEnvelope = { commandId: opaqueId, stopGeneration: stopGenerationSchema };
const action = <T extends string>(type: T) => z.object({ type: lit(type), ...kitEnvelope }).strict();
const CaseAnswerSchema = action('caseAnswer').extend({ caseId: opaqueId, choice: entityId });
const channel = <T extends string>(type: T) => action(type).extend({ channelId: opaqueId });
const kitCommandsExceptStrike = [
  action('begin'), action('start'), action('skipBreather'), action('allStop'), action('resume'),
  action('move').extend({ toNodeId: entityId }),
  action('trackingState').extend({ state: z.enum(['tracking', 'limited', 'lost']) }),
  action('pickupItem').extend({ itemId: entityId }), action('dropItem').extend({ itemId: entityId }),
  action('sidestep'),
  action('revive').extend({ targetId: entityId }), action('cancelRevive'),
  channel('holdAck'), channel('cancel'),
  action('castGameVote').extend({ targetId: entityId }),
] as const;
const commonKitCommands = [...kitCommandsExceptStrike, action('strike').extend({ targetId: entityId })] as const;
const callAttempt = z.number().int().min(1);
const fragment = { fragmentIndex: z.number().int().min(1).max(3), attemptId: opaqueId };
const WAVE13_COMMANDS = {
  guardian: z.discriminatedUnion('type', [
    ...commonKitCommands,
    action('useItem').extend({ itemId: entityId, targetId: entityId.optional() }),
    action('beginCutWeb').extend({ webId: z.enum(['web-1', 'web-2', 'web-3']) }),
    channel('finishCutWeb'), action('speakTrueName'), action('beginWipe'), channel('finishWipe'),
  ]),
  flood: z.discriminatedUnion('type', [
    ...commonKitCommands, action('beginSeal'), channel('finishSeal'),
  ]),
  brute: z.discriminatedUnion('type', [
    ...commonKitCommands,
    action('useItem').extend({ itemId: entityId, targetId: entityId }),
    action('beginBoard'), channel('finishBoard'), action('beginWipe'), channel('finishWipe'),
  ]),
  sage: z.discriminatedUnion('type', [
    ...commonKitCommands,
    action('speakFragment').extend(fragment), action('submitFragment').extend(fragment),
    action('placeWard'), channel('finishPlaceWard'), action('beginWard'), channel('finishWard'),
    action('beginBanish'), channel('finishBanish'),
    action('blessStone').extend({ targetId: entityId, itemId: entityId.optional() }), channel('finishBlessStone'),
  ]),
  // Wave 14 (H4-01 La Llorona). Same private-viewer pipeline as Wave 13. reportMotion is deliberately absent: the
  // host derives stillness from the phone's pose stream and forwards it. A client may never submit it (no totals).
  llorona: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginCircle'), channel('finishCircle'),
    action('presentKeepsake').extend({ attemptId: opaqueId }),
    action('speakTrueName').extend({ attemptId: opaqueId }),
    action('beginLight').extend({ attemptId: opaqueId }),
    channel('finishLight').extend({ attemptId: opaqueId }),
  ]),
  // Wave 14 (H7-01 Leviathan). The engine consumes no stillness, so there is no motion verb at all. A seal or clear
  // is a leased hold; the crush schedule is private until its telegraph opens and no verb accepts a time or a target.
  leviathan: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginSeal'), channel('finishSeal'),
    action('beginClear').extend({ nodeId: entityId }), channel('finishClear'),
  ]),
  // Wave 14 (H3-02 Hunter). reportMotion is deliberately absent: the host derives stillness from the pose stream and
  // forwards it, so a phone can never assert its own stillness. Every delayed answer carries a public id (revealId on a
  // tag, freezeId on a thaw) and no verb takes a damage, a time, a node of the hunter or a count of tags.
  hunter: z.discriminatedUnion('type', [
    ...commonKitCommands,
    action('useItem').extend({ itemId: entityId, targetId: entityId }),
    action('beginMirror'),
    action('tagHunter').extend({ revealId: opaqueId }),
    action('beginThaw').extend({ targetId: entityId, freezeId: opaqueId }),
    channel('finishThaw'),
  ]),
  // Wave 14 (H1-01 The Darkness). The engine has no items and reads no stillness, so there is no pickup, drop, use or
  // motion verb. The anchor is the actor's own node and no verb takes a damage, a time, a stage or a node to burn.
  darkness: z.discriminatedUnion('type', [
    action('begin'), action('start'), action('skipBreather'), action('allStop'), action('resume'),
    action('move').extend({ toNodeId: entityId }),
    action('trackingState').extend({ state: z.enum(['tracking', 'limited', 'lost']) }),
    action('strike').extend({ targetId: entityId }), action('sidestep'),
    action('revive').extend({ targetId: entityId }), action('cancelRevive'),
    action('beginBurn'), channel('finishBurn'), channel('holdAck'), channel('cancel'),
    action('castGameVote').extend({ targetId: entityId }),
  ]),
  // Wave 14 (H8-02 Pharaoh). Torches are kit items. The engine reads no stillness, so there is no motion verb, and no
  // verb takes a damage, a time or a swing target.
  pharaoh: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginLight').extend({ itemId: entityId }), channel('finishLight'),
    action('beginBurn'), channel('finishBurn'),
  ]),
  // Wave 14 (H10-03 Mech). No items and no motion report. sabotage is on every seat's wire so that the schema never
  // depends on the hidden role: the engine alone answers who may use it.
  mech: z.discriminatedUnion('type', [
    action('begin'), action('start'), action('skipBreather'), action('allStop'), action('resume'),
    action('move').extend({ toNodeId: entityId }),
    action('trackingState').extend({ state: z.enum(['tracking', 'limited', 'lost']) }),
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('sidestep'), action('revive').extend({ targetId: entityId }), action('cancelRevive'),
    action('beginWatch').extend({ targetId: entityId }),
    action('beginCore'), channel('finishCore'),
    action('beginDefuse').extend({ watchTargetId: entityId.optional() }), channel('finishDefuse'),
    action('sabotage').extend({ kind: z.enum(['core', 'anchor']) }),
    channel('holdAck'), channel('cancel'),
    action('castGameVote').extend({ targetId: entityId }),
  ]),
  // Wave 14 (H4-02 Hanged). reportMotion is deliberately absent: the host derives the light's steadiness from the pose
  // stream. cure takes attemptId in R3 only (the engine decides); cutting is the solo cut finger.
  hanged: z.discriminatedUnion('type', [
    action('begin'), action('start'), action('skipBreather'), action('allStop'), action('resume'),
    action('move').extend({ toNodeId: entityId }),
    action('trackingState').extend({ state: z.enum(['tracking', 'limited', 'lost']) }),
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('sidestep'), action('revive').extend({ targetId: entityId }), action('cancelRevive'),
    action('tapNoose').extend({ attemptId: opaqueId }),
    action('beginLight').extend({ attemptId: opaqueId }),
    action('beginCut').extend({ attemptId: opaqueId }),
    action('cure').extend({ targetId: entityId, attemptId: opaqueId.optional() }),
    channel('finishCut').extend({ attemptId: opaqueId }),
    channel('holdAck').extend({ cutting: z.boolean().optional() }), channel('cancel'),
    action('castGameVote').extend({ targetId: entityId }),
  ]),
  // Wave 14 (H7-02 Kraken). reportMotion is deliberately absent: the host derives each light's steadiness from the pose
  // stream. sabotage is on every seat's wire so that the schema never depends on the hidden role.
  kraken: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginClear').extend({ nodeId: entityId }), channel('finishClear'),
    action('beginLight'), channel('finishLight'),
    action('throwWater').extend({ itemId: entityId.optional() }),
    action('sabotage').extend({ targetId: entityId }),
  ]),
  // Wave 14 (H2-02 Shoggoth). reportMotion is deliberately absent: the host derives hands-in-view from the pose stream.
  // speakTrueName is a tap: no name string is accepted. pickupItem and dropItem exist only to answer ITEM_UNAVAILABLE.
  shoggoth: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginCircle'), channel('finishCircle'),
    action('beginTouch').extend({ attemptId: opaqueId }),
    action('beginYield').extend({ attemptId: opaqueId }),
    channel('finishCure').extend({ attemptId: opaqueId }),
    action('speakTrueName').extend({ attemptId: opaqueId }),
    action('beginMirror').extend({ attemptId: opaqueId }),
    channel('finishMirror').extend({ attemptId: opaqueId }),
  ]),
  // Wave 14 (H6-02 Camazotz). The phone applies the loudness threshold itself and sends only the verdict (level 0 =
  // quiet, 1 = loud), so no raw level and no audio can cross the wire: any other value or field is refused.
  camazotz: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginLight').extend({ attemptId: opaqueId }),
    channel('finishLight').extend({ attemptId: opaqueId }),
    action('reportSound').extend({ level: z.union([z.literal(0), z.literal(1)]), sampledAtMs: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) }),
  ]),
  // Wave 14 (H3-03 Moult). No motion report. voteTaken is on every seat's wire, so the schema never depends on who was
  // Taken, and no verb takes a damage, a time or a name.
  moult: z.discriminatedUnion('type', [
    ...commonKitCommands,
    action('beginEvidence'), channel('finishEvidence'),
    action('voteTaken').extend({ targetId: entityId, attemptId: opaqueId }),
    action('beginThaw').extend({ targetId: entityId }), channel('finishThaw'),
    action('beginTrueName'), channel('finishTrueName'),
  ]),
  // Wave 15 (H2-03 Star-spawn). reportMotion is deliberately absent: the host derives hands-in-view from the pose stream.
  // beginCircle is a lease with no finish. No verb takes a time, a damage or a card name.
  'star-spawn': z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginLamp'), channel('finishLamp'),
    action('beginCircle').extend({ attemptId: opaqueId.optional() }),
    action('beginMirror').extend({ attemptId: opaqueId, cardId: z.enum(['card-1', 'card-2', 'card-3', 'card-4', 'card-5']) }),
    channel('finishMirror').extend({ attemptId: opaqueId }),
  ]),
  // Wave 15 (H5-02 Smoke in the Lamp). Two words in the practice wish, four in the real one. Words are bounded display
  // strings: the engine alone checks them against the public lists and never repeats client text.
  lamp: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginOpen').extend({ attemptId: opaqueId }),
    action('beginWish').extend({
      attemptId: opaqueId, words: z.array(z.string().min(1).max(40)).min(2).max(4), ending: z.enum(['seal', 'free']).optional(),
    }),
    channel('finishWish').extend({ attemptId: opaqueId }),
    action('takeOffer').extend({ offerId: opaqueId }),
  ]),
  // Wave 15 (H2-01 Deep One). reportMotion is deliberately absent: the host derives hands-in-view from the pose stream.
  // beginCircle is a lease with no finish. A card id is a public tap; no verb takes a glyph or a name.
  'deep-one': z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginCircle'),
    action('beginLight').extend({ attemptId: opaqueId }),
    channel('finishLight').extend({ attemptId: opaqueId }),
    action('beginMirror').extend({
      attemptId: opaqueId, cardId: z.enum(['card-1', 'card-2', 'card-3', 'card-4', 'card-5', 'card-6', 'card-7', 'card-8']),
    }),
    channel('finishMirror').extend({ attemptId: opaqueId }),
  ]),
  // Wave 15 (H10-02 Android mimic). reportMotion is deliberately absent: only the host reports stillness, from the pose
  // stream. attemptId is the public call counter (an integer). No verb takes a room: a call sounds from the caller's node.
  mimic: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginCall').extend({ attemptId: callAttempt }), channel('finishCall').extend({ attemptId: callAttempt }),
    action('beginCut'), channel('finishCut'),
    action('beginCapture').extend({ attemptId: callAttempt }), channel('finishCapture').extend({ attemptId: callAttempt }),
    action('beginCore').extend({ attemptId: callAttempt }), channel('finishCore').extend({ attemptId: callAttempt }),
    action('beginDefuse'), channel('finishDefuse'),
  ]),
  // Wave 15 (H1-03 Spitter). No holds and no motion verb. Solo drops a timed bell, a party rings one.
  spitter: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('takeBait'),
    action('ringBell').extend({ nodeId: entityId }),
    action('dropBell').extend({ nodeId: entityId }),
  ]),
  // Wave 15 (H0-02 Crimson Jack). No motion verb. Facing is a tapped choice; the gift and the grave are never sent:
  // the engine reads them from what the Heir carries and where the Heir stands.
  'crimson-jack': z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('readStone'),
    action('beginDoor'), channel('finishDoor'),
    action('beginRite').extend({ attemptId: opaqueId, facing: z.enum(['hearth', 'door', 'window', 'stair']) }),
    channel('finishRite').extend({ attemptId: opaqueId }),
  ]),
  // Wave 15 (H0-04 Scarecrow). No gaze or motion verb: the engine derives the watch from the host's poseUpdate stream.
  scarecrow: z.discriminatedUnion('type', [
    ...kitCommandsExceptStrike,
    action('strike').extend({ targetId: entityId, weapon: z.enum(['sword', 'punch']).optional() }),
    action('beginCut').extend({ attemptId: opaqueId }), channel('finishCut').extend({ attemptId: opaqueId }),
    action('beginPull').extend({ attemptId: opaqueId }), channel('finishPull').extend({ attemptId: opaqueId }),
  ]),
};
type Wave13Type = keyof typeof WAVE13_COMMANDS;
function isWave13(type: HauntType): type is Wave13Type {
  return Object.hasOwn(WAVE13_COMMANDS, type);
}

// H6-02 lobby microphone check. Host-only room state: a status word, never audio or a level, never given to the engine.
const MicStatusSchema = z.object({
  type: lit('micStatus'), ...kitEnvelope, status: z.enum(['untested', 'ok', 'blocked', 'silent', 'none']),
}).strict();
type MicStatus = z.infer<typeof MicStatusSchema>['status'];
const MIC_STATUS_MIN_MS = 500;
const LOOK_MIN_MS = 150;

// The shop and the player card are the same in every haunt.
const ShopCommandSchema = z.discriminatedUnion('type', [
  action('selectProfession').extend({ professionId: entityId }),
  action('shopBuy').extend({ itemId: entityId }),
  // Only things from the shop bag: a haunt's own items keep that haunt's stricter command list.
  action('useItem').extend({ itemId: z.string().regex(/^(shop-item-\d{1,6}|brick|medkit|snack|shield)$/), targetId: entityId.optional() }),
]);
// The bag is the same in every haunt too. haunt-bag.js checks who owns what; here only the shape.
const BagCommandSchema = z.discriminatedUnion('type', [
  action('bagHold').extend({ itemId: entityId }),
  action('bagUse').extend({ itemId: entityId, targetId: entityId.optional() }),
  action('bagOpen').extend({ itemId: entityId }), action('bagTake').extend({ itemId: entityId }),
  action('bagDrop').extend({ itemId: entityId }),
  action('bagSay'),
  action('bagJob').extend({ targetId: entityId.optional() }),
  action('bagSos'),
  action('bagHack').extend({ on: z.boolean().optional() }),
  // The night: what a dead player does, who is ready, and the host's own switches (haunt-night.js).
  action('ghostAct').extend({ act: z.string().regex(/^[a-z]{1,16}$/), targetId: entityId.optional() }),
  action('nightReady').extend({ ready: z.boolean().optional() }),
  action('nightKid').extend({ on: z.boolean() }),
  action('nightSkip'),
  action('nightNext'),
]);
const NightActionSchema = z.discriminatedUnion('action', [
  z.object({ action: lit('kid'), on: z.boolean() }).strict(),
  z.object({ action: lit('skipTutorial') }).strict(),
  z.object({ action: lit('next') }).strict(),
  z.object({ action: lit('pick'), mode: z.enum(['math', 'host']) }).strict(),
]);
const LookSchema = z.object({
  type: lit('setLook'), ...kitEnvelope,
  head: z.number().int().min(1).max(67),
  belief: z.string().regex(/^belief-([1-9]|1\d|2[0-6])$/),
  profession: z.string().regex(/^profession-([1-9]|[1-9]\d|10[0-5])$/),
  // Phones since v14: skin slider, hair style and hair colour. 0 or absent is "as painted".
  tone: z.number().int().min(0).max(100).optional(),
  hair: z.number().int().min(0).max(12).optional(),
  hairColor: z.number().int().min(0).max(11).optional(),
  // The thing circled on the back of the card. Private: it goes to the bag, never into the public look.
  starter: z.string().regex(/^D\d{2,3}$/).optional(),
}).strict();
type Look = Omit<z.infer<typeof LookSchema>, 'type' | 'commandId' | 'stopGeneration' | 'starter'>;
const LOOK_PHOTO_MAX_BYTES = 200 * 1024;
const FACE_PHOTO_MAX_BYTES = 128 * 1024;
const FACE_PHOTO_MAX_DIM = 1024;
const FACE_UPLOAD_MIN_GAP_MS = 2000;
const FEAR_PROFILE_MIN_GAP_MS = 2000;
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const FearProfileSchema = z.object({
  audio: z.number().finite().min(0).max(1),
  peripheral: z.number().finite().min(0).max(1),
  darkness: z.number().finite().min(0).max(1),
  gaze: z.number().finite().min(0).max(1),
}).strict();

/** Reads JPEG SOF dimensions without decoding the image; returns null if malformed. */
function parseJpegDimensions(buf: Buffer): { width: number; height: number } | null {
  if (buf.length < 10 || !buf.subarray(0, 3).equals(JPEG_MAGIC)) return null;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null;
    while (i < buf.length && buf[i] === 0xff) i++;
    if (i >= buf.length) return null;
    const marker = buf[i++]!;
    if (marker === 0xd9 || marker === 0xda) return null; // EOI / SOS reached before SOF
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue; // standalone markers
    if (i + 1 >= buf.length) return null;
    const len = buf.readUInt16BE(i);
    if (len < 2 || i + len > buf.length) return null;
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      if (len < 7 || i + 7 > buf.length) return null;
      return { height: buf.readUInt16BE(i + 3), width: buf.readUInt16BE(i + 5) };
    }
    i += len;
  }
  return null;
}
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const WAVE13_REJOIN_TTL_MS = 60_000;
const WAVE13_EVENT_KEYS = [
  'playerId', 'targetId', 'reviverId', 'previousHost', 'newHost', 'nodeId', 'sourceId',
  'enemyId', 'creatureId', 'round', 'wave', 'count', 'kind', 'outcome', 'dead', 'damage',
  'webId', 'strikerId', 'wiperId', 'recoveries', 'failedFalls', 'victimId', 'tier',
] as const;

function publicSeat(p: any) {
  return {
    id: p.id, name: p.name, nodeId: p.nodeId, connected: Boolean(p.connected), downed: Boolean(p.downed),
    professionId: p.professionId,
    bagHeld: p.bagHeld, // everyone sees what is in a hand
    stone: p.stone, role: p.role, roles: p.roles,
    // Hunter: a freeze id is public so a teammate at the same node can thaw (undefined, so absent, for every other haunt).
    frozen: p.frozen,
    // Darkness: the per-hero tag count is public.
    tags: p.tags,
    // Pharaoh: a flame and who holds at the brazier or the Pharaoh are public (item ids are not).
    lit: p.lit, burning: p.burning, lighting: p.lighting,
  };
}

function isBruteSwing(type: HauntType, attack: any): boolean {
  return type === 'brute' && attack?.sourceId === 'brute' &&
    (attack.kind === 'brute-board' || attack.kind === 'brute-hero');
}

function publicAttacks(type: HauntType, view: any): any[] {
  const attacks = ['guardian', 'leviathan', 'pharaoh', 'mech', 'kraken'].includes(type) ? view?.tells : view?.attacks;
  if (!Array.isArray(attacks)) return [];
  if (type !== 'brute') return attacks;
  // A stable attack id lets a phone play the windup just once, even across repeated snapshots.
  return attacks.map((a) => isBruteSwing(type, a) ? { ...a, cue: 'BRUTE_WINDUP' } : a);
}

// Console projection. This is always sourced from a snapshot with NO viewer. Deliberately
// select objective progress rather than copying an entire engine view, hold or Director log.
function wave13Status(type: Wave13Type, snap: any) {
  const h = snap.haunt;
  const common = {
    scenarioId: snap.scenarioId, soloHard: h.soloHard, soloNotice: h.soloNotice, minPlayers: h.minPlayers,
    wave: h.wave, enemies: h.enemies, roundRemainingMs: h.roundRemainingMs ?? h.roundDeadlineInMs ?? h.round?.remainingMs,
  };
  switch (type) {
    case 'guardian':
      return { ...common, boss: h.boss, webs: h.webs, nameSpoken: h.nameSpoken, wipe: h.wipe };
    case 'flood':
      return { ...common, ...h.flood, outcome: h.outcome };
    case 'brute':
      return { ...common, ...h.brute, barricade: h.barricade, tags: h.tags, outcome: h.outcome };
    case 'sage':
      return {
        ...common, ...snap.sage, name: h.name, tier: h.tier, dreadRadius: h.dreadRadius,
        impCount: h.impCount, quotas: h.quotas, wards: h.wards, placements: h.placements,
        banish: h.banish, cast: h.cast, stoned: h.stoned,
      };
    case 'llorona': {
      // Public view only: the ritual, circle and ghost. No lies, no Sanity, no hold ids (snap has no viewer).
      const rite = h.ritual ?? {};
      return {
        ...common, stage: rite.stage, step: rite.step, attemptId: rite.attemptId, callerId: rite.callerId,
        creditMs: rite.creditMs, durationMs: rite.durationMs, intensity: rite.intensity, circle: rite.circle,
        keepsake: rite.keepsake, mirrorNodeId: rite.mirrorNodeId, shadowCount: h.shadowCount,
        verse: rite.verse, stages: rite.stages, surge: rite.surge,
        llorona: snap.llorona, outcome: snap.llorona?.outcome,
      };
    }
    case 'leviathan':
      // Public view only: anchors, coil denial, boss and seal progress. The crush schedule never leaves the Director.
      return {
        ...common, partyN: h.partyN, soloAdaptations: h.soloAdaptations, sealsRequired: h.sealsRequired,
        anchors: h.anchors, seals: h.seals, deniedNode: h.deniedNode, sealsOpen: h.sealsOpen,
        clearsDone: h.clearsDone, clearsNeeded: h.clearsNeeded, clearDurationMs: h.clearDurationMs,
        coilRemainingMs: h.coilRemainingMs, tells: h.tells, boss: h.boss, outcome: h.boss?.outcome,
      };
    case 'hunter':
      // Public view only: the hunter's node appears inside `hunter` only while a valid mirror hold stands. The noise
      // table, ping, Director node and the next-target computation are server-private and never reach this projection.
      return {
        ...common, soloRule: h.soloRule, mirrorOpensInMs: h.mirrorOpensInMs, mirror: h.mirror, hunter: h.hunter,
        attacks: h.attacks, thaws: h.thaws, revives: h.revives, outcome: h.hunter?.outcome ?? h.outcome,
      };
    case 'darkness':
      // Public view only: anchors, the Darkness and its public cadence, and the watcher hint. Hold ids, HP, Sanity,
      // tracking and burn cooldowns are self-only and this snapshot has no viewer.
      return {
        ...common, soloRule: h.soloRule, tagLimit: h.tagLimit, nextRefillInMs: h.nextRefillInMs, anchorsActive: h.anchorsActive,
        watcherHint: h.watcherHint, anchorsRequired: h.anchorsRequired, burnedCount: h.burnedCount,
        rehearsalDone: h.rehearsalDone, anchors: h.anchors, darkness: h.darkness, attacks: h.attacks, revives: h.revives,
        outcome: h.outcome,
      };
    case 'pharaoh':
      // Public view only: torches per node, the burn slots and the Pharaoh. Inventories, hold ids and the swing clock are not.
      return {
        ...common, solo: h.solo, burnersRequired: h.burnersRequired, pharaohNode: h.pharaohNode, brazierNode: h.brazierNode,
        torchBurnMs: h.torchBurnMs, floorTorches: h.floorTorches, burn: h.burn, lighters: h.lighters, procession: h.procession,
        boss: h.boss, tells: h.tells, revives: h.revives, outcome: h.boss?.outcome,
      };
    case 'mech':
      // Public view only. The traitor appears solely once exposed or fled. The end debrief (traitorId) stays on the phones.
      return {
        ...common, impossibleSolo: h.impossibleSolo, traitorLayer: h.traitorLayer, traitor: h.traitor, mech: h.mech, core: h.core,
        watches: h.watches, defuse: h.defuse, tells: h.tells, revives: h.revives, outcome: h.mech?.outcome,
      };
    case 'hanged':
      // Public view only: the rite, the door, the lash and the ghost. Whispers live only in the possessed seat's `you`.
      return {
        ...common, ritual: h.ritual, ghost: snap.hanged, blockedEdges: h.blockedEdges, lash: h.lash,
        shadowCount: h.shadowCount, attacks: h.attacks, revives: h.revives, outcome: snap.hanged?.outcome,
      };
    case 'kraken':
      // Public view only. No roles, inventories or hold ids, and the end debrief (traitorId) stays on the phones.
      return {
        ...common, impossibleSolo: h.impossibleSolo, traitorMode: h.traitorMode, window: h.window, deniedNode: h.deniedNode,
        crush: h.crush, water: h.water, hint: h.hint, boss: h.boss, krakenRemainingMs: h.krakenRemainingMs, tells: h.tells,
        revives: h.revives, outcome: h.boss?.outcome,
      };
    case 'shoggoth':
      // Public view only. The Chosen appears in `ritual` while possessed; hallucinations live only in their viewer's `you`.
      return {
        ...common, impossibleSolo: h.impossibleSolo, quotas: h.quotas, ritual: h.ritual, shoggoth: snap.shoggoth,
        shadowCount: h.shadowCount, attacks: h.attacks, revives: h.revives, outcome: snap.shoggoth?.outcome,
      };
    case 'camazotz':
      // Public view only. Silence is a count of seats, never which; microphone proof lives only in its own seat's `you`.
      return {
        ...common, quotas: h.quotas, ritual: h.ritual, camazotz: snap.camazotz, batCount: h.batCount,
        attacks: h.attacks, revives: h.revives, outcome: snap.camazotz?.outcome,
      };
    case 'moult':
      // Public view only (the snapshot has no viewer). The Taken is named here only once the party, or a lost seat, has
      // made it public; clues and the draw live in their own seat's `you` or the server.
      return {
        ...common, soloAdaptation: h.soloAdaptation, minRetained: h.minRetained, evidence: h.evidence, vote: h.vote,
        beam: h.beam, finale: h.finale, frozen: h.frozen, beast: snap.beast, attacks: h.attacks, revives: h.revives,
        outcome: snap.beast?.outcome,
      };
    case 'star-spawn':
      // Public view only. The true card and the strike order live in the engine's Director store.
      return {
        ...common, soloHard: h.soloNotice === 'solo: hard', quotas: h.quotas, countdownRemainingMs: h.countdownRemainingMs,
        sky: h.sky, lamps: h.lamps, cards: h.cards, ritual: h.ritual, starSpawn: snap.starSpawn, huskCount: h.huskCount,
        attacks: h.attacks, revives: h.revives, outcome: snap.starSpawn?.outcome,
      };
    case 'lamp': {
      // Public view only. Notebooks, offers and the voice rule live in each seat's `you`. The end-of-run answer is a
      // phone debrief and stays off the shared screen. The Smoke cannot be struck, so no health leaves for a bar.
      const { answer: _answer, ...wish } = h.wish ?? {};
      return {
        ...common, soloHard: h.soloNotice === 'solo: hard', name: h.name, wish,
        smoke: { nodeId: snap.smoke?.nodeId, outcome: snap.smoke?.outcome }, attacks: h.attacks, revives: h.revives,
        outcome: snap.smoke?.outcome,
      };
    }
    case 'deep-one':
      // Public view only. The true card and the Reader's glyphs exist only in the Reader's `you` and the Director.
      return {
        ...common, soloHard: h.soloNotice === 'solo: hard', quotas: h.quotas, ritual: h.ritual, tide: h.tide,
        deepOne: snap.deepOne, shadowCount: h.shadowCount, attacks: h.attacks, revives: h.revives, outcome: snap.deepOne?.outcome,
      };
    case 'mimic':
      // Public view only. Stillness and cooldowns are self-only and this snapshot has no viewer.
      return {
        ...common, soloHard: h.soloNotice === 'solo: hard', android: h.android, calls: h.calls, breaker: h.breaker, down: h.down,
        shutdown: h.shutdown, echo: h.echo, attacks: h.attacks, revives: h.revives, outcome: h.outcome,
      };
    case 'spitter':
      // The Spitter hides nothing but HP, wouldCut and a seat's own bell wait, which live in `you`.
      return {
        ...common, soloRule: h.soloRule, spitter: h.spitter, score: h.score, scoreNeeded: h.scoreNeeded, practiced: h.practiced,
        noise: h.noise, bell: h.bell, bellReadyInMs: h.bellReadyInMs, spit: h.spit, spitReadyInMs: h.spitReadyInMs, mark: h.mark,
        puddles: h.puddles, cutWarning: h.cutWarning, fouledCount: h.fouledCount, fouledLimit: h.fouledLimit,
        nextWaveInMs: h.nextWaveInMs, attacks: h.attacks, revives: h.revives, outcome: h.outcome,
      };
    case 'crimson-jack':
      // Public view only. The answer stays in the engine, clues in their own seat's `you`, and the chosen facing nowhere.
      return {
        ...common, soloHard: h.soloNotice === 'solo: hard', heirId: h.heirId, heirPassInMs: h.heirPassInMs, jack: snap.jack,
        rite: h.rite, door: h.door, gifts: h.gifts, stones: h.stones, attacks: h.attacks, revives: h.revives,
        outcome: snap.jack?.outcome,
      };
    case 'scarecrow':
      // Public view only. Eye flags stay in their own seat's `you`; no pose or camera direction is in any view.
      return {
        ...common, soloHard: h.soloNotice === 'solo: hard', scarecrow: h.scarecrow, gazeReadyIds: h.gazeReadyIds,
        gazeNeeded: h.gazeNeeded, attacks: h.attacks, holds: h.holds, revives: h.revives, outcome: h.scarecrow?.outcome,
      };
  }
}

const ALLOWED_HOST_ACTIONS = new Set(['begin', 'start', 'skipBreather']);

const SAFE_LOG_SUMMARY_KEYS = [
  'playerId',
  'targetId',
  'reviverId',
  'helperId',
  'witnessId',
  'by',
  'previousHost',
  'newHost',
  'itemId',
  'typeId',
  'nodeId',
  'slot',
  'wardsPlaced',
  'ventSealed',
  'doorSealed',
  'enemyId',
  'enemyKind',
  'foundCount',
  'professionId',
  'waveId',
  'waveIndex',
  'creatureId',
  'round',
  'count',
  'delivered',
  'amount',
  'damageDealt',
  'absorbed',
  'hp',
  'maxHp',
  'bossHp',
  'bossMaxHp',
  'bossHpMax',
  'sanity',
  'healed',
  'damage',
  'cost',
  'coins',
  'remainingUses',
  'usesRemaining',
  'remainingHealth',
  'dead',
  'stunned',
  'suppressed',
  'wrenchUsed',
  'defused',
  'durationMs',
  'via',
  'webReel',
  'fells',
  'source',
  'reason',
  'kind',
  'timing',
  'outcome',
  'state',
  'spotterArmed',
  'players',
  'recoveries',
  'waterLevel',
  'floodedCount',
  'lightState',
  'gameType',
  'salted',
  'poured',
  'placed',
  'hitsLanded',
  'hitsRequired',
  'silverStunned',
  'calmed',
  'silverHitsLanded',
  'silverHitsRequired',
  'dualHoldOverlapMs',
  'throwDodged',
  'tributesDelivered',
  'tributesRequired',
  'markTags',
  'maxMarkTags',
  'trueNameSpoken',
  'changelingExposed',
  'votePenalty',
  'eligibleVoterCount',
  'dualWardBanishMs',
] as const;

// Public-status redaction for the Jotunn Troll riddle: only SOLVED parts keep their prompt/answer; OPEN/LOCKED parts are
// {part,status} so /api/unified/status never lists an unanswered prompt or option set. Players still get the full OPEN part in
// their own snapshot frames.
function redactTrollStatus(status: any): any {
  if (!status || typeof status !== 'object') return status;
  const riddle = status.riddle;
  if (!riddle || !Array.isArray(riddle.parts)) return status;
  return {
    ...status,
    riddle: {
      ...riddle,
      parts: riddle.parts.map((p: any) => (p?.status === 'SOLVED' ? p : { part: p?.part, status: p?.status })),
    },
  };
}

const JoinSchema = z.object({
  type: lit('join'),
  name: z.string().max(24).optional(),
}).strict();

const RejoinSchema = z.object({
  type: lit('rejoin'),
  playerId: z.string().min(1).max(64),
  secret: z.string().min(1).max(128),
}).strict();

const PoseUpdateSchema = z.object({
  frameId: z.string().regex(/^[0-9a-f]{64}$/),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  rotation: z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]).optional(),
  trackingState: z.enum(['tracking', 'limited', 'lost']),
  timestampMs: z.number().finite(),
}).strict();

function sanitizeName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
}

function secretMatches(a: string, b: string): boolean {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function positionsFromPackage(pkg: RoomPackageV2): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = Object.create(null);
  for (const nb of pkg.nodeBindings) {
    out[nb.nodeId] = [nb.position[0], nb.position[1], nb.position[2]];
  }
  return out;
}

export interface UnifiedHauntOptions {
  /** The object detector; tests bring their own. */
  eyes?: RoomEyes;
  appRoot?: string;
  hauntType?: HauntType;
  gameType?: string;
  sumS?: number;
  roomId?: string;
  seed?: number;
  matchNonce?: number;
  roomPackage?: RoomPackageV2;
  tickMs?: number;
  rejoinTtlMs?: number;
  trackingImmunityDelayMs?: number;
  r3SupportCreatures?: boolean;
  motionBricks?: boolean;
  /** Pilot the private 2D case file in Scarecrow and Werewolf only. */
  investigation?: boolean;
  motionBricksRoot?: string;
  hiveDbPath?: string;
  hiveEnabled?: boolean;
  styleCacheDir?: string;
  poseBroadcastIntervalMs?: number;
  dedupeSnapshots?: boolean;
  maxClients?: number;
  handshakeTimeoutMs?: number;
  adminToken?: string;
  authorizeEditor?: (req: Request) => boolean;
  now?: () => number;
  onAllStop?: (event: { triggeredBy: string; reason: string; stopGeneration: number; timestamp: number }) => void;
  onResume?: (event: { resumedBy: string; stopGeneration: number; timestamp: number }) => void;
}

export interface UnifiedHauntHandle {
  readonly haunt: any;
  getHauntType: () => HauntType;
  getGameType: () => string;
  readonly gameTypeOverlay: any;
  adminToken: string;
  getRoomPackage: () => RoomPackageV2;
  /** Phones currently joined; the only party fact the public lobby endpoint gives out. */
  getPlayerCount: () => number;
  triggerUnifiedAllStop: (by: string, reason?: string, options?: { propagate?: boolean }) => { ok: boolean; stopGeneration: number };
  close: (opts?: { deferStorage?: boolean }) => void;
  closeStorage: () => void;
}

interface SessionEntry {
  playerId: string;
  name: string;
  secret: string;
  socket: Socket | null;
  goneAt: number;
  trackingState: 'tracking' | 'limited' | 'lost';
  micStatus?: MicStatus;
  look?: Look;
  starter?: string;
  lookAt?: number;
  photo?: { id: string; png: Buffer };
  face?: { id: string; jpg: Buffer };
  faceAt?: number;
  fearAt?: number;
  micAt?: number;
  hiveTelemetryAt?: number;
}

interface SocketState {
  socket: Socket;
  playerId: string;
  name: string;
  joined: boolean;
  superseded: boolean;
  lastSnap: string | null;
  stillSinceMs: number | null;
  baselineY: number | null;
  posePending?: boolean;
  /** This phone reads poses from peerHeads alone (clientCaps), so partyPoses is not sent to it. */
  peerHeadsOnly?: boolean;
  poseHistory: Array<{
    position: [number, number, number];
    rotation?: [number, number, number, number];
    timestampMs: number;
  }>;
  lastPose: {
    frameId: string;
    position: [number, number, number];
    rotation?: [number, number, number, number];
    trackingState: 'tracking' | 'limited' | 'lost';
    timestampMs: number;
    receivedAt: number;
  } | null;
}

export function registerUnifiedHaunt(
  app: Express,
  io: IoServer,
  options: UnifiedHauntOptions = {},
): UnifiedHauntHandle {
  // H02: the game namespace takes no Origin (native phones) or this host's own pages, never "null" or another site.
  io.use((socket, next) => {
    const { origin, host } = socket.handshake.headers;
    next(origin === undefined || sameOrigin(origin, host) ? undefined : new Error('Origin refused'));
  });
  const repoRoot = findRepoRoot(options.appRoot);
  const { createHaunt, ATTACK_CONFIG: minotaurAttack } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'haunt.js'));
  const { BAG_ITEMS } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'haunt-bag.js'));
  const { withNight, createNight, pickHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'haunt-night.js'));
  const { createDraculaHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'dracula-haunt.js'));
  const { createQueenHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'queen-haunt.js'));
  const { createTalosHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'talos-haunt.js'));
  const { createGolemHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'golem-haunt.js'));
  const { createDrownedHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'drowned-haunt.js'));
  const { createClownHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'clown-haunt.js'));
  const { createWerewolfHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'werewolf-haunt.js'));
  const { createCerberusHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'cerberus-haunt.js'));
  const { createFairyHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'fairy-haunt.js'));
  const { createDemonHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'demon-haunt.js'));
  const { createTrollHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'troll-haunt.js'));
  const wave13Factories = {
    guardian: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'guardian-haunt.js')).createGuardianHaunt,
    flood: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'flood-haunt.js')).createFloodHaunt,
    brute: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'brute-haunt.js')).createBruteHaunt,
    sage: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'sage-haunt.js')).createSageHaunt,
    llorona: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'llorona-haunt.js')).createLloronaHaunt,
    leviathan: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'leviathan-haunt.js')).createLeviathanHaunt,
    hunter: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'hunter-haunt.js')).createHunterHaunt,
    darkness: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'darkness-haunt.js')).createDarknessHaunt,
    pharaoh: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'pharaoh-haunt.js')).createPharaohHaunt,
    mech: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'mech-haunt.js')).createMechHaunt,
    hanged: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'hanged-haunt.js')).createHangedHaunt,
    kraken: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'kraken-haunt.js')).createKrakenHaunt,
    shoggoth: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'shoggoth-haunt.js')).createShoggothHaunt,
    camazotz: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'camazotz-haunt.js')).createCamazotzHaunt,
    moult: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'moult-haunt.js')).createMoultHaunt,
    'star-spawn': require(join(repoRoot, 'gameplay-dev', 'minotaur', 'star-spawn-haunt.js')).createStarSpawnHaunt,
    lamp: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'lamp-haunt.js')).createLampHaunt,
    'deep-one': require(join(repoRoot, 'gameplay-dev', 'minotaur', 'deep-one-haunt.js')).createDeepOneHaunt,
    mimic: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'mimic-haunt.js')).createMimicHaunt,
    spitter: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'spitter-haunt.js')).createSpitterHaunt,
    'crimson-jack': require(join(repoRoot, 'gameplay-dev', 'minotaur', 'crimson-jack-haunt.js')).createCrimsonJackHaunt,
    scarecrow: require(join(repoRoot, 'gameplay-dev', 'minotaur', 'scarecrow-haunt.js')).createScarecrowHaunt,
  } satisfies Record<Wave13Type, (opts: any) => any>;
  const {
    GAME_TYPES,
    DEFAULT_HAUNT_GAME_TYPE,
    RED_LIGHT_MOVE_SPEED_MPS,
    resolveGameType,
    createGameTypeOverlay,
  } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'game-types.js'));
  const contract = require(join(repoRoot, 'gameplay-dev', 'minotaur-scene', 'sandbox', 'contract.cjs'));

  const initialHauntType: HauntType = options.hauntType ?? 'minotaur';
  if (!AVAILABLE_HAUNTS.includes(initialHauntType)) {
    throw new Error(`Invalid startup options.hauntType: ${String(options.hauntType)}`);
  }

  const now = options.now ?? Date.now;
  const tickMs = Number.isFinite(options.tickMs) && (options.tickMs as number) > 0 ? (options.tickMs as number) : 100;
  function rejoinTtlMs(): number {
    if (Number.isFinite(options.rejoinTtlMs) && (options.rejoinTtlMs as number) >= 0) return options.rejoinTtlMs as number;
    return isWave13(hauntType) ? WAVE13_REJOIN_TTL_MS : DEFAULT_REJOIN_TTL_MS;
  }
  const maxClients = Number.isInteger(options.maxClients) && (options.maxClients as number) > 0 ? (options.maxClients as number) : DEFAULT_MAX_CLIENTS;
  const poseBroadcastIntervalMs =
    Number.isFinite(options.poseBroadcastIntervalMs) && (options.poseBroadcastIntervalMs as number) >= 0
      ? (options.poseBroadcastIntervalMs as number)
      : DEFAULT_POSE_BROADCAST_INTERVAL_MS;
  const dedupeSnapshots = options.dedupeSnapshots !== false;
  const handshakeTimeoutMs =
    Number.isFinite(options.handshakeTimeoutMs) && (options.handshakeTimeoutMs as number) > 0
      ? (options.handshakeTimeoutMs as number)
      : 10000;
  const adminToken = options.adminToken ?? crypto.randomBytes(24).toString('hex');

  const defaultLayout = contract.layouts.find((l: any) => l.roomId === (options.roomId ?? 'minotaur-room-a')) ?? contract.layouts[0];
  let activePackage: RoomPackageV2 = options.roomPackage
    ? validateRoomPackageV2(options.roomPackage)
    : roomPackageV2FromSandboxLayout(defaultLayout);

  // Where monsters and cabinets have room in the floor that was walked. Null: nobody measured it.
  let space: WalkedSpace | null = null;

  // Whole-house floor plan, architectural placement rules, 30-style packs & HIVE v4 Mind.
  const hiveEnabled = options.hiveEnabled ?? process.env.HAUNT_HIVE_MIND !== '0';
  const hiveProfileKey = `room:${activePackage.roomId}`;
  const hiveStore = new HiveStore(options.hiveDbPath ?? ':memory:');
  const hiveTelemetry = new HiveTelemetryCollector();
  const slmRunner = new SlmRunner();
  const nemesisDirector = new NemesisDirector(hiveStore, slmRunner, hiveProfileKey);
  let houseSessionId = `house-${activePackage.roomId}-${crypto.randomBytes(6).toString('hex')}`;
  let votedStyleId: string | undefined;
  let votedOverrideTier = false;
  let voteSeq = 0;
  let hiveIntermissionSeq = 0;
  let hiveIntermissionInFlight = false;
  let hiveDisposed = false;
  let hiveStorageClosed = false;
  let lastIntermissionSummary: RoundTelemetrySummary | null = null;
  let lastRecordedSurvivalPhase: string | null = null;
  let lastManualHiveAt = 0;
  let hiveFlushTimer: ReturnType<typeof setTimeout> | null = null;
  let hiveFlushTargetRound: number | null = null;
  let pendingIntermissionRound: number | null = null;
  let hiveInFlightDeterministicRound: number | null = null;
  const finalFlushUsedRounds = new Map<string, Set<number>>();
  const clearHiveFlushTimer = (): void => {
    if (hiveFlushTimer) {
      clearTimeout(hiveFlushTimer);
      hiveFlushTimer = null;
      hiveFlushTargetRound = null;
    }
  };

  const clampedBoundsFromPackage = (pkg: RoomPackageV2): { min: XZ; max: XZ } => {
    const clamp25 = (v: number) => Math.max(-25, Math.min(25, v));
    let x0 = clamp25(pkg.bounds.min[0]);
    let x1 = clamp25(pkg.bounds.max[0]);
    let z0 = clamp25(pkg.bounds.min[2]);
    let z1 = clamp25(pkg.bounds.max[2]);
    if (x1 - x0 < 1.6) {
      const mx = (x0 + x1) * 0.5;
      x0 = clamp25(mx - 0.8);
      x1 = clamp25(mx + 0.8);
    }
    if (z1 - z0 < 1.6) {
      const mz = (z0 + z1) * 0.5;
      z0 = clamp25(mz - 0.8);
      z1 = clamp25(mz + 0.8);
    }
    if (x0 >= x1) { x0 = -2; x1 = 2; }
    if (z0 >= z1) { z0 = -2; z1 = 2; }
    return { min: [x0, z0], max: [x1, z1] };
  };

  const initialClamped = clampedBoundsFromPackage(activePackage);
  let housePlan: HouseFloorPlan = buildHouseFloorPlan({
    sessionId: houseSessionId,
    roomId: activePackage.roomId,
    frameId: activePackage.frameId,
    min: initialClamped.min,
    max: initialClamped.max,
  });
  let housePlacements: HousePlacement[] = solveHousePlacements(housePlan, {
    seed: Number.isInteger(options.seed) ? (options.seed as number) : 42,
    styleTags: getWallStyleById(nemesisDirector.getActiveStyleId())?.tags ?? [],
  });
  hiveStore.saveHouseSession(housePlan);

  app.use(
    createStyleRoutes({
      cacheDir: options.styleCacheDir,
      customAssetsDir: join(repoRoot, 'assets', 'styles'),
    }),
  );

  function emitToJoined(event: string, payload: unknown): void {
    for (const c of clients.values()) {
      if (c.joined && !c.superseded && c.socket.connected) {
        c.socket.emit(event, payload);
      }
    }
  }

  function noteOrigin(_req: Request): string | undefined {
    // Emit relative `/styles/<slug>/` URLs so unauthenticated or localhost requests never poison phone URLs.
    return undefined;
  }

  function applyHousePatch(patch: ReturnType<NemesisDirector['buildInitialRoundPatch']>): void {
    const style = getWallStyleById(patch.wall_mutation.active_style_id);
    const sealedPortalId = patch.wall_mutation.sealed_portal_id ?? null;
    if (patch.wall_mutation.seal_false_doorway && sealedPortalId && housePlan.portals.some((p) => p.portalId === sealedPortalId)) {
      housePlan = {
        ...housePlan,
        portals: housePlan.portals.map((p) => ({
          ...p,
          sealedFalseDoorway: p.portalId === sealedPortalId,
        })),
      };
    } else if (housePlan.portals.some((p) => p.sealedFalseDoorway)) {
      housePlan = {
        ...housePlan,
        portals: housePlan.portals.map((p) => ({ ...p, sealedFalseDoorway: false })),
      };
    }
    housePlacements = solveHousePlacements(housePlan, {
      seed: (Number.isInteger(options.seed) ? (options.seed as number) : 42) + patch.wall_mutation.round_number,
      styleTags: style?.tags ?? [],
      sealFalseDoorway: patch.wall_mutation.seal_false_doorway,
    });
    emitToJoined('hiveMutationPatch', patch);
  }

  function runHiveIntermission(
    targetRound: number,
    originUrl?: string,
    signal?: AbortSignal,
    opts?: {
      reuseSummary?: RoundTelemetrySummary;
      skipMasteryUpdate?: boolean;
      deterministicOnly?: boolean;
      styleIdOverride?: string;
      overrideTierOverride?: boolean;
    },
  ): Promise<ReturnType<NemesisDirector['buildInitialRoundPatch']> | null> {
    if (!hiveEnabled || hiveDisposed || hiveStorageClosed) return Promise.resolve(null);
    const seq = ++hiveIntermissionSeq;
    hiveIntermissionInFlight = true;
    hiveInFlightDeterministicRound = opts?.deterministicOnly ? targetRound : null;
    const summary = opts?.reuseSummary ?? hiveTelemetry.summarizeRoundTelemetry(nemesisDirector.getRunRound(), housePlan);
    if (!opts?.reuseSummary) {
      lastIntermissionSummary = summary;
    }
    const hasDirectStyle = opts?.styleIdOverride !== undefined;
    const chosenVote = hasDirectStyle ? opts.styleIdOverride : votedStyleId;
    const chosenOverride = hasDirectStyle ? Boolean(opts.overrideTierOverride) : votedOverrideTier;
    const capturedVoteSeq = voteSeq;
    return nemesisDirector
      .runIntermissionPipeline({
        roundNumber: targetRound,
        plan: housePlan,
        summary,
        hauntType,
        baseOriginUrl: originUrl,
        kidMode: Boolean(night.kid),
        playerCount: Math.max(1, [...sessions.values()].filter((s) => s.socket?.connected).length),
        votedStyleId: chosenVote,
        overrideStyleTier: chosenOverride,
        deterministicOnly: opts?.deterministicOnly,
        applyMasteryUpdate: !opts?.skipMasteryUpdate,
        signal,
        isDisposed: () => hiveDisposed || hiveStorageClosed,
      })
      .then((patch) => {
        if (patch && !hiveDisposed && !hiveStorageClosed && seq === hiveIntermissionSeq) {
          if (!hasDirectStyle && voteSeq === capturedVoteSeq) {
            votedStyleId = undefined;
            votedOverrideTier = false;
          }
          if (!opts?.reuseSummary) {
            hiveTelemetry.resetRound(targetRound);
          }
          if (pendingIntermissionRound !== null && patch.wall_mutation.round_number >= pendingIntermissionRound) {
            pendingIntermissionRound = null;
          }
          const finalPatch = Boolean(night.kid)
            ? (nemesisDirector.reAuditActivePatch(hauntType, true) ?? patch)
            : patch;
          applyHousePatch(finalPatch);
        }
        return patch;
      })
      .catch((err) => {
        if (!hiveDisposed && !signal?.aborted) {
          console.error('[HiveMind] intermission error:', err);
        }
        return null;
      })
      .finally(() => {
        if (seq === hiveIntermissionSeq) {
          hiveIntermissionInFlight = false;
          hiveInFlightDeterministicRound = null;
        }
      });
  }

  function handleSkipBreather(): void {
    director?.skip();
    if (!hiveEnabled || hiveDisposed) return;
    const target =
      hiveFlushTargetRound ??
      pendingIntermissionRound ??
      (lastHivePhase === 'BREATHER_1' ? 2 : lastHivePhase === 'BREATHER_2' ? 3 : null);
    if (target !== null && nemesisDirector.getRunRound() < target && hiveInFlightDeterministicRound !== target) {
      clearHiveFlushTimer();
      nemesisDirector.abortPending();
      void runHiveIntermission(target, undefined, undefined, { deterministicOnly: true });
    }
  }

  const hauntRoomId = contract.layouts.some((l: any) => l.roomId === activePackage.roomId)
    ? activePackage.roomId
    : defaultLayout.roomId;

  // The bag brings the shop with it: Minotaur and Demon have their own, every other engine gets the shared one.
  // The night around it keeps coins and XP while engines come and go. In memory only.
  let night = createNight();
  const createHauntInstance = (type: HauntType) =>
    withNight(createBareHaunt(type), type, {
      seed: Number.isInteger(options.seed) ? options.seed : crypto.randomInt(1, 2 ** 31),
      boxPlaces: () => (space ? space.items.slice(0, space.budget.items).map((s) => s.nodeId) : []),
      night, clock: now, onLights: () => Boolean(atmosphere.trigger('flicker', now())),
    });
  // Belief, job and starting item from the card, told to the engine whenever a seat or a card is new.
  const packBag = (target: any, s: SessionEntry) =>
    s.look && target.setLoadout(s.playerId, { belief: s.look.belief, profession: s.look.profession, starter: s.starter });
  function createBareHaunt(type: HauntType) {
    const baseOpts = {
      roomId: hauntRoomId,
      seed: Number.isInteger(options.seed) ? options.seed : 1,
      startAt: now(),
      positions: positionsFromPackage(activePackage),
      enemyCap: () => space?.budget.enemies ?? Infinity,
      ...(options.trackingImmunityDelayMs !== undefined ? { trackingImmunityDelayMs: options.trackingImmunityDelayMs } : {}),
    };
    if (type === 'dracula') {
      return createDraculaHaunt(baseOpts);
    }
    if (type === 'queen') {
      return createQueenHaunt(baseOpts);
    }
    if (type === 'talos') {
      return createTalosHaunt(baseOpts);
    }
    if (type === 'golem') {
      return createGolemHaunt(baseOpts);
    }
    if (type === 'drowned') {
      return createDrownedHaunt(baseOpts);
    }
    if (type === 'clown') {
      return createClownHaunt(baseOpts);
    }
    if (type === 'werewolf') {
      return createWerewolfHaunt(baseOpts);
    }
    if (type === 'cerberus') {
      return createCerberusHaunt(baseOpts);
    }
    if (isWave13(type) || type === 'fairy' || type === 'demon' || type === 'troll') {
      // A fresh private draw on creation and each lobby switch. Tests may inject a known nonce.
      const matchNonce = Number.isInteger(options.matchNonce)
        ? (options.matchNonce as number)
        : crypto.randomInt(1, 0x7fffffff);
      const opts = { ...baseOpts, matchNonce };
      if (type === 'fairy') return createFairyHaunt(opts);
      if (type === 'demon') return createDemonHaunt(opts);
      if (type === 'troll') return createTrollHaunt(opts);
      const instance = wave13Factories[type](opts);
      // Restoring a server-private checkpoint must not burn the time the server was offline.
      const restore = instance.restore;
      instance.restore = (checkpoint: unknown, realNow = now()) => restore(checkpoint, realNow);
      return instance;
    }
    return createHaunt({
      ...baseOpts,
      ...(options.r3SupportCreatures !== undefined ? { r3SupportCreatures: options.r3SupportCreatures } : {}),
    });
  }

  let hauntType: HauntType = initialHauntType;
  // 'math': the party's things choose the haunt when the host begins. 'host': somebody chose it in the console.
  let pickMode: 'math' | 'host' = options.hauntType ? 'host' : 'math';
  let lastPick: any = null;
  let haunt = createHauntInstance(hauntType);
  let lastHivePhase: string = haunt.getPhase();
  let lastHiveKidMode = Boolean(night.kid);
  function syncHiveKidMode(): void {
    const kid = Boolean(night.kid);
    if (kid === lastHiveKidMode) return;
    lastHiveKidMode = kid;
    if (!hiveEnabled || hiveDisposed || hiveStorageClosed || !kid) return;
    if (votedStyleId) {
      const vs = getWallStyleById(votedStyleId);
      const phase = haunt.getPhase();
      const maxKidTier = phase === 'LOBBY' || phase === 'FAILED' ? 1 : 2;
      if (vs && (vs.tier > maxKidTier || vs.tags.includes('body_horror'))) {
        votedStyleId = undefined;
        votedOverrideTier = false;
        voteSeq += 1;
      }
    }
    if (hiveIntermissionInFlight) {
      hiveIntermissionSeq += 1;
      nemesisDirector.abortPending();
      hiveIntermissionInFlight = false;
      hiveInFlightDeterministicRound = null;
    }
    const sanitized = nemesisDirector.reAuditActivePatch(hauntType, true);
    if (sanitized) {
      applyHousePatch(sanitized);
    } else {
      applyHousePatch(nemesisDirector.buildSafeResetPatch(hauntType, true));
    }
  }
  function syncHivePhase(): void {
    syncHiveKidMode();
    const phase = haunt.getPhase();
    if (phase === lastHivePhase) return;
    const prev = lastHivePhase;
    lastHivePhase = phase;
    if (!hiveEnabled || hiveDisposed || hiveStorageClosed) return;
    if (prev === 'LOBBY' && phase === 'PREP') {
      clearHiveFlushTimer();
      finalFlushUsedRounds.clear();
      pendingIntermissionRound = null;
      hiveInFlightDeterministicRound = null;
      nemesisDirector.abortPending();
      hiveIntermissionSeq += 1;
      hiveIntermissionInFlight = false;
      lastRecordedSurvivalPhase = null;
      hiveTelemetry.resetRound(1);
      const chosenVote = votedStyleId;
      const chosenOverride = votedOverrideTier;
      votedStyleId = undefined;
      votedOverrideTier = false;
      voteSeq += 1;
      const patch = nemesisDirector.buildInitialRoundPatch(housePlan, undefined, hauntType, Boolean(night.kid), chosenVote, chosenOverride);
      applyHousePatch(patch);
    } else if (phase === 'BREATHER_1' && prev === 'R1') {
      nemesisDirector.recordRoundSurvival(true);
      lastRecordedSurvivalPhase = 'R1';
      pendingIntermissionRound = 2;
      clearHiveFlushTimer();
      hiveFlushTargetRound = 2;
      hiveFlushTimer = setTimeout(() => {
        hiveFlushTimer = null;
        hiveFlushTargetRound = null;
        void runHiveIntermission(2);
      }, 250);
    } else if (phase === 'BREATHER_2' && prev === 'R2') {
      nemesisDirector.recordRoundSurvival(true);
      lastRecordedSurvivalPhase = 'R2';
      pendingIntermissionRound = 3;
      clearHiveFlushTimer();
      hiveFlushTargetRound = 3;
      hiveFlushTimer = setTimeout(() => {
        hiveFlushTimer = null;
        hiveFlushTargetRound = null;
        void runHiveIntermission(3);
      }, 250);
    } else if (
      prev === 'STOPPED' &&
      (phase === 'BREATHER_1' || phase === 'BREATHER_2') &&
      pendingIntermissionRound !== null &&
      nemesisDirector.getRunRound() < pendingIntermissionRound &&
      !hiveIntermissionInFlight &&
      !hiveFlushTimer
    ) {
      const target = pendingIntermissionRound;
      hiveFlushTargetRound = target;
      hiveFlushTimer = setTimeout(() => {
        hiveFlushTimer = null;
        hiveFlushTargetRound = null;
        void runHiveIntermission(target);
      }, 250);
    } else if (phase === 'R1' || phase === 'R2' || phase === 'R3') {
      const target = pendingIntermissionRound ?? (phase === 'R2' ? 2 : phase === 'R3' ? 3 : 1);
      const needsCommit =
        hiveFlushTimer !== null ||
        hiveIntermissionInFlight ||
        (pendingIntermissionRound !== null && nemesisDirector.getRunRound() < pendingIntermissionRound);
      if (needsCommit && hiveInFlightDeterministicRound !== target) {
        clearHiveFlushTimer();
        nemesisDirector.abortPending();
        void runHiveIntermission(target, undefined, undefined, { deterministicOnly: true });
      }
    } else if (phase === 'COMPLETE' && prev !== 'COMPLETE') {
      clearHiveFlushTimer();
      pendingIntermissionRound = null;
      if (lastRecordedSurvivalPhase !== 'R3') {
        nemesisDirector.recordRoundSurvival(true);
        lastRecordedSurvivalPhase = 'R3';
      }
    } else if (phase === 'FAILED' && prev !== 'FAILED') {
      clearHiveFlushTimer();
      finalFlushUsedRounds.clear();
      pendingIntermissionRound = null;
      hiveInFlightDeterministicRound = null;
      nemesisDirector.abortPending();
      hiveIntermissionSeq += 1;
      hiveIntermissionInFlight = false;
      lastRecordedSurvivalPhase = null;
      hiveTelemetry.resetRound(1);
      votedStyleId = undefined;
      votedOverrideTier = false;
      voteSeq += 1;
      nemesisDirector.recordRoundSurvival(false);
      applyHousePatch(nemesisDirector.buildSafeResetPatch(hauntType, Boolean(night.kid)));
    } else if (phase === 'LOBBY' && prev !== 'LOBBY') {
      clearHiveFlushTimer();
      finalFlushUsedRounds.clear();
      pendingIntermissionRound = null;
      hiveInFlightDeterministicRound = null;
      nemesisDirector.abortPending();
      hiveIntermissionSeq += 1;
      hiveIntermissionInFlight = false;
      lastRecordedSurvivalPhase = null;
      hiveTelemetry.resetRound(1);
      votedStyleId = undefined;
      votedOverrideTier = false;
      voteSeq += 1;
    }
  }
  // Stop generations belong to one engine. A lobby switch may recreate even the same scenario at generation zero.
  let hauntRevision = 1;
  const casesEnabled = options.investigation ?? (process.env.HAUNT_INVESTIGATION !== '0');
  const swarmEnabled = process.env.HAUNT_SWARM === '1';
  const directorEnabled = process.env.HAUNT_DIRECTOR === '1';
  const usedEchoes = new Set<string>(); // Rotate across matches for the lifetime of this host.
  let director: CaseDirector | undefined;
  let planRevision = crypto.randomInt(1, 0x40000000);
  let swarm: { round: string; start: number; seed: number } | undefined;
  function newCaseFile() {
    director?.dispose();
    const enabled = casesEnabled && (directorEnabled || options.investigation === true || process.env.HAUNT_CASE_FILE === '1' ||
      hauntType === 'scarecrow' || hauntType === 'werewolf');
    director = directorEnabled && enabled
      ? new CaseDirector(hauntType, () => ++planRevision, undefined,
          process.env.HAUNT_GENERATE === '1' ? puzzle => { caseFile = puzzle; } : undefined, usedEchoes) : undefined;
    swarm = undefined;
    return enabled ? investigationFor(hauntType) : undefined;
  }
  let caseFile = newCaseFile();

  // Gate both new jobs and late replies. A 2D break must not spend the host's pose budget.
  function pauseMonsterPoses(): boolean {
    const phase = haunt.getPhase();
    return haunt.isHostPaused() || phase === 'STOPPED' ||
      (!!caseFile && (phase === 'BREATHER_1' || phase === 'BREATHER_2'));
  }

  // Reject work that outlived a fast skip, STOP/resume, or same-scenario rematch.
  function poseScope(): string {
    return [hauntRevision, activePackage.mapRevision, haunt.getPhase(), getHauntStopGeneration()].join(':');
  }

  const gore = process.env.HAUNT_GORE === '1' ? createGoreBridge(io,
    () => !night.kid && !haunt.isHostPaused() && ['R1','R2','R3'].includes(haunt.getPhase()) && joinedClientsCount()>0
      ? poseScope() : null,
    () => [...sessions.values()].flatMap(s=>s.socket?.connected ? [s.socket] : []),
    (type: string) => {
      const ph = haunt.getPhase();
      if (hiveEnabled && (ph === 'R1' || ph === 'R2' || ph === 'R3')) {
        hiveTelemetry.observeGore(type, now());
      }
    }) : undefined;

  const motionBricks = new MotionBricksBridge({
    enabled: options.motionBricks,
    motionBricksRoot: options.motionBricksRoot,
    onPacket: (packet, tag) => {
      if (pauseMonsterPoses() || tag !== poseScope()) return;
      io.emit('monsterPoses', packet);
    },
  });

  function collectActiveMonstersForMotionBricks(): MonsterMotionInput[] {
    const hostId = haunt.getHost?.() ?? null;
    const snap = isWave13(hauntType) ? haunt.getSnapshot?.(null) : (hostId ? haunt.getSnapshot?.(hostId) : haunt.getSnapshot?.(null));
    const phase = String(snap?.phase ?? snap?.haunt?.phase ?? '');
    if (!snap || phase === 'STOPPED' || phase === 'LOBBY' || phase === 'END') return [];
    const nodePos = new Map<string, [number, number, number]>();
    for (const nb of activePackage.nodeBindings) nodePos.set(nb.nodeId, nb.position);

    // Choose target focus from nearest player node (safe across Wave 13+ raw-pose privacy too).
    const playerSpots: Array<[number, number, number]> = [];
    const snapPlayers: Array<{ id?: string; nodeId?: string }> = Array.isArray(snap.players) ? snap.players : [];
    for (const sp of snapPlayers) {
      if (sp?.nodeId && nodePos.has(sp.nodeId)) playerSpots.push(nodePos.get(sp.nodeId)!);
    }
    const nearestPlayer = (p: [number, number, number]): [number, number, number] => {
      if (playerSpots.length === 0) return [p[0], p[1], p[2] + 1.5];
      let best = playerSpots[0]!;
      let bestD = Infinity;
      for (const s of playerSpots) {
        const dx = s[0] - p[0], dz = s[2] - p[2];
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = s; }
      }
      return best;
    };

    const out: MonsterMotionInput[] = [];
    const h = snap.haunt ?? {};
    const boss = h.boss ?? h[hauntType] ?? h.android ?? h.scarecrow ?? h.jack ?? h.spirit ?? h.monster ?? snap.creature ?? null;
    const bossNode = boss?.nodeId;
    if (typeof bossNode === 'string' && nodePos.has(bossNode)) {
      const pos = nodePos.get(bossNode)!;
      const stunned = Boolean(boss.suppressed || boss.fallen || boss.silverStunned || boss.empShutdown || boss.frozen || boss.fall || (typeof boss.suppressedRemainingMs === 'number' && boss.suppressedRemainingMs > 0));
      const alert = Boolean(boss.charging || boss.chargingAt || boss.state === 'CHARGE' || boss.state === 'STRIKE' || boss.state === 'HUNT');
      out.push({
        id: 'boss',
        key: hauntType,
        position: pos,
        targetPosition: nearestPlayer(pos),
        stunned,
        alert,
        style: stunned ? 'stunned' : alert ? 'lunge' : 'stalk',
      });
    }
    const enemies = Array.isArray(h.enemies) ? h.enemies : (Array.isArray(h.creatures) ? h.creatures : []);
    // Prioritize the boss. Simultaneous SOMA generations for three actors
    // exceeded the phone's 450 ms live-pose timeout in the Case File pilot.
    const liveLimit = caseFile ? 1 : 6;
    for (const e of enemies) {
      if (out.length >= liveLimit) break;
      if (!e || e.alive === false || typeof e.id !== 'string' || typeof e.nodeId !== 'string') continue;
      const pos = nodePos.get(e.nodeId);
      if (!pos) continue;
      const stunned = typeof e.stunnedMs === 'number' && e.stunnedMs > 0;
      out.push({
        id: e.id,
        key: typeof e.kind === 'string' && e.kind ? e.kind : 'm-zombie',
        position: pos,
        targetPosition: nearestPlayer(pos),
        stunned,
        alert: false,
        style: stunned ? 'stunned' : 'shamble',
      });
    }
    return out;
  }

  let requestedGameType: string =
    typeof options.gameType === 'string' && options.gameType.trim()
      ? options.gameType.trim().toLowerCase()
      : 'default';
  let requestedSumS: number = Number.isFinite(options.sumS) ? Math.trunc(options.sumS as number) : 0;

  function resolveActiveGameType(
    reqType: string,
    targetHauntType: HauntType,
    playerCount: number,
    sumS: number,
  ) {
    return resolveGameType({
      requestedGameType: reqType === 'default' ? undefined : reqType,
      hauntType: targetHauntType,
      playerCount: Math.max(1, playerCount),
      sumS,
      allowSoloFallback: true,
    });
  }

  let gameTypeResolution = resolveActiveGameType(requestedGameType, hauntType, 1, requestedSumS);
  const overlayLog: Array<Record<string, unknown>> = [];

  // Wave 13 overlay clocks follow the authoritative simulation through stop, host loss and restore.
  function overlayTime(real: number): number {
    return isWave13(hauntType) ? haunt.getNow() : real;
  }

  function buildGameTypeOverlay(resolution: any, targetHauntType: HauntType, playerCount: number, sumS: number, atMs: number, playerIds: string[] = []) {
    const matchNonce = Number.isInteger(options.matchNonce)
      ? (options.matchNonce as number)
      : crypto.randomInt(1, 0x7fffffff);
    return createGameTypeOverlay({
      graph: getHauntGraph(),
      gameType: resolution.gameTypeId,
      hauntType: targetHauntType,
      playerCount: Math.max(1, playerCount),
      sumS,
      walkLog: resolution.walkLog,
      enforcePlayerGate: false,
      allowSoloFallback: true,
      seed: Number.isInteger(options.seed) ? options.seed : 1,
      matchNonce,
      nowMs: overlayTime(atMs),
      playerIds,
    });
  }

  function getHauntGraph() {
    return typeof haunt.getGraph === 'function' ? haunt.getGraph() : haunt.engine.getGraph();
  }

  let gameTypeOverlay = buildGameTypeOverlay(gameTypeResolution, hauntType, 1, requestedSumS, now());

  function getHauntStopGeneration(): number {
    return typeof haunt.getStopGeneration === 'function'
      ? haunt.getStopGeneration()
      : haunt.engine._state.stopGeneration;
  }

  function getHauntPlayerNodeId(playerId: string): string | null {
    if (haunt.engine?._state?.players) {
      return haunt.engine._state.players.get(playerId)?.nodeId ?? null;
    }
    const snap = haunt.getSnapshot(playerId);
    return typeof snap?.you?.nodeId === 'string' ? snap.you.nodeId : null;
  }

  // Partial non-forbidden bindings are permitted (e.g., compact rooms with fewer detected landmarks);
  // unknown graph nodeIds and all forbidden graph nodes (forbidden=true, enterRadiusMeters>=1.0m) are strictly enforced.
  function validateBindingsAgainstGraph(pkg: RoomPackageV2): string | null {
    const graph = getHauntGraph();
    const byId = new Map(pkg.nodeBindings.map((nb) => [nb.nodeId, nb]));
    for (const nb of pkg.nodeBindings) {
      const gNode = graph.get(nb.nodeId);
      if (!gNode) return `Unknown graph nodeId: ${nb.nodeId}`;
      if (gNode.forbidden && !nb.forbidden) {
        return `Cannot mark forbidden graph node ${nb.nodeId} as non-forbidden`;
      }
    }
    for (const [nodeId, gNode] of graph.entries()) {
      if (!gNode.forbidden) continue;
      const nb = byId.get(nodeId);
      if (!nb) return `Missing required forbidden graph node binding: ${nodeId}`;
      if (!nb.forbidden) return `Cannot mark forbidden graph node ${nodeId} as non-forbidden`;
      if (nb.enterRadiusMeters < 1.0) {
        return `Forbidden graph node ${nodeId} enterRadiusMeters must be >= 1.0m`;
      }
    }
    return null;
  }

  if (options.roomPackage) {
    const startupGraphError = validateBindingsAgainstGraph(activePackage);
    if (startupGraphError) {
      throw new Error(`Invalid startup options.roomPackage: ${startupGraphError}`);
    }
  }

  let clientCounter = 0;
  let internalCmdCounter = 0;
  const internalNamespace = crypto.randomBytes(12).toString('hex');
  function internalCommandId(source: string): string {
    // A phone using "pose-1" must never consume the host's move by replaying a cached result.
    const id = `${source}-${++internalCmdCounter}`;
    return isWave13(hauntType) ? `${internalNamespace}-${id}` : id;
  }
  let lastPoseBroadcastAt = 0;
  let poseDirty = false;
  let poseBroadcastTimer: NodeJS.Timeout | null = null;

  const clients = new Map<Socket, SocketState>();
  const sessions = new Map<string, SessionEntry>();

  function emitFrame(socket: Socket, payload: unknown): void {
    if (!socket.connected) return;
    socket.emit('frame', JSON.stringify(payload));
  }

  function sendError(socket: Socket, code: string, message: string, commandId?: string): void {
    // Echo commandId on command errors so a client can tell which of its in-flight commands failed.
    emitFrame(socket, commandId ? { type: 'error', code, message, commandId } : { type: 'error', code, message });
    const issuer = clients.get(socket);
    if (commandId && issuer && isWave13(hauntType) && code !== 'INTERNAL') sendSnapshot(issuer, true);
  }

  function syncOverlayPlayers(t: number = now()): void {
    t = overlayTime(t);
    const refPlayerId: string | null = haunt.getHost() ?? (sessions.keys().next().value ?? null);
    if (!refPlayerId) {
      gameTypeOverlay.syncPlayers([], t);
      return;
    }
    const snap = haunt.getSnapshot(isWave13(hauntType) ? null : refPlayerId);
    if (Array.isArray(snap?.players)) {
      gameTypeOverlay.syncPlayers(
        snap.players.map((p: any) => ({
          id: p.id,
          nodeId: p.nodeId ?? 'hall',
          connected: Boolean(p.connected),
          downed: Boolean(p.downed),
          trackingState: p.trackingState ?? sessions.get(p.id)?.trackingState ?? 'tracking',
        })),
        t,
      );
    }
  }

  function rebuildGameTypeOverlay(t: number = now()): void {
    const count = Math.max(1, sessions.size);
    gameTypeResolution = resolveActiveGameType(requestedGameType, hauntType, count, requestedSumS);
    const playerIds = Array.from(sessions.keys()).sort();
    gameTypeOverlay = buildGameTypeOverlay(gameTypeResolution, hauntType, count, requestedSumS, t, playerIds);
    overlayLog.length = 0;
    syncOverlayPlayers(t);
  }

  function sanitizeOverlayEvent(ev: any, vt: number, phase: string): Record<string, unknown> {
    const safe: Record<string, unknown> = {
      t: vt,
      phase,
      type: typeof ev?.type === 'string' ? ev.type : 'unknown',
      gameType: gameTypeResolution.gameTypeId,
    };
    for (const key of isWave13(hauntType) ? WAVE13_EVENT_KEYS : SAFE_LOG_SUMMARY_KEYS) {
      if (key === 'gameType') continue;
      const val = ev?.[key];
      if (val !== undefined && val !== null && (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')) {
        safe[key] = val;
      }
    }
    return safe;
  }

  function publicGameTypeState() {
    const pub = gameTypeOverlay.getPublicState();
    // Concealment mirrors stillness. Only the actor's own overlay may reveal it in a noise hunt.
    return hauntType === 'brute' || hauntType === 'sage' || hauntType === 'hunter' || hauntType === 'hanged' || hauntType === 'kraken' || hauntType === 'shoggoth' || hauntType === 'star-spawn' || hauntType === 'deep-one' || hauntType === 'mimic' ? { ...pub, concealedPlayerIds: [] } : pub;
  }

  function advanceOverlay(t: number = now()): any[] {
    syncOverlayPlayers(t);
    const phase = haunt.getPhase();
    const active = phase === 'R1' || phase === 'R2' || phase === 'R3';
    const paused = Boolean(haunt.isHostPaused()) || phase === 'STOPPED';
    const pending = gameTypeOverlay.advanceTo(overlayTime(t), { active, paused });
    const events = hauntType === 'brute' || hauntType === 'sage' || hauntType === 'hunter' || hauntType === 'hanged' || hauntType === 'kraken' || hauntType === 'shoggoth' || hauntType === 'star-spawn' || hauntType === 'deep-one' || hauntType === 'mimic'
      ? pending.filter((ev: any) => ev.type !== 'player-concealed' && ev.type !== 'concealment-broken')
      : pending;
    if (Array.isArray(events) && events.length > 0) {
      const vt = typeof haunt.getNow === 'function' ? haunt.getNow() : 0;
      for (const ev of events) {
        const safeEv = sanitizeOverlayEvent(ev, vt, phase);
        overlayLog.push(safeEv);
        if (overlayLog.length > 24) overlayLog.shift();
        io.emit('gameTypeEvent', safeEv);
      }
    }
    return Array.isArray(events) ? events : [];
  }

  // Camazotz LOBBY and PREP only; every other haunt and phase keeps its old player shape.
  function micField(playerId: string): { micStatus?: MicStatus } {
    if (hauntType !== 'camazotz' || (haunt.getPhase() !== 'LOBBY' && haunt.getPhase() !== 'PREP')) return {};
    return { micStatus: sessions.get(playerId)?.micStatus ?? 'untested' };
  }

  function handleMicStatus(socket: Socket, st: SocketState, frame: any): void {
    const id = typeof frame.commandId === 'string' && frame.commandId.length >= 1 && frame.commandId.length <= 128
      ? frame.commandId : undefined;
    const parsed = MicStatusSchema.safeParse(frame);
    if (!parsed.success) return sendError(socket, 'BAD_COMMAND', 'command failed schema validation', id);
    if (hauntType !== 'camazotz') return sendError(socket, 'WRONG_HAUNT', 'this haunt does not use a microphone', id);
    const t = now();
    pruneExpiredSessions(t);
    if (haunt.getPhase() !== 'LOBBY' && haunt.getPhase() !== 'PREP') {
      return sendError(socket, 'WRONG_PHASE', 'the microphone check is for the lobby and preparation', id);
    }
    const session = sessions.get(st.playerId);
    if (!session || session.socket !== socket) return;
    if (session.micAt !== undefined && t - session.micAt < MIC_STATUS_MIN_MS) {
      return sendError(socket, 'RATE_LIMITED', 'microphone status sent too often', id);
    }
    session.micAt = t;
    session.micStatus = parsed.data.status;
    broadcastSnapshots(false);
  }

  // What a player wears. Cosmetic, so it is room state and no engine ever sees it.
  function handleLook(socket: Socket, entry: SocketState, frame: unknown): void {
    const parsed = LookSchema.safeParse(frame);
    if (!parsed.success) return sendError(socket, 'BAD_COMMAND', 'command failed schema validation');
    const session = sessions.get(entry.playerId);
    if (!session) return;
    const { head, belief, profession, tone, hair, hairColor } = parsed.data;
    const look: Look = { head, belief, profession, tone, hair, hairColor };
    const starter = parsed.data.starter;
    const worn = JSON.stringify(session.look) === JSON.stringify(look);
    if (worn && session.starter === starter) return;
    const t = now();
    if (session.lookAt !== undefined && t - session.lookAt < LOOK_MIN_MS) {
      return sendError(socket, 'TOO_FAST', 'wait before changing your card again', parsed.data.commandId);
    }
    session.lookAt = t;
    session.look = look;
    session.starter = starter;
    if (!worn) session.photo = undefined; // the old picture shows the old look
    packBag(haunt, session);
    broadcastSnapshots(false);
  }

  function swarmCue(playerId: string, socket: Socket) {
    if (!swarmEnabled || !caseFile || !tv || night.kid) return;
    // Haunt engines freeze virtual time in PREP, breaks, STOP and host
    // pause. Arm before play so a late fallback or a slow tick cannot restart
    // the window. Keep the seed independent of the game's private random draws.
    const phase = haunt.getPhase();
    const round = phase === 'PREP' ? 'R1' : phase === 'BREATHER_1' ? 'R2' : phase === 'BREATHER_2' ? 'R3' : null;
    if (round && swarm?.round !== round) {
      swarm = { round, start: haunt.getNow(), seed: crypto.randomInt(1, 0x80000000) };
    }
    if (!swarm || swarm.round !== phase || haunt.isHostPaused() || sessions.get(playerId)?.socket !== socket) return;
    const elapsedMs = Math.floor(haunt.getNow() - swarm.start);
    if (elapsedMs < 0 || elapsedMs >= 12_000) return;
    const target = tv.readyTarget(playerId, socket.id);
    if (director && !director.swarmLimit) return;
    if (target) return { ...target, seed: swarm.seed, elapsedMs, ...(director ? {limit:director.swarmLimit} : {}) };
  }

  function directorView(snapshot: any, correct?: boolean) {
    if (!director) return;
    if (night.kid) { director.dispose(); return; }
    const sockets: string[] = [];
    let aligned = false;
    for (const [id, seat] of sessions) {
      if (!seat.socket?.connected) continue;
      sockets.push(seat.socket.id);
      if (swarmEnabled && tv?.readyTarget(id, seat.socket.id)) aligned = true;
    }
    return director.observe({
      phase: haunt.getPhase(), paused: haunt.isHostPaused(),
      now: now(), clock: haunt.getNow(), sockets: sockets.sort(), frame: activePackage.frameId, tv: aligned,
      down: snapshot.players.filter((p:any) => p.connected && p.downed).length,
      remaining: snapshot.haunt?.breather?.remainingMs,
    }, correct) ?? director.preview();
  }

  function buildSnapshotForPlayer(playerId: string, socket: Socket): any {
    const rawSnap = haunt.getSnapshot(playerId);
    if (!rawSnap || typeof rawSnap !== 'object') return rawSnap;
    const pubGameType = publicGameTypeState();
    const viewerGameType = gameTypeOverlay.getViewerState(playerId)?.you ?? null;
    const investigation = caseFile?.view(playerId, haunt.getPhase());
    return {
      ...rawSnap,
      hauntRevision,
      investigation,
      caseDirector: directorView(rawSnap, investigation?.mode === 'recap' ? investigation.correct : undefined),
      caseEcho: director?.echoView(),
      goreWindow: gore?.sync() ?? undefined,
      goreLead: gore && !night.kid && playerId===haunt.getHost() ? true : undefined,
      tvSwarm: swarmCue(playerId, socket),
      players: rawSnap.players.map((p: any) => ({
        ...(isWave13(hauntType) ? { ...publicSeat(p), ...micField(p.id) } : p),
        look: sessions.get(p.id)?.look,
        lookPhoto: sessions.get(p.id)?.photo?.id,
        facePhoto: sessions.get(p.id)?.face?.id,
      })),
      lookVersion: 2, // tells a phone it may send skin, hair and its own picture of the card
      haunt: rawSnap.haunt
        ? {
            ...rawSnap.haunt,
            ...(hauntType === 'brute' ? { attacks: publicAttacks(hauntType, rawSnap.haunt) } : {}),
            gameType: pubGameType,
          }
        : rawSnap.haunt,
      you: rawSnap.you
        ? {
            ...rawSnap.you,
            gameType: viewerGameType,
          }
        : rawSnap.you,
    };
  }

  function resetPoseWindow(entry: SocketState): void {
    entry.lastPose = null;
    entry.poseHistory.length = 0;
    entry.stillSinceMs = null;
    entry.baselineY = null;
    entry.posePending = false;
    poseDirty = true;
  }

  function sendSnapshot(entry: SocketState, force: boolean): void {
    if (!entry.joined || !entry.socket.connected) return;
    const serialized = JSON.stringify(buildSnapshotForPlayer(entry.playerId, entry.socket));
    if (!force && dedupeSnapshots && entry.lastSnap === serialized) return;
    entry.lastSnap = serialized;
    entry.socket.emit('frame', serialized);
  }

  function broadcastSnapshots(force = false): void {
    gore?.sync();
    if (director && !joinedClientsCount()) director.empty();
    for (const entry of clients.values()) sendSnapshot(entry, force);
  }

  function flushPartyPoses(force = false): void {
    if (!poseDirty && !force) return;
    const t = now();
    if (!force && t - lastPoseBroadcastAt < poseBroadcastIntervalMs) {
      if (!poseBroadcastTimer) {
        const wait = Math.max(0, poseBroadcastIntervalMs - (t - lastPoseBroadcastAt));
        poseBroadcastTimer = setTimeout(() => {
          poseBroadcastTimer = null;
          flushPartyPoses(true);
        }, wait);
        poseBroadcastTimer.unref();
      }
      return;
    }
    poseDirty = false;
    lastPoseBroadcastAt = t;
    const poses: Array<Record<string, unknown>> = [];
    for (const entry of clients.values()) {
      if (!entry.joined || !entry.lastPose) continue;
      poses.push({
        playerId: entry.playerId,
        position: entry.lastPose.position,
        ...(entry.lastPose.rotation ? { rotation: entry.lastPose.rotation } : {}),
        trackingState: entry.lastPose.trackingState,
        timestampMs: entry.lastPose.timestampMs,
      });
    }
    const event = {
      roomId: activePackage.roomId,
      frameId: activePackage.frameId,
      mapRevision: activePackage.mapRevision,
      poses,
      serverTimeMs: t,
    };
    if (isWave13(hauntType)) {
      // Only the authenticated seat sees its own raw AR pose on partyPoses. Shared nodes are in players[].
      for (const entry of clients.values()) {
        if (!entry.joined || !entry.socket.connected || !entry.posePending) continue;
        entry.posePending = false;
        if (entry.peerHeadsOnly) continue;
        entry.socket.emit('partyPoses', { ...event, poses: poses.filter((p) => p.playerId === entry.playerId) });
      }
    } else {
      const optedOut: string[] = [];
      for (const entry of clients.values()) if (entry.peerHeadsOnly) optedOut.push(entry.socket.id);
      (optedOut.length ? io.except(optedOut) : io).emit('partyPoses', event);
    }
    // Linked-phone 3D bobble-heads:
    // - Non-Wave13 haunts: share exact room-space pose + facePhoto so phones render teammates at their live spot.
    // - Wave 13+ haunts: strictly honor raw-pose privacy isolation (unified-wave15d.test.mjs) — send ONLY public nodeId + facePhoto, zero raw pose coordinates.
    const wave13 = isWave13(hauntType);
    const snapPlayers: Array<{ id: string; nodeId?: string }> = Array.isArray(haunt.getSnapshot?.()?.players) ? haunt.getSnapshot().players : [];
    const nodeByPlayer = new Map<string, string>();
    for (const sp of snapPlayers) if (sp?.id && sp?.nodeId) nodeByPlayer.set(sp.id, sp.nodeId);

    const heads = poses.map((pose) => {
      const pid = String(pose.playerId);
      const sess = sessions.get(pid);
      if (wave13) {
        return {
          playerId: pid,
          name: sess?.name ?? pid,
          nodeId: nodeByPlayer.get(pid) ?? null,
          facePhoto: sess?.face?.id ?? null,
        };
      }
      return {
        ...pose,
        name: sess?.name ?? pid,
        nodeId: nodeByPlayer.get(pid) ?? null,
        facePhoto: sess?.face?.id ?? null,
      };
    });
    for (const entry of clients.values()) {
      if (!entry.joined || !entry.socket.connected) continue;
      entry.socket.emit('peerHeads', {
        roomId: activePackage.roomId,
        frameId: activePackage.frameId,
        mapRevision: activePackage.mapRevision,
        serverTimeMs: t,
        // a phone never draws its own head; old phones still get the list they always got
        heads: wave13 || entry.peerHeadsOnly ? heads.filter((h) => h.playerId !== entry.playerId) : heads,
      });
    }
  }

  function packageEtag(pkg: RoomPackageV2): string {
    const hash = crypto.createHash('sha256').update(JSON.stringify(pkg)).digest('hex').slice(0, 12);
    return `"rev-${pkg.mapRevision}-${hash}"`;
  }

  function extractAuthTokens(req: Request): string[] {
    const tokens: string[] = [];
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const bearer = authHeader.slice(7).trim();
      if (bearer) tokens.push(bearer);
    }
    const hostHeader = req.headers['x-haunt-host-secret'];
    if (typeof hostHeader === 'string' && hostHeader.trim()) {
      tokens.push(hostHeader.trim());
    }
    const adminHeader = req.headers['x-haunt-admin-token'];
    if (typeof adminHeader === 'string' && adminHeader.trim()) {
      tokens.push(adminHeader.trim());
    }
    return tokens;
  }

  function isActiveHostSecret(req: Request): boolean {
    const tokens = extractAuthTokens(req);
    if (!tokens.length) return false;
    const hostId: string | null = haunt.getHost();
    if (!hostId) return false;
    const hostSession = sessions.get(hostId);
    if (!hostSession) return false;
    return tokens.some((candidate) => secretMatches(candidate, hostSession.secret));
  }

  function isAuthorizedEditor(req: Request): boolean {
    if (isWave13(hauntType)) pruneExpiredSessions();
    if (options.authorizeEditor?.(req) === true) return true;
    const tokens = extractAuthTokens(req);
    if (!tokens.length) return false;
    if (tokens.some((candidate) => secretMatches(candidate, adminToken))) return true;
    return isActiveHostSecret(req);
  }

  function pruneExpiredSessions(t: number = now(), switching = false, leaving?: string): boolean {
    // The timer and HTTP handlers may run late. Process each Wave 13 deadline at its own
    // instant, batching simultaneous removals before promoting or judging the remaining party.
    const wave13 = isWave13(hauntType);
    const ttl = rejoinTtlMs();
    const batches = new Map<number, string[]>();
    for (const [playerId, session] of sessions) {
      if (session.socket) continue;
      const elapsed = t - session.goneAt;
      if (playerId !== leaving && (wave13 ? elapsed < ttl : elapsed <= ttl)) continue;
      // Switched engines have only just been created, and legacy engines use the original poll clock.
      const deadline = wave13 && !switching && playerId !== leaving ? session.goneAt + ttl : t;
      const batch = batches.get(deadline) ?? [];
      batch.push(playerId);
      batches.set(deadline, batch);
    }
    if (!batches.size) return false;
    const previousHost = haunt.getHost();
    const results: any[] = [];
    for (const [deadline, due] of [...batches].sort(([a], [b]) => a - b)) {
      if (typeof haunt.expireSeats === 'function') results.push(haunt.expireSeats(due, deadline));
      else for (const id of due) results.push({ previousHost: id, ...haunt.expireSeat(id, deadline) });
      for (const id of due) {
        sessions.delete(id);
        caseFile?.forget(id);
      }
      if (results.some((res) => res.lobbyReset)) break; // the new lobby drops every disconnected reservation
    }
    if (wave13 && !switching) haunt.advanceTo(t);
    let reset = results.some((res) => res.lobbyReset);
    if (!switching && !reset && sessions.size === 0 && results.some((res) => res.expired)) {
      // A room can outlive its last party, even during play or ALL-STOP.
      // Retain the room and selections. Rebuild all run-scoped state only
      // once every seat, including any outstanding reservation, has gone.
      night = Object.assign(createNight(), { kid: night.kid });
      lastPick = null;
      haunt = createHauntInstance(hauntType);
      hauntRevision++;
      reset = true;
    }
    if (reset) {
      caseFile = newCaseFile();
      // A PREP reset retains connected heroes only, including when the final roster is empty.
      // The old host, replay entries and even some reservations not yet due may be gone.
      const roster = new Set(haunt.getSnapshot(null).players.map((p: any) => p.id));
      for (const [id, session] of sessions) {
        if (!roster.has(id)) {
          sessions.delete(id);
          if (session.socket) {
            const orphan = clients.get(session.socket);
            if (orphan) orphan.superseded = true;
            clients.delete(session.socket);
            session.socket.disconnect(true);
          }
        } else {
          session.trackingState = 'tracking';
        }
      }
      for (const entry of clients.values()) resetPoseWindow(entry);
    }
    const hostId = haunt.getHost();
    if (previousHost !== hostId && (hostId || reset)) {
      io.emit('unifiedHostChanged', {
        previousHost, hostId,
        hostResumed: results.some((res) => res.hostResumed),
        timestamp: t,
      });
    }
    if (!switching && results.some((res) => res.expired)) {
      if (reset) rebuildGameTypeOverlay(t);
      else syncOverlayPlayers(t);
      broadcastSnapshots(true);
    }
    return true;
  }

  function triggerUnifiedAllStop(
    by: string,
    reason = 'all-stop',
    opts: { propagate?: boolean } = {},
  ): { ok: boolean; stopGeneration: number } {
    const t = now();
    if (isWave13(hauntType)) pruneExpiredSessions(t);
    const res = haunt.forceAllStop(by, t);
    const stopGeneration = getHauntStopGeneration();
    if (res?.ok && !res.alreadyStopped) {
      clearHiveFlushTimer();
      nemesisDirector.abortPending();
      hiveIntermissionSeq += 1;
      hiveIntermissionInFlight = false;
      hiveInFlightDeterministicRound = null;
      advanceOverlay(t);
      io.emit('unifiedAllStop', {
        triggeredBy: by,
        reason,
        stopGeneration,
        timestamp: t,
      });
      broadcastSnapshots(true);
      if (opts.propagate !== false && options.onAllStop) {
        options.onAllStop({ triggeredBy: by, reason, stopGeneration, timestamp: t });
      }
    }
    return { ok: Boolean(res?.ok), stopGeneration };
  }

  const atmosphere = createAtmosphere();
  function pumpAtmosphere(t: number): void {
    const phase = haunt.getPhase();
    const running = (phase === 'R1' || phase === 'R2' || phase === 'R3') && !haunt.isHostPaused();
    const message = atmosphere.tick(running ? phase : '', t);
    if (message) io.emit('atmosphere', message);
  }

  // Separate 2 MB JSON parser for RoomPackage v2 routes (never crammed into 4 KB frame cap).
  const roomJsonParser = express.json({ limit: '2mb' });

  function matchesRoomId(req: Request, res: Response): boolean {
    const requested = req.params.roomId;
    if (requested !== activePackage.roomId && requested !== hauntRoomId) {
      res.status(404).json({ error: `Unknown room ${requested}` });
      return false;
    }
    return true;
  }

  app.get('/api/rooms/:roomId/package', (req: Request, res: Response) => {
    if (!matchesRoomId(req, res)) return;
    const etag = packageEtag(activePackage);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.json(activePackage);
  });

  function installRoomPackage(pkg: RoomPackageV2, res: Response, update: 'landmarks' | { walked?: WalkedSpace; scanLead?: string } = {}): void {
    let nextHouse: { sessionId: string; plan: HouseFloorPlan; placements: HousePlacement[] } | null = null;
    if (update !== 'landmarks' && housePlan.frameId !== pkg.frameId && !hiveDisposed && !hiveStorageClosed) {
      const clamped = clampedBoundsFromPackage(pkg);
      const nextSessionId = `house-${pkg.roomId}-${pkg.frameId.slice(0, 12)}`;
      try {
        const nextPlan = buildHouseFloorPlan({
          sessionId: nextSessionId,
          roomId: pkg.roomId,
          frameId: pkg.frameId,
          min: clamped.min,
          max: clamped.max,
        });
        const nextPlacements = solveHousePlacements(nextPlan, {
          seed: Number.isInteger(options.seed) ? (options.seed as number) : 42,
          styleTags: getWallStyleById('FP_01_CLEAN_DRYWALL')?.tags ?? [],
        });
        nextHouse = { sessionId: nextSessionId, plan: nextPlan, placements: nextPlacements };
      } catch (err: any) {
        res.status(400).json({ error: err?.message ?? 'Invalid house geometry for room package' });
        return;
      }
    }

    if (update !== 'landmarks') tv?.reset(update.scanLead);
    activePackage = pkg;
    space = update === 'landmarks' ? null : update.walked ?? null;
    if (nextHouse) {
      clearHiveFlushTimer();
      finalFlushUsedRounds.clear();
      pendingIntermissionRound = null;
      hiveInFlightDeterministicRound = null;
      houseSessionId = nextHouse.sessionId;
      housePlan = nextHouse.plan;
      housePlacements = nextHouse.placements;
      nemesisDirector.resetForNewHouse();
      hiveTelemetry.resetRound(1);
      hiveStore.saveHouseSession(housePlan);
    }
    // Kit engines use logical hops. The host resolves their coordinates from activePackage.
    haunt.setPositions?.(positionsFromPackage(pkg));
    if (isWave13(hauntType)) {
      for (const entry of clients.values()) resetPoseWindow(entry);
    }
    io.emit('roomPackageUpdated', {
      roomId: pkg.roomId,
      frameId: pkg.frameId,
      mapRevision: pkg.mapRevision,
      landmarkCount: pkg.landmarks.length,
      nodeBindingCount: pkg.nodeBindings.length,
    });
    res.setHeader('ETag', packageEtag(pkg));
    res.json(pkg);
  }

  app.put('/api/rooms/:roomId/package', roomJsonParser, (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    if (!matchesRoomId(req, res)) return;
    if (haunt.getPhase() !== 'LOBBY') {
      res.status(409).json({ error: 'Cannot replace room package while match is active' });
      return;
    }
    const currentEtag = packageEtag(activePackage);
    const ifMatchHeader = typeof req.headers['if-match'] === 'string' ? req.headers['if-match'].trim() : '';
    if (!ifMatchHeader || ifMatchHeader !== currentEtag) {
      res.setHeader('ETag', currentEtag);
      res.status(412).json({
        error: 'Precondition Failed: If-Match header must match current package ETag',
        currentEtag,
        currentRevision: activePackage.mapRevision,
      });
      return;
    }
    let candidate: RoomPackageV2;
    try {
      candidate = validateRoomPackageV2(req.body);
    } catch (error: any) {
      res.status(400).json({ error: 'Invalid RoomPackage v2', detail: error?.message ?? String(error) });
      return;
    }
    if (candidate.roomId !== activePackage.roomId) {
      res.status(400).json({ error: `roomId mismatch: expected ${activePackage.roomId}, got ${candidate.roomId}` });
      return;
    }
    if (candidate.mapRevision <= activePackage.mapRevision) {
      res.status(409).json({
        error: `Stale mapRevision ${candidate.mapRevision}; must be greater than current ${activePackage.mapRevision}`,
      });
      return;
    }
    const graphError = validateBindingsAgainstGraph(candidate);
    if (graphError) {
      res.status(400).json({ error: graphError });
      return;
    }
    installRoomPackage(candidate, res);
  });

  // The room scan that needs no PC map: any seated player walks the floor once in the lobby.
  const floorPoint = z.tuple([z.number().finite().min(-25).max(25), z.number().finite().min(-25).max(25)]);
  const meters = z.number().finite().min(-25).max(25);
  const SeenSpaceSchema = z.object({
    floors: z.array(z.array(floorPoint).min(3).max(64)).max(12), tables: z.array(z.array(floorPoint).min(3).max(32)).max(24),
    walls: z.array(z.tuple([meters, meters, meters, meters])).max(64), openings: z.array(z.tuple([meters, meters, z.number().min(0).max(10)])).max(64),
    ceiling: z.number().min(0.5).max(20).optional(), compact: z.boolean().optional(),
    // What the scanning phone could recognise again, in the phones' own room frame. The PC only hands it to the others, who line up on it.
    marks: z.object({
      walls: z.array(z.tuple([meters, meters, meters, meters, meters, meters])).max(64),
      things: z.array(z.object({ kind: z.string().regex(/^[A-Za-z]{1,16}$/), x: meters, y: meters, z: meters, nx: meters, nz: meters, w: meters, h: meters }).strict()).max(64),
    }).strict().optional(),
  }).strict();
  const RoomScanSchema = z.object({
    min: floorPoint,
    max: floorPoint,
    path: z.array(floorPoint).max(1024).optional(),
    space: SeenSpaceSchema.optional(),
    house: HouseScanInputSchema.optional(),
  }).strict()
    .refine((s) => s.min.every((v, i) => v <= s.max[i]! && s.max[i]! - v <= 40), 'min must not exceed max')
    .refine((s) => (s.path ?? []).every((p) => p.every((v, i) => v >= s.min[i]! - 0.01 && v <= s.max[i]! + 0.01)), 'path must lie in the scan');
  app.put('/api/rooms/:roomId/scan', roomJsonParser, (req: Request, res: Response) => {
    noteOrigin(req);
    const seat = sessions.get(String(req.headers['x-haunt-player-id'] ?? ''));
    const secret = req.headers['x-haunt-player-secret'];
    const scanLead = seat && typeof secret === 'string' && secretMatches(seat.secret, secret) ? seat.playerId : undefined;
    if (!isAuthorizedEditor(req) && !scanLead) {
      res.status(401).json({ error: 'Join the haunt first' });
      return;
    }
    if (!matchesRoomId(req, res)) return;
    if (haunt.getPhase() !== 'LOBBY') {
      res.status(409).json({ error: 'The room can only be scanned in the lobby' });
      return;
    }
    const scan = RoomScanSchema.safeParse(req.body);
    if (!scan.success) {
      res.status(400).json({ error: 'Invalid room scan' });
      return;
    }
    const { path, space: seen, house: houseInput } = scan.data as {
      path?: XZ[];
      space?: ScannedSpace & { compact?: boolean; marks?: object };
      house?: HouseScanInput;
    };
    const frameId = crypto.randomBytes(32).toString('hex');
    const pack = (roomy?: (p: XZ) => boolean, allowAllZ = false) =>
      roomPackageV2FromScan(defaultLayout, scan.data as any, frameId, activePackage.mapRevision + 1, roomy, allowAllZ);
    const rebuildHouse = (nextPlan: HouseFloorPlan) => {
      clearHiveFlushTimer();
      finalFlushUsedRounds.clear();
      pendingIntermissionRound = null;
      hiveInFlightDeterministicRound = null;
      houseSessionId = nextPlan.sessionId;
      housePlan = nextPlan;
      nemesisDirector.resetForNewHouse();
      hiveTelemetry.resetRound(1);
      housePlacements = solveHousePlacements(housePlan, {
        seed: Number.isInteger(options.seed) ? (options.seed as number) : 42,
        styleTags: getWallStyleById(nemesisDirector.getActiveStyleId())?.tags ?? [],
      });
      hiveStore.saveHouseSession(housePlan);
    };
    let nextPlan: HouseFloorPlan;
    try {
      nextPlan = buildHouseFloorPlan({
        sessionId: `house-${activePackage.roomId}-${frameId.slice(0, 12)}`,
        roomId: activePackage.roomId,
        frameId,
        min: scan.data.min,
        max: scan.data.max,
        path,
        ...(seen && path?.length ? { space: seen } : {}),
        house: houseInput,
      });
    } catch (err: any) {
      res.status(400).json({ error: err?.message ?? 'Invalid house geometry' });
      return;
    }
    const isMultiRoom = nextPlan.rooms.length > 1;
    // A phone from before version 30 does not say what it saw: then the room is played as it is.
    if (!seen || !path?.length) {
      rebuildHouse(nextPlan);
      installRoomPackage(pack(undefined, isMultiRoom), res, { scanLead });
      return;
    }
    const seed = crypto.randomInt(1, 2 ** 31);
    const room = isMultiRoom ? scannedHouse(path, seen, nextPlan) : scannedRoom(path, seen);
    const found = isMultiRoom
      ? distributeAcrossHouse(nextPlan, path, seen, { seed, compact: Boolean(seen.compact) })
      : distribute(room, { seed, compact: Boolean(seen.compact) });
    if (found.area.state === 'INSUFFICIENT_SPACE') {
      res.status(422).json({ error: shortageWords(found.area.reasons), state: found.area.state, reasons: found.area.reasons });
      return;
    }
    rebuildHouse(nextPlan);
    const pkg = pack((p) => checkClearance(found.area.floor, p, SPATIAL_CONFIG.wallMarginMeters), isMultiRoom);
    const open = pkg.nodeBindings.filter((n) => !n.forbidden);
    const nodeOf = (p: XZ) => open.reduce((a, b) => (dist(p, [a.position[0]!, a.position[2]!]) <= dist(p, [b.position[0]!, b.position[2]!]) ? a : b)).nodeId;
    const walked = { frameId, room, found, marks: seen.marks, budget: found.budget, items: found.items.map((s) => ({ ...s, nodeId: nodeOf(s.at) })) };
    installRoomPackage(pkg, res, { walked, scanLead });
  });

  app.get('/api/rooms/:roomId/house', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      const by = seatOf(req, res);
      if (by === null) return;
    }
    if (!matchesRoomId(req, res)) return;
    const activePatch = Boolean(night.kid)
      ? nemesisDirector.reAuditActivePatch(hauntType, true)
      : nemesisDirector.getActivePatch();
    res.json({
      plan: housePlan,
      placements: housePlacements,
      activeStyleId: activePatch?.wall_mutation.active_style_id ?? nemesisDirector.getActiveStyleId(Boolean(night.kid)),
      votedStyleId: votedStyleId ?? null,
      scars: nemesisDirector.getScars(Boolean(night.kid)),
      runRound: nemesisDirector.getRunRound(),
      activePatch,
    });
  });

  app.get('/api/rooms/:roomId/house.svg', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      const by = seatOf(req, res);
      if (by === null) return;
    }
    if (!matchesRoomId(req, res)) return;
    res.type('image/svg+xml').send(renderHouseSvg(housePlan, housePlacements, nemesisDirector.getScars(Boolean(night.kid))));
  });

  app.post('/api/rooms/:roomId/house/vote-style', (req: Request, res: Response) => {
    const authorized = isAuthorizedEditor(req);
    if (!authorized) {
      const by = seatOf(req, res);
      if (by === null) return;
    }
    if (!matchesRoomId(req, res)) return;
    const styleId = typeof req.body?.styleId === 'string' ? req.body.styleId.trim() : '';
    const style = styleId ? getWallStyleById(styleId) : undefined;
    if (!style) {
      res.status(400).json({ error: 'Unknown styleId', available: allWallStyles().map((s) => s.style_id) });
      return;
    }
    const wantOverride = req.body?.overrideTier === true && authorized;
    const phase = haunt.getPhase();
    const nextRound = phase === 'LOBBY' || phase === 'FAILED' ? 1 : nemesisDirector.getRunRound() + 1;
    const [rawMin, rawMax] = allowedTiersForRound(nextRound);
    const minAllowed = Boolean(night.kid) ? 1 : rawMin;
    const maxAllowed = Boolean(night.kid) ? (nextRound <= 1 ? 1 : Math.min(2, rawMax)) : rawMax;
    if (Boolean(night.kid) && (style.tier > maxAllowed || style.tags.includes('body_horror'))) {
      res.status(400).json({ error: `Style ${style.style_id} is not allowed in Kid Mode for Round ${nextRound} (max tier ${maxAllowed})` });
      return;
    }
    if (!wantOverride && (style.tier < minAllowed || style.tier > maxAllowed)) {
      res.status(400).json({ error: `Style tier ${style.tier} is outside allowed tier range [${minAllowed}, ${maxAllowed}] for Round ${nextRound}` });
      return;
    }
    votedStyleId = style.style_id;
    votedOverrideTier = wantOverride;
    voteSeq += 1;
    res.json({ ok: true, votedStyleId, overrideTier: wantOverride, style });
  });

  app.get('/api/hive/status', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    res.json({
      ...nemesisDirector.status(housePlan, Boolean(night.kid), hauntType),
      enabled: hiveEnabled,
      votedStyleId: votedStyleId ?? null,
      placementsCount: housePlacements.length,
      recentTelemetryEvents: hiveTelemetry.recentEventsCount(),
      intermissionInFlight: hiveIntermissionInFlight,
      kidMode: Boolean(night.kid),
      roomId: activePackage.roomId,
    });
  });

  app.get('/api/hive/grimoire', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      const by = seatOf(req, res);
      if (by === null) return;
    }
    const rawEntries = hiveStore.getGrimoireEntries(hiveProfileKey);
    const entries = Boolean(night.kid)
      ? rawEntries.filter(
          (e) =>
            !isAdultCopy(e.summary) &&
            !isAdultCopy(e.discoverable_tell) &&
            !isAdultCopy(e.counter_play) &&
            !isAdultCopy(e.grimoire_hint) &&
            !isAdultCopy(e.mutation_key),
        )
      : rawEntries;
    res.json({
      entries,
      mastery: hiveStore.getMasteryGraph(hiveProfileKey),
    });
  });

  const canTriggerManualHive = (req: Request, res: Response, kind: 'trigger' | 'advance'): boolean => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return false;
    }
    if (!hiveEnabled || hiveDisposed || hiveStorageClosed) {
      res.status(409).json({ error: 'HIVE Mind is disabled' });
      return false;
    }
    const phase = haunt.getPhase();
    if (phase === 'PREP' || phase === 'R1' || phase === 'R2' || phase === 'R3' || phase === 'STOPPED') {
      res.status(409).json({ error: `Cannot mutate house during phase ${phase}` });
      return false;
    }
    if (kind === 'advance' && (phase === 'BREATHER_1' || phase === 'BREATHER_2')) {
      res.status(409).json({ error: 'Endless advance is only available in LOBBY, COMPLETE, or FAILED phases' });
      return false;
    }
    if (kind === 'trigger' && ((phase === 'BREATHER_1' && nemesisDirector.getRunRound() >= 2) || (phase === 'BREATHER_2' && nemesisDirector.getRunRound() >= 3))) {
      res.status(409).json({ error: `Intermission mutation already generated for ${phase}` });
      return false;
    }
    if (hiveIntermissionInFlight || hiveFlushTimer !== null) {
      res.status(409).json({ error: 'A HIVE intermission mutation is already in flight' });
      return false;
    }
    const t = now();
    if (t - lastManualHiveAt < 1000) {
      res.status(429).json({ error: 'Rate limited: wait before triggering another mutation' });
      return false;
    }
    lastManualHiveAt = t;
    return true;
  };

  app.post('/api/hive/trigger-mutation', async (req: Request, res: Response) => {
    if (!canTriggerManualHive(req, res, 'trigger')) return;
    let styleIdOverride: string | undefined;
    let overrideTierOverride = false;
    if (typeof req.body?.styleId === 'string' && req.body.styleId.trim()) {
      const s = getWallStyleById(req.body.styleId.trim());
      if (!s) {
        res.status(400).json({ error: 'Unknown styleId' });
        return;
      }
      styleIdOverride = s.style_id;
      overrideTierOverride = req.body?.overrideTier === true;
    }
    const rawRound = Number(req.body?.roundNumber);
    const targetRound = Number.isInteger(rawRound) && rawRound >= 1 && rawRound <= 99 ? rawRound : Math.min(99, nemesisDirector.getRunRound() + 1);
    const patch = await runHiveIntermission(targetRound, noteOrigin(req), undefined, {
      styleIdOverride,
      overrideTierOverride,
    });
    if (!patch) {
      res.status(409).json({ error: 'Mutation generation aborted or unavailable' });
      return;
    }
    res.json({ ok: true, patch, placementsCount: housePlacements.length });
  });

  app.post('/api/hive/endless/advance', async (req: Request, res: Response) => {
    if (!canTriggerManualHive(req, res, 'advance')) return;
    const phase = haunt.getPhase();
    if (phase === 'COMPLETE' && lastRecordedSurvivalPhase !== 'R3') {
      nemesisDirector.recordRoundSurvival(true);
      lastRecordedSurvivalPhase = 'R3';
    }
    const nextRound = Math.min(99, nemesisDirector.getRunRound() + 1);
    const patch = await runHiveIntermission(nextRound, noteOrigin(req));
    if (!patch) {
      res.status(409).json({ error: 'Endless advance aborted or unavailable' });
      return;
    }
    res.json({ ok: true, roundNumber: nextRound, patch, placementsCount: housePlacements.length });
  });

  app.get('/api/rooms/:roomId/space', (req: Request, res: Response) => {
    if (!matchesRoomId(req, res)) return;
    if (!space) { res.status(404).json({ error: 'Nobody has measured this room' }); return; }
    const flat = (s: Spot) => ({ x: s.at[0], z: s.at[1], nx: s.inward[0], nz: s.inward[1], on: s.on, height: s.height });
    const { area } = space.found;
    res.json({
      frameId: space.frameId, state: area.state, reasons: area.reasons, areaSqM: area.areaSqM, widthM: area.widthM, budget: space.budget,
      enemies: space.found.enemies.map(flat), items: space.items.map(flat), marks: space.marks,
      pacing: {
        safeRadius: SPATIAL_CONFIG.playerSafeRadiusEnemy, speed: SPATIAL_CONFIG.baseEnemySpeed, graceFront: SPATIAL_CONFIG.minGracePeriodFrontSec,
        graceRear: SPATIAL_CONFIG.minGracePeriodRearSec, viewHalfAngle: SPATIAL_CONFIG.viewHalfAngleDeg,
      },
    });
  });

  // One phone shows a picture on its screen and says where that picture is in the room; a phone that sees it knows where it is itself.
  const MARK_FRESH_MS = 600;
  const ScreenMarkSchema = z.object({ frameId: z.string().min(1).max(100), at: z.tuple([meters, meters, meters]), turn: z.array(z.number().min(-1.01).max(1.01)).length(4) }).strict();
  let screenMark: { by: string; seenAt: number; mark: z.infer<typeof ScreenMarkSchema> } | null = null;
  const seatOf = (req: Request, res: Response): string | null => {
    const id = String(req.headers['x-haunt-player-id'] ?? ''), seat = sessions.get(id), secret = req.headers['x-haunt-player-secret'];
    if (seat && typeof secret === 'string' && secretMatches(seat.secret, secret)) return id;
    res.status(401).json({ error: 'Join the haunt first' });
    return null;
  };
  const tv = process.env.HAUNT_TV === '1' ? registerTvCalibration(app, {
    frame: () => activePackage.frameId,
    phase: () => haunt.getPhase(),
    paused: () => Boolean(haunt.isHostPaused()),
    connections: () => {
      const connected = new Map<string, string>();
      for (const [id, seat] of sessions) if (seat.socket?.connected) connected.set(id, seat.socket.id);
      return connected;
    },
    seat: (req, res) => {
      const by = seatOf(req, res);
      if (by === null || !matchesRoomId(req, res)) return null;
      if (!sessions.get(by)?.socket?.connected) { res.sendStatus(401); return null; }
      return by;
    },
    hasSeat: id => {
      pruneExpiredSessions();
      return sessions.has(id);
    },
    alignedPosition: id => {
      const session = sessions.get(id);
      const pose = session?.socket && clients.get(session.socket)?.lastPose;
      return session?.trackingState === 'tracking' &&
        pose && pose.frameId === activePackage.frameId && now() - pose.receivedAt <= 2000 ? pose.position : undefined;
    },
  }) : undefined;

  app.put('/api/rooms/:roomId/mark', roomJsonParser, (req: Request, res: Response) => {
    const by = seatOf(req, res);
    if (by === null || !matchesRoomId(req, res)) return;
    const mark = ScreenMarkSchema.safeParse(req.body);
    if (!mark.success) { res.status(400).json({ error: 'Invalid mark' }); return; }
    if (mark.data.frameId !== activePackage.frameId) { res.status(409).json({ error: 'The room was scanned again' }); return; }
    // Every phone shows the same picture: two at once could not be told apart.
    if (screenMark && screenMark.by !== by && Date.now() - screenMark.seenAt < 2000) { res.status(409).json({ error: 'Another phone is showing its mark' }); return; }
    screenMark = { by, seenAt: Date.now(), mark: mark.data };
    res.status(204).end();
  });
  app.get('/api/rooms/:roomId/mark', (req: Request, res: Response) => {
    const by = seatOf(req, res);
    if (by === null || !matchesRoomId(req, res)) return;
    if (!screenMark || screenMark.by === by || screenMark.mark.frameId !== activePackage.frameId || Date.now() - screenMark.seenAt > MARK_FRESH_MS) {
      res.status(404).json({ error: 'No phone is holding a mark still' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json(screenMark.mark);
  });
  // The same as a picture, for tuning: floor, furniture, safe zone and every place.
  app.get('/api/rooms/:roomId/space.svg', (req: Request, res: Response) => {
    if (!matchesRoomId(req, res)) return;
    if (!space) { res.status(404).json({ error: 'Nobody has measured this room' }); return; }
    res.type('image/svg+xml').send(drawSpace(space.room, space.found));
  });

  // What is in the picture a phone takes of the room: windows, doors, shelves, vents. The picture is looked at and forgotten.
  const eyes: RoomEyes = options.eyes ?? createRoomEyes(join(repoRoot, 'eyes', 'eyes.mjs'));
  app.post('/api/rooms/:roomId/look', (req: Request, res: Response, next) => {
    const seat = sessions.get(String(req.headers['x-haunt-player-id'] ?? ''));
    const secret = req.headers['x-haunt-player-secret'];
    if (!seat || typeof secret !== 'string' || !secretMatches(seat.secret, secret)) {
      res.status(401).json({ error: 'Join the haunt first' });
      return;
    }
    if (matchesRoomId(req, res)) next();
  }, express.raw({ type: 'image/jpeg', limit: '600kb' }), async (req: Request, res: Response) => {
    const jpeg = req.body;
    if (!Buffer.isBuffer(jpeg) || jpeg.length < 100 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
      res.status(400).json({ error: 'a JPEG is needed' });
      return;
    }
    try {
      res.json({ things: await eyes.look(jpeg) });
    } catch (error) {
      if (error instanceof EyesBusy) res.status(429).json({ error: 'Looking at other pictures' });
      else res.status(503).json({ error: 'This PC cannot look at pictures' });
    }
  });

  app.put('/api/rooms/:roomId/landmarks', roomJsonParser, (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    if (!matchesRoomId(req, res)) return;
    if (haunt.getPhase() !== 'LOBBY') {
      res.status(409).json({ error: 'Cannot edit landmarks while match is active' });
      return;
    }
    const body = req.body as {
      expectedRevision?: number;
      landmarks?: RoomLandmarkV2[];
      nodeBindings?: RoomNodeBindingV2[];
    };
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Request body must be an object' });
      return;
    }
    if (typeof body.expectedRevision !== 'number' || !Number.isSafeInteger(body.expectedRevision)) {
      res.status(400).json({ error: 'expectedRevision is required and must be a safe integer' });
      return;
    }
    if (body.expectedRevision !== activePackage.mapRevision) {
      res.status(409).json({ error: 'Map revision conflict; reload room package before saving' });
      return;
    }
    let next: RoomPackageV2;
    try {
      next = validateRoomPackageV2({
        ...activePackage,
        mapRevision: activePackage.mapRevision + 1,
        landmarks: body.landmarks ?? activePackage.landmarks,
        nodeBindings: body.nodeBindings ?? activePackage.nodeBindings,
      });
    } catch (error: any) {
      res.status(400).json({ error: 'Invalid landmark update', detail: error?.message ?? String(error) });
      return;
    }
    const graphError = validateBindingsAgainstGraph(next);
    if (graphError) {
      res.status(400).json({ error: graphError });
      return;
    }
    installRoomPackage(next, res, 'landmarks');
  });

  app.get('/api/unified/status', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    const t = now();
    const hostId: string | null = haunt.getHost();
    const refSnap = isWave13(hauntType) ? haunt.getSnapshot(null) : hostId ? haunt.getSnapshot(hostId) : null;
    const waveView = isWave13(hauntType) ? wave13Status(hauntType, refSnap) : null;
    // La Llorona: the public log's GHOST_WHISPERS lines carry only a count. Who, what and where never leave the engine.
    if (hauntType === 'llorona' && waveView) {
      const lines = (haunt.getLog() as any[]).filter((ev) => ev?.type === 'GHOST_WHISPERS');
      Object.assign(waveView, {
        whispers: { beats: lines.length, count: lines.reduce((n, ev) => n + (Number.isInteger(ev.lies) ? ev.lies : 0), 0) },
      });
    }
    const players = Array.isArray(refSnap?.players)
      ? refSnap.players.map((p: any) => isWave13(hauntType) ? { ...publicSeat(p), ...micField(p.id) } : ({
          id: p.id,
          name: p.name,
          connected: Boolean(p.connected),
          downed: Boolean(p.downed),
          webbed: Boolean(p.webbed),
          nodeId: p.nodeId ?? null,
          trackingState: p.trackingState ?? 'tracking',
          trackingImmune: Boolean(p.trackingImmune),
          coins: Number(p.coins ?? 0),
          professionId: typeof p.professionId === 'string' ? p.professionId : null,
          itemCount: Array.isArray(p.items) ? p.items.length : Array.isArray(p.inventory) ? p.inventory.length : 0,
        }))
      : [];
    const phase = haunt.getPhase();
    const purses = haunt.nightPurses();
    const nightStatus = refSnap?.night
      ? {
          ...refSnap.night,
          pickMode,
          pick: lastPick,
          // The console is the host's own screen and the party's TV: it shows coins and the thing in each hand.
          players: refSnap.night.players.map((p: any) => ({
            ...p, coins: purses[p.id] ?? 0,
            held: BAG_ITEMS[refSnap.players.find((q: any) => q.id === p.id)?.bagHeld]?.name ?? null,
          })),
          shop: refSnap.night.merchant ? refSnap.haunt?.shop?.catalog ?? [] : [],
        }
      : null;
    const roundMatch = /^R(\d+)$/.exec(phase);
    const round = roundMatch ? Number(roundMatch[1]) : null;
    const scenarioId = refSnap?.scenarioId ?? defaultScenarioId(hauntType);
    const tributes =
      hauntType === 'minotaur'
        ? refSnap?.haunt
          ? {
              delivered: Number(refSnap.haunt.tributesDelivered ?? 0),
              target: Number(refSnap.haunt.tributesTarget ?? 10),
              remaining: Number(refSnap.haunt.tributesRemaining ?? 10),
            }
          : { delivered: 0, target: 10, remaining: 10 }
        : null;
    const wards = refSnap?.haunt?.wards ?? null;
    const mirror = refSnap?.haunt?.mirror ?? null;
    const seals = refSnap?.haunt?.seals ?? null;
    const thaws = Array.isArray(refSnap?.haunt?.thaws) ? refSnap.haunt.thaws : [];
    const golem = refSnap?.haunt?.golem ?? null;
    const flood = hauntType === 'flood' ? waveView : refSnap?.haunt?.flood ?? null;
    const clown = refSnap?.haunt?.clown ?? null;
    const werewolf = refSnap?.haunt?.werewolf ?? null;
    const cerberus = refSnap?.haunt?.cerberus ?? null;
    const fairy = refSnap?.haunt?.fairy ?? null;
    // Demon status is the public view only (refSnap.haunt.demon); the whisper/bargain lives solely in each player's own `you.bargain`.
    const demon = refSnap?.haunt?.demon ?? null;
    // Troll status: unsolved riddle parts are reduced to {part,status} so the public telemetry never carries an unanswered prompt/option list.
    const troll = refSnap?.haunt?.troll ? redactTrollStatus(refSnap.haunt.troll) : null;
    // Public hold list for the console (kind/player/node/remaining only: never a channelId). Demon + Troll only.
    const holds =
      (hauntType === 'demon' || hauntType === 'troll') && Array.isArray(refSnap?.haunt?.holds)
        ? refSnap.haunt.holds.map((h: any) => ({
            kind: typeof h?.kind === 'string' ? h.kind : 'unknown',
            playerId: typeof h?.playerId === 'string' ? h.playerId : null,
            nodeId: typeof h?.nodeId === 'string' ? h.nodeId : null,
            remainingMs: Number.isFinite(h?.remainingMs) ? Number(h.remainingMs) : 0,
          }))
        : null;
    const boss = refSnap?.haunt?.boss ?? null;
    const creature = refSnap?.creature
      ? {
          nodeId: refSnap.creature.nodeId ?? null,
          state: refSnap.creature.state ?? null,
          frozen: Boolean(refSnap.creature.frozen),
        }
      : null;
    const creatures = Array.isArray(refSnap?.haunt?.creatures)
      ? refSnap.haunt.creatures
      : Array.isArray(refSnap?.haunt?.enemies)
        ? refSnap.haunt.enemies
        : [];
    const attacks = publicAttacks(hauntType, refSnap?.haunt);
    const revives = Array.isArray(refSnap?.haunt?.revives) ? refSnap.haunt.revives : [];
    const breather = refSnap?.haunt?.breather ?? null;
    const rawLog =
      typeof haunt.getRecentLog === 'function'
        ? haunt.getRecentLog(12)
        : typeof haunt.getLog === 'function'
          ? haunt.getLog().slice(-12)
          : [];
    const hauntEvents = Array.isArray(rawLog)
      ? rawLog.map((ev: any) => {
          const entry: Record<string, unknown> = {
            t: Number(ev?.t ?? 0),
            phase: typeof ev?.phase === 'string' ? ev.phase : phase,
            type: typeof ev?.type === 'string' ? ev.type : 'unknown',
          };
          if (ev?.type === 'attack-started' && isBruteSwing(hauntType, ev)) {
            entry.cue = 'BRUTE_WINDUP';
            entry.id = ev.id;
            entry.hitAt = ev.hitAt;
          }
          // A surge is public only at impact. No Watchman routing, targets or timers before that.
          // La Llorona: verse progress is public (VERSE_DONE, STAGE_RESET).
          if (hauntType === 'llorona') {
            for (const key of ['verse', 'of', 'surge']) if (Number.isInteger(ev?.[key])) entry[key] = ev[key];
          }
          if (hauntType === 'flood' && ev?.type === 'rise') {
            entry.flooded = ev.flooded;
            entry.surge = ev.surge;
            entry.ordinal = ev.ordinal;
          }
          for (const key of isWave13(hauntType) ? WAVE13_EVENT_KEYS : SAFE_LOG_SUMMARY_KEYS) {
            const val = ev?.[key];
            if (val !== undefined && val !== null && (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')) {
              entry[key] = val;
            }
          }
          // Why a fresh puddle did not count is public: the party has to know what to do differently.
          if (hauntType === 'spitter' && ev?.type === 'no-score') entry.reason = ev.reason;
          // Why the role passed ('idle' or 'left') is public.
          if (hauntType === 'crimson-jack' && ev?.type === 'heir-changed') entry.reason = ev.reason;
          if (Array.isArray(ev?.floodedNodes) && entry.floodedCount === undefined) {
            entry.floodedCount = ev.floodedNodes.length;
          }
          return entry;
        })
      : [];
    const recentEvents =
      overlayLog.length > 0
        ? [...hauntEvents, ...overlayLog.slice(-6)]
            .sort((a, b) => Number(a.t ?? 0) - Number(b.t ?? 0))
            .slice(-12)
        : hauntEvents;
    const availableGameTypes = GAME_TYPES.map((g: any) => ({
      index: g.index,
      id: g.id,
      name: g.name,
      minPlayers: g.minPlayers,
      arInputSummary: g.arInputSummary,
    }));
    res.json({
      roomId: activePackage.roomId,
      frameId: activePackage.frameId,
      mapRevision: activePackage.mapRevision,
      hauntType,
      availableHaunts: [...AVAILABLE_HAUNTS],
      gameType: gameTypeResolution.gameTypeId,
      gameTypeName: gameTypeResolution.gameName,
      gameTypeWalkLog: gameTypeResolution.walkLog,
      availableGameTypes,
      gameTypeState: publicGameTypeState(),
      night: nightStatus,
      scenarioId,
      phase,
      round,
      tributes,
      wards,
      mirror,
      seals,
      thaws,
      golem,
      flood,
      clown,
      werewolf,
      cerberus,
      fairy,
      demon,
      troll,
      guardian: hauntType === 'guardian' ? waveView : null,
      brute: hauntType === 'brute' ? waveView : null,
      sage: hauntType === 'sage' ? waveView : null,
      llorona: hauntType === 'llorona' ? waveView : null,
      leviathan: hauntType === 'leviathan' ? waveView : null,
      hunter: hauntType === 'hunter' ? waveView : null,
      darkness: hauntType === 'darkness' ? waveView : null,
      pharaoh: hauntType === 'pharaoh' ? waveView : null,
      mech: hauntType === 'mech' ? waveView : null,
      hanged: hauntType === 'hanged' ? waveView : null,
      kraken: hauntType === 'kraken' ? waveView : null,
      shoggoth: hauntType === 'shoggoth' ? waveView : null,
      camazotz: hauntType === 'camazotz' ? waveView : null,
      moult: hauntType === 'moult' ? waveView : null,
      'star-spawn': hauntType === 'star-spawn' ? waveView : null,
      lamp: hauntType === 'lamp' ? waveView : null,
      'deep-one': hauntType === 'deep-one' ? waveView : null,
      mimic: hauntType === 'mimic' ? waveView : null,
      spitter: hauntType === 'spitter' ? waveView : null,
      'crimson-jack': hauntType === 'crimson-jack' ? waveView : null,
      scarecrow: hauntType === 'scarecrow' ? waveView : null,
      holds,
      boss: hauntType === 'troll' && boss ? redactTrollStatus(boss) : boss,
      creature,
      creatures,
      attacks,
      revives,
      breather,
      recentEvents,
      hostId,
      hostPaused: Boolean(haunt.isHostPaused()),
      stopped: phase === 'STOPPED',
      stopGeneration: getHauntStopGeneration(),
      landmarkCount: activePackage.landmarks.length,
      nodeBindingCount: activePackage.nodeBindings.length,
      connectedClients: joinedClientsCount(),
      caseDirector: !night.kid ? director?.status(t, [...sessions.values()].flatMap(seat => seat.socket?.connected ? [seat.socket.id] : [])) : undefined,
      players: players.map((p: any) => ({ ...p, look: sessions.get(p.id)?.look, lookPhoto: sessions.get(p.id)?.photo?.id, facePhoto: sessions.get(p.id)?.face?.id })),
      serverTimeMs: t,
    });
  });

  app.get('/api/unified/motionbricks/status', (_req: Request, res: Response) => {
    res.json(motionBricks.getStatus());
  });

  // The phone's own picture of its card, so the TV shows exactly what the player dressed. Only for the seat whose secret comes along.
  app.post('/api/unified/look-photo/:playerId', (req: Request, res: Response, next) => {
    const session = sessions.get(String(req.params.playerId));
    const secret = req.headers['x-haunt-player-secret'];
    if (!session?.look || typeof secret !== 'string' || !secretMatches(session.secret, secret)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    next();
  }, express.raw({ type: 'image/png', limit: LOOK_PHOTO_MAX_BYTES }), (req: Request, res: Response) => {
    const session = sessions.get(String(req.params.playerId));
    const png = req.body;
    if (!session || !Buffer.isBuffer(png) || png.length < 100 || !png.subarray(0, 8).equals(PNG_MAGIC)) {
      res.status(400).json({ error: 'a PNG is needed' });
      return;
    }
    const id = crypto.createHash('sha256').update(png).digest('hex').slice(0, 24);
    if (session.photo?.id !== id) {
      session.photo = { id, png };
      broadcastSnapshots(false);
    }
    res.json({ id });
  });
  app.get('/api/unified/look-photo/:id', (req: Request, res: Response) => {
    const photo = [...sessions.values()].find((x) => x.photo?.id === req.params.id)?.photo;
    if (!photo) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=86400, immutable');
    res.type('image/png').send(photo.png);
  });

  // Aligned selfie face texture (session-ephemeral RAM only on the LAN host) so linked phones paint each player's 3D head.
  app.post('/api/unified/face-photo/:playerId', (req: Request, res: Response, next) => {
    const session = sessions.get(String(req.params.playerId));
    const secret = req.headers['x-haunt-player-secret'];
    if (!session || typeof secret !== 'string' || !secretMatches(session.secret, secret)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const t = now();
    if (session.faceAt !== undefined && t - session.faceAt < FACE_UPLOAD_MIN_GAP_MS) {
      res.status(429).json({ error: 'Too fast' });
      return;
    }
    next();
  }, express.raw({ type: 'image/jpeg', limit: FACE_PHOTO_MAX_BYTES }), (req: Request, res: Response) => {
    const session = sessions.get(String(req.params.playerId));
    const jpg = req.body;
    if (!session || !Buffer.isBuffer(jpg) || jpg.length < 100) {
      res.status(400).json({ error: 'a JPEG is needed' });
      return;
    }
    const dims = parseJpegDimensions(jpg);
    if (!dims || dims.width < 16 || dims.height < 16 || dims.width > FACE_PHOTO_MAX_DIM || dims.height > FACE_PHOTO_MAX_DIM) {
      res.status(400).json({ error: 'valid JPEG dimensions <= 1024px are required' });
      return;
    }
    session.faceAt = now();
    const id = crypto.createHash('sha256').update(jpg).digest('hex').slice(0, 24);
    if (session.face?.id !== id) {
      session.face = { id, jpg };
      broadcastSnapshots(false);
    }
    res.json({ id });
  });
  app.delete('/api/unified/face-photo/:playerId', (req: Request, res: Response) => {
    const session = sessions.get(String(req.params.playerId));
    const secret = req.headers['x-haunt-player-secret'];
    if (!session || typeof secret !== 'string' || !secretMatches(session.secret, secret)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (session.face) {
      session.face = undefined;
      broadcastSnapshots(false);
    }
    res.json({ ok: true });
  });
  app.get('/api/unified/face-photo/:id', (req: Request, res: Response) => {
    const secret = req.headers['x-haunt-player-secret'];
    const authed = typeof secret === 'string' && [...sessions.values()].some((s) => s.socket !== null && secretMatches(s.secret, secret));
    if (!authed) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const face = [...sessions.values()].find((x) => x.socket !== null && x.face?.id === req.params.id)?.face;
    if (!face) {
      res.status(404).end();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.type('image/jpeg').send(face.jpg);
  });

  /** Puts the chosen haunt and game type in place. Everyone keeps their seat. Returns a sentence when it failed. */
  function installSelection(
    rawHauntType: HauntType | undefined, nextType: HauntType, nextResolution: any,
    nextRequestedGameType: string, gameTypeGiven: boolean, nextSumS: number, t: number,
  ): string | null {
    if (rawHauntType !== undefined) {
      const prevHostId: string | null = haunt.getHost();
      const prevSnap = isWave13(hauntType) ? haunt.getSnapshot(null) : prevHostId ? haunt.getSnapshot(prevHostId) : null;
      const prevTrackingByPlayer = new Map<string, 'tracking' | 'limited' | 'lost'>();
      if (Array.isArray(prevSnap?.players)) {
        for (const p of prevSnap.players) {
          if (
            p &&
            typeof p.id === 'string' &&
            (p.trackingState === 'tracking' || p.trackingState === 'limited' || p.trackingState === 'lost')
          ) {
            prevTrackingByPlayer.set(p.id, p.trackingState);
          }
        }
      }

      const nextHaunt = createHauntInstance(nextType);
      const orderedSessions: SessionEntry[] = [];
      if (prevHostId && sessions.has(prevHostId)) {
        orderedSessions.push(sessions.get(prevHostId)!);
      }
      for (const session of sessions.values()) {
        if (session.playerId !== prevHostId) {
          orderedSessions.push(session);
        }
      }

      for (const session of orderedSessions) {
        const added = nextHaunt.addPlayer({ id: session.playerId, name: session.name });
        if (!added?.ok) {
          return `Failed to transfer player ${session.playerId} to ${nextType}`;
        }
        packBag(nextHaunt, session);
        const profession = prevSnap?.players?.find((p: any) => p.id === session.playerId)?.professionId;
        if (typeof profession === 'string') { // chosen in this lobby, so it moves along
          nextHaunt.dispatch(session.playerId, { type: 'selectProfession', commandId: internalCommandId('carry'), stopGeneration: 0, professionId: profession }, t);
        }
        const isConnected = Boolean(session.socket && session.socket.connected);
        if (!isConnected) {
          nextHaunt.setConnected(session.playerId, false, t);
        }
        const sockEntry = session.socket ? clients.get(session.socket) : undefined;
        const trackingState = prevTrackingByPlayer.get(session.playerId) ?? sockEntry?.lastPose?.trackingState ?? session.trackingState;
        session.trackingState = trackingState;
        if (trackingState !== 'tracking') {
          nextHaunt.setTrackingState(session.playerId, trackingState, t);
        }
      }

      if (nextType !== hauntType) for (const session of sessions.values()) delete session.micStatus;
      hauntType = nextType;
      haunt = nextHaunt;
      lastHivePhase = haunt.getPhase();
      hauntRevision++;
      caseFile = newCaseFile();
      // A switch may shorten the reconnect deadline for an already-disconnected seat.
      if (isWave13(hauntType) && pruneExpiredSessions(t, true)) {
        nextResolution = resolveActiveGameType(nextRequestedGameType, nextType, sessions.size, nextSumS);
      }
    }

    requestedGameType = gameTypeGiven ? nextRequestedGameType : 'default';
    requestedSumS = nextSumS;
    gameTypeResolution = nextResolution;
    const playerIds = Array.from(sessions.keys()).sort();
    gameTypeOverlay = buildGameTypeOverlay(
      gameTypeResolution,
      hauntType,
      Math.max(1, sessions.size),
      requestedSumS,
      t,
      playerIds,
    );
    overlayLog.length = 0;
    syncOverlayPlayers(t);

    for (const clientEntry of clients.values()) {
      clientEntry.lastSnap = null;
      if (rawHauntType !== undefined) resetPoseWindow(clientEntry);
    }
    return null;
  }

  const swapHaunt = (type: HauntType, t: number) => {
    const chosen = requestedGameType !== 'default'; // a game type picked on the console stays
    const wanted = chosen ? requestedGameType : DEFAULT_HAUNT_GAME_TYPE[type] ?? 'default';
    return installSelection(type, type, resolveActiveGameType(wanted, type, Math.max(1, sessions.size), requestedSumS), wanted, chosen, requestedSumS, t);
  };
  /** The party's things and professions choose the haunt, just before it begins. False when the haunt stays as it is. */
  function rollHaunt(t: number): boolean {
    if (pickMode !== 'math' || haunt.getPhase() !== 'LOBBY' || haunt.isHostPaused()) return false;
    const pick = pickHaunt(haunt.nightCards(), { played: night.played });
    if (!pick || !AVAILABLE_HAUNTS.includes(pick.type)) return false;
    lastPick = pick;
    night.how = 'math';
    return pick.type !== hauntType && swapHaunt(pick.type, t) === null;
  }
  /** After the end: a fresh lobby with the same players, coins and XP. */
  function nextHaunt(t: number): boolean {
    syncHivePhase();
    if (!['COMPLETE', 'FAILED'].includes(haunt.getPhase()) || swapHaunt(hauntType, t) !== null) return false;
    clearHiveFlushTimer();
    finalFlushUsedRounds.clear();
    pendingIntermissionRound = null;
    hiveInFlightDeterministicRound = null;
    nemesisDirector.abortPending();
    hiveIntermissionSeq += 1;
    hiveIntermissionInFlight = false;
    lastRecordedSurvivalPhase = null;
    hiveTelemetry.resetRound(1);
    votedStyleId = undefined;
    votedOverrideTier = false;
    voteSeq += 1;
    syncHiveKidMode();
    broadcastSnapshots(true);
    return true;
  }

  app.post('/api/unified/switch-haunt', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    if (!isActiveHostSecret(req)) {
      res.status(403).json({ error: 'Forbidden: host-only action requires active host secret' });
      return;
    }
    const rawHauntType = req.body?.hauntType;
    const rawGameType = req.body?.gameType;
    const rawSumS = req.body?.sumS;
    if (rawHauntType === undefined && rawGameType === undefined) {
      res.status(400).json({ error: 'At least one of hauntType or gameType must be provided' });
      return;
    }
    if (rawHauntType !== undefined && !AVAILABLE_HAUNTS.includes(rawHauntType)) {
      res.status(400).json({ error: `hauntType must be ${AVAILABLE_HAUNTS.slice(0, -1).join(', ')}, or ${AVAILABLE_HAUNTS.at(-1)}` });
      return;
    }
    if (rawGameType !== undefined && (typeof rawGameType !== 'string' || !rawGameType.trim())) {
      res.status(400).json({ error: 'gameType must be a non-empty string' });
      return;
    }
    if (rawSumS !== undefined && (typeof rawSumS !== 'number' || !Number.isFinite(rawSumS))) {
      res.status(400).json({ error: 'sumS must be a finite number' });
      return;
    }

    const nextType: HauntType = rawHauntType !== undefined ? rawHauntType : hauntType;
    const nextRequestedGameType: string =
      rawGameType !== undefined
        ? rawGameType.trim().toLowerCase()
        : DEFAULT_HAUNT_GAME_TYPE[nextType] ?? 'default';
    const nextSumS: number = rawSumS !== undefined ? Math.trunc(rawSumS) : requestedSumS;

    let nextResolution: any;
    try {
      nextResolution = resolveActiveGameType(
        nextRequestedGameType,
        nextType,
        Math.max(1, sessions.size),
        nextSumS,
      );
    } catch (err: any) {
      res.status(400).json({ error: err?.message ?? 'Invalid gameType' });
      return;
    }

    if (haunt.getPhase() !== 'LOBBY') {
      res.status(409).json({ error: 'Haunt can only be switched in LOBBY', code: 'WRONG_PHASE' });
      return;
    }

    const t = now();
    const failed = installSelection(rawHauntType, nextType, nextResolution, nextRequestedGameType, rawGameType !== undefined, nextSumS, t);
    if (failed) {
      res.status(500).json({ error: failed });
      return;
    }
    if (rawHauntType !== undefined) {
      pickMode = 'host';
      night.how = 'host';
      lastPick = null;
    }

    broadcastSnapshots(true);

    const activeHostId: string | null = haunt.getHost();
    const nextSnap = activeHostId ? haunt.getSnapshot(activeHostId) : null;
    res.json({
      ok: true,
      hauntType,
      scenarioId: nextSnap?.scenarioId ?? defaultScenarioId(hauntType),
      gameType: gameTypeResolution.gameTypeId,
      gameTypeName: gameTypeResolution.gameName,
      gameTypeWalkLog: gameTypeResolution.walkLog,
      phase: haunt.getPhase(),
      stopGeneration: getHauntStopGeneration(),
    });
  });

  app.post('/api/unified/action', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    if (!isActiveHostSecret(req)) {
      res.status(403).json({ error: 'Forbidden: host-only action requires active host secret' });
      return;
    }
    const action = req.body?.action;
    if (typeof action !== 'string' || !ALLOWED_HOST_ACTIONS.has(action)) {
      res.status(400).json({ error: 'action must be one of begin, start, skipBreather' });
      return;
    }
    if (!Number.isInteger(req.body?.stopGeneration) || req.body.stopGeneration < 0) {
      res.status(400).json({ error: 'stopGeneration is required and must be a non-negative integer' });
      return;
    }
    const hostId: string | null = haunt.getHost();
    if (!hostId) {
      res.status(409).json({ error: 'No active host for action' });
      return;
    }
    const t = now();
    let stopGeneration = req.body.stopGeneration as number;
    let result: any;
    try {
      if (action === 'begin' && stopGeneration === getHauntStopGeneration() && rollHaunt(t)) stopGeneration = getHauntStopGeneration();
      result = haunt.dispatch(
        hostId,
        { type: action, commandId: internalCommandId('http-action'), stopGeneration },
        t,
      );
    } catch {
      res.status(500).json({ error: 'Failed to execute host action' });
      return;
    }
    if (!result?.ok) {
      res.status(409).json({ error: result?.error?.message || 'Action rejected', code: result?.error?.code });
      return;
    }
    if (action === 'skipBreather' && !result.replayed) handleSkipBreather();
    if (action === 'begin' && !result.replayed) {
      rebuildGameTypeOverlay(t);
    } else {
      advanceOverlay(t);
    }
    syncHivePhase();
    broadcastSnapshots(true);
    res.json({
      ok: true,
      action,
      phase: haunt.getPhase(),
      stopGeneration: getHauntStopGeneration(),
    });
  });

  // The host's switches for the evening: children's mode, skip the lessons, back to the lobby, and who picks the haunt.
  app.post('/api/unified/night', (req: Request, res: Response) => {
    if (!isActiveHostSecret(req)) {
      res.status(403).json({ error: 'Forbidden: host-only action requires active host secret' });
      return;
    }
    const parsed = NightActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'action must be kid (with on), skipTutorial, next or pick (with mode math or host)' });
      return;
    }
    const body = parsed.data;
    const t = now();
    let result: any = { ok: true };
    if (body.action === 'next') {
      if (!nextHaunt(t)) result = { ok: false, error: { code: 'WRONG_PHASE', message: 'The haunt is not over yet.' } };
    } else if (body.action === 'pick') {
      pickMode = body.mode;
      if (body.mode === 'host') { night.how = 'host'; lastPick = null; }
    } else result = haunt.hostNight(body.action, body.action === 'kid' ? body.on : undefined);
    if (!result.ok) {
      res.status(409).json({ error: result.error.message, code: result.error.code });
      return;
    }
    syncHivePhase();
    broadcastSnapshots(true);
    res.json({ ok: true, phase: haunt.getPhase(), pickMode, kid: night.kid });
  });

  app.post('/api/unified/atmosphere', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    const effect = req.body?.effect;
    if (typeof effect !== 'string' || !Object.hasOwn(ATMOSPHERE_EFFECTS, effect)) {
      res.status(400).json({ error: 'effect must be one of ' + Object.keys(ATMOSPHERE_EFFECTS).join(', ') });
      return;
    }
    const t = now();
    pumpAtmosphere(t); // a pause since the last tick must win over the button
    const override = atmosphere.trigger(effect as AtmosphereEffect, t);
    if (!override) {
      res.status(409).json({ error: 'Lights can only be played during a running round' });
      return;
    }
    pumpAtmosphere(t);
    res.json({ ok: true, override });
  });

  app.post('/api/unified/all-stop', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    const rawReason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 120) : '';
    const reason = rawReason || 'desktop-all-stop';
    const by = isActiveHostSecret(req) ? (haunt.getHost() || 'host') : 'desktop';
    const result = triggerUnifiedAllStop(by, reason);
    res.json({
      ok: result.ok,
      stopGeneration: result.stopGeneration,
      phase: haunt.getPhase(),
      hostPaused: Boolean(haunt.isHostPaused()),
    });
  });

  app.post('/api/unified/resume', (req: Request, res: Response) => {
    if (!isAuthorizedEditor(req)) {
      res.status(401).json({ error: 'Unauthorized: host secret or controller token required' });
      return;
    }
    // Owner decision #1: ALL-STOP resume is strictly host-only.
    if (!isActiveHostSecret(req)) {
      res.status(403).json({ error: 'Forbidden: host-only resume requires active host secret' });
      return;
    }
    const hostId: string | null = haunt.getHost();
    if (!hostId) {
      res.status(409).json({ error: 'No active host to resume match' });
      return;
    }
    if (!Number.isInteger(req.body?.stopGeneration) || req.body.stopGeneration < 0) {
      res.status(400).json({ error: 'stopGeneration is required and must be a non-negative integer' });
      return;
    }
    const t = now();
    const expectedGen = getHauntStopGeneration();
    if (req.body.stopGeneration !== expectedGen) {
      res.status(409).json({ error: `Stale stopGeneration; current is ${expectedGen}` });
      return;
    }
    let result: any;
    try {
      result = haunt.dispatch(
        hostId,
        { type: 'resume', commandId: internalCommandId('http-resume'), stopGeneration: expectedGen },
        t,
      );
    } catch (error: any) {
      res.status(500).json({ error: 'Internal resume error', detail: error?.message ?? String(error) });
      return;
    }
    if (!result?.ok) {
      res.status(409).json({ error: result?.error?.message || 'Resume rejected', code: result?.error?.code });
      return;
    }
    advanceOverlay(t);
    broadcastSnapshots(true);
    const resumeEvent = {
      resumedBy: hostId,
      stopGeneration: getHauntStopGeneration(),
      timestamp: t,
    };
    io.emit('unifiedResumed', resumeEvent);
    if (options.onResume) {
      options.onResume(resumeEvent);
    }
    res.json({
      ok: true,
      phase: haunt.getPhase(),
      stopGeneration: getHauntStopGeneration(),
      hostPaused: Boolean(haunt.isHostPaused()),
    });
  });

  function joinedClientsCount(): number {
    let count = 0;
    for (const c of clients.values()) if (c.joined) count += 1;
    return count;
  }

  io.on('connection', (socket: Socket) => {
    let entry: SocketState | null = null;
    const handshakeTimer: NodeJS.Timeout = setTimeout(() => {
      if (!entry || !entry.joined) {
        sendError(socket, 'JOIN_TIMEOUT', 'join or rejoin timed out');
        socket.disconnect(true);
      }
    }, handshakeTimeoutMs);
    handshakeTimer.unref();

    function clearHandshakeTimer(): void {
      clearTimeout(handshakeTimer);
    }

    socket.on('frame', (raw: unknown) => {
      if (entry && (entry.superseded || sessions.get(entry.playerId)?.socket !== socket)) return;
      let text: string;
      try {
        text = typeof raw === 'string' ? raw : JSON.stringify(raw);
      } catch {
        sendError(socket, 'BAD_MESSAGE', 'unserializable frame');
        return;
      }
      if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_FRAME_BYTES) {
        sendError(socket, 'PAYLOAD_TOO_LARGE', `frame exceeds ${MAX_FRAME_BYTES}-byte limit`);
        return;
      }

      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch {
        sendError(socket, 'BAD_MESSAGE', 'invalid JSON');
        return;
      }

      if (!entry && parsed && parsed.type === 'rejoin') {
        const rj = RejoinSchema.safeParse(parsed);
        if (!rj.success) {
          clearHandshakeTimer();
          sendError(socket, 'REJOIN_DENIED', 'unknown, expired or wrong rejoin secret');
          socket.disconnect(true);
          return;
        }
        const t = now();
        pruneExpiredSessions(t);
        const live = sessions.get(rj.data.playerId);
        if (!live || !secretMatches(live.secret, rj.data.secret)) {
          clearHandshakeTimer();
          sendError(socket, 'REJOIN_DENIED', 'unknown, expired or wrong rejoin secret');
          socket.disconnect(true);
          return;
        }
        clearHandshakeTimer();
        const oldSocket = live.socket;
        if (oldSocket && oldSocket !== socket) {
          const oldEntry = clients.get(oldSocket);
          if (oldEntry) oldEntry.superseded = true;
          clients.delete(oldSocket);
          oldSocket.disconnect(true);
        }
        live.socket = socket;
        delete live.micStatus; // the phone sends it again
        entry = {
          socket,
          playerId: rj.data.playerId,
          name: live.name,
          joined: true,
          superseded: false,
          lastSnap: null,
          stillSinceMs: null,
          baselineY: null,
          poseHistory: [],
          lastPose: null,
        };
        clients.set(socket, entry);
        tv?.joined(entry.playerId);
        haunt.setConnected(entry.playerId, true, t);
        if (!oldSocket) live.trackingState = 'tracking';
        syncOverlayPlayers(t);
        emitFrame(socket, {
          type: 'joined',
          playerId: entry.playerId,
          name: live.name,
          secret: live.secret,
          isHost: haunt.getSnapshot(entry.playerId).haunt.host === entry.playerId,
          roomId: activePackage.roomId,
          mapRevision: activePackage.mapRevision,
          rejoined: true,
        });
        if (hiveEnabled) {
          const activePatch = Boolean(night.kid)
            ? nemesisDirector.reAuditActivePatch(hauntType, true)
            : nemesisDirector.getActivePatch();
          socket.emit('hiveMutationPatch', activePatch ?? nemesisDirector.buildSafeResetPatch(hauntType, Boolean(night.kid)));
        }
        broadcastSnapshots(true);
        return;
      }

      if (!entry) {
        const join = JoinSchema.safeParse(parsed);
        if (!join.success) {
          clearHandshakeTimer();
          sendError(socket, 'BAD_JOIN', 'first frame must be join or rejoin');
          socket.disconnect(true);
          return;
        }
        const t = now();
        pruneExpiredSessions(t);
        if (sessions.size >= maxClients || joinedClientsCount() >= maxClients) {
          clearHandshakeTimer();
          sendError(socket, 'SERVER_FULL', 'party is full');
          socket.disconnect(true);
          return;
        }
        clientCounter += 1;
        const playerId = `p${clientCounter}`;
        const name = sanitizeName(join.data.name) || playerId;
        const added = haunt.addPlayer({ id: playerId, name });
        if (!added.ok) {
          clearHandshakeTimer();
          sendError(socket, added.error.code, added.error.message);
          socket.disconnect(true);
          return;
        }
        clearHandshakeTimer();
        const secret = crypto.randomBytes(24).toString('hex');
        entry = {
          socket,
          playerId,
          name,
          joined: true,
          superseded: false,
          lastSnap: null,
          stillSinceMs: null,
          baselineY: null,
          poseHistory: [],
          lastPose: null,
        };
        clients.set(socket, entry);
        sessions.set(playerId, { playerId, name, secret, socket, goneAt: 0, trackingState: 'tracking' });
        tv?.joined(playerId);
        syncOverlayPlayers(t);
        emitFrame(socket, {
          type: 'joined',
          playerId,
          name,
          secret,
          isHost: haunt.getSnapshot(playerId).haunt.host === playerId,
          roomId: activePackage.roomId,
          mapRevision: activePackage.mapRevision,
        });
        if (hiveEnabled) {
          const activePatch = Boolean(night.kid)
            ? nemesisDirector.reAuditActivePatch(hauntType, true)
            : nemesisDirector.getActivePatch();
          if (activePatch) {
            socket.emit('hiveMutationPatch', activePatch);
          } else if (Boolean(night.kid)) {
            socket.emit('hiveMutationPatch', nemesisDirector.buildSafeResetPatch(hauntType, true));
          }
        }
        broadcastSnapshots(true);
        return;
      }

      const st = entry;
      if (parsed?.type === 'micStatus') return handleMicStatus(socket, st, parsed);
      if (parsed?.type === 'setLook') return handleLook(socket, st, parsed);
      if (parsed?.type === 'caseAnswer' && caseFile) {
        const command = CaseAnswerSchema.safeParse(parsed);
        if (!command.success) {
          const id = opaqueId.safeParse(parsed.commandId);
          return sendError(socket, 'BAD_COMMAND', 'invalid case answer', id.success ? id.data : undefined);
        }
        const { commandId, stopGeneration, caseId, choice } = command.data;
        // A late timer tick must never extend the answer window. Use the same clock as skipBreather.
        const t = now();
        const before = haunt.getPhase();
        pruneExpiredSessions(t);
        haunt.advanceTo(t);
        if (before !== haunt.getPhase()) {
          advanceOverlay(t);
          broadcastSnapshots(true);
        }
        if (st.superseded || sessions.get(st.playerId)?.socket !== socket) return;
        if (stopGeneration !== getHauntStopGeneration())
          return sendError(socket, 'STALE_GENERATION', 'case answer from an earlier stop generation', commandId);
        const phase = haunt.getPhase();
        if (phase === 'STOPPED') return sendError(socket, 'STOPPED', 'game stopped', commandId);
        if (haunt.isHostPaused()) return sendError(socket, 'HOST_PAUSED', 'host paused', commandId);
        if (!caseFile.answer(st.playerId, phase, caseId, choice))
          return sendError(socket, 'BAD_COMMAND', 'case or choice unavailable', commandId);
        // Never broadcast another seat's guess or trigger a party-wide refresh on a private action.
        return sendSnapshot(st, true);
      }
      const schema = (isWave13(hauntType) ? WAVE13_COMMANDS[hauntType].or(ShopCommandSchema) : LegacyCommandSchema).or(BagCommandSchema);
      const parsedCmd = schema.safeParse(parsed);
      if (!parsedCmd.success) {
        // Echo a well-formed envelope commandId even when the payload fails, so concurrent commands stay correlatable.
        const envelopeId = typeof (parsed as any)?.commandId === 'string' && (parsed as any).commandId.length >= 1 && (parsed as any).commandId.length <= 128
          ? (parsed as any).commandId
          : undefined;
        sendError(socket, 'BAD_COMMAND', 'command failed schema validation', envelopeId);
        return;
      }

      const t = now();
      if (isWave13(hauntType)) pruneExpiredSessions(t);
      const prevGen = getHauntStopGeneration();
      const wasStopped = haunt.getPhase() === 'STOPPED';

      if (parsedCmd.data.type === 'castGameVote') {
        if (parsedCmd.data.stopGeneration !== prevGen) {
          sendError(socket, 'STALE_GENERATION', `stale stopGeneration; current is ${prevGen}`, parsedCmd.data.commandId);
          return;
        }
        if (haunt.isHostPaused()) {
          sendError(socket, 'HOST_PAUSED', 'match is paused while host is disconnected', parsedCmd.data.commandId);
          return;
        }
        if (wasStopped) {
          sendError(socket, 'STOPPED', 'match is stopped', parsedCmd.data.commandId);
          return;
        }
        const playerSnap = haunt.getSnapshot(st.playerId);
        const trackingState = playerSnap?.you?.trackingState ?? st.lastPose?.trackingState ?? 'tracking';
        if (trackingState === 'lost') {
          sendError(socket, 'TRACKING_LOST', 'cannot vote while tracking is lost', parsedCmd.data.commandId);
          return;
        }
        // The host timer can be late. Close the previous meeting before applying input at the boundary.
        haunt.advanceTo(t);
        advanceOverlay(t);
        const voteRes = gameTypeOverlay.castVote(st.playerId, parsedCmd.data.targetId, overlayTime(t), parsedCmd.data.commandId);
        if (!voteRes?.ok) {
          sendError(socket, 'INVALID_VOTE', voteRes?.error ?? 'vote rejected', parsedCmd.data.commandId);
          return;
        }
        if (voteRes.replayed) emitFrame(socket, { type: 'command-replayed', commandId: parsedCmd.data.commandId });
        if (voteRes.resolved) {
          advanceOverlay(t);
          broadcastSnapshots(true);
        } else sendSnapshot(st, true);
        return;
      }

      let dispatchPayload: any = parsedCmd.data;
      if (parsedCmd.data.type === 'nightNext' && st.playerId === haunt.getHost() && parsedCmd.data.stopGeneration === prevGen && nextHaunt(t)) return;
      if (parsedCmd.data.type === 'begin' && st.playerId === haunt.getHost() && parsedCmd.data.stopGeneration === prevGen && rollHaunt(t)) {
        dispatchPayload = { ...parsedCmd.data, stopGeneration: getHauntStopGeneration() };
      }
      // Older clients send a damage amount on boss hits. Validate the original frame for
      // compatibility, then leave damage, item modifiers, range and phase rules to the engine.
      // Minotaur alone requires an explicit amount even on its internal dispatch API.
      if (!isWave13(hauntType) && parsedCmd.data.type.startsWith('hit')) {
        dispatchPayload = { ...parsedCmd.data };
        if (dispatchPayload.type === 'hitMinotaur') dispatchPayload.amount = minotaurAttack.STRIKE_DAMAGE;
        else delete dispatchPayload.amount;
      }
      if (parsedCmd.data.type === 'reportMotion') {
        const motionData = parsedCmd.data;
        const staleMotion =
          typeof motionData.stopGeneration === 'number' && motionData.stopGeneration !== prevGen;
        if (!staleMotion && !haunt.isHostPaused() && !wasStopped) {
          syncOverlayPlayers(t);
          gameTypeOverlay.onPlayerPoseMotion(
            st.playerId,
            {
              speedMps: motionData.speedMps ?? 0,
              lateralImpulse: motionData.lateralImpulse ?? 0,
              verticalDipM: motionData.verticalDipM ?? 0,
              isStill: motionData.isStill,
              steadyMs: motionData.steadyMs ?? 0,
              nodeChanged: false,
            },
            t,
          );
        }
        // Only Golem implements an engine-level reportMotion handler; other haunts consume motion
        // via gameTypeOverlay and poseUpdate without returning UNKNOWN_COMMAND error spam.
        if (hauntType !== 'golem') {
          if (!staleMotion) {
            const overlayEvents = advanceOverlay(t);
            if (overlayEvents.length > 0) {
              broadcastSnapshots(true);
            }
          }
          return;
        }
        const normalized: any = { ...motionData };
        if (normalized.sidestep === undefined && typeof normalized.lateralImpulse === 'number' && normalized.lateralImpulse >= 0.45) {
          normalized.sidestep = true;
        }
        if (normalized.gazingAtMouth === undefined) {
          if (normalized.gazeNodeId === 'mouth' && normalized.gazeLocked !== false) {
            normalized.gazingAtMouth = true;
          } else if (normalized.gazeLocked === false) {
            normalized.gazingAtMouth = false;
          }
        }
        dispatchPayload = normalized;
      }

      let result: any;
      try {
        result = haunt.dispatch(st.playerId, dispatchPayload, t);
      } catch (error: any) {
        const message = isWave13(hauntType) ? 'server dispatch error' : error?.message ?? 'server dispatch error';
        sendError(socket, 'INTERNAL', message, parsedCmd.data.commandId);
        return;
      }
      if (!result.ok) {
        sendError(socket, result.error.code, result.error.message, parsedCmd.data.commandId);
        if (isWave13(hauntType)) return; // Already refreshed the issuer. Peers stay on their normal cadence.
      } else if (result.replayed) {
        emitFrame(socket, { type: 'command-replayed', commandId: parsedCmd.data.commandId });
        if (isWave13(hauntType)) return sendSnapshot(st, true);
      } else {
        const curGen = getHauntStopGeneration();
        if (parsedCmd.data.type === 'skipBreather') handleSkipBreather();
        if (parsedCmd.data.type === 'reportSound' && hiveEnabled) {
          const ph = haunt.getPhase();
          if (ph === 'R1' || ph === 'R2' || ph === 'R3') {
            hiveTelemetry.observeSound((parsedCmd.data as { level: 0 | 1 }).level, t);
          }
        }
        if (parsedCmd.data.type === 'trackingState') {
          const session = sessions.get(st.playerId);
          if (session) session.trackingState = parsedCmd.data.state;
          if (parsedCmd.data.state !== 'tracking') resetPoseWindow(st);
        }
        if (parsedCmd.data.type === 'begin') {
          rebuildGameTypeOverlay(t);
        } else if (parsedCmd.data.type === 'allStop' && curGen !== prevGen) {
          clearHiveFlushTimer();
          nemesisDirector.abortPending();
          hiveIntermissionSeq += 1;
          hiveIntermissionInFlight = false;
          hiveInFlightDeterministicRound = null;
          advanceOverlay(t);
          const event = {
            triggeredBy: st.playerId,
            reason: 'all-stop',
            stopGeneration: curGen,
            timestamp: t,
          };
          io.emit('unifiedAllStop', event);
          options.onAllStop?.(event);
        } else if (parsedCmd.data.type === 'resume' && wasStopped && haunt.getPhase() !== 'STOPPED') {
          advanceOverlay(t);
          const event = {
            resumedBy: st.playerId,
            stopGeneration: curGen,
            timestamp: t,
          };
          io.emit('unifiedResumed', event);
          options.onResume?.(event);
        } else {
          advanceOverlay(t);
          // A lease renewal or a microphone sample is private. The next normal tick publishes any
          // elapsed game time without revealing the actor's heartbeat or sample cadence.
          if (isWave13(hauntType) && (parsedCmd.data.type === 'holdAck' || parsedCmd.data.type === 'reportSound')) {
            syncHivePhase();
            return sendSnapshot(st, true);
          }
        }
        syncHivePhase();
      }
      broadcastSnapshots(!isWave13(hauntType));
    });

    if (gore) socket.on('gore_trigger', (raw: unknown) => {
      if (entry?.joined && !entry.superseded && sessions.get(entry.playerId)?.socket === socket &&
          entry.playerId === haunt.getHost()) {
        const ph = haunt.getPhase();
        if (hiveEnabled && (ph === 'R1' || ph === 'R2' || ph === 'R3') && raw && typeof raw === 'object' && typeof (raw as any).type === 'string') {
          hiveTelemetry.observeGore((raw as any).type, now());
        }
        gore.phone(socket,raw);
      }
    });

    socket.on('directorReady', (raw: unknown) => {
      if (!director || night.kid || !entry?.joined || entry.superseded ||
          sessions.get(entry.playerId)?.socket !== socket || haunt.isHostPaused() || haunt.getPhase() === 'STOPPED') return;
      director.acknowledge(socket.id, raw, getHauntStopGeneration(), now());
    });

    socket.on('lightSample', (raw: unknown) => {
      const sample = LightSampleSchema.safeParse(raw);
      if (entry?.joined && !entry.superseded && sample.success) {
        const t = now();
        atmosphere.report(entry.playerId, sample.data, t);
        const ph = haunt.getPhase();
        if (hiveEnabled && (ph === 'R1' || ph === 'R2' || ph === 'R3')) hiveTelemetry.observeLight(sample.data.level, t);
      }
    });

    socket.on('hiveTelemetry', (raw: unknown) => {
      if (!hiveEnabled || !entry?.joined || entry.superseded) return;
      const session = sessions.get(entry.playerId);
      if (!session || session.socket !== socket) return;
      const parsed = TelemetryBatchSchema.safeParse(raw);
      if (!parsed.success) return;
      const activeRound = hiveTelemetry.getActiveRound();
      if (parsed.data.round_number !== undefined && parsed.data.round_number !== activeRound) return;
      const t = now();
      const roundNum = parsed.data.round_number ?? activeRound;
      let usedSet = finalFlushUsedRounds.get(entry.playerId);
      const allowFinalBypass = parsed.data.final === true && !(usedSet?.has(roundNum));
      if (!allowFinalBypass && session.hiveTelemetryAt !== undefined && t - session.hiveTelemetryAt < 1000) return;
      session.hiveTelemetryAt = t;
      if (allowFinalBypass) {
        if (!usedSet) {
          usedSet = new Set<number>();
          finalFlushUsedRounds.set(entry.playerId, usedSet);
        }
        usedSet.add(roundNum);
      }
      hiveTelemetry.ingestBatch(entry.playerId, parsed.data, t);
    });

    socket.on('fearProfile', (raw: unknown) => {
      const profile = FearProfileSchema.safeParse(raw);
      if (!entry?.joined || entry.superseded || !profile.success || typeof haunt.setFearProfile !== 'function') return;
      const session = sessions.get(entry.playerId);
      const t = now();
      if (session && session.fearAt !== undefined && t - session.fearAt < FEAR_PROFILE_MIN_GAP_MS) return;
      if (session) session.fearAt = t;
      haunt.setFearProfile(entry.playerId, profile.data);
    });

    // Opt in per socket: a rejoin is a new socket and says it again. Old phones say nothing and keep today's events.
    socket.on('clientCaps', (raw: unknown) => {
      if (!entry?.joined) return;
      const caps = ClientCapsSchema.safeParse(raw);
      if (caps.success) entry.peerHeadsOnly = caps.data.peerHeadsOnly;
    });

    socket.on('poseUpdate', (raw: unknown) => {
      if (!entry || !entry.joined) {
        socket.emit('poseError', { code: 'NOT_JOINED', message: 'Join before sending poses' });
        return;
      }
      const parsed = PoseUpdateSchema.safeParse(raw);
      if (!parsed.success) {
        socket.emit('poseError', { code: 'INVALID_POSE', message: 'Invalid poseUpdate payload' });
        return;
      }
      const sample = parsed.data;
      if (sample.frameId !== activePackage.frameId) {
        // A delayed response to a pose from the previous room must not evict
        // a newer package that the phone has already accepted.
        const mismatch = {
          code: 'FRAME_MISMATCH', message: 'Pose frameId does not match active RoomPackage v2',
          sampleFrameId: sample.frameId, expectedFrameId: activePackage.frameId,
        };
        socket.emit('poseError', mismatch);
        emitFrame(socket, { type: 'error', ...mismatch });
        return;
      }

      const t = now();
      const wave13 = isWave13(hauntType);
      if (wave13) pruneExpiredSessions(t);
      const session = sessions.get(entry.playerId);
      if (!session || session.socket !== socket) return;
      session.trackingState = sample.trackingState;

      // Tracking loss/limited: reset pose window so relocalization jumps never spike speed or trigger red-light/trap events
      if (sample.trackingState !== 'tracking') {
        resetPoseWindow(entry);
        entry.posePending = true;
        haunt.setTrackingState(entry.playerId, sample.trackingState, t);
        const overlayEvents = advanceOverlay(t);
        if (wave13 || overlayEvents.length > 0) broadcastSnapshots(!wave13);
        flushPartyPoses(false);
        return;
      }

      // Client clocks can jump or be forged. Only server arrival times establish stillness
      // and physical dodge windows. A tracking gap never earns quiet time or a sidestep.
      const sampleTime = wave13 ? t : sample.timestampMs;
      if (wave13 && entry.lastPose && t - entry.lastPose.receivedAt > 500) resetPoseWindow(entry);
      const prevPose = entry.lastPose;

      // Compute physical motion telemetry before overwriting entry.lastPose
      let speedMps = 0;
      let lateralImpulse = 0;
      let verticalDipM = 0;
      if (prevPose) {
        const rawDtSec = (sampleTime - (wave13 ? prevPose.receivedAt : prevPose.timestampMs)) / 1000;
        const dtSec = Math.min(5.0, Math.max(0.01, Number.isFinite(rawDtSec) ? rawDtSec : 0.1));
        const dx = sample.position[0] - prevPose.position[0];
        const dz = sample.position[2] - prevPose.position[2];
        const dy = wave13 ? sample.position[1] - prevPose.position[1] : 0;
        speedMps = Math.hypot(dx, dy, dz) / dtSec;
      }

      // Windowed physical sidestep detection over the last 600ms (supports 10-30 Hz pose streams)
      entry.poseHistory.push({
        position: sample.position,
        ...(sample.rotation ? { rotation: sample.rotation } : {}),
        timestampMs: sampleTime,
      });
      const windowCutoffMs = sampleTime - 600;
      while (entry.poseHistory.length > 1 && (entry.poseHistory[0]!.timestampMs < windowCutoffMs || entry.poseHistory.length > 32)) {
        entry.poseHistory.shift();
      }
      if (entry.poseHistory.length >= 2) {
        const oldest = entry.poseHistory[0]!;
        const winDtSec = (sampleTime - oldest.timestampMs) / 1000;
        if (winDtSec > 0 && winDtSec <= 0.65) {
          const dxWin = sample.position[0] - oldest.position[0];
          const dzWin = sample.position[2] - oldest.position[2];
          if (sample.rotation) {
            // Project onto camera horizontal right axis (perpendicular to forward in XZ plane)
            const [qx, qy, qz, qw] = sample.rotation;
            const fwdX = 2 * (qx * qz + qw * qy);
            const fwdZ = 1 - 2 * (qx * qx + qy * qy);
            const fwdLen = Math.hypot(fwdX, fwdZ);
            if (fwdLen > 1e-4) {
              const rightX = fwdZ / fwdLen;
              const rightZ = -fwdX / fwdLen;
              lateralImpulse = Math.abs(dxWin * rightX + dzWin * rightZ);
            } else {
              lateralImpulse = Math.hypot(dxWin, dzWin);
            }
          } else {
            lateralImpulse = Math.hypot(dxWin, dzWin);
          }
        }
      }

      if (entry.baselineY === null) {
        entry.baselineY = sample.position[1];
      } else {
        verticalDipM = Math.max(0, entry.baselineY - sample.position[1]);
        if (sample.position[1] > entry.baselineY) {
          entry.baselineY = entry.baselineY * 0.5 + sample.position[1] * 0.5;
        } else if (sample.position[1] >= entry.baselineY - 0.12) {
          entry.baselineY = entry.baselineY * 0.85 + sample.position[1] * 0.15;
        }
      }

      entry.lastPose = {
        frameId: sample.frameId,
        position: sample.position,
        ...(sample.rotation ? { rotation: sample.rotation } : {}),
        trackingState: sample.trackingState,
        timestampMs: sample.timestampMs,
        receivedAt: t,
      };
      entry.posePending = true;
      poseDirty = true;

      const currentPhaseForHive = haunt.getPhase();
      if (hiveEnabled && (currentPhaseForHive === 'R1' || currentPhaseForHive === 'R2' || currentPhaseForHive === 'R3')) {
        hiveTelemetry.observePose(entry.playerId, sample.position, sample.rotation, t, housePlan);
      }

      haunt.setTrackingState(entry.playerId, sample.trackingState, t);

      const phase = haunt.getPhase();
      const isPlayPhase = phase === 'R1' || phase === 'R2' || phase === 'R3';
      const moving = ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'].includes(phase);
      let nodeChanged = false;
      let prevNodeId: string | null = null;
      let nextNodeId: string | null = null;

      if (moving && !haunt.isHostPaused()) {
        const currentNodeId = getHauntPlayerNodeId(entry.playerId);
        if (currentNodeId) {
          // A hand-held phone can be higher than a floor anchor's entire entry radius. On
          // single-plane boards resolve the player's footprint, retaining 3D for multi-level maps.
          const plane = activePackage.nodeBindings[0]?.position[1];
          const planar = plane !== undefined && activePackage.nodeBindings.every((b) => b.position[1] === plane);
          const resolved = resolveSpatialNode({
            currentNodeId,
            position: planar ? [sample.position[0], plane, sample.position[2]] : sample.position,
            nodeBindings: activePackage.nodeBindings,
            graph: getHauntGraph(),
          });
          if (resolved.forbiddenWarning) {
            socket.emit('forbiddenZoneWarning', { nodeId: resolved.forbiddenWarning, timestamp: t });
          }
          if (resolved.changed) {
            const moved = haunt.dispatch(
              entry.playerId,
              {
                type: 'move',
                commandId: internalCommandId('pose'),
                stopGeneration: getHauntStopGeneration(),
                toNodeId: resolved.nodeId,
              },
              t,
            );
            // A blocked passage or a downed actor cannot move the overlay independently.
            if (moved?.ok && !moved.replayed) {
              nodeChanged = true;
              prevNodeId = currentNodeId;
              nextNodeId = resolved.nodeId;
            }
          }
        }
      }

      // Scarecrow gaze: the pose goes to the engine as sent (already the room frame), in PREP too, for gaze-ready.
      if (hauntType === 'scarecrow' && moving && !haunt.isHostPaused()) {
        haunt.reportPose(entry.playerId, { position: sample.position, rotation: sample.rotation, trackingState: sample.trackingState }, t);
      }

      const isStill = speedMps <= 0.15 && !nodeChanged;
      let steadyMs = 0;
      if (!isStill || nodeChanged) {
        entry.stillSinceMs = null;
      } else {
        if (entry.stillSinceMs === null) {
          entry.stillSinceMs = t;
        }
        steadyMs = Math.max(0, t - entry.stillSinceMs);
      }

      if (isPlayPhase && !haunt.isHostPaused()) {
        if (hauntType === 'brute') {
          haunt.reportPose(entry.playerId, { still: isStill }, t);
        } else if (hauntType === 'sage' || hauntType === 'llorona' || hauntType === 'hunter' || hauntType === 'hanged' || hauntType === 'kraken' || hauntType === 'shoggoth' || hauntType === 'star-spawn' || hauntType === 'deep-one' || hauntType === 'mimic') {
          haunt.dispatch(entry.playerId, {
            type: 'reportMotion', commandId: internalCommandId('motion'),
            stopGeneration: getHauntStopGeneration(), isStill,
          }, t);
        }
      }

      syncOverlayPlayers(t);
      if (!wave13 && nodeChanged && prevNodeId && nextNodeId) {
        gameTypeOverlay.onPlayerMoved(entry.playerId, prevNodeId, nextNodeId, t);
      }
      gameTypeOverlay.onPlayerPoseMotion(
        entry.playerId,
        {
          speedMps,
          lateralImpulse,
          verticalDipM,
          isStill,
          steadyMs,
          nodeChanged,
        },
        overlayTime(t),
      );

      let forwardedGolemMotion = false;
      if (hauntType === 'golem' && isPlayPhase && !haunt.isHostPaused()) {
        const curSnap = haunt.getSnapshot(entry.playerId);
        const golemLight = curSnap?.haunt?.golem?.lightState ?? 'GREEN';
        const isRedMotion = golemLight === 'RED' && (nodeChanged || speedMps > RED_LIGHT_MOVE_SPEED_MPS);
        const isPhysicalSidestep = lateralImpulse >= 0.45;
        if (nodeChanged || isRedMotion || isPhysicalSidestep) {
          forwardedGolemMotion = true;
          haunt.dispatch(
            entry.playerId,
            {
              type: 'reportMotion',
              commandId: internalCommandId('motion'),
              stopGeneration: getHauntStopGeneration(),
              speedMps,
              lateralImpulse,
              verticalDipM,
              isStill,
              steadyMs,
              sidestep: isPhysicalSidestep,
            },
            t,
          );
        }
      }

      let forwardedClownDodge = false;
      if (
        hauntType === 'clown' &&
        isPlayPhase &&
        !haunt.isHostPaused() &&
        (lateralImpulse >= 0.45 || verticalDipM >= 0.25)
      ) {
        const curSnap = haunt.getSnapshot(entry.playerId);
        const activeThrow = curSnap?.haunt?.clown?.activeThrow;
        if (activeThrow && activeThrow.targetId === entry.playerId) {
          const dodgeRes = haunt.dispatch(
            entry.playerId,
            {
              type: 'dodgeThrow',
              commandId: internalCommandId('pose-dodge'),
              stopGeneration: getHauntStopGeneration(),
            },
            t,
          );
          if (dodgeRes?.ok) {
            forwardedClownDodge = true;
          }
        }
      }

      let forwardedSpatialSidestep = false;
      if (
        (wave13 || hauntType === 'cerberus' || hauntType === 'fairy' || hauntType === 'demon' || hauntType === 'troll') &&
        isPlayPhase &&
        !haunt.isHostPaused() &&
        lateralImpulse >= 0.45
      ) {
        const pid = entry.playerId;
        const curSnap = haunt.getSnapshot(pid);
        const attacks = publicAttacks(hauntType, curSnap?.haunt);
        const targeted = attacks.some((a) => a?.targetId === pid && (!wave13 || a.hitInMs <= 500));
        if (targeted) {
          const dodgeRes = haunt.dispatch(
            pid,
            {
              type: 'sidestep',
              commandId: internalCommandId('pose-sidestep'),
              stopGeneration: getHauntStopGeneration(),
            },
            t,
          );
          if (dodgeRes?.ok) {
            forwardedSpatialSidestep = true;
          }
        }
      }

      const overlayEvents = advanceOverlay(t);
      if (nodeChanged || forwardedGolemMotion || forwardedClownDodge || forwardedSpatialSidestep || overlayEvents.length > 0) {
        broadcastSnapshots(!wave13);
      }
      flushPartyPoses(false);
    });

    // Only the current socket can surrender its own seat. Transport loss still gets the
    // normal rejoin window, including when a phone is briefly in the background.
    let leaving = false;
    socket.on('unifiedLeave', () => {
      if (!entry?.joined || entry.superseded || sessions.get(entry.playerId)?.socket !== socket) return;
      leaving = true;
      socket.disconnect(true);
    });

    socket.on('disconnect', () => {
      clearHandshakeTimer();
      if (!entry) return;
      clients.delete(socket);
      if (entry.joined && !entry.superseded) {
        const t = now();
        if (isWave13(hauntType)) pruneExpiredSessions(t);
        const session = sessions.get(entry.playerId);
        if (session && session.socket === socket) {
          session.socket = null;
          session.goneAt = t;
          delete session.micStatus;
        }
        haunt.setConnected(entry.playerId, false, t);
        if (leaving) {
          tv?.left(entry.playerId);
          pruneExpiredSessions(t, false, entry.playerId);
          if (!sessions.size) tv?.reset();
          return;
        }
        syncOverlayPlayers(t);
        broadcastSnapshots(true);
      }
    });
  });

  const tickTimer = setInterval(() => {
    try {
      const t = now();
      pruneExpiredSessions(t);
      haunt.setLight(atmosphere.level(t));
      haunt.advanceTo(t);
      syncHivePhase();
      advanceOverlay(t);
      broadcastSnapshots(false);
      pumpAtmosphere(t);
      if (motionBricks.isReady()) {
        const mbPaused = pauseMonsterPoses();
        motionBricks.step(activePackage.roomId, t, mbPaused, mbPaused ? [] : collectActiveMonstersForMotionBricks(), poseScope());
      }
    } catch (err) {
      console.error('[UnifiedHaunt] tick error:', err);
    }
  }, tickMs);
  tickTimer.unref();

  return {
    get haunt() {
      return haunt;
    },
    getHauntType: () => hauntType,
    getGameType: () => gameTypeResolution.gameTypeId,
    get gameTypeOverlay() {
      return gameTypeOverlay;
    },
    adminToken,
    getRoomPackage: () => activePackage,
    getPlayerCount: joinedClientsCount,
    triggerUnifiedAllStop,
    close: (closeOpts?: { deferStorage?: boolean }) => {
      clearInterval(tickTimer);
      if (poseBroadcastTimer) {
        clearTimeout(poseBroadcastTimer);
        poseBroadcastTimer = null;
      }
      motionBricks.close();
      director?.dispose();
      hiveDisposed = true;
      clearHiveFlushTimer();
      nemesisDirector.abortPending();
      if (!closeOpts?.deferStorage && !hiveStorageClosed) {
        hiveStorageClosed = true;
        hiveStore.close();
      }
      clients.clear();
      sessions.clear();
    },
    closeStorage: () => {
      hiveDisposed = true;
      clearHiveFlushTimer();
      nemesisDirector.abortPending();
      if (!hiveStorageClosed) {
        hiveStorageClosed = true;
        hiveStore.close();
      }
    },
  };
}

export interface UnifiedLanServerOptions extends UnifiedHauntOptions {
  host?: string;
  port?: number;
  lanIp?: string;
  enableDiscovery?: boolean;
  udpDiscoveryPort?: number;
  enableMulticast?: boolean;
}

export interface UnifiedLanServer {
  app: Express;
  httpServer: HttpServer;
  io: IoServer;
  unified: UnifiedHauntHandle;
  discovery: LanDiscoveryBeacon | null;
  whenReady: Promise<{ port: number; udpPort: number | null }>;
  close: () => Promise<void>;
}

/** The floor one phone walked, measured, with places that everybody's phone uses. */
interface WalkedSpace { frameId: string; room: RoomGeometryProvider; found: Space; marks?: object; budget: { enemies: number; items: number }; items: (Spot & { nodeId: string })[] }

const ClientCapsSchema = z.object({ peerHeadsOnly: z.boolean() }).strict();

const sameOrigin = (origin: string, host: string | string[] | undefined): boolean => {
  try {
    return new URL(origin).host === host;
  } catch {
    return false; // "null", empty or not a URL
  }
};

/**
 * Socket.IO allowRequest, for polling and WebSocket alike (CORS does not limit WebSocket). Native phones send no
 * Origin and host pages are same origin. Any other LAN page is refused here. Pages on this PC reach the handshake
 * because the /gore desktop is a local file or another loopback port and has its own pairing gate; the game
 * namespace applies the same-origin rule to them too (registerUnifiedHaunt).
 */
export function allowLanOrigin(req: IncomingMessage, decide: (error: string | null | undefined, allow: boolean) => void): void {
  const origin = req.headers.origin;
  const local = ['::1', '127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress ?? '');
  decide(null, origin === undefined || local || sameOrigin(origin, req.headers.host));
}

export function createUnifiedLanServer(options: UnifiedLanServerOptions = {}): UnifiedLanServer {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 0;
  const app = express();
  app.use('/api/rooms', express.json({ limit: '2mb' }));
  app.use(express.json());
  const httpServer = createServer(app);
  const io = new IoServer(httpServer, {
    serveClient: false,
    allowRequest: allowLanOrigin,
    transports: ['websocket', 'polling'],
  });
  const unified = registerUnifiedHaunt(app, io, options);

  let httpPort = port;
  const discovery = options.enableDiscovery
    ? createLanDiscoveryBeacon({
        httpPort: () => httpPort,
        lanIp: options.lanIp ?? host,
        udpPort: options.udpDiscoveryPort ?? 0,
        enableMulticast: options.enableMulticast ?? false,
        getMetadata: () => {
          const pkg = unified.getRoomPackage();
          return {
            roomId: pkg.roomId,
            frameId: pkg.frameId,
            mapRevision: pkg.mapRevision,
            phase: unified.haunt.getPhase(),
          };
        },
      })
    : null;

  app.get('/health', (_req, res) => {
    const pkg = unified.getRoomPackage();
    res.json({
      ok: true,
      protocolVersion: 2,
      roomId: pkg.roomId,
      mapRevision: pkg.mapRevision,
      phase: unified.haunt.getPhase(),
    });
  });

  const whenReady = (async () => {
    await new Promise<void>((resolveReady, rejectReady) => {
      httpServer.once('error', rejectReady);
      httpServer.listen(port, host, () => {
        httpServer.removeListener('error', rejectReady);
        resolveReady();
      });
    });
    const addr = httpServer.address();
    httpPort = addr && typeof addr === 'object' ? addr.port : port;
    const udpInfo = discovery ? await discovery.start() : null;
    return { port: httpPort, udpPort: udpInfo ? udpInfo.port : null };
  })();

  async function close(): Promise<void> {
    unified.close();
    if (discovery) await discovery.stop();
    io.disconnectSockets(true);
    await new Promise<void>((resolveClose) => io.close(() => resolveClose()));
    if (httpServer.listening) {
      await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()));
    }
  }

  return { app, httpServer, io, unified, discovery, whenReady, close };
}
