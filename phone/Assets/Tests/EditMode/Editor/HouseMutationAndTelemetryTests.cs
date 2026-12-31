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
    }
}
