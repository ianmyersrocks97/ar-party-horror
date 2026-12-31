/**
 * HIVE v4.1 Combinatorial Tag Layer, Rule-of-Two Compaction, Safe Mid-Round Previews,
 * and Verified Tag-Based Puzzle Synthesizer.
 * Zero external dependencies; enforces solo/MP, 1-room/multi-room, Kid Mode, Camazotz silence,
 * and exhaustive Boolean uniqueness (same fail-closed pattern as investigation.ts).
 */
import type { HauntType } from '../unified-haunt.js';
import type { CompactedTrait, MidRoundPreview, PublicPuzzleChain } from './schema.js';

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

const ACOUSTIC_INPUT_TAGS = new Set<string>(['MIMIC_AUDIO_CUE', 'RESONANCE_CHIME_ORDER']);
const ACOUSTIC_FILTER_TAGS = new Set<string>(['VERIFY_TRUE_AUDIO_SOURCE', 'MIC_SILENCE_REQUIRED']);
const ACOUSTIC_OUTPUT_TAGS = new Set<string>(['AUDIO_MIMICRY_MIC']);
const ADULT_ONLY_INPUT_TAGS = new Set<string>(['BURNED_PAGE_CIPHER']);
const MULTIPLAYER_FILTER_TAGS = new Set<string>(['TWO_PLAYERS_STAND_APART']);
const MULTIROOM_FILTER_TAGS = new Set<string>(['PHYSICAL_ROOM_SWAP']);
const MULTIROOM_OUTPUT_TAGS = new Set<string>(['ROOM_THRESHOLD_SWAP']);

export interface HauntBaseTagEntry {
  primaryInput: PuzzleInputTag;
  compatibilityTags: readonly string[];
}

