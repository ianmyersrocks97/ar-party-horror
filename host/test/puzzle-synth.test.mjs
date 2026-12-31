import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PUZZLE_FILTER_TAGS,
  PUZZLE_INPUT_TAGS,
  PUZZLE_OUTPUT_TAGS,
  applyRuleOfTwo,
  arePuzzleTagsCompatible,
  selectSafeMidPreview,
  synthesizePuzzleChain,
} from '../dist/hive-mind/puzzle-synth.js';
import { compileAndAuditPatch, HiveMutationPatchSchema } from '../dist/hive-mind/schema.js';
import { HiveStore } from '../dist/hive-mind/store.js';
import { SlmRunner } from '../dist/hive-mind/slm-runner.js';
import { NemesisDirector } from '../dist/hive-mind/nemesis-director.js';
import { buildHouseFloorPlan } from '../dist/house-plan.js';

function twoRoomPlan() {
  return buildHouseFloorPlan({
    sessionId: 'sess-puz-1',
    roomId: 'minotaur-room-a',
    frameId: 'frame-p1',
    min: [-3, -2],
    max: [6, 2],
    house: {
      ceilingHeightMeters: 2.6,
      rooms: [
        { id: 0, name: 'Living', tag: 'living_room', polygon: [[-3, -2], [3, -2], [3, 2], [-3, 2]], floorY: 0, ceilingY: 2.6 },
        { id: 1, name: 'Bath', tag: 'wet_room', polygon: [[3, -2], [6, -2], [6, 2], [3, 2]], floorY: 0, ceilingY: 2.6 },
      ],
      portals: [{ portalId: 'p1', fromRoomId: 0, toRoomId: 1, center: [3, 0], normal: [1, 0], width: 0.9, height: 2.1 }],
    },
  });
}

test('exhaustive puzzle tag fuzz verifies no contradictions and unique Boolean solutions', () => {
  const contexts = [
    { hauntType: 'minotaur', playerCount: 1, roomCount: 1, kidMode: false },
    { hauntType: 'minotaur', playerCount: 2, roomCount: 2, kidMode: false },
    { hauntType: 'camazotz', playerCount: 2, roomCount: 2, kidMode: false },
    { hauntType: 'minotaur', playerCount: 2, roomCount: 2, kidMode: true },
  ];

  let accepted = 0;
  for (const ctx of contexts) {
    for (const input of PUZZLE_INPUT_TAGS) {
      for (const filter of PUZZLE_FILTER_TAGS) {
        for (const output of PUZZLE_OUTPUT_TAGS) {
          const ok = arePuzzleTagsCompatible([input], [filter], output, ctx);
          if (!ok) continue;
          accepted++;
          if (ctx.hauntType === 'camazotz') {
            assert.notEqual(input, 'MIMIC_AUDIO_CUE');
            assert.notEqual(input, 'RESONANCE_CHIME_ORDER');
            assert.notEqual(filter, 'MIC_SILENCE_REQUIRED');
            assert.notEqual(output, 'AUDIO_MIMICRY_MIC');
          }
          if (ctx.playerCount < 2) assert.notEqual(filter, 'TWO_PLAYERS_STAND_APART');
          if (ctx.roomCount < 2) {
            assert.notEqual(filter, 'PHYSICAL_ROOM_SWAP');
            assert.notEqual(output, 'ROOM_THRESHOLD_SWAP');
          }
          if (ctx.kidMode) {
            assert.notEqual(input, 'BURNED_PAGE_CIPHER');
            assert.notEqual(output, 'AUDIO_MIMICRY_MIC');
          }
        }
      }
    }
  }
  assert.ok(accepted > 100);
  // Pair contradictions must fail closed, and exhaustive filter pairs stay consistent.
  assert.equal(
    arePuzzleTagsCompatible(['UV_WALL_CRACK'], ['INVERTED_SYMBOL_DIAL', 'BLIND_INPUT_LAST_DIGIT'], 'THREE_SYMBOL_DIAL', contexts[1]),
    false,
  );
  assert.equal(
    arePuzzleTagsCompatible(['UV_WALL_CRACK'], ['MUST_HOLD_PHONE_STILL', 'PHYSICAL_ROOM_SWAP'], 'THREE_SYMBOL_DIAL', contexts[1]),
    false,
  );
  for (const ctx of contexts) {
    for (const f1 of PUZZLE_FILTER_TAGS) {
      for (const f2 of PUZZLE_FILTER_TAGS) {
        for (const output of PUZZLE_OUTPUT_TAGS) {
          const ok = arePuzzleTagsCompatible(['UV_WALL_CRACK'], [f1, f2], output, ctx);
          if (!ok) continue;
          assert.ok(f1 !== 'NONE' && f2 !== 'NONE', 'NONE cannot be paired with another filter');
          assert.ok(!(f1 === 'INVERTED_SYMBOL_DIAL' && f2 === 'BLIND_INPUT_LAST_DIGIT') && !(f2 === 'INVERTED_SYMBOL_DIAL' && f1 === 'BLIND_INPUT_LAST_DIGIT'));
          assert.ok(!((f1 === 'MUST_HOLD_PHONE_STILL' && f2 === 'PHYSICAL_ROOM_SWAP') || (f2 === 'MUST_HOLD_PHONE_STILL' && f1 === 'PHYSICAL_ROOM_SWAP')));
          assert.ok(!((f1 === 'MIC_SILENCE_REQUIRED' || f2 === 'MIC_SILENCE_REQUIRED') && output === 'AUDIO_MIMICRY_MIC'));
          if (ctx.playerCount < 2) assert.ok(f1 !== 'TWO_PLAYERS_STAND_APART' && f2 !== 'TWO_PLAYERS_STAND_APART');
          if (ctx.roomCount < 2) assert.ok(f1 !== 'PHYSICAL_ROOM_SWAP' && f2 !== 'PHYSICAL_ROOM_SWAP' && output !== 'ROOM_THRESHOLD_SWAP');
          if (ctx.hauntType === 'camazotz') {
            assert.ok(f1 !== 'MIC_SILENCE_REQUIRED' && f2 !== 'MIC_SILENCE_REQUIRED' && f1 !== 'VERIFY_TRUE_AUDIO_SOURCE' && f2 !== 'VERIFY_TRUE_AUDIO_SOURCE' && output !== 'AUDIO_MIMICRY_MIC');
          }
          if (ctx.kidMode) assert.notEqual(output, 'AUDIO_MIMICRY_MIC');
        }
      }
    }
  }
});

