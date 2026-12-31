import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildHouseFloorPlan } from '../dist/house-plan.js';
import { compileAndAuditPatch, evaluateBehavioralRules, masteryBand } from '../dist/hive-mind/schema.js';
import { HiveStore, cosineSimilarity } from '../dist/hive-mind/store.js';
import { SlmRunner, deterministicEmbed } from '../dist/hive-mind/slm-runner.js';
import { NemesisDirector } from '../dist/hive-mind/nemesis-director.js';
import { openRoom } from './support/wave13-room.mjs';

function samplePlan() {
  return buildHouseFloorPlan({
    sessionId: 'sess-hive-1',
    roomId: 'minotaur-room-a',
    frameId: 'frame-h1',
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

test('all 5 behavioral mutation rules and mastery bands match HIVE v4 spec', () => {
  assert.equal(masteryBand(0.0), 'learning');
  assert.equal(masteryBand(0.39), 'learning');
  assert.equal(masteryBand(0.40), 'proficient');
  assert.equal(masteryBand(0.69), 'proficient');
  assert.equal(masteryBand(0.70), 'mastered');
  assert.equal(masteryBand(1.0), 'mastered');

  const rules = evaluateBehavioralRules({
    round_number: 2,
    room_count: 2,
    player_stationary_seconds: 50,
    distance_to_wall: 0.8,
    flashlight_on_ratio: 0.92,
    flashlight_toggle_rate: 1.5,
    darkness_stealth_duration: 2,
    doorway_crossings: 1,
    monster_path_reset_count: 0,
    mic_peak_events: 8,
    quiet_movement_ratio: 0.2,
    longest_room_tag: 'wet_room',
    monster_in_fov_duration: 12,
    rapid_camera_turn_away: 3,
    head_severed_count: 2,
    time_to_kill_headshot: 8,
    camping_wall_index: 0,
    camping_wall_along: 1.2,
  });
  const ids = rules.map((r) => r.rule_id);
  assert.ok(ids.includes('RULE_CAMPING_CORNER'));
  assert.ok(ids.includes('RULE_FLASHLIGHT_SPAM'));
  assert.ok(ids.includes('RULE_DOORWAY_CHOKEPOINT'));
  assert.ok(ids.includes('RULE_HIGH_NOISE_PANIC'));
  assert.ok(ids.includes('RULE_BATHROOM_OR_WATER_HIDING'));
});

test('compileAndAuditPatch enforces Fairness Contract, Camazotz silence, and Kid Mode caps', () => {
  const basePatch = {
    round_target: 3,
    mutation_key: 'test_mut',
    source: 'slm',
    triggered_by_mastery: { node_id: 'tactic_decapitation_finish', mastery_score: 0.85 },
    adaptation_band: 'mastered',
    mutation_summary: 'Headless stalker test',
    fairness_contract: null,
    monster_patches: [
      {
        monster_id: 'entity_test',
        behavior_flags_enable: ['persist_headless', 'throw_severed_head', 'whisper_bait'],
        animation_overrides: { anim_var_posture_hunch: 1.4 },
        stat_modifiers: { aggression_curve: 1.5, recovery_window_sec: 0.9 },
      },
    ],
    house_ambiance_patches: [{ amb_id: 'amb_042', intensity: 0.9, trigger_anchor: 'behind_player' }],
    grimoire_hint: '',
    wall_mutation: {
      round_number: 3,
      active_style_id: 'NON_EXISTENT_STYLE',
      style_pack_url: 'http://127.0.0.1:3000/styles/fp01/',
      haunt_intensity: 0.95,
      amb_id: 'amb_bad',
      triggered_rule_id: null,
      vertex_breathe_multiplier: 2.5,
      wetness_bonus: 0.5,
      seal_false_doorway: false,
      permanent_scars: [],
    },
    dossier_summary: 'dossier',
    hardware_tier: 'high',
    model_used: 'mock',
  };

  const kidRes = compileAndAuditPatch(basePatch, {
    hauntType: 'camazotz',
    kidMode: true,
    fallbackContract: { discoverable_tell: 'neck glow', counter_play: 'shine light' },
    fallbackHint: 'Keep your beam steady.',
  });
  assert.equal(kidRes.patch.wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');
  assert.ok(kidRes.patch.wall_mutation.haunt_intensity <= 0.35);
  assert.equal(kidRes.patch.monster_patches.length, 0);
  assert.equal(kidRes.patch.house_ambiance_patches.length, 0);

  const fairRes = compileAndAuditPatch(basePatch, {
    hauntType: 'minotaur',
    kidMode: false,
    fallbackContract: { discoverable_tell: 'neck glow', counter_play: 'shine light' },
    fallbackHint: 'Keep your beam steady.',
  });
  assert.equal(fairRes.patch.monster_patches.length, 1);
  assert.equal(fairRes.patch.fairness_contract?.discoverable_tell, 'neck glow');
  assert.equal(fairRes.patch.grimoire_hint, 'Keep your beam steady.');
});

test('SQLite store persists sessions, mutations, cosine memories, and imprint across defeat', () => {
  const store = new HiveStore(':memory:');
  const plan = samplePlan();
  store.saveHouseSession(plan);
  assert.equal(store.getHouseSession(plan.sessionId).rooms.length, 2);

  store.recordRoundMutation(plan.sessionId, 2, 'FP_07_CENTURY_BRICK', 0.42, 'RULE_CAMPING_CORNER', []);
  assert.equal(store.getRoundMutations(plan.sessionId).length, 1);

  const e1 = deterministicEmbed('wet_room camping corner flashlight');
  const e2 = deterministicEmbed('wet_room camping corner flashlight dark');
  const e3 = deterministicEmbed('completely unrelated banjo recipe');
  assert.ok(cosineSimilarity(e1, e2) > cosineSimilarity(e1, e3));
  store.addHouseMemory(plan.sessionId, 'prof-1', 1, 'wet_room camping corner', e1, ['mold'], 'proficient');
  store.addHouseMemory(plan.sessionId, 'prof-1', 2, 'banjo recipe', e3, ['dry'], 'learning');
  const found = store.retrieveSimilarMemories('prof-1', e2, 1);
  assert.equal(found[0].dossier_text, 'wet_room camping corner');

  store.upsertMasteryNode('prof-1', 'tactic_decapitation_finish', 0.88, 5, 0.25);
  store.unlockGrimoireEntry('prof-1', {
    mutation_key: 'decap_headless_throw',
    node_id: 'tactic_decapitation_finish',
    summary: 'Headless throw',
    discoverable_tell: 'neck glow',
    counter_play: 'blind head',
    grimoire_hint: 'Watch the floor.',
  });
  store.resetRunPreserveImprint('prof-1');
  const after = store.getMasteryGraph('prof-1').tactic_decapitation_finish;
  assert.ok(after.imprint > 0.25, 'imprint must strengthen after defeat');
  assert.equal(store.getGrimoireEntries('prof-1').length, 1);
  store.close();
});

test('NemesisDirector integrates mock Ollama GBNF JSON pipeline and respects AbortSignal', async () => {
  const seenPaths = [];
  const server = http.createServer((req, res) => {
    seenPaths.push(req.url);
    req.resume();
    req.on('end', () => {
      if (req.url === '/api/tags') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ models: [{ name: 'qwen3:1.7b' }] }));
        return;
      }
      if (req.url === '/api/chat') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            message: {
              content: JSON.stringify({
                mutation_summary: 'Mocked GBNF stalker evolves headless throw.',
                discoverable_tell: 'amber neck twitch',
                counter_play: 'hold beam on head',
                behavior_flags_enable: ['persist_headless', 'throw_severed_head'],
                anim_var_posture_hunch: 0.9,
                anim_var_locomotion_sprint: 1.2,
                anim_var_neck_twitch_rate: 0.8,
                aggression_curve: 1.15,
                recovery_window_sec: 1.7,
                amb_id: 'amb_042',
                trigger_anchor: 'nearest_doorway',
                grimoire_hint: 'Blind the rolling eyes.',
              }),
            },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const prevSkipGpu = process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
  process.env.HAUNT_HIVE_SKIP_GPU_PROBE = '1';

  const store = new HiveStore(':memory:');
  const slm = new SlmRunner(`http://127.0.0.1:${port}`);
  const director = new NemesisDirector(store, slm, 'mock-prof');
  const plan = samplePlan();
  store.upsertMasteryNode('mock-prof', 'tactic_decapitation_finish', 0.92, 4, 0.3);

  try {
    const patch = await director.runIntermissionPipeline({
      roundNumber: 4,
      plan,
      summary: {
        round_number: 3,
        room_count: 2,
        player_stationary_seconds: 12,
        distance_to_wall: 1.4,
        flashlight_on_ratio: 0.5,
        flashlight_toggle_rate: 0.5,
        darkness_stealth_duration: 5,
        doorway_crossings: 3,
        monster_path_reset_count: 1,
        mic_peak_events: 1,
        quiet_movement_ratio: 0.6,
        longest_room_tag: 'living_room',
        monster_in_fov_duration: 8,
        rapid_camera_turn_away: 1,
        head_severed_count: 4,
        time_to_kill_headshot: 5,
        camping_wall_index: 0,
        camping_wall_along: 1,
      },
      hauntType: 'minotaur',
      baseOriginUrl: 'http://127.0.0.1:3000',
    });
    assert.equal(patch.source, 'slm');
    assert.equal(patch.mutation_summary, 'Mocked GBNF stalker evolves headless throw.');
    assert.ok(seenPaths.includes('/api/tags'));
    assert.ok(seenPaths.includes('/api/chat'));

    // Pre-aborted signal must skip SLM and fall back cleanly to deterministic patch
    const fallbackPatch = await director.runIntermissionPipeline({
      roundNumber: 5,
      plan,
      summary: {
        round_number: 4,
        room_count: 2,
        player_stationary_seconds: 5,
        distance_to_wall: 2,
        flashlight_on_ratio: 0.4,
        flashlight_toggle_rate: 0,
        darkness_stealth_duration: 0,
        doorway_crossings: 3,
        monster_path_reset_count: 0,
        mic_peak_events: 0,
        quiet_movement_ratio: 0.5,
        longest_room_tag: 'living_room',
        monster_in_fov_duration: 4,
        rapid_camera_turn_away: 0,
        head_severed_count: 3,
        time_to_kill_headshot: 6,
        camping_wall_index: null,
        camping_wall_along: null,
      },
      hauntType: 'minotaur',
      baseOriginUrl: 'http://127.0.0.1:3000',
      signal: AbortSignal.abort(),
    });
    assert.equal(fallbackPatch.source, 'deterministic');
  } finally {
    if (prevSkipGpu === undefined) delete process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
    else process.env.HAUNT_HIVE_SKIP_GPU_PROBE = prevSkipGpu;
    store.close();
    await new Promise((r) => server.close(r));
  }
});

test('end-to-end unified LAN server emits hiveMutationPatch and exposes house & hive endpoints', async (t) => {
  const prevSkipGpu = process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
  process.env.HAUNT_HIVE_SKIP_GPU_PROBE = '1';
  t.after(() => {
    if (prevSkipGpu === undefined) delete process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
    else process.env.HAUNT_HIVE_SKIP_GPU_PROBE = prevSkipGpu;
  });

  const room = await openRoom(t, 'minotaur', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'test-admin-token',
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer test-admin-token', 'Content-Type': 'application/json' };
  const phone = await room.join('Tester');

  const houseRes = await fetch(`${base}/api/rooms/minotaur-room-a/house`);
  assert.equal(houseRes.status, 200);
  const house = await houseRes.json();
  assert.ok(house.plan.rooms.length >= 1);

  const svgRes = await fetch(`${base}/api/rooms/minotaur-room-a/house.svg`);
  assert.equal(svgRes.status, 200);
  assert.match(await svgRes.text(), /^<svg /);

  const voteRes = await fetch(`${base}/api/rooms/minotaur-room-a/house/vote-style`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ styleId: 'FP_07_CENTURY_BRICK' }),
  });
  assert.equal(voteRes.status, 200);

  phone.ws.send('42' + JSON.stringify(['hiveTelemetry', {
    round_number: 1,
    rapid_camera_turn_away: 3,
    anchor_doorway_crossings: 4,
    head_severed_count: 2,
    flashlight_on_ratio: 0.9,
  }]));

  const mark = phone.events.length;
  const advRes = await fetch(`${base}/api/hive/endless/advance`, { method: 'POST', headers, body: '{}' });
  assert.equal(advRes.status, 200);
  const adv = await advRes.json();
  assert.equal(adv.roundNumber, 2);
  assert.equal(adv.patch.wall_mutation.active_style_id, 'FP_07_CENTURY_BRICK');

  const evt = await phone.wait('hiveMutationPatch', () =>
    phone.events.slice(mark).find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(evt.body.wall_mutation.round_number, 2);

  const statusRes = await fetch(`${base}/api/hive/status`, { headers });
  assert.equal(statusRes.status, 200);
  const st = await statusRes.json();
  assert.equal(st.runRound, 2);
  assert.equal(st.activeStyleId, 'FP_07_CENTURY_BRICK');

  const grimRes = await fetch(`${base}/api/hive/grimoire`, { headers });
  assert.equal(grimRes.status, 200);
  const grim = await grimRes.json();
  assert.ok(Array.isArray(grim.entries));
});
