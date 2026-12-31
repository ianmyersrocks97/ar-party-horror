import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { buildHouseFloorPlan } from '../dist/house-plan.js';
import { compileAndAuditPatch, evaluateBehavioralRules, isAdultCopy, masteryBand, SLM_MUTATION_JSON_SCHEMA } from '../dist/hive-mind/schema.js';
import { HiveStore, cosineSimilarity } from '../dist/hive-mind/store.js';
import { SlmRunner, deterministicEmbed } from '../dist/hive-mind/slm-runner.js';
import { ARCHETYPES, NemesisDirector } from '../dist/hive-mind/nemesis-director.js';
import { openRoom } from './support/wave13-room.mjs';
import { walk } from './support/wave14-room.mjs';
import { AWAY, startRun, until } from './support/wave15d-room.mjs';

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
  assert.equal(kidRes.patch.wall_mutation.amb_id, 'amb_silence');
  assert.equal(kidRes.patch.monster_patches.length, 0);
  assert.equal(kidRes.patch.house_ambiance_patches.length, 0);
  assert.equal(kidRes.patch.fairness_contract, null);

  const kidAmbiance = compileAndAuditPatch({
    ...basePatch,
    mutation_summary: 'Headless horror',
    grimoire_hint: 'Watch the severed head.',
    monster_patches: [],
    house_ambiance_patches: [{ amb_id: 'amb_042', intensity: 0.9, trigger_anchor: 'behind_player' }],
  }, { hauntType: 'minotaur', kidMode: true });
  assert.ok(kidAmbiance.patch.house_ambiance_patches[0].intensity <= 0.35);
  assert.doesNotMatch(kidAmbiance.patch.mutation_summary, /headless|severed/i);
  assert.equal(kidAmbiance.patch.grimoire_hint, '');

  const kidBlade = compileAndAuditPatch({
    ...basePatch,
    mutation_summary: 'Blade falls near neck',
    grimoire_hint: 'Its blade falls. Keep your beam on the rolling eyes.',
    monster_patches: [{
      ...basePatch.monster_patches[0],
      behavior_flags_enable: ['persist_headless', 'throw_severed_head'],
    }],
    wall_mutation: {
      ...basePatch.wall_mutation,
      active_style_id: 'FP_26_ORGANIC_FLESH',
      style_pack_url: '/styles/fp26/',
      amb_id: 'amb_flesh_squelch',
    },
  }, { hauntType: 'minotaur', kidMode: true });
  assert.equal(kidBlade.patch.monster_patches.length, 0);
  assert.equal(kidBlade.patch.grimoire_hint, '');
  assert.doesNotMatch(kidBlade.patch.mutation_summary, /blade|neck/i);
  assert.equal(kidBlade.patch.wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');
  assert.equal(kidBlade.patch.wall_mutation.style_pack_url, '/styles/fp01/');
  assert.equal(kidBlade.patch.wall_mutation.amb_id, 'amb_house_settle_quiet');

  const camazotzRes = compileAndAuditPatch({
    ...basePatch,
    monster_patches: [{
      monster_id: 'entity_camazotz_01',
      behavior_flags_enable: ['false_footstep_echo', 'stalk_behind_gaze'],
      animation_overrides: { anim_var_posture_hunch: 0.8 },
      stat_modifiers: { aggression_curve: 1.1, recovery_window_sec: 1.8 },
    }],
    fairness_contract: { discoverable_tell: 'amb_104_wood_groan', counter_play: 'listen for knocks' },
    grimoire_hint: 'Do not follow the whisper.',
  }, { hauntType: 'camazotz', kidMode: false });
  assert.equal(camazotzRes.patch.wall_mutation.amb_id, 'amb_silence');
  assert.ok(!camazotzRes.patch.monster_patches[0].behavior_flags_enable.includes('false_footstep_echo'));
  assert.doesNotMatch(camazotzRes.patch.fairness_contract.discoverable_tell, /amb_|groan|whisper/i);
  assert.doesNotMatch(camazotzRes.patch.grimoire_hint, /whisper/i);

  const fairRes = compileAndAuditPatch({
    ...basePatch,
    monster_patches: [{
      ...basePatch.monster_patches[0],
      behavior_flags_enable: ['persist_headless', 'throw_severed_head', 'flank_doorway_loop', 'wall_phase_ambush'],
    }],
  }, {
    hauntType: 'minotaur',
    kidMode: false,
    fallbackContract: { discoverable_tell: 'neck glow', counter_play: 'shine light' },
    fallbackHint: 'Keep your beam steady.',
  });
  assert.equal(fairRes.patch.monster_patches.length, 1);
  assert.deepEqual(fairRes.patch.monster_patches[0].behavior_flags_enable, ['persist_headless', 'throw_severed_head']);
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
  store.addHouseMemory(plan.sessionId, 'prof-1', 1, 'wet_room camping corner', e1, ['mold'], 'pending');
  store.addHouseMemory(plan.sessionId, 'prof-1', 2, 'banjo recipe', e3, ['dry'], 'pending');
  store.addHouseMemory('other-embed-session', 'prof-1', 3, 'wrong dim vec', [1, 0, 0], ['bad'], 'pending', Date.now(), 'other-embed');
  const found = store.retrieveSimilarMemories('prof-1', e2, 3);
  assert.equal(found.length, 2);
  assert.equal(found[0].dossier_text, 'wet_room camping corner');
  store.updateLatestMemoryOutcome('prof-1', 'survived', plan.sessionId);
  // A defeat in a different session must NOT overwrite the survived historical record.
  store.updateLatestMemoryOutcome('prof-1', 'failed', 'other-session-id');
  const afterDefeat = store.retrieveSimilarMemories('prof-1', e2, 3);
  assert.equal(afterDefeat.filter((m) => m.outcome === 'survived').length, 1);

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
  try {
    const plan = samplePlan();
    store.upsertMasteryNode('mock-prof', 'tactic_decapitation_finish', 0.92, 4, 0.3);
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

    // Cancelled signal must abort cleanly and return null without persisting stale mutations
    const cancelledPatch = await director.runIntermissionPipeline({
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
      signal: AbortSignal.abort(),
    });
    assert.equal(cancelledPatch, null);
    assert.equal(director.getRunRound(), 4);

    // Explicit deterministic fallback commits without SLM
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
      deterministicOnly: true,
    });
    assert.equal(fallbackPatch.source, 'deterministic');
    assert.match(fallbackPatch.wall_mutation.style_pack_url, /^\/styles\/fp\d{2}\/$/);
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

  const unauthHouseRes = await fetch(`${base}/api/rooms/minotaur-room-a/house`);
  assert.equal(unauthHouseRes.status, 401);
  const houseRes = await fetch(`${base}/api/rooms/minotaur-room-a/house`, { headers });
  assert.equal(houseRes.status, 200);
  const house = await houseRes.json();
  assert.ok(house.plan.rooms.length >= 1);

  const unauthSvgRes = await fetch(`${base}/api/rooms/minotaur-room-a/house.svg`);
  assert.equal(unauthSvgRes.status, 401);
  const svgRes = await fetch(`${base}/api/rooms/minotaur-room-a/house.svg`, { headers });
  assert.equal(svgRes.status, 200);
  assert.match(await svgRes.text(), /^<svg /);

  // Ordinary vote cannot unlock tier 6 in Round 1 without strict boolean overrideTier === true.
  const lockedVoteRes = await fetch(`${base}/api/rooms/minotaur-room-a/house/vote-style`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ styleId: 'FP_30_FALSE_DOORWAYS' }),
  });
  assert.equal(lockedVoteRes.status, 400);
  const strFalseVoteRes = await fetch(`${base}/api/rooms/minotaur-room-a/house/vote-style`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ styleId: 'FP_30_FALSE_DOORWAYS', overrideTier: 'false' }),
  });
  assert.equal(strFalseVoteRes.status, 400);

  const voteRes = await fetch(`${base}/api/rooms/minotaur-room-a/house/vote-style`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ styleId: 'FP_07_CENTURY_BRICK', overrideTier: true }),
  });
  assert.equal(voteRes.status, 200);

  phone.ws.send('42' + JSON.stringify(['hiveTelemetry', {
    round_number: 1,
    rapid_camera_turn_away: 3,
    anchor_doorway_crossings: 2,
    head_severed_count: 1,
    flashlight_on_ratio: 0.9,
  }]));
  // Immediate final breather flush within 1s must bypass throttle once for round 1.
  phone.ws.send('42' + JSON.stringify(['hiveTelemetry', {
    round_number: 1,
    rapid_camera_turn_away: 3,
    anchor_doorway_crossings: 2,
    head_severed_count: 1,
    flashlight_on_ratio: 0.9,
    final: true,
  }]));
  // A second final flush for the same round within 1s must be throttled.
  phone.ws.send('42' + JSON.stringify(['hiveTelemetry', {
    round_number: 1,
    rapid_camera_turn_away: 99,
    anchor_doorway_crossings: 2,
    head_severed_count: 1,
    flashlight_on_ratio: 0.9,
    final: true,
  }]));

  // Give WebSocket frame a moment to be ingested before advancing.
  await new Promise((r) => setTimeout(r, 40));

  const mark = phone.events.length;
  const advRes = await fetch(`${base}/api/hive/endless/advance`, { method: 'POST', headers, body: '{}' });
  assert.equal(advRes.status, 200);
  const adv = await advRes.json();
  assert.equal(adv.roundNumber, 2);
  assert.equal(adv.patch.wall_mutation.active_style_id, 'FP_07_CENTURY_BRICK');
  assert.match(adv.patch.wall_mutation.style_pack_url, /^\/styles\/fp07\/$/);

  const evt = await phone.wait('hiveMutationPatch', () =>
    phone.events.slice(mark).find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(evt.body.wall_mutation.round_number, 2);

  const statusRes = await fetch(`${base}/api/hive/status`, { headers });
  assert.equal(statusRes.status, 200);
  const st = await statusRes.json();
  assert.equal(st.runRound, 2);
  assert.equal(st.activeStyleId, 'FP_07_CENTURY_BRICK');
  // Director and Grimoire must share the exact same profile key (mastery > 0!).
  assert.ok(st.mastery.tactic_gaze_aversion.score > 0.7, 'expected mastery synced to director profile key');
  assert.equal(st.activePatch.adaptation_band, 'mastered');

  // Re-joining / joining a second phone must replay activePatch immediately.
  const phone2 = await room.join('LateJoiner');
  const replayed = await phone2.wait('replayed hiveMutationPatch', () =>
    phone2.events.find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(replayed.body.wall_mutation.round_number, 2);

  // Manual endless advance must be rejected (409) during active prep/play phases (PREP).
  await phone.phase('begin', 'PREP');
  const blockedPrep = await fetch(`${base}/api/hive/endless/advance`, { method: 'POST', headers, body: '{}' });
  assert.equal(blockedPrep.status, 409);

  // Round-1 final bypass pattern (1, 2, 1) must reject the second round-1 final batch.
  const finalBatchRes = (rn, turns) => JSON.stringify(['hiveTelemetry', { round_number: rn, rapid_camera_turn_away: turns, final: true }]);
  phone.ws.send('42' + finalBatchRes(1, 0));
  phone.ws.send('42' + finalBatchRes(2, 99)); // wrong round -> ignored without resetting bypass marker
  phone.ws.send('42' + finalBatchRes(1, 99)); // duplicate final for round 1 -> rejected

  const grimRes = await fetch(`${base}/api/hive/grimoire`, { headers });
  assert.equal(grimRes.status, 200);
  const grim = await grimRes.json();
  assert.ok(Array.isArray(grim.entries));
});

