using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class HouseMutationAndTelemetryTests
    {
        [Test]
        public void StyleCatalogContainsAll30FallbackStyles()
        {
            Assert.AreEqual(30, HouseStyleLoader.Catalog.Length);
            Assert.AreEqual("FP_01_CLEAN_DRYWALL", HouseStyleLoader.GetMeta("FP_01_CLEAN_DRYWALL").styleId);
            Assert.AreEqual("fp30", HouseStyleLoader.GetMeta("FP_30_FALSE_DOORWAYS").packSlug);
            Assert.AreEqual("FP_01_CLEAN_DRYWALL", HouseStyleLoader.GetMeta("UNKNOWN").styleId);
        }

        [Test]
        public void MutationPatchParsingAndTelemetryAccumulatorWorkCorrectly()
        {
            const string json = @"{
              ""round_target"": 3,
              ""mutation_key"": ""decap_headless_throw"",
              ""source"": ""deterministic"",
              ""adaptation_band"": ""mastered"",
              ""mutation_summary"": ""Throws severed head."",
              ""fairness_contract"": { ""discoverable_tell"": ""neck glow"", ""counter_play"": ""shine light"" },
              ""monster_patches"": [
                {
                  ""monster_id"": ""entity_minotaur_01"",
                  ""behavior_flags_enable"": [""persist_headless"", ""throw_severed_head""],
                  ""animation_overrides"": { ""anim_var_posture_hunch"": 0.85, ""anim_var_locomotion_sprint"": 1.15, ""anim_var_neck_twitch_rate"": 0.9 },
                  ""stat_modifiers"": { ""aggression_curve"": 1.1, ""recovery_window_sec"": 1.8 }
                }
              ],
              ""house_ambiance_patches"": [],
              ""grimoire_hint"": ""Blind its eyes."",
              ""wall_mutation"": {
                ""round_number"": 3,
                ""active_style_id"": ""FP_11_ASYLUM_TILE"",
                ""style_pack_url"": ""http://127.0.0.1:3000/styles/fp11/"",
                ""haunt_intensity"": 0.58,
                ""amb_id"": ""amb_fluorescent_buzz_ward"",
                ""triggered_rule_id"": ""RULE_CAMPING_CORNER"",
                ""vertex_breathe_multiplier"": 1.5,
                ""wetness_bonus"": 0.1,
                ""seal_false_doorway"": true,
                ""permanent_scars"": [
                  { ""scar_id"": ""scar_r3_01"", ""wall_index"": 0, ""local_pos"": [1, 1.2, 0], ""decal_type"": ""claw_marks_behind_player"", ""scale"": 1.1 }
                ]
              }
            }";

            var patch = HouseFloorPlan.ParseMutationPatch(json);
            Assert.IsNotNull(patch);
            Assert.AreEqual("FP_11_ASYLUM_TILE", patch.wallMutation.activeStyleId);
            Assert.IsTrue(patch.wallMutation.sealFalseDoorway);
            Assert.AreEqual(1, patch.wallMutation.permanentScars.Count);
            Assert.AreEqual("claw_marks_behind_player", patch.wallMutation.permanentScars[0].decalType);
            Assert.AreEqual(RoomScarKind.ClawMarksBehindPlayer, RoomScars.MapHiveScarKind("claw_marks_behind_player"));

            var acc = new HiveTelemetryAccumulator();
            acc.ObserveZone(0);
            acc.ObserveFrame(0.2f, 0f, true, true);
            acc.ObserveFrame(0.2f, 95f, false, false);
            acc.ObserveZone(1);
            acc.ObserveGore("gib");
            Assert.AreEqual(0, acc.HeadSeveredCount, "only slice counts as a severed head");
            acc.ObserveGore("slice");

            Assert.AreEqual(1, acc.RapidCameraTurnAway);
            Assert.AreEqual(1, acc.DoorwayCrossings);
            Assert.AreEqual(1, acc.HeadSeveredCount);
            Assert.AreEqual(1, acc.FlashlightToggles);

            // Style URL same-origin validation (including scheme) & RMA channel check (R = roughness)
            var meta = HouseStyleLoader.GetMeta("FP_07_CENTURY_BRICK");
            Assert.IsNotNull(HouseStyleLoader.ResolvePackUrl(meta, "/styles/fp07/", "http://192.168.1.10:3000"));
            Assert.IsNull(HouseStyleLoader.ResolvePackUrl(meta, "http://evil.example/styles/fp07/", "http://192.168.1.10:3000"));
            Assert.IsNull(HouseStyleLoader.ResolvePackUrl(meta, "https://192.168.1.10:3000/styles/fp07/", "http://192.168.1.10:3000"));
            var proc = HouseStyleLoader.CreateProceduralFallback(meta, 16);
            try { Assert.AreEqual(0f, proc.rma.GetPixel(0, 0).g, 1e-3f); }
            finally { proc.Dispose(); }

            var batch = acc.BuildBatchAndReset(2);
            Assert.AreEqual(2, batch["round_number"].Value<int>());
            Assert.AreEqual(1, batch["head_severed_count"].Value<int>());
            Assert.AreEqual(0, acc.DoorwayCrossings);

            // ResetAll clears yaw, zone, and light history so first new sample creates no phantom transition.
            acc.ResetAll();
            acc.ObserveZone(2);
            acc.ObserveFrame(0.2f, 180f, false, true);
            Assert.AreEqual(0, acc.DoorwayCrossings);
            Assert.AreEqual(0, acc.RapidCameraTurnAway);
            Assert.AreEqual(0, acc.FlashlightToggles);
        }

        [Test]
        public void RoomScarsDeduplicatesByIdAndMonsterBodyStoresHiveMutation()
        {
            var go = new GameObject("HiveTestRoot");
            try
            {
                var scars = go.AddComponent<RoomScars>();
                Assert.AreEqual(32, RoomScars.MaxScars);
                Assert.IsTrue(scars.PlaceScarById("s1", Vector3.zero, Vector3.forward, RoomScarKind.ClawMarksBehindPlayer, 1.2f));
                Assert.IsFalse(scars.PlaceScarById("s1", Vector3.zero, Vector3.forward, RoomScarKind.ClawMarksBehindPlayer, 1.2f));
                Assert.AreEqual(1, scars.ActiveCount);
                for (int i = 0; i < RoomScars.MaxScars + 2; i++)
                    scars.PlaceAt(Vector3.zero, Vector3.forward, RoomScarKind.RotSeep);
                Assert.IsTrue(scars.PlaceScarById("s1", Vector3.zero, Vector3.forward, RoomScarKind.ClawMarksBehindPlayer, 1.2f), "anonymous PlaceAt must evict overwritten scar ID");
                scars.ClearAll();
                Assert.AreEqual(0, scars.ActiveCount);

                var monster = go.AddComponent<MonsterBody>();
                monster.Posture = MonsterPosture.Normal;
                monster.ApplyHiveMutation(0.85f, 1.2f, 0.9f, true, true);
                Assert.IsTrue(monster.HasHiveMutation);
                Assert.IsTrue(monster.PersistHeadless);
                Assert.IsTrue(monster.ThrowSeveredHead);
                Assert.AreEqual(MonsterPosture.CrouchedPeek, monster.Posture);
                monster.ClearHiveMutation();
                Assert.IsFalse(monster.HasHiveMutation);
                Assert.AreEqual(MonsterPosture.Normal, monster.Posture);
            }
            finally
            {
                Object.DestroyImmediate(go);
            }
        }

        [Test]
        public void MicArbiterEnforcesPriorityLeaseAndPreemption()
        {
            MicArbiter.Reset();
            try
            {
                object dread = new object();
                object scare = new object();
                object camazotz = new object();
                bool dreadPreempted = false;

                Assert.IsTrue(MicArbiter.TryAcquire(dread, MicPriority.Dread, () => dreadPreempted = true));
                Assert.IsTrue(MicArbiter.IsOwner(dread));
                Assert.AreEqual(MicPriority.Dread, MicArbiter.ActivePriority);

                // Non-owner release must not disturb active lease.
                MicArbiter.Release(scare);
                Assert.IsTrue(MicArbiter.IsOwner(dread));

                // Same owner can re-acquire cleanly.
                Assert.IsTrue(MicArbiter.TryAcquire(dread, MicPriority.Dread, () => dreadPreempted = true));

                // Higher priority preempts lower priority after calling callback.
                Assert.IsTrue(MicArbiter.TryAcquire(scare, MicPriority.Scare, null));
                Assert.IsTrue(dreadPreempted);
                Assert.IsFalse(MicArbiter.IsOwner(dread));
                Assert.IsTrue(MicArbiter.IsOwner(scare));

                // Lower or equal priority is denied.
                Assert.IsFalse(MicArbiter.TryAcquire(dread, MicPriority.Dread, null));
                Assert.IsFalse(MicArbiter.TryAcquire(new object(), MicPriority.Scare, null));

                // HauntMechanic preempts Scare; after Release, Ambient can acquire.
                Assert.IsTrue(MicArbiter.TryAcquire(camazotz, MicPriority.HauntMechanic, null));
                Assert.IsTrue(MicArbiter.IsOwner(camazotz));
                MicArbiter.Release(camazotz);
                Assert.IsFalse(MicArbiter.HasOwner);
                Assert.IsTrue(MicArbiter.TryAcquire(dread, MicPriority.Dread, null));
            }
            finally
            {
                MicArbiter.Reset();
            }
        }

        [Test]
        public void ResolveAmbianceClipMapsAll13HostAndSlmIds()
        {
            string[] ids =
            {
                "amb_042", "amb_019", "amb_077", "amb_104", "amb_133", "amb_152",
                "R027", "R038", "R040", "R042", "R046", "R106", "R133"
            };
            foreach (string id in ids)
            {
                string clip = HouseWorldRenderer.ResolveAmbianceClip(id);
                Assert.IsFalse(string.IsNullOrEmpty(clip), $"Empty clip for {id}");
                Assert.AreNotEqual("step-wood", clip, $"Default footstep fallback used for {id}");
            }
            Assert.AreEqual("glass-tick", HouseWorldRenderer.ResolveAmbianceClip("amb_152"));
            Assert.AreEqual("glass-tick", HouseWorldRenderer.ResolveAmbianceClip("R046"));
            Assert.AreEqual("glass-tick", HouseWorldRenderer.ResolveAmbianceClip("R040"));
            Assert.AreEqual("step-heavy", HouseWorldRenderer.ResolveAmbianceClip("amb_077"));
            Assert.AreEqual("creak", HouseWorldRenderer.ResolveAmbianceClip("amb_104"));
            Assert.AreEqual("scrape", HouseWorldRenderer.ResolveAmbianceClip("R106"));
        }

        [Test]
        public void RoomScarsClearHiveScarsPreservesAnonymousRuntimeScars()
        {
            var go = new GameObject("HiveScarSplitTest");
            try
            {
                var scars = go.AddComponent<RoomScars>();
                Assert.IsTrue(scars.PlaceAt(Vector3.zero, Vector3.forward, RoomScarKind.WetHandprints));
                Assert.IsTrue(scars.PlaceScarById("hive_1", Vector3.right, Vector3.forward, RoomScarKind.ClawMarksBehindPlayer));
                Assert.IsTrue(scars.PlaceAt(Vector3.left, Vector3.forward, RoomScarKind.TallyScratches));
                Assert.AreEqual(3, scars.ActiveCount);
                Assert.AreEqual(1, scars.PlacedIdCount);

                scars.ClearHiveScars();
                Assert.AreEqual(2, scars.ActiveCount);
                Assert.AreEqual(0, scars.PlacedIdCount);
                // After ClearHiveScars, the removed ID can be placed again.
                Assert.IsTrue(scars.PlaceScarById("hive_1", Vector3.right, Vector3.forward, RoomScarKind.BlackMoldBloom));
                Assert.AreEqual(3, scars.ActiveCount);
            }
            finally
            {
                Object.DestroyImmediate(go);
            }
        }

        [Test]
        public void MicArbiterGuardsReentrancyAndExceptions()
        {
            MicArbiter.Reset();
            try
            {
                object dread = new object();
                object scare = new object();
                object haunt = new object();

                // Re-entrant higher-priority acquisition during preempt callback must win.
                Assert.IsTrue(MicArbiter.TryAcquire(dread, MicPriority.Dread, () =>
                {
                    MicArbiter.TryAcquire(haunt, MicPriority.HauntMechanic, null);
                }));
                Assert.IsFalse(MicArbiter.TryAcquire(scare, MicPriority.Scare, null));
                Assert.IsTrue(MicArbiter.IsOwner(haunt));

                // Throwing preempt callback must leave arbiter cleared rather than stuck.
                MicArbiter.Reset();
                Assert.IsTrue(MicArbiter.TryAcquire(dread, MicPriority.Dread, () => throw new System.InvalidOperationException("boom")));
                Assert.Throws<System.InvalidOperationException>(() => MicArbiter.TryAcquire(scare, MicPriority.Scare, null));
                Assert.IsFalse(MicArbiter.HasOwner);
                Assert.IsTrue(MicArbiter.TryAcquire(scare, MicPriority.Scare, null));
                Assert.IsTrue(MicArbiter.IsOwner(scare));
            }
            finally
            {
                MicArbiter.Reset();
            }
        }

        [Test]
        public void HiveV41DtoParsesAndBackwardCompatibleWithV40()
        {
            const string v41 = @"{
              ""round_target"": 3,
              ""mutation_key"": ""gaze_door_mimic"",
              ""source"": ""deterministic"",
              ""adaptation_band"": ""mastered"",
              ""mutation_summary"": ""Mimics door knocks."",
              ""monster_patches"": [],
              ""house_ambiance_patches"": [],
              ""grimoire_hint"": ""Hold steady."",
              ""run_epoch"": 4,
              ""active_mechanics"": [""gaze_door_mimic"", ""light_beam_hunter""],
              ""active_hazard"": ""RULE_CAMPING_CORNER"",
              ""compacted_traits"": [
                { ""trait_id"": ""TRAIT_RELENTLESS_PACE"", ""label"": ""Relentless Pace"", ""sprint_mult_delta"": 0.08, ""recovery_delta"": -0.1, ""haunt_intensity_delta"": 0.04 }
              ],
              ""next_round_preview"": {
                ""id"": ""MID_08"", ""name"": ""Glyph Scramble"", ""filter_tag"": ""INVERTED_SYMBOL_DIAL"", ""scar_written"": ""SCAR_CHARRED_RUNE"", ""summary"": ""Mirrors one symbol.""
              },
              ""puzzle_chain"": {
                ""puzzle_id"": ""puz_r3_test"", ""input_tags"": [""UV_WALL_CRACK""], ""filter_tags"": [""INVERTED_SYMBOL_DIAL""],
                ""output_tag"": ""THREE_SYMBOL_DIAL"", ""fallback_2d_prompt"": ""Match clue"", ""tags_compatible"": true
              },
              ""wall_mutation"": {
                ""round_number"": 3, ""active_style_id"": ""FP_01_CLEAN_DRYWALL"", ""style_pack_url"": ""/styles/fp01/"",
                ""haunt_intensity"": 0.35, ""amb_id"": ""amb_house_settle_quiet"", ""triggered_rule_id"": null,
                ""vertex_breathe_multiplier"": 1.0, ""wetness_bonus"": 0.0, ""seal_false_doorway"": false,
                ""permanent_scars"": [{ ""scar_id"": ""scar_e4_r3_01"", ""wall_index"": 0, ""room_id"": 1, ""local_pos"": [1, 1.2, 0], ""decal_type"": ""black_mold_bloom"", ""scale"": 1.0 }]
              }
            }";
            var p = HouseFloorPlan.ParseMutationPatch(v41);
            Assert.IsNotNull(p);
            Assert.AreEqual(4, p.runEpoch);
            Assert.AreEqual(2, p.activeMechanics.Count);
            Assert.AreEqual("RULE_CAMPING_CORNER", p.activeHazard);
            Assert.AreEqual(1, p.compactedTraits.Count);
            Assert.AreEqual("MID_08", p.nextRoundPreview.id);
            Assert.IsTrue(p.puzzleChain.tagsCompatible);
            Assert.AreEqual(1, p.wallMutation.permanentScars[0].roomId);
        }

        [Test]
        public void Spec2IllusionAndDelayMathEnforceSafetyAndBounds()
        {
            var delay = new MirrorPoseDelay();
            delay.Record(1.0f, Vector3.forward);
            delay.Record(1.5f, Vector3.right);
            Assert.AreEqual(Vector3.forward, delay.Sample(1.6f, 0.5f, Vector3.left));
            Assert.AreEqual(0f, MirrorHeadLogic.DelaySecondsOf(10, 3, true));
            Assert.IsTrue(MirrorHeadLogic.DelaySecondsOf(50, 2, false) >= 0.30f);
            Assert.IsTrue(MirrorHeadLogic.DelaySecondsOf(10, 3, false) <= 0.80f);
            delay.Clear();
            Assert.AreEqual(0, delay.Count);

            // 120 Hz sampling retains full 0.80 s history thanks to 25 ms recording throttle & 48 slots.
            for (int i = 0; i < 96; i++)
            {
                float t = i / 120f;
                delay.Record(t, i < 12 ? Vector3.forward : Vector3.right);
            }
            Assert.AreEqual(Vector3.forward, delay.Sample(0.80f, 0.75f, Vector3.left));
            delay.Clear();
            Assert.AreEqual(0, delay.Count);

            var lip = new AmplitudeLipSync();
            float open = lip.Step(0.1f, 0.25f);
            Assert.Greater(open, 0.1f);
            lip.Reset();
            Assert.AreEqual(0f, lip.Value);

            Assert.AreEqual(1f, AmesHeadScale.Compute(3.0f, 3, true));
            Assert.AreEqual(1f, AmesHeadScale.Compute(3.0f, 1, false));
            Assert.Greater(AmesHeadScale.Compute(4.5f, 3, false), AmesHeadScale.Compute(1.2f, 3, false));

            Assert.AreEqual(0f, OpticalIllusionLogic.PortalAlphaForDistance(PlaySpace.SafeRadius));
            Assert.Greater(OpticalIllusionLogic.PortalAlphaForDistance(2.0f), 0.5f);
            Assert.LessOrEqual(OpticalIllusionLogic.PeppersGhostAlpha(2.0f, 5.0f, true), 0.42f);
            Assert.Greater(OpticalIllusionLogic.SafeFadeOuterMeters, OpticalIllusionLogic.SafeFadeInnerMeters);

            // Angled approach 0.25m from wall plane and vertical eye offset must stay inside SafeRadius.
            float angledSafe = OpticalIllusionLogic.SafeDistance(new Vector3(1.5f, 1.6f, 0.25f), new Vector3(0f, 1.0f, 0f), Vector3.forward);
            Assert.AreEqual(0.25f, angledSafe, 0.001f);
            Assert.AreEqual(0f, OpticalIllusionLogic.PortalAlphaForDistance(angledSafe));
            float overheadSafe = OpticalIllusionLogic.SafeDistance(new Vector3(0f, 2.6f, 0.5f), new Vector3(0f, 1.0f, 0f), Vector3.forward);
            Assert.AreEqual(0.5f, overheadSafe, 0.001f);
            Assert.AreEqual(0f, OpticalIllusionLogic.PortalAlphaForDistance(overheadSafe));

            // Disjoint feature kinds prevent portals from occluding Pepper's Ghost.
            var door = new RoomFeature { kind = FeatureKind.Doorway, width = 0.9f, height = 2.0f, hits = 3 };
            var window = new RoomFeature { kind = FeatureKind.Window, width = 0.9f, height = 1.2f, hits = 3 };
            var mirror = new RoomFeature { kind = FeatureKind.Mirror, width = 0.6f, height = 0.9f, hits = 3 };
            Assert.IsTrue(OpticalIllusionLogic.IsValidPortalFeature(door));
            Assert.IsFalse(OpticalIllusionLogic.IsValidPortalFeature(window));
            Assert.IsFalse(OpticalIllusionLogic.IsValidPortalFeature(mirror));
            Assert.IsFalse(OpticalIllusionLogic.IsValidGhostFeature(door));
            Assert.IsTrue(OpticalIllusionLogic.IsValidGhostFeature(window));
            Assert.IsTrue(OpticalIllusionLogic.IsValidGhostFeature(mirror));

            var badgeDelay = new BadgePreviewDelay(4);
            int read0 = badgeDelay.PushAndPickDelayed(0.0f, 0.4f, out int write0);
            Assert.AreEqual(0, write0);
            Assert.AreEqual(0, read0);
            badgeDelay.PushAndPickDelayed(0.25f, 0.4f, out _);
            int read2 = badgeDelay.PushAndPickDelayed(0.5f, 0.4f, out _);
            Assert.AreEqual(0, read2);
            badgeDelay.Clear();
            Assert.AreEqual(0, badgeDelay.Count);
        }
    }
}
