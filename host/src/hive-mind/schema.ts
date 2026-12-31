/**
 * HIVE v4 Schema, Telemetry Events, Behavioral Mutation Rules & Anti-Bullshit Fairness Compiler.
 */
import { z } from 'zod';
import { getWallStyleById } from '../wall-styles.js';

export const MASTERY_NODES = [
  'tactic_gaze_aversion',
  'tactic_doorway_kiting',
  'tactic_decapitation_finish',
  'tactic_flashlight_flicker',
  'tactic_audio_discipline',
] as const;
export type MasteryNodeId = (typeof MASTERY_NODES)[number];

export const SCAR_TYPES = [
  'claw_marks_behind_player',
  'burned_silhouette_shadow',
  'bricked_over_frame',
  'shattered_plaster_sigil',
  'black_mold_bloom',
] as const;
export type ScarType = (typeof SCAR_TYPES)[number];

export const BEHAVIOR_FLAGS = [
  'persist_headless',
  'throw_severed_head',
  'mimic_door_close',
  'stalk_behind_gaze',
  'hunt_flashlight_beam',
  'flank_doorway_loop',
  'whisper_bait',
  'silent_approach',
  'wall_phase_ambush',
  'false_footstep_echo',
] as const;
export type BehaviorFlag = (typeof BEHAVIOR_FLAGS)[number];

/** Subset of behavior flags implemented end-to-end on the Unity phone client. */
export const SUPPORTED_BEHAVIOR_FLAGS = [
  'persist_headless',
  'throw_severed_head',
  'stalk_behind_gaze',
  'mimic_door_close',
  'false_footstep_echo',
  'hunt_flashlight_beam',
  'whisper_bait',
  'silent_approach',
] as const;
const SUPPORTED_BEHAVIOR_FLAG_SET = new Set<string>(SUPPORTED_BEHAVIOR_FLAGS);

export const ANIMATION_OVERRIDE_KEYS = [
  'anim_var_posture_hunch',
  'anim_var_locomotion_sprint',
  'anim_var_neck_twitch_rate',
  'anim_var_head_tilt',
  'anim_var_limb_reach',
  'anim_var_stalk_crouch',
] as const;
export type AnimationOverrideKey = (typeof ANIMATION_OVERRIDE_KEYS)[number];

export const ADAPTATION_BANDS = ['learning', 'proficient', 'mastered'] as const;
export type AdaptationBand = (typeof ADAPTATION_BANDS)[number];

export function masteryBand(score: number): AdaptationBand {
  if (score >= 0.7) return 'mastered';
  if (score >= 0.4) return 'proficient';
  return 'learning';
}

export const TelemetryBatchSchema = z
  .object({
    round_number: z.number().int().min(1).max(999).optional(),
    monster_in_fov_duration: z.number().finite().min(0).max(3600).optional(),
    rapid_camera_turn_away: z.number().int().min(0).max(500).optional(),
    anchor_doorway_crossings: z.number().int().min(0).max(500).optional(),
    monster_path_reset_count: z.number().int().min(0).max(500).optional(),
    head_severed_count: z.number().int().min(0).max(500).optional(),
    time_to_kill_headshot: z.number().finite().min(0).max(600).optional(),
    flashlight_toggle_rate: z.number().finite().min(0).max(60).optional(),
    flashlight_on_ratio: z.number().finite().min(0).max(1).optional(),
    darkness_stealth_duration: z.number().finite().min(0).max(3600).optional(),
    mic_spike_count: z.number().int().min(0).max(500).optional(),
    quiet_movement_ratio: z.number().finite().min(0).max(1).optional(),
    final: z.boolean().optional(),
  })
  .strict();
export type TelemetryBatch = z.infer<typeof TelemetryBatchSchema>;

export const PermanentScarSchema = z
  .object({
    scar_id: z.string().min(1).max(64),
    wall_index: z.number().int().min(0),
    room_id: z.number().int().min(0).optional(),
    local_pos: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
    decal_type: z.enum(SCAR_TYPES),
    scale: z.number().finite().min(0.4).max(2.5),
  })
  .strict();
export type PermanentScar = z.infer<typeof PermanentScarSchema>;