test('multi-phone slice dedup and embedding provenance fallback stay honest', async () => {
  const { HiveTelemetryCollector } = await import('../dist/hive-mind/telemetry.js');
  const col = new HiveTelemetryCollector();
  const plan = samplePlan();
  col.ingestBatch('p1', { round_number: 1, head_severed_count: 1 });
  col.ingestBatch('p2', { round_number: 1, head_severed_count: 1 });
  col.ingestBatch('p3', { round_number: 1, head_severed_count: 1 });
  const sum = col.summarizeRoundTelemetry(1, plan);
  assert.equal(sum.head_severed_count, 1, '3 phones reporting the same slice must not triple-count');

  const slm = new SlmRunner('http://127.0.0.1:1');
  const emb = await slm.embedTextWithModel('test offline provenance');
  assert.equal(emb.model, 'trigram-64');
  assert.equal(emb.embedding.length, 64);
});

test('Round-1 SQLite house_memory tables migrate cleanly on open', async () => {
  const Database = (await import('better-sqlite3')).default;
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'hive-mig-'));
  const dbPath = join(dir, 'legacy.sqlite');
  try {
    const legacy = new Database(dbPath);
    legacy.exec(`
      CREATE TABLE house_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        profile_key TEXT NOT NULL,
        round_number INTEGER NOT NULL,
        dossier_text TEXT NOT NULL,
        embedding_json TEXT NOT NULL,
        tags_json TEXT NOT NULL,
        outcome TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
    legacy.close();
    const upgraded = new HiveStore(dbPath);
    upgraded.addHouseMemory('s-old', 'p-old', 1, 'old dossier', deterministicEmbed('old dossier'), ['mold'], 'pending');
    const found = upgraded.retrieveSimilarMemories('p-old', deterministicEmbed('old dossier'), 3);
    assert.equal(found.length, 1);
    upgraded.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('startup package spanning X=-10..70 clamps safely, Kid Mode filters Grimoire, and fresh run clears pending memory', async (t) => {
  const seedRoom = await openRoom(t, 'minotaur', { enableDiscovery: false, hiveDbPath: ':memory:', hiveEnabled: false });
  const basePkg = seedRoom.pkg;
  const widePkg = {
    ...basePkg,
    bounds: {
      min: [Math.min(basePkg.bounds.min[0], -10), basePkg.bounds.min[1], Math.min(basePkg.bounds.min[2], -5)],
      max: [70, Math.max(basePkg.bounds.max[1], 3), Math.max(basePkg.bounds.max[2], 5)],
    },
  };
  const room = await openRoom(t, 'minotaur', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'wide-token',
    roomPackage: widePkg,
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer wide-token', 'Content-Type': 'application/json' };
  const houseRes = await fetch(`${base}/api/rooms/${basePkg.roomId}/house`, { headers });
  assert.equal(houseRes.status, 200);

  // BuildInitialRoundPatch must clear pending memory ownership from prior lobby/R6 runs.
  const store = new HiveStore(':memory:');
  const slm = new SlmRunner('http://127.0.0.1:1');
  const dir = new NemesisDirector(store, slm, 'prof-reset');
  const plan = samplePlan();
  await dir.runIntermissionPipeline({
    roundNumber: 6,
    plan,
    summary: {
      round_number: 5, room_count: 2, player_stationary_seconds: 0, distance_to_wall: 2,
      flashlight_on_ratio: 0.5, flashlight_toggle_rate: 0, darkness_stealth_duration: 0,
      doorway_crossings: 2, monster_path_reset_count: 0, mic_peak_events: 0,
      quiet_movement_ratio: 0.5, longest_room_tag: 'living_room', monster_in_fov_duration: 2,
      rapid_camera_turn_away: 0, head_severed_count: 0, time_to_kill_headshot: 0,
      camping_wall_index: null, camping_wall_along: null,
    },
    hauntType: 'minotaur',
    deterministicOnly: true,
  });
  dir.buildInitialRoundPatch(plan, undefined, 'minotaur', false);
  dir.recordRoundSurvival(true);
  const mems = store.retrieveSimilarMemories('prof-reset', deterministicEmbed('Round 5'), 5);
  assert.ok(mems.every((m) => m.outcome === 'pending'), 'fresh R1 must not mark prior R6 memory survived');
  // status(plan, true) must hide adult Grimoire entries in Kid Mode.
  store.unlockGrimoireEntry('prof-reset', {
    mutation_key: 'decap_headless_throw',
    node_id: 'tactic_decapitation_finish',
    summary: 'Throws severed head',
    discoverable_tell: 'neck glow',
    counter_play: 'shine light',
    grimoire_hint: 'Watch the rolling eyes.',
  });
  assert.equal(dir.status(plan, false).grimoire.length, 1);
  assert.equal(dir.status(plan, true).grimoire.length, 0);
  store.close();
});

test('phone nightKid command sanitizes active adult style and broadcasts clean patch', async (t) => {
  const room = await openRoom(t, 'minotaur', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'kid-token',
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer kid-token', 'Content-Type': 'application/json' };
  const host = await room.join('Host');
  const advRes = await fetch(`${base}/api/hive/trigger-mutation`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ roundNumber: 6, styleId: 'FP_26_ORGANIC_FLESH', overrideTier: true }),
  });
  assert.equal(advRes.status, 200);
  const adv = await advRes.json();
  assert.equal(adv.patch.wall_mutation.active_style_id, 'FP_26_ORGANIC_FLESH');

  const mark = host.events.length;
  await host.command('nightKid', { on: true }, (f) => f.night?.kid === true);
  const cleanEvt = await host.wait('sanitized hiveMutationPatch', () =>
    host.events.slice(mark).find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(cleanEvt.body.wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');
  assert.match(cleanEvt.body.wall_mutation.style_pack_url, /\/styles\/fp01\/$/);
  assert.ok(cleanEvt.body.wall_mutation.haunt_intensity <= 0.35);

  const late = await room.join('LateKid');
  const replayed = await late.wait('replayed clean patch', () =>
    late.events.find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(replayed.body.wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');
});

test('defeat resets active adult style into Kid Mode and broadcasts clean patch', async (t) => {
  // Unit check: recordRoundSurvival(false) clears activeStyleId back to FP_01_CLEAN_DRYWALL.
  const store = new HiveStore(':memory:');
  const slm = new SlmRunner('http://127.0.0.1:1');
  const dir = new NemesisDirector(store, slm, 'prof-defeat');
  const plan = samplePlan();
  await dir.runIntermissionPipeline({
    roundNumber: 6,
    plan,
    summary: {
      round_number: 5, room_count: 2, player_stationary_seconds: 0, distance_to_wall: 2,
      flashlight_on_ratio: 0.5, flashlight_toggle_rate: 0, darkness_stealth_duration: 0,
      doorway_crossings: 2, monster_path_reset_count: 0, mic_peak_events: 0,
      quiet_movement_ratio: 0.5, longest_room_tag: 'living_room', monster_in_fov_duration: 2,
      rapid_camera_turn_away: 0, head_severed_count: 0, time_to_kill_headshot: 0,
      camping_wall_index: null, camping_wall_along: null,
    },
    hauntType: 'minotaur',
    votedStyleId: 'FP_26_ORGANIC_FLESH',
    overrideStyleTier: true,
    deterministicOnly: true,
  });
  assert.equal(dir.getActiveStyleId(), 'FP_26_ORGANIC_FLESH');
  dir.recordRoundSurvival(false);
  assert.equal(dir.getActiveStyleId(), 'FP_01_CLEAN_DRYWALL');
  assert.equal(dir.status(plan, false).activeStyleId, 'FP_01_CLEAN_DRYWALL');
  assert.equal(dir.status(plan, true).activeStyleId, 'FP_01_CLEAN_DRYWALL');
  assert.equal(dir.buildSafeResetPatch('minotaur', true).wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');
  store.close();

  // Loopback HTTP + WebSocket check: defeat after FP_26 -> enable Kid Mode -> enter next lobby.
  const room = await openRoom(t, 'minotaur', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'defeat-token',
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer defeat-token', 'Content-Type': 'application/json' };
  const host = await room.join('Host');
  await host.phase('begin', 'PREP');
  const live = room.engine._live || room.engine._core;
  live().camp.phase = 'COMPLETE';
  await host.wait('COMPLETE phase', () => host.last.haunt.phase === 'COMPLETE');

  const advRes = await fetch(`${base}/api/hive/trigger-mutation`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ roundNumber: 6, styleId: 'FP_26_ORGANIC_FLESH', overrideTier: true }),
  });
  assert.equal(advRes.status, 200);
  assert.equal((await advRes.json()).patch.wall_mutation.active_style_id, 'FP_26_ORGANIC_FLESH');

  const failMark = host.events.length;
  for (const p of live().players.values()) {
    p.downed = true;
    p.hp = 0;
  }
  live().camp.phase = 'FAILED';
  await host.wait('FAILED phase', () => host.last.haunt.phase === 'FAILED');
  const defeatPatch = await host.wait('post-defeat reset patch', () =>
    host.events.slice(failMark).find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(defeatPatch.body.wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');

  const kidMark = host.events.length;
  await host.command('nightKid', { on: true }, (f) => f.night?.kid === true);
  const kidPatch = await host.wait('kid-mode safe reset patch', () =>
    host.events.slice(kidMark).find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(kidPatch.body.wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');

  await host.command('nightNext', {}, (f) => f.haunt.phase === 'LOBBY');

  const statusRes = await fetch(`${base}/api/hive/status`, { headers });
  assert.equal(statusRes.status, 200);
  const status = await statusRes.json();
  assert.equal(status.activeStyleId, 'FP_01_CLEAN_DRYWALL');

  const houseRes = await fetch(`${base}/api/rooms/minotaur-room-a/house`, { headers });
  assert.equal(houseRes.status, 200);
  const house = await houseRes.json();
  assert.equal(house.activeStyleId, 'FP_01_CLEAN_DRYWALL');

  const late = await room.join('NextLobbyKid');
  const replayed = await late.wait('late join safe patch', () =>
    late.events.find((e) => e.event === 'hiveMutationPatch'));
  assert.equal(replayed.body.wall_mutation.active_style_id, 'FP_01_CLEAN_DRYWALL');
});

test('stale manual lobby round does not allow Kid Mode Tier 2 votes', async (t) => {
  const room = await openRoom(t, 'minotaur', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'lobby-kid-token',
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer lobby-kid-token', 'Content-Type': 'application/json' };
  const host = await room.join('Host');

  const r6Res = await fetch(`${base}/api/hive/trigger-mutation`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ roundNumber: 6 }),
  });
  assert.equal(r6Res.status, 200);

  await host.command('nightKid', { on: true }, (f) => f.night?.kid === true);

  const tier2Vote = await fetch(`${base}/api/rooms/minotaur-room-a/house/vote-style`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ styleId: 'FP_07_CENTURY_BRICK', overrideTier: true }),
  });
  assert.equal(tier2Vote.status, 400);

  const tier1Vote = await fetch(`${base}/api/rooms/minotaur-room-a/house/vote-style`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ styleId: 'FP_01_CLEAN_DRYWALL' }),
  });
  assert.equal(tier1Vote.status, 200);
});

test('canceled trigger-mutation in FAILED does not survive as a vote into next PREP', async (t) => {
  let releaseTags;
  let markTagsSeen;
  const tagsSeen = new Promise((r) => { markTagsSeen = r; });
  const tagsGate = new Promise((r) => { releaseTags = r; });
  const server = http.createServer((req, res) => {
    if (req.url === '/api/tags') {
      markTagsSeen();
      void tagsGate.then(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ models: [] }));
        }
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const prevOllama = process.env.HAUNT_HIVE_OLLAMA_URL;
  const prevSkipGpu = process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
  process.env.HAUNT_HIVE_OLLAMA_URL = `http://127.0.0.1:${port}`;
  process.env.HAUNT_HIVE_SKIP_GPU_PROBE = '1';
  t.after(async () => {
    releaseTags();
    if (prevOllama === undefined) delete process.env.HAUNT_HIVE_OLLAMA_URL;
    else process.env.HAUNT_HIVE_OLLAMA_URL = prevOllama;
    if (prevSkipGpu === undefined) delete process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
    else process.env.HAUNT_HIVE_SKIP_GPU_PROBE = prevSkipGpu;
    await new Promise((r) => server.close(r));
  });

  const room = await openRoom(t, 'minotaur', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'cancel-vote-token',
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer cancel-vote-token', 'Content-Type': 'application/json' };
  const host = await room.join('Host');
  await host.phase('begin', 'PREP');
  const live = room.engine._live || room.engine._core;
  for (const p of live().players.values()) {
    p.downed = true;
    p.hp = 0;
  }
  live().camp.phase = 'FAILED';
  await host.wait('FAILED phase', () => host.last.haunt.phase === 'FAILED');

  const triggerPromise = fetch(`${base}/api/hive/trigger-mutation`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ roundNumber: 6, styleId: 'FP_26_ORGANIC_FLESH', overrideTier: true }),
  });
  await tagsSeen;
  await host.command('nightNext', {}, (f) => f.haunt.phase === 'LOBBY');
  releaseTags();

  const triggerRes = await triggerPromise;
  assert.equal(triggerRes.status, 409);

  const statusRes = await fetch(`${base}/api/hive/status`, { headers });
  assert.equal(statusRes.status, 200);
  assert.equal((await statusRes.json()).votedStyleId, null);

  const houseRes = await fetch(`${base}/api/rooms/minotaur-room-a/house`, { headers });
  assert.equal(houseRes.status, 200);
  assert.equal((await houseRes.json()).votedStyleId, null);

  const prepMark = host.events.length;
  await host.phase('begin', 'PREP');
  const prepPatch = await host.wait('next PREP baseline patch', () =>
    host.events.slice(prepMark).find((e) => e.event === 'hiveMutationPatch'));
  assert.notEqual(prepPatch.body.wall_mutation.active_style_id, 'FP_26_ORGANIC_FLESH');
});