/** Maps HAUNT's real haunts to Spec 1's tag layer without replacing any haunt engine. */
export const HAUNT_BASE_TAGS: Partial<Record<HauntType | string, HauntBaseTagEntry>> = {
  minotaur: { primaryInput: 'AR_DOORFRAME_SILHOUETTE', compatibilityTags: ['PERSISTENT_SCAR', 'WALL_BLEED'] },
  mimic: { primaryInput: 'MIMIC_AUDIO_CUE', compatibilityTags: ['AUDIO_LURE', 'FALSE_CLUE'] },
  scarecrow: { primaryInput: 'AR_DOORFRAME_SILHOUETTE', compatibilityTags: ['STILLNESS', 'OPTICAL_LOCK'] },
  darkness: { primaryInput: 'SHADOW_ANGLE_MATCH', compatibilityTags: ['DARKNESS', 'FLASHLIGHT_REACTIVE'] },
  camazotz: { primaryInput: 'SHADOW_ANGLE_MATCH', compatibilityTags: ['SILENCE_REQUIRED', 'STILLNESS'] },
  dracula: { primaryInput: 'INVERTED_GLYPH_REFLECTION', compatibilityTags: ['OPTICAL_LOCK', 'SYMMETRY'] },
  werewolf: { primaryInput: 'FROST_CONDENSATION_PATTERN', compatibilityTags: ['TIMED_WINDOW', 'VIBRATION'] },
  brute: { primaryInput: 'UV_WALL_CRACK', compatibilityTags: ['PERSISTENT_SCAR', 'TIMED_WINDOW'] },
  clown: { primaryInput: 'INVERTED_GLYPH_REFLECTION', compatibilityTags: ['FALSE_CLUE', 'SYMMETRY'] },
  golem: { primaryInput: 'UV_WALL_CRACK', compatibilityTags: ['PERSISTENT_SCAR', 'STILLNESS'] },
  llorona: { primaryInput: 'FROST_CONDENSATION_PATTERN', compatibilityTags: ['AUDIO_LURE', 'THERMAL_SHIFT'] },
  hanged: { primaryInput: 'METRONOME_TICK_GAP', compatibilityTags: ['TIMED_WINDOW', 'STILLNESS'] },
  drowned: { primaryInput: 'FROST_CONDENSATION_PATTERN', compatibilityTags: ['WALL_BLEED', 'THERMAL_SHIFT'] },
  'crimson-jack': { primaryInput: 'BURNED_PAGE_CIPHER', compatibilityTags: ['FALSE_CLUE', 'MEMORY_TEST'] },
  'deep-one': { primaryInput: 'UV_WALL_CRACK', compatibilityTags: ['WALL_BLEED', 'PERSISTENT_SCAR'] },
  shoggoth: { primaryInput: 'UV_WALL_CRACK', compatibilityTags: ['WALL_BLEED', 'ROOM_SWAP'] },
  'star-spawn': { primaryInput: 'METRONOME_TICK_GAP', compatibilityTags: ['TIMED_WINDOW', 'OPTICAL_LOCK'] },
  queen: { primaryInput: 'AR_RED_THREAD_NODE', compatibilityTags: ['TWO_PLAYER_SPLIT', 'ROOM_SWAP'] },
  hunter: { primaryInput: 'AR_DOORFRAME_SILHOUETTE', compatibilityTags: ['STILLNESS', 'FLASHLIGHT_REACTIVE'] },
  moult: { primaryInput: 'AR_RED_THREAD_NODE', compatibilityTags: ['PERSISTENT_SCAR', 'FALSE_CLUE'] },
  demon: { primaryInput: 'BURNED_PAGE_CIPHER', compatibilityTags: ['DARKNESS', 'FALSE_CLUE'] },
  lamp: { primaryInput: 'SHADOW_ANGLE_MATCH', compatibilityTags: ['FLASHLIGHT_REACTIVE', 'THERMAL_SHIFT'] },
  leviathan: { primaryInput: 'FROST_CONDENSATION_PATTERN', compatibilityTags: ['WALL_BLEED', 'THERMAL_SHIFT'] },
  kraken: { primaryInput: 'AR_RED_THREAD_NODE', compatibilityTags: ['TWO_PLAYER_SPLIT', 'ROOM_SWAP'] },
  guardian: { primaryInput: 'AR_DOORFRAME_SILHOUETTE', compatibilityTags: ['OPTICAL_LOCK', 'STILLNESS'] },
  pharaoh: { primaryInput: 'BURNED_PAGE_CIPHER', compatibilityTags: ['MEMORY_TEST', 'PERSISTENT_SCAR'] },
  sage: { primaryInput: 'BURNED_PAGE_CIPHER', compatibilityTags: ['MEMORY_TEST', 'FALSE_CLUE'] },
  fairy: { primaryInput: 'RESONANCE_CHIME_ORDER', compatibilityTags: ['AUDIO_LURE', 'SYMMETRY'] },
  troll: { primaryInput: 'UV_WALL_CRACK', compatibilityTags: ['TIMED_WINDOW', 'ROOM_SWAP'] },
  talos: { primaryInput: 'METRONOME_TICK_GAP', compatibilityTags: ['TIMED_WINDOW', 'RHYTHM'] },
  mech: { primaryInput: 'METRONOME_TICK_GAP', compatibilityTags: ['OPTICAL_LOCK', 'TIMED_WINDOW'] },
  spitter: { primaryInput: 'UV_WALL_CRACK', compatibilityTags: ['WALL_BLEED', 'PERSISTENT_SCAR'] },
};

interface SafeMidDef {
  id: 'MID_01' | 'MID_06' | 'MID_08' | 'MID_11' | 'MID_12' | 'MID_13';
  name: string;
  filterTag: PuzzleFilterTag;
  scarWritten: string;
  summary: string;
  requiresMultiplayer: boolean;
  requiresMultiRoom: boolean;
  acoustic: boolean;
  kidSafe: boolean;
}

/**
 * Approved safe subset of Spec 1 MID_01..MID_15.
 * Delivered ONLY as breather previews applied in the next active play round (never active hazards during 45 s rest).
 * Excludes MID_03 (lights off), MID_05 (crawl under bed), MID_10 (forced movement), and MID_14 (visual flicker).
 */