test('synthesizePuzzleChain and selectSafeMidPreview omit answer keys and obey constraints', () => {
  for (const roundNumber of [1, 2, 3, 4, 5, 6]) {
    const solo = selectSafeMidPreview({ hauntType: 'minotaur', roundNumber, playerCount: 1, roomCount: 1, kidMode: false });
    assert.ok(solo && solo.id !== 'MID_06' && solo.id !== 'MID_11');
    const cama = selectSafeMidPreview({ hauntType: 'camazotz', roundNumber, playerCount: 2, roomCount: 2, kidMode: false });
    assert.ok(cama && cama.id !== 'MID_12');
    const kid = selectSafeMidPreview({ hauntType: 'minotaur', roundNumber, playerCount: 2, roomCount: 2, kidMode: true });
    assert.ok(kid && kid.id !== 'MID_12');

    const chain = synthesizePuzzleChain({ hauntType: 'camazotz', roundNumber, playerCount: 1, roomCount: 1, kidMode: true, midFilterTag: kid?.filter_tag });
    assert.ok(chain);
    assert.equal(chain.tags_compatible, true);
    assert.equal('answer' in chain, false);
    assert.equal('solution' in chain, false);
  }
  const cerberus = synthesizePuzzleChain({ hauntType: 'cerberus', roundNumber: 2, playerCount: 2, roomCount: 2, kidMode: false });
  const flood = synthesizePuzzleChain({ hauntType: 'flood', roundNumber: 2, playerCount: 2, roomCount: 2, kidMode: false });
  assert.ok(cerberus && cerberus.input_tags[0] === 'AR_DOORFRAME_SILHOUETTE');
  assert.ok(flood && flood.input_tags[0] === 'FROST_CONDENSATION_PATTERN');
});

