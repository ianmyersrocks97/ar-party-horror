/**
 * HIVE v4 Nemesis Director: runs the 4-step between-round co-evolutionary generation pipeline.
 * Produces a Fairness-Contract-audited HiveMutationPatch combining wall style progression,
 * permanent scars, monster co-evolution, ambiance patches, and Living Grimoire hints.
 */
import { findRedundantInterRoomPortal, type HouseFloorPlan } from '../house-plan.js';
import {
  baseIntensityForRound,
  getWallStyleById,
  maxScarsForRound,
  selectStyleForRound,
  stylePackSlug,
} from '../wall-styles.js';
import {
  compileAndAuditPatch,
  evaluateBehavioralRules,
  filterScarsForKidMode,
  isAcousticCopy,
  isAdultCopy,
  masteryBand,
  MASTERY_NODES,
  type BehaviorFlag,
  type CompactedTrait,
  type HiveMutationPatch,
  type MasteryNodeId,
  type PermanentScar,
  type RoundTelemetrySummary,
  type ScarType,
} from './schema.js';
import { applyRuleOfTwo } from './puzzle-synth.js';
import type { HiveStore } from './store.js';
import { deterministicEmbed, type SlmRunner } from './slm-runner.js';
import { computeNextMasteryGraph } from './telemetry.js';

interface ArchetypeTemplate {
  key: string;
  summary: string;
  tell: string;
  counterPlay: string;
  hint: string;
  flags: BehaviorFlag[];
  anim: Record<string, number>;
  aggression: number;
  recovery: number;
  ambId: string;
  anchor: 'nearest_doorway' | 'darkest_corner' | 'behind_player' | 'center_room' | 'wet_room';
}