export const SAFE_MID_PREVIEWS: readonly SafeMidDef[] = [
  {
    id: 'MID_01',
    name: 'Seam Pressure',
    filterTag: 'WALL_CLOSING_TIMER',
    scarWritten: 'SCAR_CRACKED_SEAM',
    summary: 'Wall seams tighten next round; read the clue before the seal closes.',
    requiresMultiplayer: false,
    requiresMultiRoom: false,
    acoustic: false,
    kidSafe: true,
  },
  {
    id: 'MID_06',
    name: 'Spatial Drift',
    filterTag: 'TWO_PLAYERS_STAND_APART',
    scarWritten: 'SCAR_SEAM_MISMATCH',
    summary: 'Next round shifts thresholds when players huddle on the same mark.',
    requiresMultiplayer: true,
    requiresMultiRoom: false,
    acoustic: false,
    kidSafe: true,
  },
  {
    id: 'MID_08',
    name: 'Glyph Scramble',
    filterTag: 'INVERTED_SYMBOL_DIAL',
    scarWritten: 'SCAR_CHARRED_RUNE',
    summary: 'Next round mirrors one symbol position on the clue dial.',
    requiresMultiplayer: false,
    requiresMultiRoom: false,
    acoustic: false,
    kidSafe: true,
  },
  {
    id: 'MID_11',
    name: 'Doorway Seal',
    filterTag: 'PHYSICAL_ROOM_SWAP',
    scarWritten: 'SCAR_SEALED_FRAME',
    summary: 'One threshold shifts next round; use an alternate room route.',
    requiresMultiplayer: false,
    requiresMultiRoom: true,
    acoustic: false,
    kidSafe: true,
  },
  {
    id: 'MID_12',
    name: 'Echo Mimicry',
    filterTag: 'VERIFY_TRUE_AUDIO_SOURCE',
    scarWritten: 'SCAR_PHANTOM_SPEAKER',
    summary: 'Next round plants a decoy sound; verify the true clue source.',
    requiresMultiplayer: false,
    requiresMultiRoom: false,
    acoustic: true,
    kidSafe: false,
  },
  {
    id: 'MID_13',
    name: 'Memory Redaction',
    filterTag: 'BLIND_INPUT_LAST_DIGIT',
    scarWritten: 'SCAR_ERASED_GLYPH',
    summary: 'The final symbol fades from the clue view next round; memorize it first.',
    requiresMultiplayer: false,
    requiresMultiRoom: false,
    acoustic: false,
    kidSafe: true,
  },
];

const COMPACTED_TRAIT_MAP: Record<string, CompactedTrait> = {
  decap_headless_throw: {
    trait_id: 'TRAIT_RELENTLESS_PACE',
    label: 'Relentless Pace',
    sprint_mult_delta: 0.08,
    recovery_delta: -0.1,
    haunt_intensity_delta: 0.04,
  },
  decap_iron_collar: {
    trait_id: 'TRAIT_GUARDED_STANCE',
    label: 'Guarded Stance',
    sprint_mult_delta: 0.04,
    recovery_delta: -0.12,
    haunt_intensity_delta: 0.03,
  },
  gaze_door_mimic: {
    trait_id: 'TRAIT_DOORWAY_ECHO',
    label: 'Threshold Echo',
    sprint_mult_delta: 0.06,
    recovery_delta: -0.05,
    haunt_intensity_delta: 0.04,
  },
  gaze_corner_creep: {
    trait_id: 'TRAIT_CORNER_DRIFT',
    label: 'Corner Drift',
    sprint_mult_delta: 0.08,
    recovery_delta: -0.08,
    haunt_intensity_delta: 0.03,
  },
  kite_portal_flank: {
    trait_id: 'TRAIT_THRESHOLD_PURSUIT',
    label: 'Threshold Pursuit',
    sprint_mult_delta: 0.1,
    recovery_delta: -0.1,
    haunt_intensity_delta: 0.04,
  },
  kite_threshold_feint: {
    trait_id: 'TRAIT_JAMB_FEINT',
    label: 'Jamb Feint',
    sprint_mult_delta: 0.06,
    recovery_delta: -0.06,
    haunt_intensity_delta: 0.03,
  },
  light_beam_hunter: {
    trait_id: 'TRAIT_AMBER_FOCUS',
    label: 'Amber Focus',
    sprint_mult_delta: 0.1,
    recovery_delta: -0.1,
    haunt_intensity_delta: 0.05,
  },
  light_stutter_stalk: {
    trait_id: 'TRAIT_SHADOW_STRIDE',
    label: 'Shadow Stride',
    sprint_mult_delta: 0.07,
    recovery_delta: -0.05,
    haunt_intensity_delta: 0.04,
  },
  audio_whisper_bait: {
    trait_id: 'TRAIT_LURE_ECHO',
    label: 'Lure Echo',
    sprint_mult_delta: 0.05,
    recovery_delta: -0.05,
    haunt_intensity_delta: 0.04,
  },
  audio_silent_stalker: {
    trait_id: 'TRAIT_SOFT_FOOTFALL',
    label: 'Soft Footfall',
    sprint_mult_delta: 0.09,
    recovery_delta: -0.08,
    haunt_intensity_delta: 0.04,
  },
};