test('Kid Mode Tier 2 vote during R1 is cleared on defeat and does not survive into FAILED or next LOBBY', async (t) => {
  const room = await openRoom(t, 'minotaur', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'r1-vote-token',
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer r1-vote-token', 'Content-Type': 'application/json' };
  const host = await room.join('Host');
  await host.command('nightKid', { on: true }, (f) => f.night?.kid === true);
  await host.phase('begin', 'PREP');
  const live = room.engine._live || room.engine._core;
  live().camp.phase = 'R1';
  await host.wait('R1 phase', () => host.last.haunt.phase === 'R1');

  const voteRes = await fetch(`${base}/api/rooms/minotaur-room-a/house/vote-style`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ styleId: 'FP_07_CENTURY_BRICK' }),
  });
  assert.equal(voteRes.status, 200);

  for (const p of live().players.values()) {
    p.downed = true;
    p.hp = 0;
  }
  live().camp.phase = 'FAILED';
  await host.wait('FAILED phase', () => host.last.haunt.phase === 'FAILED');

  let status = await (await fetch(`${base}/api/hive/status`, { headers })).json();
  let house = await (await fetch(`${base}/api/rooms/minotaur-room-a/house`, { headers })).json();
  assert.equal(status.votedStyleId, null);
  assert.equal(house.votedStyleId, null);

  await host.command('nightNext', {}, (f) => f.haunt.phase === 'LOBBY');

  status = await (await fetch(`${base}/api/hive/status`, { headers })).json();
  house = await (await fetch(`${base}/api/rooms/minotaur-room-a/house`, { headers })).json();
  assert.equal(status.votedStyleId, null);
  assert.equal(house.votedStyleId, null);
});