export const CompactedTraitSchema = z
  .object({
    trait_id: z.string().min(1).max(64),
    label: z.string().min(1).max(64),
    sprint_mult_delta: z.number().finite().min(0).max(0.12),
    recovery_delta: z.number().finite().min(-0.2).max(0),
    haunt_intensity_delta: z.number().finite().min(0).max(0.06),
  })
  .strict();
export type CompactedTrait = z.infer<typeof CompactedTraitSchema>;

export const PUZZLE_INPUT_TAGS = [
  'UV_WALL_CRACK',
  'AR_DOORFRAME_SILHOUETTE',
  'SHADOW_ANGLE_MATCH',
  'METRONOME_TICK_GAP',
  'INVERTED_GLYPH_REFLECTION',
  'AR_RED_THREAD_NODE',
  'FROST_CONDENSATION_PATTERN',
  'BURNED_PAGE_CIPHER',
  'MIMIC_AUDIO_CUE',
  'RESONANCE_CHIME_ORDER',
] as const;
export type PuzzleInputTag = (typeof PUZZLE_INPUT_TAGS)[number];

export const PUZZLE_FILTER_TAGS = [
  'NONE',
  'WALL_CLOSING_TIMER',
  'MUST_HOLD_PHONE_STILL',
  'TWO_PLAYERS_STAND_APART',
  'INVERTED_SYMBOL_DIAL',
  'DIRECT_AR_GAZE_ONLY',
  'PHYSICAL_ROOM_SWAP',
  'VERIFY_TRUE_AUDIO_SOURCE',
  'BLIND_INPUT_LAST_DIGIT',
  'MIC_SILENCE_REQUIRED',
] as const;
export type PuzzleFilterTag = (typeof PUZZLE_FILTER_TAGS)[number];

export const PUZZLE_OUTPUT_TAGS = [
  'THREE_SYMBOL_DIAL',
  'AR_LOS_ALIGNMENT',
  'AUDIO_MIMICRY_MIC',
  'ROOM_THRESHOLD_SWAP',
] as const;
export type PuzzleOutputTag = (typeof PUZZLE_OUTPUT_TAGS)[number];

export const MidRoundPreviewSchema = z
  .object({
    id: z.enum(['MID_01', 'MID_06', 'MID_08', 'MID_11', 'MID_12', 'MID_13']),
    name: z.string().min(1).max(64),
    filter_tag: z.enum(PUZZLE_FILTER_TAGS),
    scar_written: z.string().min(1).max(64),
    summary: z.string().min(1).max(240),
  })
  .strict();
export type MidRoundPreview = z.infer<typeof MidRoundPreviewSchema>;

export const PublicPuzzleChainSchema = z
  .object({
    puzzle_id: z.string().min(1).max(96),
    input_tags: z.array(z.enum(PUZZLE_INPUT_TAGS)).min(1).max(2),
    filter_tags: z.array(z.enum(PUZZLE_FILTER_TAGS)).max(2),
    output_tag: z.enum(PUZZLE_OUTPUT_TAGS),
    fallback_2d_prompt: z.string().min(1).max(240),
    tags_compatible: z.literal(true),
  })
  .strict();
export type PublicPuzzleChain = z.infer<typeof PublicPuzzleChainSchema>;

export const WallMutationPatchSchema = z
  .object({
    round_number: z.number().int().min(1),
    active_style_id: z.string().min(1).max(64),
    style_pack_url: z.string().min(1).max(240),
    haunt_intensity: z.number().finite().min(0).max(1),
    amb_id: z.string().min(1).max(128),
    triggered_rule_id: z.string().min(1).max(64).nullable(),
    vertex_breathe_multiplier: z.number().finite().min(0.5).max(3.0),
    wetness_bonus: z.number().finite().min(0).max(0.6),
    seal_false_doorway: z.boolean(),
    sealed_portal_id: z.string().min(1).max(64).nullable().optional(),
    permanent_scars: z.array(PermanentScarSchema).max(32),
  })
  .strict();
export type WallMutationPatch = z.infer<typeof WallMutationPatchSchema>;

