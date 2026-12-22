#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    public sealed class Wave13RoutingTests
    {
        const string Guardian = "H7-03.guardian-wakes";
        const string Flood = "H8-03.high-water";
        const string Brute = "H1-02.lay-them-to-rest";
        const string Sage = "H9-01.name-and-wards";
        const string Llorona = "H4-01.seance-banish";
        const string Leviathan = "H7-01.three-seals";
        const string Hunter = "H3-02.no-more-hiding";
        const string Camazotz = "H6-02.light-ritual";
        const string Moult = "H3-03.the-moult";
        const string MoultSolo = "H3-03.the-moult.solo-no-traitor";
        const string Shoggoth = "H2-02.shoggoth-banish";
        const string Kraken = "H7-02.kraken-head";
        const string Hanged = "H4-02.noose-cut";
        const string Mech = "finale:H10-03";
        const string Pharaoh = "H8-02.pharaoh-burn";
        const string Darkness = "H1-01.burn-the-darkness";
        const string StarSpawn = "H2-03.star-spawn-clock";
        const string Lamp = "H5-02.lamp-wish";
        const string DeepOne = "H2-01.deep-one-name";
        const string Mimic = "H10-02.third-call";
        const string Spitter = "H1-03.own-mess";
        const string CrimsonJack = "H0-02.lay-him-right";
        const string Scarecrow = "H0-04.dont-look-away";

        static JObject Snapshot(string scenario, int revision = 1, int generation = 0)
        {
            return new JObject
            {
                ["type"] = "snapshot", ["scenarioId"] = scenario, ["hauntRevision"] = revision,
                ["stopGeneration"] = generation, ["stop"] = new JObject { ["generation"] = generation, ["stopped"] = false },
                ["haunt"] = new JObject { ["phase"] = "PREP", ["host"] = "p1", ["hostPaused"] = false },
                ["you"] = new JObject
                {
                    ["id"] = "p1", ["nodeId"] = "mouth", ["connected"] = true, ["trackingState"] = "tracking",
                    ["hp"] = 85, ["sanity"] = 72
                },
                ["players"] = JArray.Parse("[{'id':'p1','nodeId':'mouth','connected':true},{'id':'p2','connected':true}]")
            };
        }

        [TestCase(Guardian)]
        [TestCase(Flood)]
        [TestCase(Brute)]
        [TestCase(Sage)]
        [TestCase(Llorona)]
        [TestCase(Leviathan)]
        [TestCase(Hunter)]
        [TestCase(Darkness)]
        [TestCase(Pharaoh)]
        [TestCase(Mech)]
        [TestCase(Hanged)]
        [TestCase(Kraken)]
        [TestCase(Shoggoth)]
        [TestCase(Moult)]
        [TestCase(MoultSolo)]
        [TestCase(Camazotz)]
        [TestCase(StarSpawn)]
        [TestCase(Lamp)]
        [TestCase(DeepOne)]
        [TestCase(Mimic)]
        [TestCase(Spitter)]
        [TestCase(CrimsonJack)]
        [TestCase(Scarecrow)]
        public void HostFrameRoutesExactlyOnePresenterAndSuppressesMinotaurVisuals(string scenario)
        {
            var frame = Snapshot(scenario, 9, 2);
            var view = MinotaurClient.ParseSnapshot(frame, 7, 0);
            Assert.AreEqual(9, view.hauntRevision);
            Assert.AreEqual(7, view.joinGeneration);
            Assert.AreEqual(2, view.stopGeneration);
            Assert.AreEqual("p1", view.hostId);
            Assert.AreEqual("mouth", view.myNodeId);
            Assert.AreEqual("PREP", view.phase);
            Assert.AreEqual(85, view.hp);
            Assert.IsTrue(view.IsWave13Haunt);
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(view));
            Assert.AreEqual(scenario == Guardian, view.IsGuardianHaunt);
            Assert.AreEqual(scenario == Flood, view.IsFloodHaunt);
            Assert.AreEqual(scenario == Brute, view.IsBruteHaunt);
            Assert.AreEqual(scenario == Sage, view.IsSageHaunt);
            Assert.AreEqual(scenario == Llorona, view.IsLloronaHaunt);
            Assert.AreEqual(scenario == Leviathan, view.IsLeviathanHaunt);
            Assert.AreEqual(scenario == Hunter, view.IsHunterHaunt);
            Assert.AreEqual(scenario == Darkness, view.IsDarknessHaunt);
            Assert.AreEqual(scenario == Pharaoh, view.IsPharaohHaunt);
            Assert.AreEqual(scenario == Mech, view.IsMechHaunt);
            Assert.AreEqual(scenario == Hanged, view.IsHangedHaunt);
            Assert.AreEqual(scenario == Kraken, view.IsKrakenHaunt);
            Assert.AreEqual(scenario == Shoggoth, view.IsShoggothHaunt);
            Assert.AreEqual(scenario == Moult || scenario == MoultSolo, view.IsMoultHaunt);
            Assert.AreEqual(scenario == Camazotz, view.IsCamazotzHaunt);
            Assert.AreEqual(scenario == StarSpawn, view.IsStarSpawnHaunt);
            Assert.AreEqual(scenario == Lamp, view.IsLampHaunt);
            Assert.AreEqual(scenario == DeepOne, view.IsDeepOneHaunt);
            Assert.AreEqual(scenario == Mimic, view.IsMimicHaunt);
            Assert.AreEqual(scenario == Spitter, view.IsSpitterHaunt);
            Assert.AreEqual(scenario == CrimsonJack, view.IsCrimsonJackHaunt);
            Assert.AreEqual(scenario == Scarecrow, view.IsScarecrowHaunt);
            Assert.AreEqual(view.IsDeepOneHaunt, DeepOneArLogic.Parse(frame, "p1", true).active);
            Assert.AreEqual(view.IsMimicHaunt, MimicArLogic.Parse(frame, "p1", true).active);
            Assert.AreEqual(view.IsSpitterHaunt, SpitterArLogic.Parse(frame, "p1", true).active);
            Assert.AreEqual(view.IsCrimsonJackHaunt, CrimsonJackArLogic.Parse(frame, "p1", true).active);
            Assert.AreEqual(view.IsScarecrowHaunt, ScarecrowArLogic.Parse(frame, "p1", true).active);
            Assert.AreEqual(view.IsStarSpawnHaunt, StarSpawnArLogic.Parse(frame, "p1", true).active);
            Assert.AreEqual(view.IsLampHaunt, LampArLogic.Parse(frame, "p1", true).active);
            Assert.AreEqual(view.IsGuardianHaunt, GuardianWakesLogic.Parse(frame).active);
            Assert.AreEqual(view.IsFloodHaunt, FloodArLogic.Parse(frame, "p1", true).isFlood);
            Assert.AreEqual(view.IsBruteHaunt, BruteLogic.Parse(frame, "p1", true).IsBrute);
            Assert.AreEqual(view.IsSageHaunt, SageArLogic.Parse(frame, "p1", true).IsSage);
            Assert.AreEqual(view.IsLloronaHaunt, LloronaArLogic.Parse(frame, "p1", true).IsLlorona);
            Assert.AreEqual(view.IsLeviathanHaunt, LeviathanArLogic.Parse(frame, "p1", true).IsLeviathan);
            Assert.AreEqual(view.IsHunterHaunt, HunterArLogic.Parse(frame, "p1", true).IsHunter);
            Assert.AreEqual(view.IsDarknessHaunt, DarknessArLogic.Parse(frame, "p1", true).IsDarkness);
            Assert.AreEqual(view.IsPharaohHaunt, PharaohArLogic.Parse(frame, "p1", true).IsPharaoh);
            Assert.AreEqual(view.IsMechHaunt, MechArLogic.Parse(frame, "p1", true).IsMech);
            Assert.AreEqual(view.IsHangedHaunt, HangedArLogic.Parse(frame, "p1", true).IsHanged);
            Assert.AreEqual(view.IsKrakenHaunt, KrakenArLogic.Parse(frame, "p1", true).IsKraken);
            Assert.AreEqual(view.IsShoggothHaunt, ShoggothArLogic.Parse(frame, "p1", true).IsShoggoth);
            Assert.AreEqual(view.IsMoultHaunt, MoultArLogic.Parse(frame, "p1", true).IsMoult);
            Assert.AreEqual(view.IsCamazotzHaunt, CamazotzArLogic.Parse(frame, "p1", true).IsCamazotz);
        }

        [TestCase("minotaur", false)]
        [TestCase("H6-01.dracula", true)]
        [TestCase("H3-01.the-queen", true)]
        [TestCase("H10-01.talos", true)]
        [TestCase("H8-01.golem-wipe", true)]
        [TestCase("H4-03.drowned-seal", true)]
        [TestCase("H0-03.humming-clown", true)]
        [TestCase("H6-03.werewolf-restraint", true)]
        [TestCase("H5-03.cerberus-gate", true)]
        [TestCase("H9-02.fairy-vote", true)]
        [TestCase("H5-01.demon-banish", true)]
        [TestCase("H9-03.troll-toll", true)]
        public void EarlierScenariosKeepTheirRoutingAndIdleCadence(string scenario, bool hideBull)
        {
            var view = MinotaurClient.ParseSnapshot(Snapshot(scenario), 1, 0);
            Assert.IsFalse(view.IsWave13Haunt);
            Assert.AreEqual(hideBull, MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(view));
            Assert.AreEqual(1f, MinotaurClient.PoseHeartbeat(view, 1f));
        }

        [TestCase(Brute)]
        [TestCase(Sage)]
        [TestCase(Llorona)]
        [TestCase(Hunter)]
        [TestCase(Shoggoth)]
        public void StationarySamplesStayWithinTheHalfSecondContinuityWindow(string scenario)
        {
            var view = new MinotaurView { scenarioId = scenario };
            Assert.AreEqual(0.25f, MinotaurClient.PoseHeartbeat(view, 1f));
            Assert.AreEqual(0.15f, MinotaurClient.PoseHeartbeat(view, 0.15f));
        }

        [TestCase(Brute, Sage)]
        [TestCase(Sage, Sage)]
        public void EngineReplacementRebasesStoppedLobbyEvenWhenScenarioIsReused(string first, string second)
        {
            var state = new HauntStopState();
            var prior = MinotaurClient.ParseSnapshot(Snapshot(first, 2, 1), 4, 0);
            Assert.IsTrue(state.ApplySnapshot(null, prior, out _));
            state.Request("old-stop");
            var current = MinotaurClient.ParseSnapshot(Snapshot(second, 3, 0), 4, state.Generation);
            Assert.IsTrue(state.ApplySnapshot(prior, current, out var changed));
            Assert.IsTrue(changed);
            Assert.AreEqual(0, state.Generation);
            Assert.IsFalse(state.Stopped);
            Assert.IsFalse(state.ApplySnapshot(current, prior, out _), "a retired run cannot replace the active one");
            Assert.IsTrue(state.ApplyEvent(1, true));
            Assert.IsTrue(state.Stopped);
            Assert.IsFalse(state.ApplySnapshot(current, current, out _), "a delayed pre-stop frame must not unpause play");
            Assert.IsFalse(state.ApplyEvent(0, false));
            Assert.IsTrue(state.Stopped);
            Assert.IsTrue(state.ApplyEvent(1, false));
            Assert.IsFalse(state.Stopped);
        }

        [Test]
        public void OnlyTheMatchingRejectionCanClearAPendingLocalStop()
        {
            var state = new HauntStopState();
            var lobby = MinotaurClient.ParseSnapshot(Snapshot(Brute), 2, 0);
            state.Request("stop-a");
            Assert.IsTrue(state.ApplySnapshot(null, lobby, out _));
            Assert.IsTrue(state.Stopped, "a snapshot in flight cannot cancel a pending safety request");
            Assert.IsFalse(state.Reject(null));
            Assert.IsFalse(state.Reject("walk"));
            state.Request("stop-b");
            Assert.IsFalse(state.Reject("stop-a"));
            Assert.IsTrue(state.Stopped);
            Assert.IsTrue(state.Reject("stop-b"));
            Assert.IsFalse(state.Stopped);
            state.ApplyEvent(1, true);
            state.Request("already-stopped");
            state.Reject("already-stopped");
            Assert.IsTrue(state.Stopped, "a failed request cannot clear an authoritative stop");
        }

        [Test]
        public void RejoinAndLegacyScenarioReplacementAcceptTheNewHostsGeneration()
        {
            var state = new HauntStopState();
            var prior = MinotaurClient.ParseSnapshot(Snapshot(Brute, 0, 5), 3, 0);
            var next = MinotaurClient.ParseSnapshot(Snapshot(Flood, 0, 0), 3, 5);
            state.ApplySnapshot(null, prior, out _);
            Assert.IsTrue(state.ApplySnapshot(prior, next, out var changed));
            Assert.IsTrue(changed);
            Assert.AreEqual(0, state.Generation);
            state.ApplyEvent(7, true);
            state.Reset();
            Assert.IsTrue(state.ApplySnapshot(null, next, out _));
            Assert.IsFalse(state.Stopped);
            Assert.AreEqual(0, state.Generation);
        }
    }
}
#endif
