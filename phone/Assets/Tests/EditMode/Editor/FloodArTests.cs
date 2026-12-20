#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class FloodArTests
    {
        private const string Me = "p1";

        [Test]
        public void ScenarioAndSeatMustMatchCurrentJoinedSession()
        {
            var snap = Snapshot("R3");
            Warn(snap, "R3", 4200, seq: 3);
            Assert.IsFalse(FloodArLogic.Parse(null, Me, true).isFlood);
            Assert.IsFalse(FloodArLogic.Parse(snap, Me, false).isFlood);
            Assert.IsNull(FloodArLogic.Parse(snap, "p2", true).warning);
            Assert.IsNotNull(Read(snap).warning);
            snap["haunt"]["scenarioId"] = "H4-03.drowned-seal";
            Assert.IsFalse(Read(snap).isFlood);
        }

        [Test]
        public void WarningIsViewerLocalAndNeverPartOfPublicStatus()
        {
            var snap = Snapshot("R2");
            snap["haunt"]["flood"]["watchman"] = "p2";
            var foreign = new JObject { ["seq"] = 12, ["rise"] = Rise("R2", 4400, false) };
            snap["haunt"]["warning"] = foreign;
            snap["director"] = new JObject { ["warning"] = foreign.DeepClone() };
            Assert.IsEmpty(FloodArLogic.FormatWarning(Read(snap)));

            // A shared warning is server-authorized even when this seat is not the Watchman.
            Warn(snap, "R2", 1800, seq: 1, shared: true);
            var view = Read(snap);
            StringAssert.Contains("Water rises in Lower Gallery in 2s", FloodArLogic.FormatWarning(view));
            StringAssert.DoesNotContain("Lower Gallery", FloodArLogic.FormatStatusBanner(view));
            Assert.IsTrue(FloodArLogic.ShouldVibrate(view.warning, 0));
            Assert.IsFalse(FloodArLogic.ShouldVibrate(view.warning, 1));
            Assert.IsTrue(view.warning.shared);
            Assert.IsEmpty(FloodArLogic.FormatWarning(view, elapsedMs: 1800));
        }

        [Test]
        public void PromotionOrReconnectDoesNotBuzzWatchmanTwiceForSameSequence()
        {
            var snap = Snapshot("R3");
            Warn(snap, "R3", 5000, seq: 7);
            Assert.IsTrue(FloodArLogic.ShouldVibrate(Read(snap).warning, 6));
            Warn(snap, "R3", 900, seq: 7, shared: true);
            Assert.IsFalse(FloodArLogic.ShouldVibrate(Read(snap).warning, 7));
            Warn(snap, "R3", 5000, seq: 8);
            Assert.IsTrue(FloodArLogic.ShouldVibrate(Read(snap).warning, 7));
            snap["you"]["warning"]["rise"]["haptic"] = false;
            Assert.IsFalse(FloodArLogic.ShouldVibrate(Read(snap).warning, 7));
        }

        [Test]
        public void WarningExpiresAtImpactAndDoesNotCarryIntoBreather()
        {
            var snap = Snapshot("STOPPED");
            Warn(snap, "R2", 444, seq: 3);
            StringAssert.Contains("paused", FloodArLogic.FormatWarning(Read(snap), elapsedMs: 1000));
            snap["you"]["warning"]["rise"]["remainingMs"] = 0;
            Assert.IsNull(Read(snap).warning);

            Warn(snap, "R2", 444, seq: 3);
            snap["haunt"]["phase"] = "BREATHER_2";
            Assert.IsNull(Read(snap).warning);
        }

        [Test]
        public void CombatUsesLiveListedSwarmAndLocksDodgeToOwnNodeAndFinalHalfSecond()
        {
            var snap = Snapshot("R1");
            snap["haunt"]["enemies"] = new JArray(
                Enemy("a", "high"),
                Enemy("b", "hall"),
                Enemy("dead", "hall", false),
                Enemy("unlisted", "hall"));
            snap["haunt"]["strikeTargets"] = new JArray("a", "b", "dead");
            snap["haunt"]["attacks"] = new JArray(Attack("p2", "hall", 30), Attack(Me, "high", 200), Attack(Me, "hall", 501));
            var view = Read(snap);
            Assert.AreEqual("b", view.strikeTarget);
            Assert.AreEqual(3, view.enemiesAlive);
            Assert.IsTrue(FloodArLogic.CanStrike(view, false));
            Assert.AreEqual(501, view.incomingMs);
            Assert.IsFalse(FloodArLogic.CanSidestep(view, false));
            Assert.IsTrue(FloodArLogic.CanSidestep(view, false, elapsedMs: 1));
            Assert.IsFalse(FloodArLogic.CanSidestep(view, false, elapsedMs: 501));

            snap["haunt"]["attacks"][2]["hitInMs"] = 500;
            view = Read(snap);
            Assert.IsTrue(FloodArLogic.CanSidestep(view, false));
            Assert.IsFalse(FloodArLogic.CanSidestep(view, true));
            snap["haunt"]["phase"] = "R3";
            Assert.IsFalse(FloodArLogic.CanStrike(Read(snap), false));
        }

        [Test]
        public void RehearsalRequiresRiseAfterBothWavesAndBreatherChangesObjective()
        {
            var snap = Snapshot("R2");
            snap["haunt"]["wave"] = new JObject { ["index"] = 2, ["total"] = 2, ["remainingAlive"] = 0 };
            snap["haunt"]["roundRemainingMs"] = 15900;
            snap["haunt"]["flood"]["floodedNodes"] = new JArray(new JObject { ["nodeId"] = "hall", ["floodedAt"] = 100 });
            string status = FloodArLogic.FormatStatusBanner(Read(snap));
            StringAssert.Contains("Flooded room", status);
            StringAssert.Contains("rehearsal rise", status);
            StringAssert.Contains("16s", status);
            Assert.IsFalse(FloodArLogic.CanBeginSeal(Read(snap), false));

            snap["haunt"]["phase"] = "BREATHER_2";
            snap["haunt"]["roundRemainingMs"] = null;
            snap["haunt"]["breather"] = new JObject { ["remainingMs"] = 45000 };
            status = FloodArLogic.FormatStatusBanner(Read(snap));
            StringAssert.Contains("Upper Landing", status);
            StringAssert.Contains("45s", status);
        }

        [Test]
        public void EscapeGuidanceUsesAuthoritativeGraphAndPrefersDryPath()
        {
            var snap = Snapshot("R3");
            snap["nodes"] = new JArray(Node("hall", "Hall", "lower", "upper", "outside"),
                Node("lower", "Lower Gallery", "hall", "high"),
                Node("upper", "Upper Gallery", "hall", "high"),
                Node("high", "Upper Landing", "lower", "upper"), Node("outside", "Outside", "high"));
            snap["nodes"][4]["forbidden"] = true;
            snap["haunt"]["flood"]["floodedNodes"] = new JArray(new JObject { ["nodeId"] = "lower" });
            var view = Read(snap);
            Assert.AreEqual("upper", FloodArLogic.NextRoom(view));
            StringAssert.Contains("Upper Landing via Upper Gallery", FloodArLogic.FormatStatusBanner(view));

            ((JArray)snap["haunt"]["flood"]["floodedNodes"]).Add(new JObject { ["nodeId"] = "upper" });
            Assert.AreEqual("lower", FloodArLogic.NextRoom(Read(snap)));
        }

        [Test]
        public void SealStartsOnlyAfterFirstRiseAtAnchorAndAllowsRepairBeforeGather()
        {
            var snap = Snapshot("R3");
            var flood = snap["haunt"]["flood"];
            flood["sealOpen"] = true;
            flood["risesResolved"] = 1;
            flood["arrivals"] = new JObject { ["inside"] = 1, ["living"] = 2, ["required"] = 2 };
            Assert.IsFalse(FloodArLogic.CanBeginSeal(Read(snap), false));
            snap["you"]["nodeId"] = "high";
            flood["sealOpen"] = false;
            Assert.IsFalse(FloodArLogic.CanBeginSeal(Read(snap), false));
            flood["sealOpen"] = true;
            Assert.IsTrue(FloodArLogic.CanBeginSeal(Read(snap), false));
            flood["sealHp"] = 40;
            Assert.IsTrue(FloodArLogic.CanBeginSeal(Read(snap), false));
            flood["repair"] = new JObject { ["holderId"] = "p2", ["remainingMs"] = 1000, ["durationMs"] = 2000 };
            Assert.IsFalse(FloodArLogic.CanBeginSeal(Read(snap), false));
            flood["repair"] = null;
            flood["sealHp"] = 50;
            Assert.IsFalse(FloodArLogic.CanBeginSeal(Read(snap), false));
            StringAssert.Contains("1/2 inside", FloodArLogic.FormatStatusBanner(Read(snap)));
            flood["sealHp"] = 0;
            Assert.IsTrue(FloodArLogic.CanBeginSeal(Read(snap), false));
        }

        [Test]
        public void HoldUsesCurrentChannelAndServerRemainingTimeAndIsInterruptedByLostHold()
        {
            var snap = Snapshot("R3");
            snap["you"]["nodeId"] = "high";
            snap["haunt"]["flood"]["sealOpen"] = true;
            snap["haunt"]["flood"]["sealHp"] = 40;
            snap["you"]["hold"] = new JObject { ["id"] = "seal2", ["kind"] = FloodArLogic.SealKind,
                ["nodeId"] = "high", ["remainingMs"] = 900 };
            var holding = Read(snap);
            Assert.IsTrue(FloodArLogic.CanContinueSeal(holding, false, "seal2"));
            Assert.IsFalse(FloodArLogic.CanContinueSeal(holding, false, "seal1"));
            Assert.IsFalse(FloodArLogic.CanBeginSeal(holding, false));
            Assert.AreEqual(900, holding.holdRemainingMs);
            Assert.AreEqual(FloodHoldAction.Acknowledge, FloodArLogic.ResolveHoldAction(holding, false, "seal2", false, 1f, 1f));
            Assert.AreEqual(FloodHoldAction.None, FloodArLogic.ResolveHoldAction(holding, false, "seal2", false, 1f, 1.45f));
            Assert.AreEqual(FloodHoldAction.Cancel, FloodArLogic.ResolveHoldAction(holding, false, "seal1", false, 1f, 1f));
            snap["you"]["hold"]["remainingMs"] = 0;
            snap["haunt"]["flood"]["sealHp"] = 30;
            Assert.IsTrue(FloodArLogic.CanContinueSeal(Read(snap), false, "seal2"));
            Assert.AreEqual(0, Read(snap).holdRemainingMs);
            Assert.AreEqual(FloodHoldAction.Finish, FloodArLogic.ResolveHoldAction(Read(snap), false, "seal2", false, 2f, 3f));
            Assert.AreEqual(FloodHoldAction.None, FloodArLogic.ResolveHoldAction(Read(snap), false, "seal2", true, 2f, 3f));
            Assert.IsFalse(FloodArLogic.SealInterrupted(holding, Read(snap)));

            snap["haunt"]["hostPaused"] = true;
            Assert.IsFalse(FloodArLogic.CanContinueSeal(Read(snap), false, "seal2"));
            snap["haunt"]["hostPaused"] = false;
            snap["you"]["trackingState"] = "lost";
            Assert.IsFalse(FloodArLogic.CanContinueSeal(Read(snap), false, "seal2"));
            snap["you"]["hold"] = null;
            Assert.IsTrue(FloodArLogic.SealInterrupted(holding, Read(snap)));
            snap["stopGeneration"] = 3;
            Assert.IsFalse(FloodArLogic.SealInterrupted(holding, Read(snap)));
        }

        [Test]
        public void ReviveBusyAndTerminalSnapshotsCannotStartSeal()
        {
            var snap = Snapshot("R3");
            snap["you"]["nodeId"] = "high";
            snap["haunt"]["flood"]["sealOpen"] = true;
            snap["haunt"]["revives"] = new JArray(new JObject { ["reviverId"] = Me, ["targetId"] = "p2" });
            Assert.IsFalse(FloodArLogic.CanBeginSeal(Read(snap), false));
            snap["haunt"]["revives"] = new JArray();
            snap["haunt"]["phase"] = "FAILED";
            snap["haunt"]["outcome"] = "FLOOD_TIME_UP";
            Assert.IsFalse(FloodArLogic.CanBeginSeal(Read(snap), false));
            StringAssert.Contains("Time ran out", FloodArLogic.FormatStatusBanner(Read(snap)));
            snap["haunt"]["phase"] = "COMPLETE";
            snap["haunt"]["outcome"] = "FLOOD_HIGH_ROOM_SEALED";
            StringAssert.Contains("Escaped", FloodArLogic.FormatStatusBanner(Read(snap)));
        }

        private static FloodArView Read(JObject snapshot) => FloodArLogic.Parse(snapshot, Me, true);

        private static JObject Snapshot(string phase)
        {
            return new JObject
            {
                ["scenarioId"] = FloodArLogic.ScenarioId,
                ["stopGeneration"] = 2,
                ["you"] = new JObject { ["id"] = Me, ["nodeId"] = "hall", ["connected"] = true,
                    ["hp"] = 100, ["trackingState"] = "tracking" },
                ["nodes"] = new JArray(Node("hall", "Hall", "lower"), Node("lower", "Lower Gallery", "hall", "high"),
                    Node("high", "Upper Landing", "lower")),
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = FloodArLogic.ScenarioId,
                    ["phase"] = phase,
                    ["flood"] = new JObject { ["highRoom"] = "high", ["sealNode"] = "high",
                        ["sealHp"] = 0, ["sealMaxHp"] = 50, ["watchman"] = Me }
                }
            };
        }

        private static JObject Node(string id, string label, params string[] exits) =>
            new JObject { ["id"] = id, ["label"] = label, ["connections"] = new JArray(exits) };

        private static JObject Enemy(string id, string node, bool alive = true) =>
            new JObject { ["id"] = id, ["nodeId"] = node, ["alive"] = alive, ["kind"] = "swarm" };

        private static JObject Attack(string target, string node, int hitInMs) =>
            new JObject { ["targetId"] = target, ["nodeId"] = node, ["hitInMs"] = hitInMs };

        private static JObject Rise(string phase, int ms, bool shared) =>
            new JObject { ["phase"] = phase, ["target"] = "lower", ["remainingMs"] = ms, ["shared"] = shared,
                ["haptic"] = true, ["audible"] = false };

        private static void Warn(JObject snap, string phase, int ms, int seq, bool shared = false)
        {
            snap["you"]["warning"] = new JObject { ["seq"] = seq, ["rise"] = Rise(phase, ms, shared) };
        }
    }
}
#endif