export const ARCHETYPES: Record<MasteryNodeId, ArchetypeTemplate[]> = {
  tactic_decapitation_finish: [
    {
      key: 'decap_headless_throw',
      summary: 'The Stalker now survives decapitation briefly and returns to hurl its severed head as a tracking hazard.',
      tell: 'anim_neck_twitch_glow + amb_042_wet_whisper',
      counterPlay: 'Shine your flashlight directly on the severed head to blind its throw trajectory.',
      hint: 'Its neck twitches even after the blade falls. Keep your beam on the eyes—even if they roll across the floor.',
      flags: ['persist_headless', 'throw_severed_head'],
      anim: { anim_var_posture_hunch: 0.85, anim_var_locomotion_sprint: 1.15, anim_var_neck_twitch_rate: 0.9 },
      aggression: 1.1,
      recovery: 1.8,
      ambId: 'amb_042',
      anchor: 'nearest_doorway',
    },
    {
      key: 'decap_iron_collar',
      summary: 'The entity hunches low to shield its neck until startled by a sustained beam.',
      tell: 'anim_var_stalk_crouch + amb_019_metal_scrape',
      counterPlay: 'Wait for its lunge recovery window when its spine straightens before striking.',
      hint: 'It guards its throat now. Only strike when it straightens out of the crouch after a miss.',
      flags: ['stalk_behind_gaze'],
      anim: { anim_var_stalk_crouch: 0.95, anim_var_posture_hunch: 1.0, anim_var_neck_twitch_rate: 0.45 },
      aggression: 1.05,
      recovery: 2.1,
      ambId: 'amb_019',
      anchor: 'center_room',
    },
  ],
  tactic_gaze_aversion: [
    {
      key: 'gaze_door_mimic',
      summary: 'The Stalker mimics the sound of a closing door behind you to bait a turn-around.',
      tell: 'false_footstep_echo + subtle doorway shadow shift',
      counterPlay: 'Ignore the single rear knock and watch the opposite corner for its hunched silhouette.',
      hint: 'When a door clicks shut behind you with no footsteps after, do not turn. Watch the shadows ahead.',
      flags: ['mimic_door_close', 'false_footstep_echo'],
      anim: { anim_var_head_tilt: 0.92, anim_var_posture_hunch: 0.72, anim_var_neck_twitch_rate: 0.65 },
      aggression: 1.08,
      recovery: 1.9,
      ambId: 'amb_077',
      anchor: 'behind_player',
    },
    {
      key: 'gaze_corner_creep',
      summary: 'It freezes when looked away from only for a breath, advancing silently through peripheral angles.',
      tell: 'anim_var_limb_reach + low sub-bass breath pulse',
      counterPlay: 'Sweep your phone quickly left and right rather than holding a dead-still gaze.',
      hint: 'Turning away completely lets it slide closer. Sweep the corners in steady arcs.',
      flags: ['stalk_behind_gaze', 'silent_approach'],
      anim: { anim_var_limb_reach: 0.88, anim_var_stalk_crouch: 0.8, anim_var_locomotion_sprint: 1.08 },
      aggression: 1.12,
      recovery: 1.7,
      ambId: 'amb_133',
      anchor: 'darkest_corner',
    },
  ],
  tactic_doorway_kiting: [
    {
      key: 'kite_portal_flank',
      summary: 'Looping the same doorway triggers a mimicking frame knock and silent approach outside your gaze.',
      tell: 'doorway dust burst + amb_104_wood_groan',
      counterPlay: 'Pivot back into the room center and sweep your gaze before crossing the same threshold twice in a row.',
      hint: 'It learned the doorway you trust. Cross once, then break left before the frame groans.',
      flags: ['stalk_behind_gaze', 'mimic_door_close'],
      anim: { anim_var_locomotion_sprint: 1.2, anim_var_limb_reach: 0.95, anim_var_posture_hunch: 0.65 },
      aggression: 1.15,
      recovery: 1.6,
      ambId: 'amb_104',
      anchor: 'nearest_doorway',
    },
    {
      key: 'kite_threshold_feint',
      summary: 'The entity feints with closing-door knocks and false footstep echoes behind you near thresholds.',
      tell: 'red doorway haze + double knuckle knock',
      counterPlay: 'Step sideways away from the jamb during its hesitation pause instead of turning blindly.',
      hint: 'A pause at the frame means it is baiting a sprint. Sidestep first, run second.',
      flags: ['mimic_door_close', 'false_footstep_echo'],
      anim: { anim_var_stalk_crouch: 0.78, anim_var_head_tilt: 0.75, anim_var_locomotion_sprint: 1.12 },
      aggression: 1.06,
      recovery: 2.0,
      ambId: 'R027',
      anchor: 'nearest_doorway',
    },
  ],
  tactic_flashlight_flicker: [
    {
      key: 'light_beam_hunter',
      summary: 'Sustained beams now attract the entity directly along the light cone.',
      tell: 'high-frequency eye glint + bulb sputter whine',
      counterPlay: 'Kill your beam for two full seconds when its eyes flare bright amber.',
      hint: 'It feeds on steady beams. Count two dark seconds when the eyes flash amber, then relight.',
      flags: ['hunt_flashlight_beam'],
      anim: { anim_var_locomotion_sprint: 1.22, anim_var_head_tilt: 0.88, anim_var_neck_twitch_rate: 0.78 },
      aggression: 1.18,
      recovery: 1.75,
      ambId: 'amb_152',
      anchor: 'center_room',
    },
    {
      key: 'light_stutter_stalk',
      summary: 'It advances aggressively only during beam flicker blackouts.',
      tell: 'low-voltage ballast hum prior to stutter',
      counterPlay: 'Listen for the ballast hum and step lateral before the light cuts.',
      hint: 'When the ballast hums, step off your line before the beam dies.',
      flags: ['silent_approach', 'hunt_flashlight_beam'],
      anim: { anim_var_posture_hunch: 0.9, anim_var_stalk_crouch: 0.82, anim_var_limb_reach: 0.85 },
      aggression: 1.09,
      recovery: 2.0,
      ambId: 'R042',
      anchor: 'darkest_corner',
    },
  ],
  tactic_audio_discipline: [
    {
      key: 'audio_whisper_bait',
      summary: 'The house projects directional whispers to lure quiet players into moving.',
      tell: 'stereo whisper panning slightly ahead of footsteps',
      counterPlay: 'Stay anchored for 1.5 seconds until the echo fades; only real threats crunch twice.',
      hint: 'A true threat lands two heavy steps. A lone whisper wants you to panic and give yourself away.',
      flags: ['whisper_bait', 'false_footstep_echo'],
      anim: { anim_var_head_tilt: 1.0, anim_var_stalk_crouch: 0.85, anim_var_neck_twitch_rate: 0.55 },
      aggression: 1.07,
      recovery: 2.2,
      ambId: 'R038',
      anchor: 'darkest_corner',
    },
    {
      key: 'audio_silent_stalker',
      summary: 'Footfall volume drops sharply and it surges faster whenever you look away in quiet rooms.',
      tell: 'frost edge creeping on camera border + faint intake breath',
      counterPlay: 'Watch the frosted screen corners and sweep your gaze instead of waiting for loud steps.',
      hint: 'It stopped stomping. When frost hugs your screen corners, it is already close.',
      flags: ['silent_approach', 'stalk_behind_gaze'],
      anim: { anim_var_stalk_crouch: 0.95, anim_var_posture_hunch: 0.8, anim_var_limb_reach: 0.9 },
      aggression: 1.12,
      recovery: 1.9,
      ambId: 'R133',
      anchor: 'wet_room',
    },
  ],
};