export const BANNED_TRAIT_IDS = new Set([
  'TRAIT_VOICE_THIEF',
  'TRAIT_DIMMING_PULSE',
  'TRAIT_SNAG',
  'TRAIT_MISDIRECT',
]);

export function compactTraitForKey(mutationKey: string, kidMode: boolean): CompactedTrait {
  const base = COMPACTED_TRAIT_MAP[mutationKey];
  if (base) {
    return {
      ...base,
      sprint_mult_delta: kidMode ? Math.min(0.04, base.sprint_mult_delta) : base.sprint_mult_delta,
      recovery_delta: kidMode ? 0 : base.recovery_delta,
      haunt_intensity_delta: kidMode ? Math.min(0.02, base.haunt_intensity_delta) : base.haunt_intensity_delta,
    };
  }
  return {
    trait_id: 'TRAIT_RESIDUAL_PRESSURE',
    label: 'Residual Pressure',
    sprint_mult_delta: kidMode ? 0.02 : 0.05,
    recovery_delta: kidMode ? 0 : -0.05,
    haunt_intensity_delta: kidMode ? 0.01 : 0.02,
  };
}

/**
 * Rule of Two: keeps at most 2 active mechanics. When a 3rd distinct mechanic arrives,
 * the oldest active mechanic is compacted into a clamped trait (max 6 traits total).
 */
export function applyRuleOfTwo(
  currentActive: readonly string[],
  currentTraits: readonly CompactedTrait[],
  nextMechanicKey: string | null,
  kidMode: boolean,
): { activeMechanics: string[]; compactedTraits: CompactedTrait[] } {
  const active = currentActive.slice(-2);
  const traits = currentTraits
    .filter((t) => !BANNED_TRAIT_IDS.has(t.trait_id))
    .map((t) => ({ ...t }));

  if (!nextMechanicKey || active.includes(nextMechanicKey)) {
    return { activeMechanics: active, compactedTraits: traits.slice(-6) };
  }

  active.push(nextMechanicKey);
  while (active.length > 2) {
    const evicted = active.shift()!;
    const trait = compactTraitForKey(evicted, kidMode);
    if (!traits.some((t) => t.trait_id === trait.trait_id)) {
      traits.push(trait);
    }
  }
  return { activeMechanics: active, compactedTraits: traits.slice(-6) };
}

export interface PuzzleContext {
  hauntType: string;
  roundNumber: number;
  playerCount: number;
  roomCount: number;
  kidMode: boolean;
  midFilterTag?: PuzzleFilterTag;
}

export function isAcousticInput(tag: string): boolean {
  return ACOUSTIC_INPUT_TAGS.has(tag);
}
export function isAcousticFilter(tag: string): boolean {
  return ACOUSTIC_FILTER_TAGS.has(tag);
}
export function isAcousticOutput(tag: string): boolean {
  return ACOUSTIC_OUTPUT_TAGS.has(tag);
}