export const MonsterPatchSchema = z
  .object({
    monster_id: z.string().min(1).max(64),
    behavior_flags_enable: z.array(z.enum(BEHAVIOR_FLAGS)).max(6),
    animation_overrides: z.record(z.enum(ANIMATION_OVERRIDE_KEYS), z.number().finite().min(0).max(1.5)),
    stat_modifiers: z
      .object({
        aggression_curve: z.number().finite().min(0.7).max(1.6),
        recovery_window_sec: z.number().finite().min(0.8).max(4.0),
      })
      .strict(),
  })
  .strict();
export type MonsterPatch = z.infer<typeof MonsterPatchSchema>;

export const AmbiancePatchSchema = z
  .object({
    amb_id: z.string().regex(/^(amb_[a-z0-9_]{1,60}|R\d{3})$/),
    intensity: z.number().finite().min(0).max(1),
    trigger_anchor: z.enum(['nearest_doorway', 'darkest_corner', 'behind_player', 'center_room', 'wet_room']),
  })
  .strict();
export type AmbiancePatch = z.infer<typeof AmbiancePatchSchema>;

export const FairnessContractSchema = z
  .object({
    discoverable_tell: z.string().min(1).max(200),
    counter_play: z.string().min(1).max(240),
  })
  .strict();
export type FairnessContract = z.infer<typeof FairnessContractSchema>;

export const HiveMutationPatchSchema = z
  .object({
    round_target: z.number().int().min(1),
    mutation_key: z.string().min(1).max(96),
    source: z.enum(['slm', 'deterministic']),
    triggered_by_mastery: z
      .object({
        node_id: z.enum(MASTERY_NODES),
        mastery_score: z.number().finite().min(0).max(1),
      })
      .strict()
      .nullable(),
    adaptation_band: z.enum(ADAPTATION_BANDS),
    mutation_summary: z.string().min(1).max(320),
    fairness_contract: FairnessContractSchema.nullable(),
    monster_patches: z.array(MonsterPatchSchema).max(4),
    house_ambiance_patches: z.array(AmbiancePatchSchema).max(4),
    grimoire_hint: z.string().max(320),
    wall_mutation: WallMutationPatchSchema,
    dossier_summary: z.string().max(1200),
    hardware_tier: z.enum(['high', 'mid', 'low']),
    model_used: z.string().max(128).nullable(),
    run_epoch: z.number().int().min(1).optional(),
    active_mechanics: z.array(z.string().min(1).max(64)).max(2).optional(),
    active_hazard: z.string().min(1).max(64).nullable().optional(),
    compacted_traits: z.array(CompactedTraitSchema).max(6).optional(),
    tactic_repeat_counts: z.record(z.enum(MASTERY_NODES), z.number().int().min(0).max(99)).optional(),
    next_round_preview: MidRoundPreviewSchema.nullable().optional(),
    puzzle_chain: PublicPuzzleChainSchema.nullable().optional(),
  })
  .strict();
export type HiveMutationPatch = z.infer<typeof HiveMutationPatchSchema>;

/** Behavioral Mutation Rules (exact 5 rules from HIVE v4 spec §3B). */
export interface BehavioralRuleResult {
  rule_id: string;
  prefer_tags: string[];
  scar_type: ScarType;
  vertex_breathe_multiplier: number;
  wetness_bonus: number;
  haunt_intensity_delta: number;
  seal_false_doorway: boolean;
}

export interface RoundTelemetrySummary {
  round_number: number;
  room_count: number;
  player_stationary_seconds: number;
  distance_to_wall: number;
  flashlight_on_ratio: number;
  flashlight_toggle_rate: number;
  darkness_stealth_duration: number;
  doorway_crossings: number;
  monster_path_reset_count: number;
  mic_peak_events: number;
  quiet_movement_ratio: number;
  longest_room_tag: string;
  monster_in_fov_duration: number;
  rapid_camera_turn_away: number;
  head_severed_count: number;
  time_to_kill_headshot: number;
  camping_wall_index: number | null;
  camping_wall_along: number | null;
}