test('Rule of Two compacts oldest mechanic into clamped traits and drops banned traits', () => {
  let state = applyRuleOfTwo([], [], 'decap_headless_throw', false);
  assert.deepEqual(state.activeMechanics, ['decap_headless_throw']);
  assert.equal(state.compactedTraits.length, 0);

  state = applyRuleOfTwo(state.activeMechanics, state.compactedTraits, 'gaze_door_mimic', false);
  assert.deepEqual(state.activeMechanics, ['decap_headless_throw', 'gaze_door_mimic']);
  assert.equal(state.compactedTraits.length, 0);

  state = applyRuleOfTwo(state.activeMechanics, state.compactedTraits, 'light_beam_hunter', false);
  assert.deepEqual(state.activeMechanics, ['gaze_door_mimic', 'light_beam_hunter']);
  assert.equal(state.compactedTraits.length, 1);
  assert.equal(state.compactedTraits[0].trait_id, 'TRAIT_RELENTLESS_PACE');

  // Strict schema rejects FP_09, AMB_012, leaked solution field, and audit strips banned traits.
  assert.throws(() => HiveMutationPatchSchema.parse({
    round_target: 2,
    mutation_key: 'bad',
    source: 'deterministic',
    triggered_by_mastery: null,
    adaptation_band: 'learning',
    mutation_summary: 'x',
    fairness_contract: null,
    monster_patches: [],
    house_ambiance_patches: [{ amb_id: 'AMB_012', intensity: 0.5, trigger_anchor: 'center_room' }],
    grimoire_hint: '',
    wall_mutation: {
      round_number: 2,
      active_style_id: 'FP_09',
      style_pack_url: '/styles/fp09/',
      haunt_intensity: 0.3,
      amb_id: 'AMB_012',
      triggered_rule_id: null,
      vertex_breathe_multiplier: 1,
      wetness_bonus: 0,
      seal_false_doorway: false,
      permanent_scars: [],
    },
    dossier_summary: 'd',
    hardware_tier: 'low',
    model_used: null,
    puzzle_chain: {
      puzzle_id: 'p1',
      input_tags: ['UV_WALL_CRACK'],
      filter_tags: ['NONE'],
      output_tag: 'THREE_SYMBOL_DIAL',
      fallback_2d_prompt: 'Match',
      tags_compatible: true,
      solution: 'secret',
    },
  }));

  const audited = compileAndAuditPatch({
    round_target: 2,
    mutation_key: 'ok',
    source: 'deterministic',
    triggered_by_mastery: null,
    adaptation_band: 'learning',
    mutation_summary: 'ok',
    fairness_contract: null,
    monster_patches: [],
    house_ambiance_patches: [],
    grimoire_hint: '',
    wall_mutation: {
      round_number: 2,
      active_style_id: 'FP_01_CLEAN_DRYWALL',
      style_pack_url: '/styles/fp01/',
      haunt_intensity: 0.2,
      amb_id: 'amb_house_settle_quiet',
      triggered_rule_id: null,
      vertex_breathe_multiplier: 1,
      wetness_bonus: 0,
      seal_false_doorway: false,
      permanent_scars: [],
    },
    dossier_summary: 'd',
    hardware_tier: 'low',
    model_used: null,
    compacted_traits: [
      { trait_id: 'TRAIT_VOICE_THIEF', label: 'Voice Thief', sprint_mult_delta: 0.1, recovery_delta: -0.1, haunt_intensity_delta: 0.04 },
      { trait_id: 'TRAIT_RELENTLESS_PACE', label: 'Relentless Pace', sprint_mult_delta: 0.12, recovery_delta: -0.2, haunt_intensity_delta: 0.06 },
    ],
  }, { hauntType: 'minotaur', kidMode: true });
  assert.deepEqual(audited.patch.compacted_traits.map((t) => t.trait_id), ['TRAIT_RELENTLESS_PACE']);
  assert.ok(audited.patch.compacted_traits[0].sprint_mult_delta <= 0.04);
  assert.equal(audited.patch.compacted_traits[0].recovery_delta, 0);
});

test('NemesisDirector promotes counter-graft at tactic_repeat_counts >= 2 and emits v4.1 fields', async () => {
  const store = new HiveStore(':memory:');
  const slm = new SlmRunner('http://127.0.0.1:1');
  const director = new NemesisDirector(store, slm, 'v41-prof');
  const plan = twoRoomPlan();
  try {
    store.upsertMasteryNode('v41-prof', 'tactic_gaze_aversion', 0.55, 2, 0);
    const base = director.buildInitialRoundPatch(plan, undefined, 'minotaur', false);
    assert.ok(base.run_epoch >= 1);
    assert.deepEqual(base.active_mechanics, []);
    assert.equal(base.puzzle_chain, null);

    const summary = {
      round_number: 1, room_count: 2, player_stationary_seconds: 10, distance_to_wall: 2,
      flashlight_on_ratio: 0.5, flashlight_toggle_rate: 0.2, darkness_stealth_duration: 1,
      doorway_crossings: 3, monster_path_reset_count: 0, mic_peak_events: 0, quiet_movement_ratio: 0.7,
      longest_room_tag: 'living_room', monster_in_fov_duration: 5, rapid_camera_turn_away: 1,
      head_severed_count: 0, time_to_kill_headshot: 0, camping_wall_index: 0, camping_wall_along: 1.0,
    };
    const r2 = await director.runIntermissionPipeline({ roundNumber: 2, plan, summary, hauntType: 'minotaur', playerCount: 2, deterministicOnly: true });
    assert.equal(r2.tactic_repeat_counts.tactic_gaze_aversion, 1);
    assert.equal(r2.monster_patches.length, 0);
    assert.equal(r2.next_round_preview, null);
    assert.equal(r2.puzzle_chain, null);
    assert.ok(r2.wall_mutation.permanent_scars.every((s) => typeof s.room_id === 'number'));

    // Second repeat at proficient (0.55) forces deterministic counter-graft!
    const r3 = await director.runIntermissionPipeline({ roundNumber: 3, plan, summary: { ...summary, round_number: 2 }, hauntType: 'minotaur', playerCount: 2, deterministicOnly: true });
    assert.equal(r3.tactic_repeat_counts.tactic_gaze_aversion, 2);
    assert.equal(r3.monster_patches.length, 1);
    assert.ok(r3.fairness_contract);
    assert.equal(r3.active_mechanics.length, 1);
  } finally {
    store.close();
  }
});