test('consecutive haunts increment scar epoch so round 2 and 3 caps do not stall', async () => {
  const store = new HiveStore(':memory:');
  const slm = new SlmRunner('http://127.0.0.1:1');
  const director = new NemesisDirector(store, slm, 'epoch-prof');
  const plan = samplePlan();
  const baseSummary = (round) => ({
    round_number: round,
    room_count: 2,
    player_stationary_seconds: 60,
    distance_to_wall: 0.7,
    flashlight_on_ratio: 0.9,
    flashlight_toggle_rate: 0.5,
    darkness_stealth_duration: 0,
    doorway_crossings: 1,
    monster_path_reset_count: 0,
    mic_peak_events: 2,
    quiet_movement_ratio: 0.5,
    longest_room_tag: 'living_room',
    monster_in_fov_duration: 5,
    rapid_camera_turn_away: 1,
    head_severed_count: 0,
    time_to_kill_headshot: 0,
    camping_wall_index: 0,
    camping_wall_along: 1.0,
  });

  try {
    const p1 = director.buildInitialRoundPatch(plan, undefined, 'minotaur', false);
    const e1 = p1.run_epoch;
    const h1r2 = await director.runIntermissionPipeline({
      roundNumber: 2, plan, summary: baseSummary(1), hauntType: 'minotaur', deterministicOnly: true,
    });
    const h1r3 = await director.runIntermissionPipeline({
      roundNumber: 3, plan, summary: baseSummary(2), hauntType: 'minotaur', deterministicOnly: true,
    });
    assert.ok(h1r2.wall_mutation.permanent_scars.some((s) => s.scar_id.startsWith(`scar_e${e1}_r2_`)));
    assert.ok(h1r3.wall_mutation.permanent_scars.some((s) => s.scar_id.startsWith(`scar_e${e1}_r3_`)));
    const h1Count = h1r3.wall_mutation.permanent_scars.length;

    // Start haunt #2 without resetForNewHouse (matches real PREP flow after COMPLETE).
    const p2 = director.buildInitialRoundPatch(plan, undefined, 'minotaur', false);
    assert.ok(p2.run_epoch > e1);
    const e2 = p2.run_epoch;
    const h2r2 = await director.runIntermissionPipeline({
      roundNumber: 2, plan, summary: baseSummary(1), hauntType: 'minotaur', deterministicOnly: true,
    });
    const h2r3 = await director.runIntermissionPipeline({
      roundNumber: 3, plan, summary: baseSummary(2), hauntType: 'minotaur', deterministicOnly: true,
    });
    assert.ok(h2r2.wall_mutation.permanent_scars.some((s) => s.scar_id.startsWith(`scar_e${e2}_r2_`)));
    assert.ok(h2r3.wall_mutation.permanent_scars.some((s) => s.scar_id.startsWith(`scar_e${e2}_r3_`)));
    assert.ok(h2r3.wall_mutation.permanent_scars.length > h1Count);

    // Defeat and house reset must keep incrementing runEpoch (never reuse epoch IDs).
    director.recordRoundSurvival(false);
    const afterDefeat = await director.runIntermissionPipeline({
      roundNumber: 2, plan, summary: baseSummary(1), hauntType: 'minotaur', deterministicOnly: true,
    });
    assert.ok(afterDefeat.run_epoch > e2);
    assert.ok(afterDefeat.wall_mutation.permanent_scars.some((s) => s.scar_id.startsWith(`scar_e${afterDefeat.run_epoch}_r2_`)));

    director.resetForNewHouse();
    const afterReset = await director.runIntermissionPipeline({
      roundNumber: 2, plan, summary: baseSummary(1), hauntType: 'minotaur', deterministicOnly: true,
    });
    assert.ok(afterReset.run_epoch > afterDefeat.run_epoch);
    assert.ok(afterReset.wall_mutation.permanent_scars.some((s) => s.scar_id.startsWith(`scar_e${afterReset.run_epoch}_r2_`)));
    assert.equal(director.getScars(true).some((s) => s.decal_type === 'claw_marks_behind_player' || s.decal_type === 'burned_silhouette_shadow'), false);
  } finally {
    store.close();
  }
});