export function evaluateBehavioralRules(summary: RoundTelemetrySummary): BehavioralRuleResult[] {
  const triggered: BehavioralRuleResult[] = [];
  if (summary.player_stationary_seconds > 45 && summary.distance_to_wall < 1.2) {
    triggered.push({
      rule_id: 'RULE_CAMPING_CORNER',
      prefer_tags: ['organic', 'insects', 'body_horror'],
      scar_type: 'claw_marks_behind_player',
      vertex_breathe_multiplier: 1.5,
      wetness_bonus: 0,
      haunt_intensity_delta: 0.05,
      seal_false_doorway: false,
    });
  }
  if (summary.flashlight_on_ratio > 0.85) {
    triggered.push({
      rule_id: 'RULE_FLASHLIGHT_SPAM',
      prefer_tags: ['reflective', 'glass', 'shadow'],
      scar_type: 'burned_silhouette_shadow',
      vertex_breathe_multiplier: 1.0,
      wetness_bonus: 0.2,
      haunt_intensity_delta: 0.03,
      seal_false_doorway: false,
    });
  }
  if (summary.doorway_crossings < 2 && summary.room_count > 1) {
    triggered.push({
      rule_id: 'RULE_DOORWAY_CHOKEPOINT',
      prefer_tags: ['doors', 'liminal', 'impossible'],
      scar_type: 'bricked_over_frame',
      vertex_breathe_multiplier: 1.0,
      wetness_bonus: 0,
      haunt_intensity_delta: 0.04,
      seal_false_doorway: true,
    });
  }
  if (summary.mic_peak_events > 6) {
    triggered.push({
      rule_id: 'RULE_HIGH_NOISE_PANIC',
      prefer_tags: ['fire', 'ash', 'cracked', 'occult'],
      scar_type: 'shattered_plaster_sigil',
      vertex_breathe_multiplier: 1.15,
      wetness_bonus: 0,
      haunt_intensity_delta: 0.15,
      seal_false_doorway: false,
    });
  }
  if (summary.longest_room_tag === 'wet_room') {
    triggered.push({
      rule_id: 'RULE_BATHROOM_OR_WATER_HIDING',
      prefer_tags: ['water', 'mold', 'ice'],
      scar_type: 'black_mold_bloom',
      vertex_breathe_multiplier: 1.0,
      wetness_bonus: 0.3,
      haunt_intensity_delta: 0.05,
      seal_false_doorway: false,
    });
  }
  return triggered;
}

/** Valid JSON Schema passed to Ollama GBNF / structured decoding for Step 3. */
export const SLM_MUTATION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'mutation_summary',
    'discoverable_tell',
    'counter_play',
    'behavior_flags_enable',
    'anim_var_posture_hunch',
    'anim_var_locomotion_sprint',
    'anim_var_neck_twitch_rate',
    'aggression_curve',
    'recovery_window_sec',
    'amb_id',
    'trigger_anchor',
    'grimoire_hint',
  ],
  properties: {
    mutation_summary: { type: 'string' },
    discoverable_tell: { type: 'string' },
    counter_play: { type: 'string' },
    behavior_flags_enable: { type: 'array', items: { type: 'string', enum: [...SUPPORTED_BEHAVIOR_FLAGS] } },
    anim_var_posture_hunch: { type: 'number' },
    anim_var_locomotion_sprint: { type: 'number' },
    anim_var_neck_twitch_rate: { type: 'number' },
    aggression_curve: { type: 'number' },
    recovery_window_sec: { type: 'number' },
    amb_id: {
      type: 'string',
      enum: ['amb_042', 'amb_019', 'amb_077', 'amb_104', 'amb_133', 'amb_152', 'R027', 'R038', 'R040', 'R042', 'R046', 'R106', 'R133'],
    },
    trigger_anchor: {
      type: 'string',
      enum: ['nearest_doorway', 'darkest_corner', 'behind_player', 'center_room', 'wet_room'],
    },
    grimoire_hint: { type: 'string' },
  },
} as const;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : lo));
const ALLOWED_AMB_RE = /^(amb_[a-z0-9_]{1,60}|R\d{3})$/;
const ADULT_COPY_RE = /(?:^|[^a-z])(headless|severed|decap\w*|flesh|gore|blood\w*|bleed\w*|hemorrhag\w*|behead\w*|limb\w*|coffin\w*|undertaker|dismember\w*|blade|throat|neck|rolling\s+eyes|roll\s+across|corpse|skull)/i;
const ACOUSTIC_COPY_RE = /(?:^|[^a-z])(amb_[a-z0-9_]*|whisper\w*|knock\w*|footstep\w*|hum\w*|audio|sound\w*|groan\w*|voice\w*|scrape\w*|breath\w*|stomp\w*|click\w*|whine\w*|echo\w*|listen\w*|loud|hear)/i;