export interface NemesisRunOptions {
  roundNumber: number;
  plan: HouseFloorPlan;
  summary: RoundTelemetrySummary;
  hauntType: string;
  baseOriginUrl?: string | undefined;
  kidMode?: boolean;
  playerCount?: number | undefined;
  votedStyleId?: string | undefined;
  overrideStyleTier?: boolean | undefined;
  deterministicOnly?: boolean | undefined;
  applyMasteryUpdate?: boolean | undefined;
  signal?: AbortSignal | undefined;
  isDisposed?: (() => boolean) | undefined;
}

export class NemesisDirector {
  private readonly profileKey: string;
  private runRound = 1;
  private runEpoch = 1;
  private activeStyleId = 'FP_01_CLEAN_DRYWALL';
  private scars: PermanentScar[] = [];
  private activePatch: HiveMutationPatch | null = null;
  private pendingAbort: AbortController | null = null;
  private scarCounter = 0;
  private pipelineSeq = 0;
  private lastMemorySessionId: string | null = null;
  private activeMechanics: string[] = [];
  private activeHazard: string | null = null;
  private compactedTraits: CompactedTrait[] = [];
  private tacticRepeatCounts: Record<MasteryNodeId, number> = {
    tactic_gaze_aversion: 0,
    tactic_doorway_kiting: 0,
    tactic_decapitation_finish: 0,
    tactic_flashlight_flicker: 0,
    tactic_audio_discipline: 0,
  };

  private emptyRepeatCounts(): Record<MasteryNodeId, number> {
    return {
      tactic_gaze_aversion: 0,
      tactic_doorway_kiting: 0,
      tactic_decapitation_finish: 0,
      tactic_flashlight_flicker: 0,
      tactic_audio_discipline: 0,
    };
  }

  constructor(
    private readonly store: HiveStore,
    private readonly slm: SlmRunner,
    profileKey = 'party-default',
  ) {
    this.profileKey = profileKey;
  }

  reAuditActivePatch(hauntType: string, kidMode: boolean): HiveMutationPatch | null {
    if (!this.activePatch) {
      if (kidMode) this.activeStyleId = this.getActiveStyleId(true);
      return null;
    }
    const { patch: audited } = compileAndAuditPatch(this.activePatch, { hauntType, kidMode });
    this.activePatch = audited;
    this.activeStyleId = audited.wall_mutation.active_style_id;
    this.activeMechanics = audited.active_mechanics ? [...audited.active_mechanics] : [];
    this.compactedTraits = audited.compacted_traits ? audited.compacted_traits.map((t) => ({ ...t })) : [];
    return audited;
  }

  getProfileKey(): string {
    return this.profileKey;
  }

  getRunRound(): number {
    return this.runRound;
  }

  getActivePatch(): HiveMutationPatch | null {
    return this.activePatch;
  }

  getScars(kidMode = false): readonly PermanentScar[] {
    return kidMode ? filterScarsForKidMode(this.scars) : this.scars;
  }

  getActiveStyleId(kidMode = false): string {
    if (!kidMode) return this.activeStyleId;
    const style = getWallStyleById(this.activeStyleId);
    const maxTier = this.runRound <= 1 ? 1 : 2;
    if (!style || style.tags.includes('body_horror') || style.tier > maxTier) {
      return 'FP_01_CLEAN_DRYWALL';
    }
    return this.activeStyleId;
  }

  buildSafeResetPatch(hauntType: string, kidMode = false, baseOriginUrl?: string): HiveMutationPatch {
    const style = getWallStyleById('FP_01_CLEAN_DRYWALL')!;
    const slug = stylePackSlug(style);
    const patch: HiveMutationPatch = {
      round_target: 1,
      mutation_key: 'safe_reset_round_1',
      source: 'deterministic',
      triggered_by_mastery: null,
      adaptation_band: 'learning',
      mutation_summary: `House reset: ${style.name}.`,
      fairness_contract: null,
      monster_patches: [],
      house_ambiance_patches: [],
      grimoire_hint: '',
      wall_mutation: {
        round_number: 1,
        active_style_id: style.style_id,
        style_pack_url: this.resolvePackUrl(slug, baseOriginUrl),
        haunt_intensity: kidMode ? 0.12 : baseIntensityForRound(1),
        amb_id: hauntType === 'camazotz' ? 'amb_silence' : style.audio_loop.replace(/\.ogg$/i, ''),
        triggered_rule_id: null,
        vertex_breathe_multiplier: 1.0,
        wetness_bonus: 0,
        seal_false_doorway: false,
        sealed_portal_id: null,
        permanent_scars: [],
      },
      dossier_summary: 'House reset to clean domestic baseline.',
      hardware_tier: this.slm.getStack().tier,
      model_used: this.slm.getStack().directorModel,
      run_epoch: this.runEpoch,
      active_mechanics: [],
      active_hazard: null,
      compacted_traits: [],
      tactic_repeat_counts: this.emptyRepeatCounts(),
      next_round_preview: null,
      puzzle_chain: null,
    };
    return compileAndAuditPatch(patch, { hauntType, kidMode }).patch;
  }