test('Kid Mode expands adult copy filter, ignores anim_* tokens, and strips violent scars on house endpoints', async (t) => {
  assert.equal(isAdultCopy('anim_var_limb_reach'), false);
  assert.equal(isAdultCopy('anim_neck_twitch_glow'), false);
  assert.equal(isAdultCopy('amb_bleeding_seam'), true);
  assert.equal(isAdultCopy('Drywall Hemorrhage'), true);

  const res = compileAndAuditPatch({
    round_target: 2,
    mutation_key: 'kid_filter_test',
    source: 'deterministic',
    triggered_by_mastery: null,
    adaptation_band: 'learning',
    mutation_summary: 'Drywall Hemorrhage creeps behind the coffin.',
    fairness_contract: null,
    monster_patches: [],
    house_ambiance_patches: [],
    grimoire_hint: 'Avoid the bleeding seam and the undertaker limb.',
    wall_mutation: {
      round_number: 2,
      active_style_id: 'FP_01_CLEAN_DRYWALL',
      style_pack_url: '/styles/fp01/',
      haunt_intensity: 0.3,
      amb_id: 'amb_bleeding_seam',
      triggered_rule_id: null,
      vertex_breathe_multiplier: 1.0,
      wetness_bonus: 0,
      seal_false_doorway: false,
      sealed_portal_id: null,
      permanent_scars: [
        { scar_id: 's_claw', wall_index: 0, local_pos: [1, 1.2, 0], decal_type: 'claw_marks_behind_player', scale: 1 },
        { scar_id: 's_burn', wall_index: 0, local_pos: [1.5, 1.2, 0], decal_type: 'burned_silhouette_shadow', scale: 1 },
        { scar_id: 's_mold', wall_index: 0, local_pos: [2, 1.2, 0], decal_type: 'black_mold_bloom', scale: 1 },
      ],
    },
    dossier_summary: 'd',
    hardware_tier: 'low',
    model_used: null,
  }, { hauntType: 'minotaur', kidMode: true });

  assert.doesNotMatch(res.patch.mutation_summary, /hemorrhag|coffin/i);
  assert.doesNotMatch(res.patch.grimoire_hint, /bleed|undertaker|limb/i);
  assert.equal(res.patch.wall_mutation.amb_id, 'amb_house_settle_quiet');
  assert.deepEqual(res.patch.wall_mutation.permanent_scars.map((s) => s.scar_id), ['s_mold']);

  const room = await openRoom(t, 'scarecrow', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'kid-scar-token',
  });
  const base = `http://127.0.0.1:${room.port}`;
  const headers = { Authorization: 'Bearer kid-scar-token', 'Content-Type': 'application/json' };
  const host = await room.join('Host');
  const phones = [host];
  await startRun(room, phones);
  host.ws.send('42' + JSON.stringify(['hiveTelemetry', {
    round_number: 1,
    flashlight_on_ratio: 0.9,
    final: true,
  }]));
  await walk(host, 'mouth');
  await until(room, phones, () => host.last.haunt.phase === 'BREATHER_1', 'BREATHER_1', () => AWAY);
  await host.wait('R2 patch', () => host.events.find((e) => e.event === 'hiveMutationPatch' && e.body?.round_target === 2));

  const adultHouse = await (await fetch(`${base}/api/rooms/minotaur-room-a/house`, { headers })).json();
  assert.ok(adultHouse.scars.some((s) => s.decal_type === 'claw_marks_behind_player' || s.decal_type === 'burned_silhouette_shadow'));

  await host.command('nightKid', { on: true }, (f) => f.night?.kid === true);
  const kidHouse = await (await fetch(`${base}/api/rooms/minotaur-room-a/house`, { headers })).json();
  assert.equal(kidHouse.scars.some((s) => s.decal_type === 'claw_marks_behind_player' || s.decal_type === 'burned_silhouette_shadow'), false);
  const kidSvg = await (await fetch(`${base}/api/rooms/minotaur-room-a/house.svg`, { headers })).text();
  assert.doesNotMatch(kidSvg, /claw_marks_behind_player|burned_silhouette_shadow/);
});

