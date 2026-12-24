#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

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

        private static JObject OpenSeal()
        {
            var snap = Snapshot("R3");
            snap["at"] = 500;
            snap["you"]["nodeId"] = "high";
            snap["haunt"]["flood"]["sealOpen"] = true;
            return snap;
        }

        private static FloodArView ConfirmSeal(JObject snap)
        {
            snap["you"]["hold"] = JObject.Parse(
                "{'id':'seal2','kind':'flood-seal','nodeId':'high','remainingMs':900,'leaseExpiresAt':2000}");
            return Read(snap);
        }

        [TestCase(false), TestCase(true)]
        public void HostFreezePreservesTouchOrGazeAndRenewsTheSameSealOnThaw(bool gaze)
        {
            var snap = OpenSeal();
            var press = new FloodSealPress();
            press.Begin(Read(snap), gaze, gaze ? (int?)null : 7, 0f);
            var view = ConfirmSeal(snap);
            press.Observe(view, 0.1f);
            Assert.AreEqual(FloodHoldAction.Acknowledge, press.Next(view, 0.1f, false, false));
            press.Sent(FloodHoldAction.Acknowledge, 0.1f);
            Assert.AreEqual(FloodHoldAction.None, press.Next(view, 0.2f, false, false));
            snap["haunt"]["hostPaused"] = true;
            var frozen = Read(snap);
            press.Observe(frozen, 0.21f);
            Assert.IsFalse(press.ReleasePointer(7, true, true), "Hiding the control can synthesize an exit");
            Assert.IsFalse(press.ReleasePointer(8, false, true));
            Assert.AreEqual(FloodHoldAction.None, press.Next(frozen, 90f, true, true));
            Assert.AreEqual(gaze, press.GazeHeld);
            Assert.AreEqual(!gaze, press.TouchHeld);
            Assert.AreEqual("seal2", press.ChannelId);
            Assert.AreEqual(2000, frozen.leaseExpiresAt);
            Assert.AreEqual(900, frozen.holdRemainingMs);

            press.Observe(view, 90.1f);
            Assert.AreEqual(FloodHoldAction.Acknowledge, press.Next(view, 90.1f, false, false));
            Assert.AreEqual("seal2", press.ChannelId);
            press.Sent(FloodHoldAction.Acknowledge, 90.1f);
            snap["haunt"]["hostPaused"] = false;
            snap["you"]["hold"]["remainingMs"] = 0;
            view = Read(snap);
            press.Observe(view, 90.2f);
            Assert.AreEqual(FloodHoldAction.Finish, press.Next(view, 90.2f, false, false));
            press.Sent(FloodHoldAction.Finish, 90.2f);
            Assert.AreEqual(FloodHoldAction.None, press.Next(view, 91f, false, false));
        }

        [TestCase(false), TestCase(true)]
        public void RealReleaseWhileFrozenCancelsOnceOnThawEvenIfSealIsReady(bool gaze)
        {
            var snap = OpenSeal();
            var press = new FloodSealPress();
            press.Begin(Read(snap), gaze, gaze ? (int?)null : 7, 0f);
            press.Observe(ConfirmSeal(snap), 0.1f);
            snap["haunt"]["hostPaused"] = true;
            snap["you"]["hold"]["remainingMs"] = 0;
            var frozen = Read(snap);
            press.Observe(frozen, 0.2f);
            if (gaze) press.Release();
            else Assert.IsTrue(press.ReleasePointer(7, false, true));
            Assert.AreEqual(FloodHoldAction.None, press.Next(frozen, 40f, true, true));
            Assert.IsTrue(press.Released);
            snap["haunt"]["hostPaused"] = false;
            var resumed = Read(snap);
            press.Observe(resumed, 41f);
            Assert.AreEqual(FloodHoldAction.Cancel, press.Next(resumed, 41f, false, false));
            Assert.AreEqual("seal2", press.ChannelId);
            press.Sent(FloodHoldAction.Cancel, 41f);
            press.Observe(resumed, 42f);
            Assert.AreEqual(FloodHoldAction.None, press.Next(resumed, 42f, false, false));
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void ReleaseBeforeSealConfirmationSurvivesLongFreeze()
        {
            var snap = OpenSeal();
            var press = new FloodSealPress();
            press.Begin(Read(snap), false, 3, 0f);
            snap["haunt"]["hostPaused"] = true;
            press.Observe(Read(snap), 0.1f);
            Assert.IsTrue(press.ReleasePointer(3, false, true));
            snap["haunt"]["hostPaused"] = false;
            Assert.AreEqual(FloodHoldAction.None, press.Next(Read(snap), 45f, false, false));
            Assert.IsTrue(press.Pending);
            var confirmed = ConfirmSeal(snap);
            press.Observe(confirmed, 45.1f);
            Assert.AreEqual(FloodHoldAction.Cancel, press.Next(confirmed, 45.1f, false, false));
        }

        [TestCase("expired"), TestCase("generation"), TestCase("replaced"), TestCase("stopped")]
        public void ThawCannotReviveAnExpiredOrSupersededSeal(string reason)
        {
            var snap = OpenSeal();
            var press = new FloodSealPress();
            press.Begin(Read(snap), false, 1, 0f);
            snap["haunt"]["hostPaused"] = true;
            press.Observe(ConfirmSeal(snap), 0.1f);
            snap["haunt"]["hostPaused"] = false;
            if (reason == "expired") snap["at"] = 2000;
            if (reason == "generation") snap["stopGeneration"] = 3;
            if (reason == "replaced") snap["you"]["hold"]["id"] = "new-seal";
            if (reason == "stopped") snap["stop"] = new JObject { ["stopped"] = true };
            var view = Read(snap);
            press.Observe(view, 20f);
            Assert.AreEqual(FloodHoldAction.None, press.Next(view, 20f, false, false));
            Assert.IsFalse(press.Active);
        }

        [TestCase(FloodHoldAction.Begin, false), TestCase(FloodHoldAction.Begin, true)]
        [TestCase(FloodHoldAction.Acknowledge, false), TestCase(FloodHoldAction.Acknowledge, true)]
        [TestCase(FloodHoldAction.Finish, false), TestCase(FloodHoldAction.Finish, true)]
        public void RejectedInFlightSealWaitsForThawAndRespectsRelease(FloodHoldAction action, bool release)
        {
            var snap = OpenSeal();
            var press = new FloodSealPress();
            var view = Read(snap);
            bool gaze = action == FloodHoldAction.Acknowledge;
            press.Begin(view, gaze, gaze ? (int?)null : 7, 0f, "begin");
            if (action != FloodHoldAction.Begin)
            {
                ConfirmSeal(snap);
                if (action == FloodHoldAction.Finish) snap["you"]["hold"]["remainingMs"] = 0;
                view = Read(snap);
                press.Observe(view, 0.1f);
                Assert.AreEqual(action, press.Next(view, 0.1f, false, false));
                press.Sent(action, 0.1f, "seal-command");
            }
            string id = action == FloodHoldAction.Begin ? "begin" : "seal-command";
            press.Reject("HOST_PAUSED", "unrelated", 0.15f);
            Assert.IsFalse(press.AwaitingSnapshot);
            Assert.AreEqual(action == FloodHoldAction.Finish, press.Finishing);
            press.Reject("HOST_PAUSED", id, 0.2f);
            Assert.IsTrue(press.AwaitingSnapshot);
            Assert.IsFalse(press.Finishing);
            Assert.AreEqual(FloodHoldAction.None, press.Next(view, 0.21f, false, false),
                "The pre-error snapshot still looks live");
            snap["haunt"]["hostPaused"] = true;
            var frozen = Read(snap);
            press.Observe(frozen, 0.3f);
            if (release)
            {
                if (gaze) press.Release();
                else Assert.IsTrue(press.ReleasePointer(7, false, true));
            }
            Assert.AreEqual(FloodHoldAction.None, press.Next(frozen, 30f, true, true));
            snap["haunt"]["hostPaused"] = false;
            var resumed = Read(snap);
            press.Observe(resumed, 31f);
            var retry = press.Next(resumed, 31f, false, false);
            if (release && action == FloodHoldAction.Begin)
            {
                Assert.AreEqual(FloodHoldAction.None, retry);
                Assert.IsFalse(press.Active, "A rejected begin never created a channel to cancel");
                return;
            }
            Assert.AreEqual(release ? FloodHoldAction.Cancel : action, retry);
            Assert.AreEqual(action == FloodHoldAction.Begin ? null : "seal2", press.ChannelId);
            press.Sent(retry, 31f, "retry");
            press.Reject("HOST_PAUSED", id, 31.01f);
            Assert.IsFalse(press.AwaitingSnapshot, "A stale error cannot freeze a newer command");
            Assert.AreEqual(FloodHoldAction.None, press.Next(resumed, 31.02f, false, false));
            if (release) Assert.IsFalse(press.Active);
        }

        [TestCase("HOST_PAUSED"), TestCase("HOLD_TOO_SHORT")]
        public void RejectedFinishRenewsUntilTheServerSaysReadyAgain(string code)
        {
            var snap = OpenSeal();
            var press = new FloodSealPress();
            press.Begin(Read(snap), true, null, 0f, "start");
            ConfirmSeal(snap);
            snap["you"]["hold"]["remainingMs"] = 0;
            var ready = Read(snap);
            press.Observe(ready, 0.1f);
            press.Sent(FloodHoldAction.Finish, 0.1f, "finish");
            press.Reject(code, "finish", 0.15f);
            Assert.AreEqual(FloodHoldAction.None, press.Next(ready, 0.2f, false, false));
            snap["you"]["hold"]["remainingMs"] = 120;
            var corrected = Read(snap);
            press.Observe(corrected, 0.3f);
            Assert.AreEqual(FloodHoldAction.Acknowledge, press.Next(corrected, 0.3f, false, false));
            press.Sent(FloodHoldAction.Acknowledge, 0.3f, "renew");
            press.Observe(ready, 0.42f);
            Assert.AreEqual(FloodHoldAction.Finish, press.Next(ready, 0.42f, false, false));
            Assert.AreEqual("seal2", press.ChannelId);
        }

        [TestCase(0f, 1f, 0f, -1f)]
        [TestCase(0.70710678f, 0.70710678f, -1f, 0f)]
        [TestCase(-0.70710678f, 0.70710678f, 1f, 0f)]
        [TestCase(1f, 0f, 0f, 1f)]
        public void CanonicalCameraLocksOnlyOnSealInFront(float y, float w, float xForward, float zForward)
        {
            var camera = new Vector3(3f, 1.25f, -2f);
            var rotation = new Quaternion(0f, y, 0f, w);
            var direction = new Vector3(xForward, 0f, zForward);
            var target = FloodArLogic.SealTarget(camera + direction - 0.65f * Vector3.up);
            var detector = new SpatialMotionDetector();
            var tracker = new GazeDwellTracker();
            var gaze = FloodArLogic.EvaluateSealGaze(detector, ref tracker, camera, rotation, target, 0.7f, true, false);
            Assert.IsTrue(gaze.locked);
            Assert.AreEqual(1f, gaze.distanceMeters, 0.0001f);
            var away = FloodArLogic.EvaluateSealGaze(detector, ref tracker, camera, rotation,
                camera - direction, 0.3f, false, true);
            Assert.IsFalse(away.inCone);
            Assert.IsTrue(away.cancelled);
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

        private static JObject ReviveWire(FloodArView view, bool gated = false, bool holding = false)
        {
            if (!FloodArLogic.TryReviveWire(view, gated, holding, out string type, out var payload)) return null;
            var frame = new JObject { ["type"] = type };
            payload?.Invoke(frame);
            return frame;
        }

        [Test]
        public void OpenSealAndAdjacentRescueAreIndependentChoicesUntilAChannelStarts()
        {
            var snap = OpenSeal();
            snap["you"]["nodeId"] = "mouth";
            snap["haunt"]["flood"]["highRoom"] = "mouth";
            snap["haunt"]["flood"]["sealNode"] = "mouth";
            snap["nodes"] = new JArray(Node("mouth", "Mouth", "spine"), Node("spine", "Spine", "mouth", "tail"),
                Node("tail", "Tail", "spine"));
            snap["players"] = JArray.Parse("[{'id':'p2','nodeId':'spine','connected':true,'downed':true}]");
            var view = Read(snap);
            Assert.IsTrue(FloodArLogic.CanBeginSeal(view, false));
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'revive','targetId':'p2'}"), ReviveWire(view)));
            Assert.IsNull(ReviveWire(view, holding: true));
            snap["you"]["hold"] = JObject.Parse("{'id':'c1','nodeId':'mouth','kind':'flood-seal'}");
            Assert.IsNull(ReviveWire(Read(snap)));
            snap["you"]["hold"] = null;
            snap["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p1','targetId':'p2'}]");
            view = Read(snap);
            Assert.IsFalse(FloodArLogic.CanBeginSeal(view, false));
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'cancelRevive'}"), ReviveWire(view)));
            Assert.IsNull(ReviveWire(view, gated: true));
            snap["haunt"]["revives"][0]["reviverId"] = "p3";
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'revive','targetId':'p2'}"), ReviveWire(Read(snap))));
            Assert.IsTrue(FloodArLogic.CanBeginSeal(Read(snap), false));
            snap["haunt"]["revives"] = null;
            snap["players"][0]["nodeId"] = "tail";
            Assert.IsNull(ReviveWire(Read(snap)));
            snap["players"][0]["nodeId"] = "mouth";
            Assert.IsNotNull(ReviveWire(Read(snap)));
            snap["players"][0]["connected"] = false;
            Assert.IsNull(ReviveWire(Read(snap)));
        }

        [Test]
        public void RescueRowAvoidsActionItemsWarningsAndSafetyAndDisappearsForShop()
        {
            var band = FloodArLogic.ReviveBand;
            Assert.IsFalse(band.Intersects(HauntArHudBands.ActionBand));
            Assert.IsFalse(band.Intersects(HauntArHudBands.PrivateStripBand));
            Assert.IsFalse(band.Intersects(FloodArLogic.ItemBand(true, true)));
            Assert.IsFalse(band.Intersects(FloodArLogic.ItemBand(true, false)));
            foreach (var other in HauntArHudBands.OccupiedByOthers(0.025f, 0.94f, false, false, true))
                Assert.IsFalse(band.Intersects(other));
            var snap = OpenSeal();
            snap["players"] = JArray.Parse("[{'id':'p2','nodeId':'lower','connected':true,'downed':true}]");
            foreach (string phase in new[] { "LOBBY", "PREP", "BREATHER_1", "BREATHER_2", "COMPLETE", "FAILED" })
            {
                snap["haunt"]["phase"] = phase;
                Assert.IsNull(ReviveWire(Read(snap)), phase);
            }
        }

        [TestCase("LOBBY"), TestCase("PREP")]
        public void MultiplayerGuidanceFitsBelowTheNotchBeforePlay(string phase)
        {
            var snap = Snapshot(phase);
            snap["haunt"]["soloHard"] = false;
            var band = HauntArHudBands.ResolveWave13Banner(0.94f, false, false);
            Assert.IsTrue(band.visible);
            StringAssert.Contains("The Flood", FloodArLogic.FormatStatusBanner(Read(snap)));
            foreach (var other in HauntArHudBands.OccupiedByOthers(0.025f, 0.94f, false))
                Assert.IsFalse(band.Intersects(other));
            Assert.IsFalse(band.Intersects(FloodArLogic.ItemBand(false, true)));
            Assert.IsFalse(band.Intersects(FloodArLogic.ItemBand(false, false)));
        }

        [TestCase(true, false), TestCase(false, true)]
        public void InvalidActiveLocalizationBlocksGameplayAndEndsAnExistingHold(bool validLocation, bool frameMatches)
        {
            Assert.IsFalse(FloodArLogic.LocalizationLost(false, true, false));
            Assert.IsFalse(FloodArLogic.LocalizationLost(true, false, false));
            Assert.IsTrue(FloodArLogic.LocalizationLost(true, false, false, false),
                "A paired but suspended tracker is waiting for a fresh localization");
            Assert.IsFalse(FloodArLogic.LocalizationLost(true, true, true));
            Assert.IsTrue(FloodArLogic.LocalizationLost(false, true, true, false), "An active tracker cannot act in a different room");
            bool lost = FloodArLogic.LocalizationLost(true, true, validLocation, frameMatches);
            Assert.IsTrue(lost);
            var snap = OpenSeal();
            snap["players"] = JArray.Parse("[{'id':'p2','nodeId':'lower','connected':true,'downed':true}]");
            snap["you"]["inventory"] = new JArray("bag");
            var view = Read(snap);
            Assert.IsTrue(FloodArLogic.CanBeginSeal(view, false));
            Assert.IsNotNull(ReviveWire(view));
            Assert.IsNotNull(ItemWire(view, false));
            Assert.IsFalse(FloodArLogic.CanBeginSeal(view, lost));
            Assert.IsNull(ReviveWire(view, lost));
            Assert.IsNull(ItemWire(view, false, lost));
            var press = new FloodSealPress();
            press.Begin(view, false, 7, 0f);
            view = ConfirmSeal(snap);
            press.Observe(view, 0.1f);
            Assert.AreEqual(FloodHoldAction.Cancel, press.Next(view, 0.2f, lost, false));
            snap["you"]["hold"] = null;
            snap["haunt"]["phase"] = "R2";
            snap["haunt"]["attacks"] = new JArray(Attack(Me, "high", 200));
            snap["haunt"]["enemies"] = new JArray(Enemy("a", "high"));
            snap["haunt"]["strikeTargets"] = new JArray("a");
            view = Read(snap);
            Assert.IsTrue(FloodArLogic.CanStrike(view, false));
            Assert.IsTrue(FloodArLogic.CanSidestep(view, false));
            Assert.IsFalse(FloodArLogic.CanStrike(view, lost));
            Assert.IsFalse(FloodArLogic.CanSidestep(view, lost));
        }

        private static JObject ItemWire(FloodArView view, bool pickup, bool gated = false)
        {
            if (!FloodArLogic.TryItemWire(view, gated, pickup, out var type, out var payload)) return null;
            var frame = new JObject { ["type"] = type };
            payload(frame);
            return frame;
        }

        [Test]
        public void SandbagsArePrivateToThisSessionAndIndependentOfSealAndWatchman()
        {
            var snap = Snapshot("R3");
            snap["players"] = JArray.Parse("[{'id':'p2','inventory':['other'],'nearbyItems':['foreign']}]");
            snap["haunt"]["nearbyItems"] = new JArray("public");
            snap["director"] = JObject.Parse("{'inventory':['secret']}");
            Assert.IsNull(ItemWire(Read(snap), true));
            Assert.IsNull(ItemWire(Read(snap), false));

            snap["you"]["inventory"] = JArray.Parse("[null,{},'','sandbag-1','sandbag-1']");
            snap["you"]["nearbyItems"] = JArray.Parse("[false,{},'  ','sandbag-1','sandbag-2']");
            Assert.IsNull(ItemWire(FloodArLogic.Parse(snap, "p2", true), true));
            Assert.IsNull(ItemWire(FloodArLogic.Parse(snap, Me, false), false));
            Warn(snap, "R3", 900, 1);
            var view = Read(snap);
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'pickupItem','itemId':'sandbag-2'}"), ItemWire(view, true)));
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'dropItem','itemId':'sandbag-1'}"), ItemWire(view, false)));
            StringAssert.DoesNotContain("sandbag-", FloodArLogic.FormatStatusBanner(view));
            StringAssert.DoesNotContain("sandbag-", FloodArLogic.FormatWarning(view));

            snap["you"]["nodeId"] = "high";
            snap["haunt"]["flood"]["sealOpen"] = true;
            snap["you"]["inventory"] = new JArray("sandbag-1", "sandbag-3");
            view = Read(snap);
            Assert.IsNull(ItemWire(view, true));
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'dropItem','itemId':'sandbag-1'}"), ItemWire(view, false)));
            Assert.IsTrue(FloodArLogic.CanBeginSeal(view, false));
        }

        [TestCase("PREP"), TestCase("R1"), TestCase("BREATHER_1"), TestCase("R2"), TestCase("BREATHER_2"), TestCase("R3")]
        public void SandbagTapsLeaveTheSealWarningAndShopClear(string phase)
        {
            var snap = Snapshot(phase);
            snap["you"]["inventory"] = new JArray("sandbag-2");
            snap["you"]["nearbyItems"] = new JArray("sandbag-1");
            var view = Read(snap);
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'pickupItem','itemId':'sandbag-1'}"), ItemWire(view, true)));
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse("{'type':'dropItem','itemId':'sandbag-2'}"), ItemWire(view, false)));
            bool playing = FloodArLogic.IsPlay(view);
            var take = FloodArLogic.ItemBand(playing, true);
            var drop = FloodArLogic.ItemBand(playing, false);
            Assert.IsFalse(take.Intersects(drop));
            foreach (var slot in new[] { take, drop })
            {
                Assert.GreaterOrEqual(slot.xMax - slot.xMin, 0.13f);
                Assert.GreaterOrEqual(slot.yMax - slot.yMin, 0.039f);
                foreach (var other in HauntArHudBands.OccupiedByOthers(0f, 0.94f, phase.StartsWith("BREATHER")))
                    Assert.IsFalse(slot.Intersects(other));
                if (!playing) continue;
                Assert.IsFalse(slot.Intersects(HauntArHudBands.ActionBand));
                Assert.IsFalse(slot.Intersects(HauntArHudBands.PrivateStripBand));
            }
        }

        [Test]
        public void SandbagsStopOnInterruptedOrBusySeatAndNeverSurviveAClosedPhase()
        {
            var snap = Snapshot("R3");
            snap["you"]["inventory"] = new JArray("sandbag-1");
            snap["you"]["nearbyItems"] = new JArray("sandbag-2");
            void Blocked(bool gated = false)
            {
                var view = Read(snap);
                Assert.IsNull(ItemWire(view, true, gated));
                Assert.IsNull(ItemWire(view, false, gated));
            }
            Blocked(true);
            snap["you"]["hold"] = JObject.Parse("{'id':'seal1','kind':'flood-seal','nodeId':'high'}");
            Blocked();
            snap["you"]["hold"] = null;
            snap["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p1','targetId':'p2'}]");
            Blocked();
            snap["haunt"]["revives"] = new JArray();
            snap["you"]["downed"] = true;
            Blocked();
            snap["you"]["downed"] = false;
            snap["you"]["trackingState"] = "lost";
            Blocked();
            snap["you"]["trackingState"] = "tracking";
            snap["you"]["connected"] = false;
            Blocked();
            snap["you"]["connected"] = true;
            snap["haunt"]["hostPaused"] = true;
            Blocked();
            snap["haunt"]["hostPaused"] = false;
            snap["stop"] = new JObject { ["stopped"] = true };
            Blocked();
            snap["stop"] = null;
            foreach (string phase in new[] { "LOBBY", "STOPPED", "FAILED", "COMPLETE", "unknown" })
            {
                snap["haunt"]["phase"] = phase;
                Blocked();
            }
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