  abortPending(): void {
    this.pipelineSeq += 1;
    if (this.pendingAbort) {
      this.pendingAbort.abort();
      this.pendingAbort = null;
    }
  }

  resetForNewHouse(): void {
    this.abortPending();
    this.runRound = 1;
    this.runEpoch += 1;
    this.activeStyleId = 'FP_01_CLEAN_DRYWALL';
    this.activePatch = null;
    this.scars = [];
    this.scarCounter = 0;
    this.lastMemorySessionId = null;
    this.activeMechanics = [];
    this.activeHazard = null;
    this.compactedTraits = [];
    this.tacticRepeatCounts = this.emptyRepeatCounts();
  }

  private resolvePackUrl(slug: string, baseOriginUrl?: string): string {
    if (baseOriginUrl && /^https?:\/\//i.test(baseOriginUrl)) {
      return `${baseOriginUrl.replace(/\/$/, '')}/styles/${slug}/`;
    }
    return `/styles/${slug}/`;
  }

  buildInitialRoundPatch(
    plan: HouseFloorPlan,
    baseOriginUrl: string | undefined,
    hauntType: string,
    kidMode = false,
    votedStyleId?: string,
    overrideStyleTier = false,
  ): HiveMutationPatch {
    this.abortPending();
    this.lastMemorySessionId = null;
    this.runRound = 1;
    this.runEpoch += 1;
    this.activeMechanics = [];
    this.activeHazard = null;
    this.compactedTraits = [];
    this.tacticRepeatCounts = this.emptyRepeatCounts();
    const style = selectStyleForRound({
      roundNumber: 1,
      votedStyleId,
      overrideTier: overrideStyleTier,
      kidMode,
      seed: plan.walls.length + plan.rooms.length + 1,
    });
    this.activeStyleId = style.style_id;
    const slug = stylePackSlug(style);
    const patch: HiveMutationPatch = {
      round_target: 1,
      mutation_key: 'baseline_round_1',
      source: 'deterministic',
      triggered_by_mastery: null,
      adaptation_band: 'learning',
      mutation_summary: `Initial house state: ${style.name}.`,
      fairness_contract: null,
      monster_patches: [],
      house_ambiance_patches: [],
      grimoire_hint: '',
      wall_mutation: {
        round_number: 1,
        active_style_id: style.style_id,
        style_pack_url: this.resolvePackUrl(slug, baseOriginUrl),
        haunt_intensity: kidMode ? 0.12 : baseIntensityForRound(1),
        amb_id: hauntType === 'camazotz' ? 'amb_silence' : style.audio_loop.replace(/\.ogg$/i, ''),
        triggered_rule_id: null,
        vertex_breathe_multiplier: 1.0,
        wetness_bonus: 0,
        seal_false_doorway: false,
        sealed_portal_id: null,
        permanent_scars: [...this.scars],
      },
      dossier_summary: 'Round 1 baseline: subtle domestic house state.',
      hardware_tier: this.slm.getStack().tier,
      model_used: this.slm.getStack().directorModel,
      run_epoch: this.runEpoch,
      active_mechanics: [...this.activeMechanics],
      active_hazard: this.activeHazard,
      compacted_traits: this.compactedTraits.map((t) => ({ ...t })),
      tactic_repeat_counts: { ...this.tacticRepeatCounts },
      next_round_preview: null,
      puzzle_chain: null,
    };
    const { patch: audited } = compileAndAuditPatch(patch, { hauntType, kidMode });
    this.activePatch = audited;
    this.store.saveHouseSession(plan);
    this.store.recordRoundMutation(plan.sessionId, 1, audited.wall_mutation.active_style_id, audited.wall_mutation.haunt_intensity, null, this.scars, audited);
    return audited;
  }