test('all ARCHETYPES and SLM enum amb_ids match the 13 phone-resolved clips', () => {
  const phoneResolved = new Set([
    'amb_042', 'amb_019', 'amb_077', 'amb_104', 'amb_133', 'amb_152',
    'R027', 'R038', 'R040', 'R042', 'R046', 'R106', 'R133',
  ]);
  for (const id of SLM_MUTATION_JSON_SCHEMA.properties.amb_id.enum) {
    assert.ok(phoneResolved.has(id), `SLM enum amb_id ${id} missing from phone clip map`);
  }
  for (const [nodeId, list] of Object.entries(ARCHETYPES)) {
    for (const arch of list) {
      assert.ok(phoneResolved.has(arch.ambId), `Archetype ${nodeId}/${arch.key} ambId ${arch.ambId} missing from phone clip map`);
    }
  }
});

test('skipBreather during slow SLM /api/chat aborts model run and emits one deterministic R2 patch', async (t) => {
  let releaseChat;
  let markChatSeen;
  const chatSeen = new Promise((r) => { markChatSeen = r; });
  const chatGate = new Promise((r) => { releaseChat = r; });
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      if (req.url === '/api/tags') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ models: [{ name: 'qwen3:1.7b' }] }));
        return;
      }
      if (req.url === '/api/chat') {
        markChatSeen();
        void chatGate.then(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({
              message: {
                content: JSON.stringify({
                  mutation_summary: 'Late SLM response that must be dropped.',
                  discoverable_tell: 'amber neck twitch',
                  counter_play: 'hold beam on head',
                  behavior_flags_enable: ['stalk_behind_gaze'],
                  anim_var_posture_hunch: 0.9,
                  anim_var_locomotion_sprint: 1.2,
                  anim_var_neck_twitch_rate: 0.8,
                  aggression_curve: 1.15,
                  recovery_window_sec: 1.7,
                  amb_id: 'amb_042',
                  trigger_anchor: 'nearest_doorway',
                  grimoire_hint: 'Watch the shadow.',
                }),
              },
            }));
          }
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const prevOllama = process.env.HAUNT_HIVE_OLLAMA_URL;
  const prevSkipGpu = process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
  process.env.HAUNT_HIVE_OLLAMA_URL = `http://127.0.0.1:${port}`;
  process.env.HAUNT_HIVE_SKIP_GPU_PROBE = '1';
  t.after(async () => {
    releaseChat();
    if (prevOllama === undefined) delete process.env.HAUNT_HIVE_OLLAMA_URL;
    else process.env.HAUNT_HIVE_OLLAMA_URL = prevOllama;
    if (prevSkipGpu === undefined) delete process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
    else process.env.HAUNT_HIVE_SKIP_GPU_PROBE = prevSkipGpu;
    await new Promise((r) => server.close(r));
  });

  const room = await openRoom(t, 'scarecrow', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'skip-slm-token',
  });
  const host = await room.join('Host');
  const phones = [host];
  await startRun(room, phones);
  // Seed mastery >= 0.70 so the intermission genuinely enters the SLM /api/chat path.
  host.ws.send('42' + JSON.stringify(['hiveTelemetry', {
    round_number: 1,
    rapid_camera_turn_away: 10,
    anchor_doorway_crossings: 2,
    head_severed_count: 1,
    flashlight_on_ratio: 0.9,
    final: true,
  }]));
  await walk(host, 'mouth');

  const mark = host.events.length;
  await until(room, phones, () => host.last.haunt.phase === 'BREATHER_1', 'BREATHER_1', () => AWAY);
  await chatSeen;

  await host.command('skipBreather', {}, (f) => f.haunt.phase === 'R2');
  releaseChat();

  const patchEvt = await host.wait('deterministic R2 patch', () =>
    host.events.slice(mark).find((e) => e.event === 'hiveMutationPatch' && e.body?.round_target === 2));
  await new Promise((r) => setTimeout(r, 100));
  const r2Patches = host.events.slice(mark).filter((e) => e.event === 'hiveMutationPatch' && e.body?.round_target === 2);
  assert.equal(r2Patches.length, 1, 'late SLM response must not emit a duplicate R2 patch');
  assert.equal(patchEvt.body.source, 'deterministic');
});