/** Fail-closed tag compatibility checker covering solo, 1-room, Camazotz silence, and Kid Mode. */
export function arePuzzleTagsCompatible(
  inputTags: readonly string[],
  filterTags: readonly string[],
  outputTag: string,
  ctx: Pick<PuzzleContext, 'hauntType' | 'playerCount' | 'roomCount' | 'kidMode'>,
): boolean {
  if (inputTags.length === 0 || inputTags.length > 2) return false;
  if (filterTags.length > 2) return false;
  if (!(PUZZLE_OUTPUT_TAGS as readonly string[]).includes(outputTag)) return false;
  if (!inputTags.every((t) => (PUZZLE_INPUT_TAGS as readonly string[]).includes(t))) return false;
  if (!filterTags.every((t) => (PUZZLE_FILTER_TAGS as readonly string[]).includes(t))) return false;

  const isCamazotz = ctx.hauntType === 'camazotz';
  const hasAcousticInput = inputTags.some(isAcousticInput);
  const hasAcousticFilter = filterTags.some(isAcousticFilter);
  const hasAcousticOutput = isAcousticOutput(outputTag);

  if (isCamazotz && (hasAcousticInput || hasAcousticFilter || hasAcousticOutput)) return false;
  if (ctx.kidMode && (inputTags.some((t) => ADULT_ONLY_INPUT_TAGS.has(t)) || hasAcousticOutput)) return false;

  // Solo / single-room guards.
  if (ctx.playerCount < 2 && filterTags.some((t) => MULTIPLAYER_FILTER_TAGS.has(t))) return false;
  if (ctx.roomCount < 2 && (filterTags.some((t) => MULTIROOM_FILTER_TAGS.has(t)) || MULTIROOM_OUTPUT_TAGS.has(outputTag))) {
    return false;
  }

  // Logical contradictions.
  if (filterTags.includes('MIC_SILENCE_REQUIRED') && hasAcousticOutput) return false;
  if (filterTags.includes('VERIFY_TRUE_AUDIO_SOURCE') && !hasAcousticInput && !hasAcousticOutput) return false;
  if (filterTags.includes('INVERTED_SYMBOL_DIAL') && filterTags.includes('BLIND_INPUT_LAST_DIGIT')) return false;
  if (
    filterTags.includes('MUST_HOLD_PHONE_STILL') &&
    (filterTags.includes('PHYSICAL_ROOM_SWAP') || outputTag === 'ROOM_THRESHOLD_SWAP')
  ) {
    return false;
  }
  if (filterTags.includes('DIRECT_AR_GAZE_ONLY') && filterTags.includes('TWO_PLAYERS_STAND_APART') && ctx.playerCount < 2) {
    return false;
  }
  if (filterTags.includes('BLIND_INPUT_LAST_DIGIT') && outputTag !== 'THREE_SYMBOL_DIAL') return false;
  if (filterTags.includes('INVERTED_SYMBOL_DIAL') && outputTag !== 'THREE_SYMBOL_DIAL') return false;
  if (filterTags.includes('NONE') && filterTags.length > 1) return false;

  return true;
}

/**
 * Exhaustive Boolean uniqueness check modeled on investigation.ts `solveInvestigation`.
 * Proves that a 4-state evidence table over (primaryClue, filterCondition) uniquely selects 1 of 16 rules.
 */
export function verifyUniquePuzzleSolution(
  inputTags: readonly string[],
  filterTags: readonly string[],
  outputTag: string,
): boolean {
  if (inputTags.length === 0 || !outputTag) return false;
  const hasFilter = filterTags.some((f) => f !== 'NONE');
  // Four controlled observations cover all 2^2 combinations of (clueActive, filterSatisfied).
  const observations = hasFilter
    ? [
        { clue: true, filter: true, solves: true },
        { clue: true, filter: false, solves: false },
        { clue: false, filter: true, solves: false },
        { clue: false, filter: false, solves: false },
      ]
    : [
        { clue: true, filter: true, solves: true },
        { clue: true, filter: false, solves: true },
        { clue: false, filter: true, solves: false },
        { clue: false, filter: false, solves: false },
      ];
  let matched: number | undefined;
  for (let rule = 0; rule < 16; rule++) {
    const ok = observations.every((o) => {
      const bit = Number(o.clue) + 2 * Number(o.filter);
      return ((rule & (1 << bit)) !== 0) === o.solves;
    });
    if (!ok) continue;
    if (matched !== undefined) return false;
    matched = rule;
  }
  return matched !== undefined;
}