  private planScarForRule(
    scars: readonly PermanentScar[],
    counter: number,
    plan: HouseFloorPlan,
    runEpoch: number,
    roundNumber: number,
    scarType: ScarType,
    summary: RoundTelemetrySummary,
  ): { scar: PermanentScar; nextCounter: number } | null {
    if (plan.walls.length === 0) return null;
    const cap = maxScarsForRound(roundNumber);
    const epochPrefix = `scar_e${runEpoch}_r${roundNumber}_`;
    const currentRoundScars = scars.filter((s) => s.scar_id.startsWith(epochPrefix)).length;
    if (currentRoundScars >= cap || scars.length >= 32) return null;

    const chosenWall =
      summary.camping_wall_index !== null && plan.walls[summary.camping_wall_index]
        ? plan.walls[summary.camping_wall_index]!
        : plan.walls[(counter + roundNumber) % plan.walls.length]!;
    const along =
      summary.camping_wall_index === chosenWall.wallIndex && summary.camping_wall_along !== null
        ? Math.max(0.25, Math.min(Math.max(0.25, chosenWall.lengthMeters - 0.25), summary.camping_wall_along))
        : Math.max(0.25, chosenWall.lengthMeters * (0.25 + ((counter * 37) % 50) / 100));
    const y = Math.min(chosenWall.topY - 0.4, Math.max(chosenWall.bottomY + 0.6, 1.2 + ((counter % 3) * 0.22)));
    const nextCounter = counter + 1;
    return {
      scar: {
        scar_id: `${epochPrefix}${String(nextCounter).padStart(2, '0')}`,
        wall_index: chosenWall.wallIndex,
        room_id: chosenWall.roomId,
        local_pos: [Math.round(along * 100) / 100, Math.round(y * 100) / 100, 0],
        decal_type: scarType,
        scale: Math.round((0.85 + Math.min(0.8, roundNumber * 0.12)) * 100) / 100,
      },
      nextCounter,
    };
  }