test('allStop during slow SLM suppresses patch emission while STOPPED and recovers on resume', async (t) => {
  let releaseTags;
  let markTagsSeen;
  const tagsSeen = new Promise((r) => { markTagsSeen = r; });
  const tagsGate = new Promise((r) => { releaseTags = r; });
  let hits = 0;
  const server = http.createServer((req, res) => {
    if (req.url === '/api/tags') {
      hits += 1;
      if (hits === 1) {
        markTagsSeen();
        void tagsGate.then(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'content-type': 'application/json' });
            res.end(JSON.stringify({ models: [] }));
          }
        });
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ models: [] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  const prevOllama = process.env.HAUNT_HIVE_OLLAMA_URL;
  const prevSkipGpu = process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
  process.env.HAUNT_HIVE_OLLAMA_URL = `http://127.0.0.1:${port}`;
  process.env.HAUNT_HIVE_SKIP_GPU_PROBE = '1';
  t.after(async () => {
    releaseTags();
    if (prevOllama === undefined) delete process.env.HAUNT_HIVE_OLLAMA_URL;
    else process.env.HAUNT_HIVE_OLLAMA_URL = prevOllama;
    if (prevSkipGpu === undefined) delete process.env.HAUNT_HIVE_SKIP_GPU_PROBE;
    else process.env.HAUNT_HIVE_SKIP_GPU_PROBE = prevSkipGpu;
    await new Promise((r) => server.close(r));
  });

  const room = await openRoom(t, 'scarecrow', {
    enableDiscovery: false,
    hiveDbPath: ':memory:',
    hiveEnabled: true,
    adminToken: 'stop-slm-token',
  });
  const host = await room.join('Host');
  const phones = [host];
  await startRun(room, phones);
  await walk(host, 'mouth');

  const mark = host.events.length;
  await until(room, phones, () => host.last.haunt.phase === 'BREATHER_1', 'BREATHER_1', () => AWAY);
  await tagsSeen;

  await host.command('allStop', {}, (f) => f.haunt.phase === 'STOPPED');
  releaseTags();
  await new Promise((r) => setTimeout(r, 120));

  const whileStopped = host.events.slice(mark).filter((e) => e.event === 'hiveMutationPatch' && e.body?.round_target === 2);
  assert.equal(whileStopped.length, 0, 'no R2 patch may emit while STOPPED');

  await host.command('resume', {}, (f) => f.haunt.phase === 'BREATHER_1');
  const resumedPatch = await host.wait('resumed R2 patch', () =>
    host.events.slice(mark).find((e) => e.event === 'hiveMutationPatch' && e.body?.round_target === 2));
  assert.equal(resumedPatch.body.wall_mutation.round_number, 2);
});

test('buildInitialRoundPatch resets run-scoped roguelite state while preserving same-house scars', async () => {
  const store = new HiveStore(':memory:');
  const slm = new SlmRunner('http://127.0.0.1:1');
  const dir = new NemesisDirector(store, slm, 'prof-new-run-reset');
  const plan = samplePlan();
  try {
    const r1 = dir.buildInitialRoundPatch(plan, undefined, 'minotaur', false);
    const baseSummary = {
      round_number: 1,
      room_count: 2,
      player_stationary_seconds: 50,
      distance_to_wall: 0.7,
      flashlight_on_ratio: 0.92,
      flashlight_toggle_rate: 1.4,
      darkness_stealth_duration: 1,
      doorway_crossings: 8,
      monster_path_reset_count: 4,
      mic_peak_events: 1,
      quiet_movement_ratio: 0.4,
      longest_room_tag: 'wet_room',
      monster_in_fov_duration: 10,
      rapid_camera_turn_away: 6,
      head_severed_count: 3,
      time_to_kill_headshot: 4,
      camping_wall_index: 0,
      camping_wall_along: 1.0,
    };
    store.upsertMasteryNode('prof-new-run-reset', 'tactic_gaze_aversion', 0.85, 3, 0);
    const r2 = await dir.runIntermissionPipeline({ roundNumber: 2, plan, summary: baseSummary, hauntType: 'minotaur', deterministicOnly: true });
    store.upsertMasteryNode('prof-new-run-reset', 'tactic_doorway_kiting', 0.90, 3, 0);
    const r3 = await dir.runIntermissionPipeline({ roundNumber: 3, plan, summary: { ...baseSummary, round_number: 2 }, hauntType: 'minotaur', deterministicOnly: true });
    store.upsertMasteryNode('prof-new-run-reset', 'tactic_decapitation_finish', 0.95, 3, 0);
    const r4 = await dir.runIntermissionPipeline({ roundNumber: 4, plan, summary: { ...baseSummary, round_number: 3 }, hauntType: 'minotaur', deterministicOnly: true });
    assert.ok(r2 && r3 && r4);
    assert.ok((r4.active_mechanics?.length ?? 0) > 0, 'expected active mechanics accumulated across rounds');
    assert.ok((r4.compacted_traits?.length ?? 0) > 0, 'expected compacted traits after Rule-of-Two eviction');
    assert.ok(Object.values(r4.tactic_repeat_counts ?? {}).some((c) => c > 0), 'expected repeat counts incremented');
    const priorScars = r4.wall_mutation.permanent_scars.length;
    assert.ok(priorScars > 0, 'expected scars placed on the house');

    dir.recordRoundSurvival(true);
    const nextRun = dir.buildInitialRoundPatch(plan, undefined, 'minotaur', false);
    assert.equal(nextRun.run_epoch, r1.run_epoch + 1);
    assert.deepEqual(nextRun.active_mechanics, []);
    assert.deepEqual(nextRun.compacted_traits, []);
    assert.equal(nextRun.active_hazard, null);
    assert.ok(Object.values(nextRun.tactic_repeat_counts).every((c) => c === 0));
    assert.equal(nextRun.wall_mutation.permanent_scars.length, priorScars);

    const safeReset = dir.buildSafeResetPatch('minotaur', false);
    assert.equal(safeReset.run_epoch, nextRun.run_epoch);
    assert.deepEqual(safeReset.active_mechanics, []);
    assert.deepEqual(safeReset.compacted_traits, []);
    assert.equal(safeReset.active_hazard, null);
    assert.equal(safeReset.next_round_preview, null);
    assert.equal(safeReset.puzzle_chain, null);
    assert.ok(Object.values(safeReset.tactic_repeat_counts).every((c) => c === 0));
  } finally {
    store.close();
  }
});