export function isAdultCopy(text: string): boolean {
  return ADULT_COPY_RE.test(text.replace(/\banim_[a-z0-9_]+\b/gi, ''));
}

export function isAcousticCopy(text: string): boolean {
  return ACOUSTIC_COPY_RE.test(text);
}

export function filterScarsForKidMode(scars: readonly PermanentScar[]): PermanentScar[] {
  return scars.filter(
    (s) => s.decal_type !== 'claw_marks_behind_player' && s.decal_type !== 'burned_silhouette_shadow',
  );
}

export interface AuditOptions {
  hauntType: string;
  kidMode: boolean;
  fallbackContract?: FairnessContract;
  fallbackHint?: string;
}

/**
 * Schema & Fairness Compiler: enforces the Anti-Bullshit Fairness Contract,
 * clamps every animation/stat/intensity range, validates style IDs & ambiance IDs,
 * and enforces Camazotz silence & Kid Mode safety rules.
 */
export function compileAndAuditPatch(
  rawPatch: HiveMutationPatch,
  options: AuditOptions,
): { patch: HiveMutationPatch; warnings: string[] } {
  const warnings: string[] = [];
  const wall = { ...rawPatch.wall_mutation };

  const st = getWallStyleById(wall.active_style_id);
  if (!st) {
    warnings.push(`Unknown style_id ${wall.active_style_id}; clamped to FP_01_CLEAN_DRYWALL`);
    wall.active_style_id = 'FP_01_CLEAN_DRYWALL';
    wall.style_pack_url = wall.style_pack_url.includes('/styles/')
      ? wall.style_pack_url.replace(/\/styles\/fp\d{2}\/?/i, '/styles/fp01/')
      : '/styles/fp01/';
  } else if (options.kidMode) {
    const maxKidTier = wall.round_number <= 1 ? 1 : 2;
    if (st.tier > maxKidTier || st.tags.includes('body_horror')) {
      warnings.push(`Replaced adult style ${wall.active_style_id} in kid mode`);
      wall.active_style_id = 'FP_01_CLEAN_DRYWALL';
      wall.style_pack_url = wall.style_pack_url.includes('/styles/')
        ? wall.style_pack_url.replace(/\/styles\/fp\d{2}\/?/i, '/styles/fp01/')
        : '/styles/fp01/';
      wall.amb_id = options.hauntType === 'camazotz' ? 'amb_silence' : 'amb_house_settle_quiet';
    }
  }
  if (options.kidMode && wall.permanent_scars.length > 0) {
    const filteredScars = filterScarsForKidMode(wall.permanent_scars);
    if (filteredScars.length !== wall.permanent_scars.length) {
      warnings.push('Filtered violent scars in kid mode');
      wall.permanent_scars = filteredScars;
    }
  }
  wall.haunt_intensity = Math.round(clamp(wall.haunt_intensity, 0, options.kidMode ? 0.35 : 1.0) * 1000) / 1000;
  wall.vertex_breathe_multiplier = Math.round(clamp(wall.vertex_breathe_multiplier, 0.5, options.kidMode ? 1.0 : 3.0) * 100) / 100;
  wall.wetness_bonus = Math.round(clamp(wall.wetness_bonus, 0, 0.6) * 100) / 100;
  if (options.hauntType === 'camazotz') {
    wall.amb_id = 'amb_silence';
  } else if (!ALLOWED_AMB_RE.test(wall.amb_id) || (options.kidMode && isAdultCopy(wall.amb_id))) {
    warnings.push(`Invalid wall amb_id ${wall.amb_id}; reset to amb_house_settle_quiet`);
    wall.amb_id = 'amb_house_settle_quiet';
  }

  let monsterPatches = rawPatch.monster_patches.map((mp) => {
    const overrides: Record<string, number> = {};
    for (const [k, v] of Object.entries(mp.animation_overrides)) {
      if ((ANIMATION_OVERRIDE_KEYS as readonly string[]).includes(k)) {
        overrides[k] = Math.round(clamp(v, 0, 1.5) * 1000) / 1000;
      } else {
        warnings.push(`Dropped unknown animation var ${k}`);
      }
    }
    const flags = mp.behavior_flags_enable.filter((f) => {
      if (!SUPPORTED_BEHAVIOR_FLAG_SET.has(f)) {
        warnings.push(`Stripped unsupported behavior flag ${f}`);
        return false;
      }
      if (options.kidMode && (f === 'persist_headless' || f === 'throw_severed_head')) {
        warnings.push(`Stripped adult flag ${f} in kid mode`);
        return false;
      }
      if (options.hauntType === 'camazotz' && (f === 'whisper_bait' || f === 'mimic_door_close' || f === 'false_footstep_echo')) {
        warnings.push(`Stripped acoustic flag ${f} in Camazotz`);
        return false;
      }
      return true;
    });
    return {
      monster_id: mp.monster_id.slice(0, 64),
      behavior_flags_enable: flags as BehaviorFlag[],
      animation_overrides: overrides as Partial<Record<AnimationOverrideKey, number>>,
      stat_modifiers: {
        aggression_curve: Math.round(clamp(mp.stat_modifiers.aggression_curve, 0.7, 1.6) * 100) / 100,
        recovery_window_sec: Math.round(clamp(mp.stat_modifiers.recovery_window_sec, 0.8, 4.0) * 100) / 100,
      },
    };
  });

  if (options.kidMode && monsterPatches.some((m) => m.behavior_flags_enable.length === 0)) {
    monsterPatches = [];
  }
  if (options.hauntType === 'camazotz') {
    monsterPatches = monsterPatches.filter((m) => m.behavior_flags_enable.length > 0);
  }

  let mutationSummary = rawPatch.mutation_summary;
  let fairness = rawPatch.fairness_contract;
  let grimoireHint = rawPatch.grimoire_hint.trim();
  if (monsterPatches.length === 0) {
    fairness = null;
    grimoireHint = '';
    if (options.kidMode && (isAdultCopy(mutationSummary) || rawPatch.monster_patches.length > 0)) {
      mutationSummary = 'The house shifts gently in Kid Mode.';
    }
  } else {
    const tell = fairness?.discoverable_tell?.trim() ?? '';
    const counter = fairness?.counter_play?.trim() ?? '';
    if (!tell || !counter) {
      warnings.push('Fairness contract incomplete; enforcing fallback or rejecting monster mutation');
      if (options.fallbackContract) {
        fairness = { ...options.fallbackContract };
      } else {
        monsterPatches = [];
        fairness = null;
      }
    }
    if (monsterPatches.length > 0 && fairness) {
      if (options.kidMode && isAdultCopy(fairness.discoverable_tell + ' ' + fairness.counter_play)) {
        fairness = { discoverable_tell: 'Amber eye glint', counter_play: 'Step back and shine your flashlight.' };
      }
      if (options.hauntType === 'camazotz' && ACOUSTIC_COPY_RE.test(fairness.discoverable_tell + ' ' + fairness.counter_play)) {
        fairness = { discoverable_tell: 'eye glint and low crouch', counter_play: 'watch its silhouette and keep clear before it lunges' };
      }
      if (!grimoireHint) {
        grimoireHint = options.fallbackHint ?? fairness.counter_play;
        warnings.push('Missing grimoire_hint populated from counter_play');
      }
    }
  }
  if (options.kidMode && isAdultCopy(grimoireHint)) {
    grimoireHint = 'Keep your light steady and watch the corners.';
  }
  if (options.kidMode && isAdultCopy(mutationSummary)) {
    mutationSummary = 'The house shifts gently in Kid Mode.';
  }
  if (options.hauntType === 'camazotz' && ACOUSTIC_COPY_RE.test(grimoireHint)) {
    grimoireHint = 'Watch for the silhouette crouch and amber eye glint before it lunges.';
  }
  if (options.hauntType === 'camazotz' && ACOUSTIC_COPY_RE.test(mutationSummary)) {
    mutationSummary = 'The entity stalks visually through the dark without making a sound.';
  }

  const ambiancePatches = (options.hauntType === 'camazotz' ? [] : rawPatch.house_ambiance_patches)
    .filter((a) => ALLOWED_AMB_RE.test(a.amb_id))
    .map((a) => ({
      ...a,
      intensity: Math.round(clamp(a.intensity, 0, options.kidMode ? 0.35 : 1.0) * 100) / 100,
    }));

  const bannedTraitIds = new Set(['TRAIT_VOICE_THIEF', 'TRAIT_DIMMING_PULSE', 'TRAIT_SNAG', 'TRAIT_MISDIRECT']);
  const activeMechanics = rawPatch.active_mechanics
    ? rawPatch.active_mechanics
        .filter((k) => !(monsterPatches.length === 0 && rawPatch.monster_patches.length > 0 && k === rawPatch.mutation_key))
        .filter((k) => !(options.kidMode && isAdultCopy(k)))
        .filter((k) => !(options.hauntType === 'camazotz' && ACOUSTIC_COPY_RE.test(k)))
        .slice(-2)
    : undefined;
  const activeHazard = rawPatch.active_hazard === undefined ? undefined : (rawPatch.active_hazard ? rawPatch.active_hazard.slice(0, 64) : null);
  let compactedTraits = rawPatch.compacted_traits
    ? rawPatch.compacted_traits
        .filter((t) => !bannedTraitIds.has(t.trait_id))
        .filter((t) => !(options.kidMode && isAdultCopy(t.label)))
        .filter((t) => !(options.hauntType === 'camazotz' && ACOUSTIC_COPY_RE.test(t.label + ' ' + t.trait_id)))
        .map((t) => ({
          ...t,
          sprint_mult_delta: Math.round(clamp(t.sprint_mult_delta, 0, options.kidMode ? 0.04 : 0.12) * 1000) / 1000,
          recovery_delta: Math.round(clamp(t.recovery_delta, options.kidMode ? 0 : -0.2, 0) * 1000) / 1000,
          haunt_intensity_delta: Math.round(clamp(t.haunt_intensity_delta, 0, options.kidMode ? 0.02 : 0.06) * 1000) / 1000,
        }))
        .slice(-6)
    : undefined;
  let nextRoundPreview = rawPatch.next_round_preview;
  if (nextRoundPreview) {
    const previewText = `${nextRoundPreview.name} ${nextRoundPreview.summary} ${nextRoundPreview.filter_tag}`;
    if (
      (options.kidMode && (isAdultCopy(previewText) || nextRoundPreview.id === 'MID_12')) ||
      (options.hauntType === 'camazotz' && (nextRoundPreview.id === 'MID_12' || ACOUSTIC_COPY_RE.test(previewText)))
    ) {
      warnings.push(`Cleared incompatible mid-round preview ${nextRoundPreview.id}`);
      nextRoundPreview = null;
    }
  }
  let puzzleChain = rawPatch.puzzle_chain;
  if (puzzleChain) {
    const joined = [...puzzleChain.input_tags, ...puzzleChain.filter_tags, puzzleChain.output_tag, puzzleChain.fallback_2d_prompt].join(' ');
    if (
      (options.hauntType === 'camazotz' && (ACOUSTIC_COPY_RE.test(joined) || joined.includes('MIC_'))) ||
      (options.kidMode && (isAdultCopy(joined) || puzzleChain.output_tag === 'AUDIO_MIMICRY_MIC' || puzzleChain.input_tags.includes('BURNED_PAGE_CIPHER')))
    ) {
      warnings.push(`Cleared incompatible puzzle chain ${puzzleChain.puzzle_id}`);
      puzzleChain = null;
    }
  }

  const validated = HiveMutationPatchSchema.parse({
    ...rawPatch,
    mutation_summary: mutationSummary,
    fairness_contract: fairness,
    monster_patches: monsterPatches,
    house_ambiance_patches: ambiancePatches,
    grimoire_hint: grimoireHint.slice(0, 320),
    wall_mutation: wall,
    ...(activeMechanics !== undefined ? { active_mechanics: activeMechanics } : {}),
    ...(activeHazard !== undefined ? { active_hazard: activeHazard } : {}),
    ...(compactedTraits !== undefined ? { compacted_traits: compactedTraits } : {}),
    ...(nextRoundPreview !== undefined ? { next_round_preview: nextRoundPreview } : {}),
    ...(puzzleChain !== undefined ? { puzzle_chain: puzzleChain } : {}),
  });

  return { patch: validated, warnings };
}