  async runIntermissionPipeline(options: NemesisRunOptions): Promise<HiveMutationPatch | null> {
    this.abortPending();
    const runToken = ++this.pipelineSeq;
    const localAbort = new AbortController();
    this.pendingAbort = localAbort;
    const signal = options.signal ? AbortSignal.any([localAbort.signal, options.signal]) : localAbort.signal;
    const deterministicOnly = Boolean(options.deterministicOnly);

    const {
      roundNumber,
      plan,
      summary,
      hauntType,
      baseOriginUrl,
      kidMode = false,
      votedStyleId,
      overrideStyleTier = false,
    } = options;
    const targetRound = Math.max(1, Math.min(99, Math.floor(roundNumber)));
    const isStale = () => this.pipelineSeq !== runToken || Boolean(options.isDisposed?.()) || (!deterministicOnly && signal.aborted);

    // Snapshot mutable director fields so a cancelled/stale run never corrupts live state.
    const priorStyleId = this.activeStyleId;
    const nextScars = this.scars.map((s) => ({ ...s }));
    let nextScarCounter = this.scarCounter;
    const nextRepeatCounts: Record<MasteryNodeId, number> = { ...this.tacticRepeatCounts };
    const playerCount = Math.max(1, options.playerCount ?? 1);

    try {
      if (!deterministicOnly) {
        await this.slm.probe();
        if (isStale()) return null;
      }

      const roomTags = [...new Set(plan.rooms.map((r) => r.tag))].join(',');
      const roomContext = `${plan.rooms.length} room(s) [${roomTags}], ${plan.walls.length} walls, ${plan.portals.length} portals`;
      const dossier = deterministicOnly
        ? await this.slm.compressTelemetry(summary, roomContext, AbortSignal.abort())
        : await this.slm.compressTelemetry(summary, roomContext, signal);
      if (isStale()) return null;

      const baseGraph = this.store.getMasteryGraph(this.profileKey);
      const masteryNow = Date.now();
      const masteryGraph = options.applyMasteryUpdate
        ? computeNextMasteryGraph(baseGraph, summary, masteryNow)
        : baseGraph;
      const { embedding: queryEmbedding, model: embedModel } = deterministicOnly
        ? { embedding: deterministicEmbed(dossier), model: 'trigram-64' }
        : await this.slm.embedTextWithModel(dossier, signal);
      if (isStale()) return null;

      const memories = this.store.retrieveSimilarMemories(this.profileKey, queryEmbedding, 3, embedModel);

      const triggeredRules = evaluateBehavioralRules(summary);
      const primaryRule = triggeredRules[0] ?? null;
      const preferTags = triggeredRules.flatMap((r) => r.prefer_tags);
      const wetnessBonus = Math.min(0.6, triggeredRules.reduce((a, r) => a + r.wetness_bonus, 0));
      const breatheMult = Math.max(1.0, ...triggeredRules.map((r) => r.vertex_breathe_multiplier));
      const intensityDelta = triggeredRules.reduce((a, r) => a + r.haunt_intensity_delta, 0);
      const sealFalseDoorway = triggeredRules.some((r) => r.seal_false_doorway) || targetRound >= 6;
      const sealedPortalId = sealFalseDoorway ? (findRedundantInterRoomPortal(plan)?.portalId ?? null) : null;

      const rankedNodes = MASTERY_NODES.map((id) => masteryGraph[id]).sort((a, b) => b.score - a.score);
      const topNode = rankedNodes[0]!;
      const topThreeNodes = rankedNodes.slice(0, 3).map((n) => ({ node_id: n.node_id, score: n.score }));
      const band = masteryBand(topNode.score);
      if (topNode.score >= 0.4) {
        nextRepeatCounts[topNode.node_id] = Math.min(99, (nextRepeatCounts[topNode.node_id] ?? 0) + 1);
      }
      const counterGraftTriggered = band === 'proficient' && nextRepeatCounts[topNode.node_id] >= 2;

      const style = selectStyleForRound({
        roundNumber: targetRound,
        preferTags,
        excludeStyleId: priorStyleId,
        votedStyleId,
        overrideTier: overrideStyleTier,
        kidMode,
        seed: targetRound * 97 + Math.round(topNode.score * 100),
      });
      const slug = stylePackSlug(style);

      const scarPool: ScarType[] =
        triggeredRules.length > 0 ? triggeredRules.map((r) => r.scar_type) : ['black_mold_bloom', 'claw_marks_behind_player'];
      const scarsToAdd = Math.min(maxScarsForRound(targetRound), Math.max(1, triggeredRules.length));
      for (let i = 0; i < scarsToAdd; i++) {
        const planned = this.planScarForRule(nextScars, nextScarCounter, plan, this.runEpoch, targetRound, scarPool[i % scarPool.length]!, summary);
        if (planned) {
          nextScars.push(planned.scar);
          nextScarCounter = planned.nextCounter;
        }
      }

      const rawIntensity = Math.min(1.0, baseIntensityForRound(targetRound) + intensityDelta);
      const archetypes = ARCHETYPES[topNode.node_id];
      const archetype = archetypes[targetRound % archetypes.length]!;
      const monsterId = hauntType === 'minotaur' ? 'entity_minotaur_01' : `entity_${hauntType}_01`;

      let source: 'slm' | 'deterministic' = 'deterministic';
      let mutationKey = `band_${band}_${topNode.node_id}`;
      let mutationSummary =
        band === 'learning'
          ? `House escalates to ${style.name}. Base rules reinforced while players learn.`
          : `${style.name} presses against player habits (${topNode.node_id}).`;
      let fairness: { discoverable_tell: string; counter_play: string } | null = null;
      let monsterPatches: HiveMutationPatch['monster_patches'] = [];
      let ambiancePatches: HiveMutationPatch['house_ambiance_patches'] = [];
      let grimoireHint = '';

      if (band === 'proficient' && !counterGraftTriggered) {
        ambiancePatches = [
          {
            amb_id: archetype.ambId,
            intensity: Math.round(Math.min(0.85, 0.45 + topNode.score * 0.4) * 100) / 100,
            trigger_anchor: archetype.anchor,
          },
        ];
        mutationSummary = `House shifts toward ${style.name} with environmental friction targeting ${topNode.node_id}.`;
      } else if (band === 'mastered' || counterGraftTriggered) {
        const slmProposal = band === 'mastered' && !deterministicOnly && !isStale()
          ? await this.slm.generateNemesisMutation(
              {
                round_target: targetRound,
                haunt_type: hauntType,
                mastered_node: topNode.node_id,
                mastery_score: topNode.score,
                top_mastery_nodes: topThreeNodes,
                dossier,
                past_memories: memories.map((m) => m.dossier_text),
                room_context: roomContext,
              },
              signal,
            )
          : null;
        if (isStale()) return null;

        if (slmProposal) {
          source = 'slm';
          mutationKey = `slm_${topNode.node_id}_r${targetRound}`;
          mutationSummary = slmProposal.mutation_summary.slice(0, 300);
          fairness = {
            discoverable_tell: slmProposal.discoverable_tell.slice(0, 180),
            counter_play: slmProposal.counter_play.slice(0, 220),
          };
          grimoireHint = slmProposal.grimoire_hint.slice(0, 300);
          monsterPatches = [
            {
              monster_id: monsterId,
              behavior_flags_enable: slmProposal.behavior_flags_enable as BehaviorFlag[],
              animation_overrides: {
                anim_var_posture_hunch: slmProposal.anim_var_posture_hunch,
                anim_var_locomotion_sprint: slmProposal.anim_var_locomotion_sprint,
                anim_var_neck_twitch_rate: slmProposal.anim_var_neck_twitch_rate,
              },
              stat_modifiers: {
                aggression_curve: slmProposal.aggression_curve,
                recovery_window_sec: slmProposal.recovery_window_sec,
              },
            },
          ];
          ambiancePatches = [
            {
              amb_id: slmProposal.amb_id,
              intensity: Math.min(1, 0.65 + (targetRound - 1) * 0.06),
              trigger_anchor: slmProposal.trigger_anchor,
            },
          ];
        } else {
          source = 'deterministic';
          mutationKey = archetype.key;
          mutationSummary = archetype.summary;
          fairness = {
            discoverable_tell: archetype.tell,
            counter_play: archetype.counterPlay,
          };
          grimoireHint = archetype.hint;
          monsterPatches = [
            {
              monster_id: monsterId,
              behavior_flags_enable: [...archetype.flags],
              animation_overrides: { ...archetype.anim },
              stat_modifiers: {
                aggression_curve: Math.min(1.5, archetype.aggression + Math.max(0, targetRound - 2) * 0.04),
                recovery_window_sec: archetype.recovery,
              },
            },
          ];
          ambiancePatches = [
            {
              amb_id: archetype.ambId,
              intensity: Math.min(0.95, 0.55 + Math.min(0.35, targetRound * 0.05)),
              trigger_anchor: archetype.anchor,
            },
          ];
        }
      }

      if (isStale()) return null;

      const mechanicSurvivesAudit =
        monsterPatches.length > 0 &&
        !(kidMode && isAdultCopy(mutationKey)) &&
        !(hauntType === 'camazotz' && isAcousticCopy(mutationKey)) &&
        monsterPatches.every((mp) => {
          const surviving = mp.behavior_flags_enable.filter(
            (f) =>
              !(kidMode && (f === 'persist_headless' || f === 'throw_severed_head')) &&
              !(hauntType === 'camazotz' && (f === 'whisper_bait' || f === 'mimic_door_close' || f === 'false_footstep_echo')),
          );
          return surviving.length > 0;
        });
      const nextMechanicKey = mechanicSurvivesAudit ? mutationKey : null;
      const compacted = applyRuleOfTwo(this.activeMechanics, this.compactedTraits, nextMechanicKey, kidMode);
      const effectiveTraits = compacted.compactedTraits
        .filter((t) => !(kidMode && isAdultCopy(t.label)))
        .filter((t) => !(hauntType === 'camazotz' && isAcousticCopy(t.label + ' ' + t.trait_id)));
      const traitSprintDelta = effectiveTraits.reduce((acc, t) => acc + t.sprint_mult_delta, 0);
      const traitRecoveryDelta = effectiveTraits.reduce((acc, t) => acc + t.recovery_delta, 0);
      const traitIntensityDelta = effectiveTraits.reduce((acc, t) => acc + t.haunt_intensity_delta, 0);
      if (monsterPatches.length > 0 && effectiveTraits.length > 0) {
        monsterPatches = monsterPatches.map((mp) => ({
          ...mp,
          animation_overrides: {
            ...mp.animation_overrides,
            anim_var_locomotion_sprint: Math.min(1.5, Math.round(((mp.animation_overrides.anim_var_locomotion_sprint ?? 1) + traitSprintDelta) * 1000) / 1000),
          },
          stat_modifiers: {
            aggression_curve: mp.stat_modifiers.aggression_curve,
            recovery_window_sec: Math.max(0.8, Math.round((mp.stat_modifiers.recovery_window_sec + traitRecoveryDelta) * 100) / 100),
          },
        }));
      }
      const nextHazard = primaryRule?.rule_id ?? null;

      const candidate: HiveMutationPatch = {
        round_target: targetRound,
        mutation_key: mutationKey,
        source,
        triggered_by_mastery:
          band === 'learning' ? null : { node_id: topNode.node_id, mastery_score: topNode.score },
        adaptation_band: band,
        mutation_summary: mutationSummary,
        fairness_contract: fairness,
        monster_patches: monsterPatches,
        house_ambiance_patches: ambiancePatches,
        grimoire_hint: grimoireHint,
        wall_mutation: {
          round_number: targetRound,
          active_style_id: style.style_id,
          style_pack_url: this.resolvePackUrl(slug, baseOriginUrl),
          haunt_intensity: Math.round(Math.min(1.0, rawIntensity + traitIntensityDelta) * 1000) / 1000,
          amb_id: hauntType === 'camazotz' ? 'amb_silence' : style.audio_loop.replace(/\.ogg$/i, ''),
          triggered_rule_id: primaryRule?.rule_id ?? null,
          vertex_breathe_multiplier: breatheMult,
          wetness_bonus: wetnessBonus,
          seal_false_doorway: sealFalseDoorway,
          sealed_portal_id: sealedPortalId,
          permanent_scars: nextScars.map((s) => ({ ...s })),
        },
        dossier_summary: dossier,
        hardware_tier: this.slm.getStack().tier,
        model_used: source === 'slm' ? this.slm.getStack().directorModel : null,
        run_epoch: this.runEpoch,
        active_mechanics: compacted.activeMechanics,
        active_hazard: nextHazard,
        compacted_traits: effectiveTraits,
        tactic_repeat_counts: { ...nextRepeatCounts },
        next_round_preview: null,
        puzzle_chain: null,
      };

      const { patch: audited } = compileAndAuditPatch(candidate, {
        hauntType,
        kidMode,
        fallbackContract: { discoverable_tell: archetype.tell, counter_play: archetype.counterPlay },
        fallbackHint: archetype.hint,
      });

      if (isStale()) return null;

      this.runRound = targetRound;
      this.activeStyleId = audited.wall_mutation.active_style_id;
      this.scars = nextScars;
      this.scarCounter = nextScarCounter;
      this.activeMechanics = audited.active_mechanics ? [...audited.active_mechanics] : [];
      this.activeHazard = audited.active_hazard ?? null;
      this.compactedTraits = audited.compacted_traits ? audited.compacted_traits.map((t) => ({ ...t })) : [];
      this.tacticRepeatCounts = nextRepeatCounts;
      this.activePatch = audited;
      if (options.applyMasteryUpdate) {
        for (const id of MASTERY_NODES) {
          const row = masteryGraph[id];
          this.store.upsertMasteryNode(this.profileKey, id, row.score, row.samples, row.imprint, masteryNow);
        }
      }
      this.store.saveHouseSession(plan);
      this.store.appendTelemetryEvent(plan.sessionId, summary.round_number, null, 'round_summary', summary);
      this.store.recordRoundMutation(
        plan.sessionId,
        targetRound,
        audited.wall_mutation.active_style_id,
        audited.wall_mutation.haunt_intensity,
        audited.wall_mutation.triggered_rule_id,
        this.scars,
        audited,
      );
      this.store.addHouseMemory(
        plan.sessionId,
        this.profileKey,
        targetRound,
        dossier,
        queryEmbedding,
        preferTags,
        'pending',
        Date.now(),
        embedModel,
      );
      this.lastMemorySessionId = plan.sessionId;
      return audited;
    } finally {
      if (this.pendingAbort === localAbort) this.pendingAbort = null;
    }
  }