test('Kid Mode and Camazotz sanitize active_mechanics and mid-run trait strength', async () => {
  assert.equal(isAdultCopy('decap_iron_collar'), true);
  assert.equal(isAdultCopy('decap_headless_throw'), true);

  const plan = samplePlan();
  const baseSummary = {
    round_number: 1, room_count: 2, player_stationary_seconds: 10, distance_to_wall: 2,
    flashlight_on_ratio: 0.5, flashlight_toggle_rate: 0.2, darkness_stealth_duration: 1,
    doorway_crossings: 3, monster_path_reset_count: 0, mic_peak_events: 0, quiet_movement_ratio: 0.7,
    longest_room_tag: 'living_room', monster_in_fov_duration: 5, rapid_camera_turn_away: 1,
    head_severed_count: 3, time_to_kill_headshot: 4, camping_wall_index: 0, camping_wall_along: 1.0,
  };

  // P1-3(a): Kid Mode R2 with decapitation mastery & Camazotz R2 with audio mastery leave active_mechanics empty.
  const storeKid = new HiveStore(':memory:');
  const dirKid = new NemesisDirector(storeKid, new SlmRunner('http://127.0.0.1:1'), 'prof-p13-kid');
  const storeCama = new HiveStore(':memory:');
  const dirCama = new NemesisDirector(storeCama, new SlmRunner('http://127.0.0.1:1'), 'prof-p13-cama');
  try {
    storeKid.upsertMasteryNode('prof-p13-kid', 'tactic_decapitation_finish', 0.9, 4, 0);
    const kidR2 = await dirKid.runIntermissionPipeline({ roundNumber: 2, plan, summary: baseSummary, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });
    assert.deepEqual(kidR2.monster_patches, []);
    assert.deepEqual(kidR2.active_mechanics, []);

    storeCama.upsertMasteryNode('prof-p13-cama', 'tactic_audio_discipline', 0.9, 4, 0);
    const camaR2 = await dirCama.runIntermissionPipeline({ roundNumber: 2, plan, summary: baseSummary, hauntType: 'camazotz', deterministicOnly: true });
    assert.deepEqual(camaR2.monster_patches, []);
    assert.deepEqual(camaR2.active_mechanics, []);
  } finally {
    storeKid.close();
    storeCama.close();
  }

  // P1-3(b): Adult -> Kid Mode mid-run switch matches Kid Mode from the start for sprint/recovery.
  const storeSw = new HiveStore(':memory:');
  const dirSw = new NemesisDirector(storeSw, new SlmRunner('http://127.0.0.1:1'), 'prof-p13-sw');
  const storeBase = new HiveStore(':memory:');
  const dirBase = new NemesisDirector(storeBase, new SlmRunner('http://127.0.0.1:1'), 'prof-p13-base');
  try {
    for (const [s, prof] of [[storeSw, 'prof-p13-sw'], [storeBase, 'prof-p13-base']]) {
      s.upsertMasteryNode(prof, 'tactic_gaze_aversion', 0.85, 3, 0);
    }
    await dirSw.runIntermissionPipeline({ roundNumber: 2, plan, summary: baseSummary, hauntType: 'minotaur', kidMode: false, deterministicOnly: true });
    await dirBase.runIntermissionPipeline({ roundNumber: 2, plan, summary: baseSummary, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });

    for (const [s, prof] of [[storeSw, 'prof-p13-sw'], [storeBase, 'prof-p13-base']]) {
      s.upsertMasteryNode(prof, 'tactic_doorway_kiting', 0.90, 3, 0);
    }
    await dirSw.runIntermissionPipeline({ roundNumber: 3, plan, summary: { ...baseSummary, round_number: 2 }, hauntType: 'minotaur', kidMode: false, deterministicOnly: true });
    await dirBase.runIntermissionPipeline({ roundNumber: 3, plan, summary: { ...baseSummary, round_number: 2 }, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });

    for (const [s, prof] of [[storeSw, 'prof-p13-sw'], [storeBase, 'prof-p13-base']]) {
      s.upsertMasteryNode(prof, 'tactic_flashlight_flicker', 0.95, 3, 0);
    }
    await dirSw.runIntermissionPipeline({ roundNumber: 4, plan, summary: { ...baseSummary, round_number: 3 }, hauntType: 'minotaur', kidMode: false, deterministicOnly: true });
    await dirBase.runIntermissionPipeline({ roundNumber: 4, plan, summary: { ...baseSummary, round_number: 3 }, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });

    // Switch dirSw from Adult -> Kid Mode AFTER an adult trait was already compacted in R4.
    dirSw.reAuditActivePatch('minotaur', true);
    for (const [s, prof] of [[storeSw, 'prof-p13-sw'], [storeBase, 'prof-p13-base']]) {
      s.upsertMasteryNode(prof, 'tactic_audio_discipline', 0.98, 3, 0);
    }
    const swR5 = await dirSw.runIntermissionPipeline({ roundNumber: 5, plan, summary: { ...baseSummary, round_number: 4 }, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });
    const baseR5 = await dirBase.runIntermissionPipeline({ roundNumber: 5, plan, summary: { ...baseSummary, round_number: 4 }, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });

    assert.equal(swR5.monster_patches.length, 1);
    assert.equal(baseR5.monster_patches.length, 1);
    assert.ok((swR5.compacted_traits?.length ?? 0) >= 2, 'expected compacted traits carried into R5');
    assert.equal(swR5.monster_patches[0].animation_overrides.anim_var_locomotion_sprint, baseR5.monster_patches[0].animation_overrides.anim_var_locomotion_sprint);
    assert.equal(swR5.monster_patches[0].stat_modifiers.recovery_window_sec, baseR5.monster_patches[0].stat_modifiers.recovery_window_sec);
  } finally {
    storeSw.close();
    storeBase.close();
  }

  // Audited-away Kid Mode mechanic must NOT evict valid active mechanics into compacted_traits.
  const storeNoEvict = new HiveStore(':memory:');
  const dirNoEvict = new NemesisDirector(storeNoEvict, new SlmRunner('http://127.0.0.1:1'), 'prof-no-evict');
  try {
    storeNoEvict.upsertMasteryNode('prof-no-evict', 'tactic_gaze_aversion', 0.85, 3, 0);
    await dirNoEvict.runIntermissionPipeline({ roundNumber: 2, plan, summary: baseSummary, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });
    storeNoEvict.upsertMasteryNode('prof-no-evict', 'tactic_doorway_kiting', 0.90, 3, 0);
    const r3 = await dirNoEvict.runIntermissionPipeline({ roundNumber: 3, plan, summary: { ...baseSummary, round_number: 2 }, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });
    assert.equal(r3.active_mechanics.length, 2);
    assert.equal(r3.compacted_traits.length, 0);
    storeNoEvict.upsertMasteryNode('prof-no-evict', 'tactic_decapitation_finish', 0.95, 3, 0);
    const r4 = await dirNoEvict.runIntermissionPipeline({ roundNumber: 4, plan, summary: { ...baseSummary, round_number: 3 }, hauntType: 'minotaur', kidMode: true, deterministicOnly: true });
    assert.deepEqual(r4.monster_patches, []);
    assert.deepEqual(r4.active_mechanics, r3.active_mechanics);
    assert.equal(r4.compacted_traits.length, 0);
  } finally {
    storeNoEvict.close();
  }

  // Strict puzzle tag enums reject arbitrary strings like 'BANANA'.
  const { HiveMutationPatchSchema } = await import('../dist/hive-mind/schema.js');
  assert.throws(() => HiveMutationPatchSchema.parse({
    round_target: 2,
    mutation_key: 'bad_tag',
    source: 'deterministic',
    triggered_by_mastery: null,
    adaptation_band: 'learning',
    mutation_summary: 'x',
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
    puzzle_chain: {
      puzzle_id: 'p_bad',
      input_tags: ['BANANA'],
      filter_tags: ['NONE'],
      output_tag: 'THREE_SYMBOL_DIAL',
      fallback_2d_prompt: 'Match',
      tags_compatible: true,
    },
  }));
});