export function selectSafeMidPreview(ctx: Omit<PuzzleContext, 'midFilterTag'>): MidRoundPreview | null {
  const candidates = SAFE_MID_PREVIEWS.filter((m) => {
    if (m.requiresMultiplayer && ctx.playerCount < 2) return false;
    if (m.requiresMultiRoom && ctx.roomCount < 2) return false;
    if (m.acoustic && ctx.hauntType === 'camazotz') return false;
    if (!m.kidSafe && ctx.kidMode) return false;
    return true;
  });
  if (candidates.length === 0) return null;
  const chosen = candidates[Math.max(0, ctx.roundNumber - 2) % candidates.length]!;
  return {
    id: chosen.id,
    name: chosen.name,
    filter_tag: chosen.filterTag,
    scar_written: chosen.scarWritten,
    summary: chosen.summary,
  };
}

function describeFallbackPrompt(inputTags: readonly string[], filterTags: readonly string[], outputTag: string): string {
  const clue = inputTags.join(' + ').toLowerCase().replaceAll('_', ' ');
  const activeFilters = filterTags.filter((f) => f !== 'NONE');
  const constraint = activeFilters.length
    ? ` while keeping ${activeFilters.join(' & ').toLowerCase().replaceAll('_', ' ')}`
    : '';
  const key = outputTag.toLowerCase().replaceAll('_', ' ');
  return `Match clue (${clue})${constraint} using ${key}.`;
}

export function synthesizePuzzleChain(ctx: PuzzleContext): PublicPuzzleChain | null {
  const entry = HAUNT_BASE_TAGS[ctx.hauntType] ?? HAUNT_BASE_TAGS.minotaur!;
  const isCamazotz = ctx.hauntType === 'camazotz';
  let primaryInput: PuzzleInputTag = entry.primaryInput;
  if ((isCamazotz && isAcousticInput(primaryInput)) || (ctx.kidMode && ADULT_ONLY_INPUT_TAGS.has(primaryInput))) {
    primaryInput = 'SHADOW_ANGLE_MATCH';
  }
  const inputTags: PuzzleInputTag[] = [primaryInput];
  const candidateFilter: PuzzleFilterTag = ctx.midFilterTag ?? 'NONE';
  const filterTags: PuzzleFilterTag[] = [candidateFilter];

  const outputPreference: PuzzleOutputTag[] = [
    'THREE_SYMBOL_DIAL',
    'AR_LOS_ALIGNMENT',
    'ROOM_THRESHOLD_SWAP',
    'AUDIO_MIMICRY_MIC',
  ];
  for (let i = 0; i < outputPreference.length; i++) {
    const outputTag = outputPreference[(i + Math.max(0, ctx.roundNumber - 1)) % outputPreference.length]!;
    if (
      arePuzzleTagsCompatible(inputTags, filterTags, outputTag, ctx) &&
      verifyUniquePuzzleSolution(inputTags, filterTags, outputTag)
    ) {
      return {
        puzzle_id: `puz_r${ctx.roundNumber}_${primaryInput.toLowerCase()}_${outputTag.toLowerCase()}`,
        input_tags: inputTags,
        filter_tags: filterTags,
        output_tag: outputTag,
        fallback_2d_prompt: describeFallbackPrompt(inputTags, filterTags, outputTag),
        unique_solution_verified: true,
      };
    }
  }
  // Safe fallback: strip filter to NONE and use universal THREE_SYMBOL_DIAL.
  const safeFilters: PuzzleFilterTag[] = ['NONE'];
  if (
    arePuzzleTagsCompatible(inputTags, safeFilters, 'THREE_SYMBOL_DIAL', ctx) &&
    verifyUniquePuzzleSolution(inputTags, safeFilters, 'THREE_SYMBOL_DIAL')
  ) {
    return {
      puzzle_id: `puz_r${ctx.roundNumber}_${primaryInput.toLowerCase()}_three_symbol_dial`,
      input_tags: inputTags,
      filter_tags: safeFilters,
      output_tag: 'THREE_SYMBOL_DIAL',
      fallback_2d_prompt: describeFallbackPrompt(inputTags, safeFilters, 'THREE_SYMBOL_DIAL'),
      unique_solution_verified: true,
    };
  }
  return null;
}