  recordRoundSurvival(survived: boolean): boolean {
    if (!survived) {
      if (this.lastMemorySessionId) {
        this.store.updateLatestMemoryOutcome(this.profileKey, 'failed', this.lastMemorySessionId);
      }
      this.lastMemorySessionId = null;
      this.store.resetRunPreserveImprint(this.profileKey);
      this.runRound = 1;
      this.runEpoch += 1;
      this.activeStyleId = 'FP_01_CLEAN_DRYWALL';
      this.activePatch = null;
      this.scars = [];
      this.scarCounter = 0;
      this.activeMechanics = [];
      this.activeHazard = null;
      this.compactedTraits = [];
      this.tacticRepeatCounts = this.emptyRepeatCounts();
      return false;
    }
    if (this.lastMemorySessionId) {
      this.store.updateLatestMemoryOutcome(this.profileKey, 'survived', this.lastMemorySessionId);
      this.lastMemorySessionId = null;
    }
    const patch = this.activePatch;
    if (patch && patch.fairness_contract && patch.grimoire_hint) {
      this.store.unlockGrimoireEntry(this.profileKey, {
        mutation_key: patch.mutation_key,
        node_id: patch.triggered_by_mastery?.node_id ?? 'tactic_gaze_aversion',
        summary: patch.mutation_summary,
        discoverable_tell: patch.fairness_contract.discoverable_tell,
        counter_play: patch.fairness_contract.counter_play,
        grimoire_hint: patch.grimoire_hint,
      });
      return true;
    }
    return false;
  }

  status(plan: HouseFloorPlan, kidMode = false, hauntType = 'minotaur') {
    const rawGrimoire = this.store.getGrimoireEntries(this.profileKey);
    const grimoire = kidMode
      ? rawGrimoire.filter(
          (e) =>
            !isAdultCopy(e.summary) &&
            !isAdultCopy(e.discoverable_tell) &&
            !isAdultCopy(e.counter_play) &&
            !isAdultCopy(e.grimoire_hint) &&
            !isAdultCopy(e.mutation_key),
        )
      : rawGrimoire;
    const activePatch =
      kidMode && this.activePatch
        ? compileAndAuditPatch(this.activePatch, { hauntType, kidMode: true }).patch
        : this.activePatch;
    return {
      enabled: true,
      runRound: this.runRound,
      activeStyleId: activePatch?.wall_mutation.active_style_id ?? this.getActiveStyleId(kidMode),
      hauntIntensity: activePatch?.wall_mutation.haunt_intensity ?? (kidMode ? Math.min(0.35, baseIntensityForRound(this.runRound)) : baseIntensityForRound(this.runRound)),
      scarCount: this.getScars(kidMode).length,
      roomCount: plan.rooms.length,
      wallCount: plan.walls.length,
      portalCount: plan.portals.length,
      hardware: this.slm.getStack(),
      mastery: this.store.getMasteryGraph(this.profileKey),
      activePatch,
      grimoire,
    };
  }
}
