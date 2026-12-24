#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    [TestFixture]
    public sealed class SageArTests
    {
        [Test]
        public void FragmentReadsOnlySelfAndPreservesPublicRevealsAfterReset()
        {
            JObject snap = Snapshot("R2", "corner-b");
            snap["director"] = JObject.Parse("{'name':{'answer':['SECRET','SECRET','SECRET']}}");
            snap["players"] = JArray.Parse("[{'id':'p2','fragment':{'index':3,'text':'OTHER'}}]");
            snap["haunt"]["name"]["fragment"] = JObject.Parse("{'index':3,'text':'PUBLIC-BAIT'}");
            snap["haunt"]["name"]["revealed"] = JArray.Parse("['VEK',null,null]");
            Assert.IsNull(SageArLogic.Parse(snap).fragmentText);
            Assert.AreEqual(SageAction.None, SageArLogic.Fragment(SageArLogic.Parse(snap), false).action);

            snap["you"]["fragment"] = JObject.Parse("{'index':3,'text':'LOCAL'}");
            SageArView view = SageArLogic.Parse(snap);
            Assert.AreEqual("LOCAL", view.fragmentText);
            Assert.AreEqual("VEK", view.revealed[0]);
            Assert.AreEqual(0, view.nameProgress);
            StringAssert.DoesNotContain("LOCAL", SageArLogic.Status(view));
            view = SageArLogic.Parse(Snapshot("BREATHER_2", "corner-b"));
            Assert.IsNull(view.fragmentText);
            Assert.IsNull(view.revealed[0]);
        }

        [Test]
        public void FragmentBindsExactWireAndRejectsStalePressEvenAtSameNode()
        {
            JObject snap = Snapshot("R2", "hall");
            snap["you"]["fragment"] = JObject.Parse("{'index':1,'text':'VEK'}");
            SageArView practice = SageArLogic.Parse(snap);
            SageCommand pressed = SageArLogic.Fragment(practice, false);
            AssertWire(pressed, "{'type':'speakFragment','fragmentIndex':1,'attemptId':'name-r2-a1'}");
            Assert.IsTrue(SageArLogic.MatchesFragment(pressed, practice, false));

            snap["haunt"]["name"]["attemptId"] = "name-r2-a2";
            Assert.IsFalse(SageArLogic.MatchesFragment(pressed, SageArLogic.Parse(snap), false));
            snap["haunt"]["phase"] = "R3";
            snap["haunt"]["name"]["attemptId"] = "name-r3-a1";
            Assert.IsFalse(SageArLogic.MatchesFragment(pressed, SageArLogic.Parse(snap), false));
            snap["haunt"]["name"]["attemptId"] = null;
            Assert.AreEqual(SageAction.None, SageArLogic.Fragment(SageArLogic.Parse(snap), false).action);
        }

        [Test]
        public void FragmentOwnershipDuplicateAndCooldownGateTapButAheadIndexIsSent()
        {
            JObject snap = Snapshot("R3", "corner-b");
            snap["you"]["fragment"] = JObject.Parse("{'index':3,'text':'ZOL'}");
            snap["haunt"]["name"]["progress"] = 1;
            AssertWire(SageArLogic.Fragment(SageArLogic.Parse(snap), false),
                "{'type':'speakFragment','fragmentIndex':3,'attemptId':'name-r3-a1'}");

            snap["haunt"]["name"]["namerId"] = "p2";
            Assert.AreEqual(SageAction.None, SageArLogic.Fragment(SageArLogic.Parse(snap), false).action);
            snap["haunt"]["name"]["namerId"] = "p1";
            snap["haunt"]["name"]["cooldownRemainingMs"] = 3000;
            Assert.AreEqual(SageAction.None, SageArLogic.Fragment(SageArLogic.Parse(snap), false).action);
            snap["haunt"]["name"]["cooldownRemainingMs"] = 0;
            snap["haunt"]["name"]["progress"] = 3;
            Assert.AreEqual(SageAction.None, SageArLogic.Fragment(SageArLogic.Parse(snap), false).action);
        }

        [TestCase("R2", "placeWard")]
        [TestCase("R3", "beginWard")]
        public void OnlyTheCurrentNamerIsExcludedFromWardRoles(string phase, string verb)
        {
            var snap = Snapshot(phase, "tribute-door");
            snap["haunt"]["placements"]["required"] = new JArray("tribute-door");
            var name = snap["haunt"]["name"];
            name["progress"] = 1;
            name["namerId"] = "p1";
            Assert.IsNull(SageArLogic.Objective(SageArLogic.Parse(snap), false).ToWire());
            name["namerId"] = "p2";
            AssertWire(SageArLogic.Objective(SageArLogic.Parse(snap), false), "{'type':'" + verb + "'}");
            name["namerId"] = null;
            name["complete"] = true;
            name["progress"] = 3;
            AssertWire(SageArLogic.Objective(SageArLogic.Parse(snap), false), "{'type':'" + verb + "'}");
        }

        [Test]
        public void NamerCanContinueDefendAndCarryButCannotStartRescuesUntilRelease()
        {
            var snap = Snapshot("R3", "corner-a");
            var name = snap["haunt"]["name"];
            name["namerId"] = "p1";
            name["progress"] = 1;
            snap["you"]["fragment"] = JObject.Parse("{'index':2,'text':'MIV'}");
            snap["you"]["inventory"] = new JArray("off-04");
            snap["you"]["nearbyItems"] = new JArray("off-05");
            snap["haunt"]["strikeTargets"] = new JArray("imp-1");
            snap["haunt"]["attacks"] = JArray.Parse("[{'targetId':'p1','hitInMs':400}]");
            snap["players"] = JArray.Parse(@"[
                {'id':'p2','nodeId':'corner-a','connected':true,'stone':true},
                {'id':'p3','nodeId':'corner-a','connected':true,'downed':true}]");
            var view = SageArLogic.Parse(snap, "p1", true);
            var tap = SageArLogic.Fragment(view, false);
            AssertWire(tap, "{'type':'speakFragment','fragmentIndex':2,'attemptId':'name-r3-a1'}");
            AssertWire(SageArLogic.Combat(view, false, false), "{'type':'strike','targetId':'imp-1'}");
            AssertWire(SageArLogic.Combat(view, false, true), "{'type':'sidestep'}");
            AssertWire(SageArLogic.Item(view, false, true), "{'type':'pickupItem','itemId':'off-05'}");
            AssertWire(SageArLogic.Item(view, false, false), "{'type':'dropItem','itemId':'off-04'}");
            Assert.IsNull(SageArLogic.Objective(view, false).ToWire());
            Assert.IsNull(SageArLogic.Rescue(view, false).ToWire());

            name["attemptId"] = "name-r3-a2";
            name["namerId"] = null;
            name["progress"] = 0;
            view = SageArLogic.Parse(snap, "p1", true);
            Assert.IsFalse(SageArLogic.MatchesFragment(tap, view, false));
            AssertWire(SageArLogic.Objective(view, false), "{'type':'blessStone','targetId':'p2'}");
            AssertWire(SageArLogic.Rescue(view, false), "{'type':'revive','targetId':'p3'}");
        }

        [Test]
        public void PlacementRemainsAvailableAfterLastImpAndPlacedWardPersists()
        {
            JObject snap = Snapshot("R2", "tribute-door");
            snap["haunt"]["impCount"] = 0;
            snap["haunt"]["placements"] = JObject.Parse("{'required':['tribute-door','spine'],'placed':[]}");
            AssertWire(SageArLogic.Objective(SageArLogic.Parse(snap), false), "{'type':'placeWard'}");

            snap["haunt"]["placements"]["placed"] = new JArray("tribute-door");
            Assert.AreEqual(SageAction.None, SageArLogic.Objective(SageArLogic.Parse(snap), false).action);
            snap["haunt"]["phase"] = "R3";
            snap["haunt"]["wards"]["door"]["state"] = "placed";
            Assert.AreEqual(SageAction.None, SageArLogic.Objective(SageArLogic.Parse(snap), false).action);
            snap["you"]["nodeId"] = "spine";
            AssertWire(SageArLogic.Objective(SageArLogic.Parse(snap), false), "{'type':'beginWard'}");
        }

        [Test]
        public void BanishIgnoresWallTimeAndRequiresWardsAtFullCredit()
        {
            JObject snap = Snapshot("R3", "mouth");
            snap["haunt"]["name"]["complete"] = true;
            snap["haunt"]["wards"]["door"]["state"] = "placed";
            snap["haunt"]["wards"]["mirror"]["state"] = "held";
            AssertWire(SageArLogic.Objective(SageArLogic.Parse(snap), false), "{'type':'beginBanish'}");
            SelfHold(snap, "b1", "sage-banish", "mouth", 0);
            snap["haunt"]["banish"] = JObject.Parse("{'holderId':'p1','creditMs':1200,'durationMs':2000,'paused':true}");
            snap["haunt"]["wards"]["mirror"]["state"] = "open";
            SageArView paused = SageArLogic.Parse(snap);
            StringAssert.Contains("Banish paused 1200/2000 ms", SageArLogic.Status(paused));
            Assert.AreEqual(SageAction.None, SageArLogic.Finish(paused).action);

            snap["haunt"]["banish"]["creditMs"] = 2000;
            Assert.AreEqual(SageAction.None, SageArLogic.Finish(SageArLogic.Parse(snap)).action);
            snap["haunt"]["wards"]["mirror"]["state"] = "held";
            snap["haunt"]["banish"]["paused"] = false;
            snap["haunt"]["banish"]["creditMs"] = 1999;
            Assert.AreEqual(SageAction.None, SageArLogic.Finish(SageArLogic.Parse(snap)).action);
            snap["haunt"]["banish"]["creditMs"] = 2000;
            AssertWire(SageArLogic.Finish(SageArLogic.Parse(snap)), "{'type':'finishBanish','channelId':'b1'}");
        }

        [Test]
        public void TouchLeaseAcksFinishesOrCancelsUsingTheObservedChannel()
        {
            JObject snap = Snapshot("R2", "spine");
            snap["haunt"]["placements"] = JObject.Parse("{'required':['spine'],'placed':[]}");
            var press = new SageHoldPress();
            SageArView before = SageArLogic.Parse(snap);
            press.Begin(SageArLogic.Objective(before, false), before, 0);
            Assert.AreEqual(SageAction.None, press.Step(before, false, 0.1f).action);
            SelfHold(snap, "p1-place", "sage-place", "spine", 1900);
            AssertWire(press.Step(SageArLogic.Parse(snap), false, 0.1f), "{'type':'holdAck','channelId':'p1-place'}");
            Assert.AreEqual(SageAction.None, press.Step(SageArLogic.Parse(snap), false, 0.59f).action);
            AssertWire(press.Step(SageArLogic.Parse(snap), false, 0.61f), "{'type':'holdAck','channelId':'p1-place'}");
            snap["you"]["hold"]["remainingMs"] = 0;
            AssertWire(press.Step(SageArLogic.Parse(snap), false, 0.8f), "{'type':'finishPlaceWard','channelId':'p1-place'}");
            press.Release();
            AssertWire(press.Step(SageArLogic.Parse(snap), false, 0.9f), "{'type':'cancel','channelId':'p1-place'}");
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void WardReleaseIsExplicitAndEarlyReleaseNeverRenews()
        {
            JObject snap = Snapshot("R3", "spine");
            var press = new SageHoldPress();
            SageArView before = SageArLogic.Parse(snap);
            press.Begin(SageArLogic.Objective(before, false), before, 0);
            press.Release();
            Assert.AreEqual(SageAction.None, press.Step(before, false, 0.2f).action);
            SelfHold(snap, "w1", "sage-ward", "spine", 0);
            SageArView active = SageArLogic.Parse(snap);
            Assert.AreEqual(SageAction.None, SageArLogic.Finish(active).action);
            AssertWire(press.Step(active, false, 0.3f), "{'type':'finishWard','channelId':'w1'}");
        }

        [TestCase(false, false)]
        [TestCase(false, true)]
        [TestCase(true, false)]
        [TestCase(true, true)]
        public void FreezeKeepsOriginalWardOrBanishUntilThaw(bool banish, bool liftFinger)
        {
            string node = banish ? "mouth" : "spine";
            JObject snap = Snapshot("R3", node);
            if (banish)
            {
                snap["haunt"]["name"]["complete"] = true;
                snap["haunt"]["wards"]["door"]["state"] = "placed";
                snap["haunt"]["wards"]["mirror"]["state"] = "held";
            }
            var press = new SageHoldPress();
            var before = SageArLogic.Parse(snap);
            press.Begin(SageArLogic.Objective(before, false), before, 0);
            SelfHold(snap, "original", banish ? "sage-banish" : "sage-ward", node, 0);
            if (banish)
                snap["haunt"]["banish"] = JObject.Parse("{'holderId':'p1','creditMs':1200,'durationMs':2000,'paused':false}");
            var active = SageArLogic.Parse(snap);
            AssertWire(press.Step(active, false, 0.1f), "{'type':'holdAck','channelId':'original'}");

            // Client-level pause may precede the matching Sage snapshot.
            Assert.AreEqual(SageAction.None, press.Step(active, true, 0.2f, hostPaused: true).action);
            snap["haunt"]["hostPaused"] = true;
            var frozen = SageArLogic.Parse(snap);
            if (liftFinger) press.Release();
            Assert.AreEqual(SageAction.None, press.Step(frozen, true, 15f, visible: false).action);
            Assert.AreEqual(SageAction.None, press.Step(frozen, false, 90f).action);
            Assert.IsTrue(press.Active);

            snap["haunt"]["hostPaused"] = false;
            var resumed = SageArLogic.Parse(snap);
            if (liftFinger)
            {
                AssertWire(press.Step(resumed, false, 90.1f), "{'type':'cancel','channelId':'original'}");
                Assert.IsFalse(press.Active);
                Assert.AreEqual(SageAction.None, press.Step(resumed, false, 91f).action);
                return;
            }
            AssertWire(press.Step(resumed, false, 90.1f), "{'type':'holdAck','channelId':'original'}");
            Assert.AreEqual(SageAction.None, press.Step(resumed, false, 90.2f).action);
            if (banish)
            {
                Assert.AreEqual(1200, resumed.banishCreditMs);
                snap["haunt"]["banish"]["creditMs"] = 2000;
                AssertWire(press.Step(SageArLogic.Parse(snap), false, 90.3f), "{'type':'finishBanish','channelId':'original'}");
            }
            else
            {
                press.Release();
                AssertWire(press.Step(resumed, false, 90.3f), "{'type':'finishWard','channelId':'original'}");
            }
        }

        [Test]
        public void FreezeBeforeBeginReplyPausesTimeoutAndNeverAdoptsReplacement()
        {
            JObject snap = Snapshot("R3", "spine");
            var before = SageArLogic.Parse(snap);
            var press = new SageHoldPress();
            press.Begin(SageArLogic.Objective(before, false), before, 0);
            Assert.AreEqual(SageAction.None, press.Step(before, true, 30f, hostPaused: true).action);
            Assert.AreEqual(SageAction.None, press.Step(before, false, 31f).action);
            Assert.IsTrue(press.Active);
            SelfHold(snap, "first", "sage-ward", "spine", 0);
            AssertWire(press.Step(SageArLogic.Parse(snap), false, 31.1f), "{'type':'holdAck','channelId':'first'}");
            Assert.AreEqual(SageAction.None, press.Step(SageArLogic.Parse(snap), false, 32f, visible: false).action);
            Assert.IsTrue(press.Active);
            snap["haunt"]["hostPaused"] = true;
            Assert.AreEqual(SageAction.None, press.Step(SageArLogic.Parse(snap), true, 33f).action);
            press.Release();
            snap["haunt"]["hostPaused"] = false;
            snap["you"]["hold"]["id"] = "replacement";
            Assert.AreEqual(SageAction.None, press.Step(SageArLogic.Parse(snap), false, 40f).action);
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void HostPausedBeginRetriesTheOriginalObjectiveOnlyWhileStillHeld()
        {
            var snap = Snapshot("R3", "spine");
            var live = SageArLogic.Parse(snap);
            var begin = SageArLogic.Objective(live, false);
            var press = new SageHoldPress();
            press.Begin(begin, live, 0);
            press.RejectBegin("HOST_PAUSED");
            Assert.IsTrue(press.Active);
            Assert.AreEqual(SageAction.None, press.Step(live, false, 20f, hostPaused: true).action);
            Assert.IsTrue(begin.Matches(press.Step(live, false, 40f)));
            SelfHold(snap, "ward", "sage-ward", "spine", 0);
            AssertWire(press.Step(SageArLogic.Parse(snap), false, 40.1f), "{'type':'holdAck','channelId':'ward'}");

            press.Begin(begin, live, 0);
            press.RejectBegin("HOST_PAUSED");
            press.Release();
            Assert.AreEqual(SageAction.None, press.Step(live, false, 20f).action);
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void ActiveRoomWithoutValidLocationBlocksTapsAndInterruptsAnExistingHold()
        {
            Assert.IsFalse(SageArLogic.LocalizationLost(true, false, false));
            Assert.IsFalse(SageArLogic.LocalizationLost(false, true, false));
            Assert.IsFalse(SageArLogic.LocalizationLost(true, true, true));
            bool lost = SageArLogic.LocalizationLost(true, true, false);
            Assert.IsTrue(lost);
            var snap = Snapshot("R3", "spine");
            snap["you"]["inventory"] = new JArray("off-01");
            var view = SageArLogic.Parse(snap);
            Assert.AreEqual(SageAction.None, SageArLogic.Objective(view, lost).action);
            Assert.AreEqual(SageAction.None, SageArLogic.Item(view, lost, false).action);
            var press = new SageHoldPress();
            press.Begin(SageArLogic.Objective(view, false), view, 0);
            SelfHold(snap, "w1", "sage-ward", "spine", 0);
            AssertWire(press.Step(SageArLogic.Parse(snap), lost, 0.1f), "{'type':'cancel','channelId':'w1'}");
        }

        [TestCase("stone")]
        [TestCase("tracking")]
        [TestCase("move")]
        [TestCase("stop")]
        [TestCase("replacement")]
        public void InterruptsNeverRenewOrFinishAnOldOrReplacementHold(string reason)
        {
            JObject snap = Snapshot("R3", "spine");
            var press = new SageHoldPress();
            SageArView before = SageArLogic.Parse(snap);
            press.Begin(SageArLogic.Objective(before, false), before, 0);
            SelfHold(snap, "w1", "sage-ward", "spine", 0);
            Assert.AreEqual(SageAction.HoldAck, press.Step(SageArLogic.Parse(snap), false, 0.2f).action);
            if (reason == "stone") snap["you"]["stone"] = true;
            if (reason == "tracking") snap["you"]["trackingState"] = "lost";
            if (reason == "move") snap["you"]["nodeId"] = "hall";
            if (reason == "stop") snap["stopGeneration"] = 1;
            if (reason == "replacement") snap["you"]["hold"]["id"] = "w2";
            SageCommand result = press.Step(SageArLogic.Parse(snap), true, 0.8f);
            if (reason == "stone" || reason == "tracking" || reason == "move")
                AssertWire(result, "{'type':'cancel','channelId':'w1'}");
            else
                Assert.AreEqual(SageAction.None, result.action);
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void BlessUsesPersonalEncounterItemAndReviveUsesGraphAndBusyState()
        {
            JObject snap = Snapshot("R1", "hall");
            snap["players"] = JArray.Parse(@"[
                {'id':'p1','nodeId':'hall','connected':true,'stone':true},
                {'id':'p2','nodeId':'hall','connected':true,'stone':true},
                {'id':'p3','nodeId':'spine','connected':true,'downed':true},
                {'id':'p4','nodeId':'corner-b','connected':true,'downed':true}]");
            SageArView view = SageArLogic.Parse(snap);
            AssertWire(SageArLogic.Objective(view, false), "{'type':'blessStone','targetId':'p2'}");
            AssertWire(SageArLogic.Rescue(view, false), "{'type':'revive','targetId':'p3'}");
            SelfHold(snap, "bl1", "sage-bless", "hall", 0);
            AssertWire(SageArLogic.Finish(SageArLogic.Parse(snap)), "{'type':'finishBlessStone','channelId':'bl1'}");
            snap["you"]["hold"] = null;
            snap["you"]["bless"]["readyInMs"] = 10000;
            Assert.AreEqual(SageAction.None, SageArLogic.Objective(SageArLogic.Parse(snap), false).action);

            snap["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p4','targetId':'p3','remainingMs':900}]");
            AssertWire(SageArLogic.Rescue(SageArLogic.Parse(snap), false), "{'type':'revive','targetId':'p3'}");
            snap["haunt"]["revives"][0]["reviverId"] = "p1";
            view = SageArLogic.Parse(snap);
            AssertWire(SageArLogic.Rescue(view, false), "{'type':'cancelRevive'}");
            Assert.AreEqual(SageAction.None, SageArLogic.Combat(view, false, false).action);
        }

        [Test]
        public void HeldCancelReviveCannotStartTheNextTeammatesRevive()
        {
            var snap = Snapshot("R1", "hall");
            snap["players"] = JArray.Parse(@"[
                {'id':'p2','nodeId':'hall','connected':true,'downed':true},
                {'id':'p3','nodeId':'hall','connected':true,'downed':true}]");
            snap["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p1','targetId':'p2','remainingMs':1}]");
            var start = SageArLogic.Parse(snap);
            var cancel = SageArLogic.Rescue(start, false);
            var press = new SageTapPress();
            press.Begin(7, 2, start, cancel, cancel);
            Assert.AreEqual("p2", cancel.id);

            snap["players"][0]["downed"] = false;
            snap["haunt"]["revives"] = new JArray();
            var complete = SageArLogic.Parse(snap);
            var next = SageArLogic.Rescue(complete, false);
            AssertWire(next, "{'type':'revive','targetId':'p3'}");
            Assert.IsNull(press.Release(7, 2, complete, next).ToWire());

            // A rendered label that is already stale at pointer-down cannot arm a new command.
            press.Begin(7, 2, complete, cancel, next);
            Assert.IsNull(press.Release(7, 2, complete, next).ToWire());
        }

        [Test]
        public void RescueTapRequiresOriginalPointerTargetAndSession()
        {
            var snap = Snapshot("R1", "hall");
            snap["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p1','targetId':'p2','remainingMs':1000}]");
            var start = SageArLogic.Parse(snap);
            var cancel = SageArLogic.Rescue(start, false);
            var press = new SageTapPress();
            press.Begin(7, 2, start, cancel, cancel);
            snap["haunt"]["revives"][0]["remainingMs"] = 800;
            var ticking = SageArLogic.Parse(snap);
            var tickingCancel = SageArLogic.Rescue(ticking, false);
            Assert.IsNull(press.Release(8, 2, ticking, tickingCancel).ToWire());
            AssertWire(press.Release(7, 2, ticking, tickingCancel), "{'type':'cancelRevive'}");

            press.Begin(7, 2, start, cancel, cancel);
            Assert.IsNull(press.Release(7, 3, ticking, tickingCancel).ToWire());

            press.Begin(7, 2, start, cancel, cancel);
            snap["haunt"]["revives"][0]["targetId"] = "p3";
            var replacement = SageArLogic.Parse(snap);
            press.Revalidate(2, replacement, SageArLogic.Rescue(replacement, false));
            Assert.IsNull(press.Release(7, 2, ticking, tickingCancel).ToWire());
        }

        [TestCase(SageAction.Revive)]
        [TestCase(SageAction.Strike)]
        [TestCase(SageAction.SpeakFragment)]
        public void AChangedTapTargetDoesNotReceiveTheRelease(SageAction action)
        {
            var view = SageArLogic.Parse(Snapshot("R2", "hall"));
            var first = new SageCommand(action, "first", 1);
            var second = new SageCommand(action, "second", 1);
            var press = new SageTapPress();
            press.Begin(7, 2, view, first, first);
            Assert.AreEqual(SageAction.None, press.Release(7, 2, view, second).action);
            press.Begin(7, 2, view, first, first);
            Assert.IsTrue(first.Matches(press.Release(7, 2, view, first)));
        }

        [Test]
        public void TransformationIsSeparateFromDodgeableImpTell()
        {
            JObject snap = Snapshot("R1", "hall");
            snap["haunt"]["cast"] = JObject.Parse("{'castId':'cast-1','targetId':'p1','resolveInMs':500}");
            snap["haunt"]["strikeTargets"] = new JArray("imp-1", "sage");
            SageArView view = SageArLogic.Parse(snap);
            StringAssert.Contains("TRANSFORMATION ON YOU", SageArLogic.Status(view));
            Assert.AreEqual(SageAction.None, SageArLogic.Combat(view, false, true).action);
            AssertWire(SageArLogic.Combat(view, false, false), "{'type':'strike','targetId':'imp-1'}");

            snap["haunt"]["attacks"] = JArray.Parse("[{'id':'a1','creatureId':'imp-1','targetId':'p1','hitInMs':501}]");
            Assert.AreEqual(SageAction.None, SageArLogic.Combat(SageArLogic.Parse(snap), false, true).action);
            snap["haunt"]["attacks"][0]["hitInMs"] = 500;
            AssertWire(SageArLogic.Combat(SageArLogic.Parse(snap), false, true), "{'type':'sidestep'}");
            snap["you"]["stone"] = true;
            view = SageArLogic.Parse(snap);
            StringAssert.Contains("Tutorial thaw", SageArLogic.Status(view));
            Assert.AreEqual(SageAction.None, SageArLogic.Combat(view, false, true).action);

            snap["you"]["stone"] = false;
            snap["haunt"]["phase"] = "R3";
            snap["haunt"]["strikeTargets"] = new JArray("sage");
            AssertWire(SageArLogic.Combat(SageArLogic.Parse(snap), false, false), "{'type':'strike','targetId':'sage'}");
            snap["sage"]["suppressed"] = true;
            Assert.AreEqual(SageAction.None, SageArLogic.Combat(SageArLogic.Parse(snap), false, false).action);
        }

        [Test]
        public void UnknownAndMalformedSnapshotsDoNotEnableGameplay()
        {
            Assert.IsFalse(SageArLogic.Parse(null).IsSage);
            Assert.IsFalse(SageArLogic.Parse(JObject.Parse("{'scenarioId':3,'haunt':'bad'}")).IsSage);
            var view = SageArLogic.Parse(JObject.Parse("{'scenarioId':'H9-01.name-and-wards','you':[1],'haunt':3}"));
            Assert.IsTrue(view.IsSage);
            Assert.IsFalse(SageArLogic.CanAct(view, false));
        }

        [Test]
        public void ItemsReadOnlyCurrentSeatAndNeverConsumeBlessOrReplaceAnObjective()
        {
            var snap = Snapshot("R3", "spine");
            snap["players"] = JArray.Parse("[{'id':'p2','inventory':['other'],'nearbyItems':['foreign']}]");
            snap["haunt"]["nearbyItems"] = new JArray("public");
            snap["director"] = JObject.Parse("{'inventory':['secret']}");
            snap["you"]["bless"]["itemId"] = "bless-p1";
            var missing = SageArLogic.Parse(snap, "p1", true);
            Assert.IsNull(SageArLogic.Item(missing, false, true).ToWire());
            Assert.IsNull(SageArLogic.Item(missing, false, false).ToWire());

            snap["you"]["inventory"] = JArray.Parse("[null,{},'','off-08','off-08']");
            snap["you"]["nearbyItems"] = JArray.Parse("[false,{},'  ','off-08','off-09']");
            Assert.IsFalse(SageArLogic.Parse(snap, "p2", true).IsSage);
            Assert.IsFalse(SageArLogic.Parse(snap, "p1", false).IsSage);
            var view = SageArLogic.Parse(snap, "p1", true);
            AssertWire(SageArLogic.Item(view, false, true), "{'type':'pickupItem','itemId':'off-09'}");
            AssertWire(SageArLogic.Item(view, false, false), "{'type':'dropItem','itemId':'off-08'}");
            StringAssert.DoesNotContain("off-", SageArLogic.Status(view));

            snap["you"]["inventory"] = new JArray("off-01", "off-08");
            view = SageArLogic.Parse(snap, "p1", true);
            Assert.IsNull(SageArLogic.Item(view, false, true).ToWire());
            AssertWire(SageArLogic.Item(view, false, false), "{'type':'dropItem','itemId':'off-01'}");
            AssertWire(SageArLogic.Objective(view, false), "{'type':'beginWard'}");
            snap["players"][0]["nodeId"] = "spine";
            snap["players"][0]["stone"] = true;
            snap["players"][0]["connected"] = true;
            AssertWire(SageArLogic.Objective(SageArLogic.Parse(snap), false), "{'type':'blessStone','targetId':'p2'}");
        }

        [TestCase("LOBBY"), TestCase("PREP"), TestCase("BREATHER_1"), TestCase("BREATHER_2")]
        [TestCase("R1"), TestCase("R2"), TestCase("R3"), TestCase("STOPPED")]
        public void StatusBandClearsShopSafetyAndTouchRowsOnFlatAndNotchedPhones(string phase)
        {
            var view = SageArLogic.Parse(Snapshot(phase, "hall"));
            foreach (float top in new[] { 1f, 0.98f, 0.94f, 0.90f })
            foreach (bool paused in new[] { false, true })
            {
                bool safety = paused || phase == "STOPPED";
                bool breather = phase.StartsWith("BREATHER");
                var band = SageArLogic.StatusBand(view, top, paused);
                if (!band.visible)
                {
                    Assert.IsTrue(top < 1f && (safety || breather));
                    continue;
                }
                Assert.Greater(band.yMax, band.yMin);
                foreach (var other in HauntArHudBands.OccupiedByOthers(0.04f, top, breather, safetyOverlay: safety))
                    Assert.IsFalse(band.Intersects(other));
                Assert.IsFalse(band.Intersects(new HudBand(0.03f, 0.398f, 0.97f, 0.63f)));
                if (view.Play && !safety) Assert.GreaterOrEqual(band.yMax - band.yMin, 0.14f);
            }
        }

        [TestCase("LOBBY")]
        [TestCase("PREP")]
        public void LobbyAndPrepKeepStatusVisibleBelowTheNotch(string phase)
        {
            var view = SageArLogic.Parse(Snapshot(phase, "hall"));
            var band = SageArLogic.StatusBand(view, 0.94f, false);
            Assert.IsTrue(band.visible);
            Assert.LessOrEqual(band.yMax, 0.94f - HauntArHudBands.RecRowHeight);
        }

        [Test]
        public void LongLabelsCannotPushWarningsOffTheStatusBand()
        {
            var snap = Snapshot("R3", "hall");
            string label = "line\r\nbreak" + new string('x', 400);
            snap["haunt"]["name"]["revealed"] = new JArray(label, label, label);
            snap["haunt"]["name"]["nodes"] = new JArray(label, label, label);
            snap["haunt"]["cast"] = new JObject { ["targetId"] = label };
            snap["haunt"]["attacks"] = JArray.Parse("[{'id':'a1','creatureId':'imp-1','targetId':'p1','hitInMs':500}]");
            var view = SageArLogic.Parse(snap);
            string status = SageArLogic.Status(view);
            Assert.AreEqual(6, status.Split('\n').Length);
            Assert.IsFalse(status.Contains("\r"));
            StringAssert.Contains("IMP ATTACK · Sidestep now", status);
            StringAssert.Contains("…", status);
            Assert.AreEqual(label, view.revealed[0]);
            snap["haunt"]["hostPaused"] = true;
            Assert.IsFalse(SageArLogic.StatusBand(SageArLogic.Parse(snap), 0.94f, false).visible);
        }

        [TestCase("PREP"), TestCase("R1"), TestCase("BREATHER_1"), TestCase("R2"), TestCase("BREATHER_2"), TestCase("R3")]
        public void OfferingTapsFitBesideRequiredControlsAndClearTheShop(string phase)
        {
            var snap = Snapshot(phase, "hall");
            snap["you"]["inventory"] = new JArray("off-01");
            snap["you"]["nearbyItems"] = new JArray("off-02");
            var view = SageArLogic.Parse(snap);
            AssertWire(SageArLogic.Item(view, false, true), "{'type':'pickupItem','itemId':'off-02'}");
            AssertWire(SageArLogic.Item(view, false, false), "{'type':'dropItem','itemId':'off-01'}");
            var take = SageArLogic.ItemBand(view.Play, true);
            var drop = SageArLogic.ItemBand(view.Play, false);
            Assert.IsFalse(take.Intersects(drop));
            foreach (var slot in new[] { take, drop })
            {
                Assert.GreaterOrEqual(slot.xMax - slot.xMin, 0.13f);
                Assert.GreaterOrEqual(slot.yMax - slot.yMin, 0.039f);
                foreach (var other in HauntArHudBands.OccupiedByOthers(0f, 0.94f, phase.StartsWith("BREATHER")))
                    Assert.IsFalse(slot.Intersects(other));
                if (!view.Play) continue;
                Assert.IsFalse(slot.Intersects(new HudBand(0.03f, 0.0925f, 0.3225f, 0.2575f)));
                Assert.IsFalse(slot.Intersects(new HudBand(0.3375f, 0.149f, 0.63f, 0.2575f)));
            }
        }

        [Test]
        public void ItemsStopOnInterruptedOrBusySeatAndNeverSurviveAClosedPhase()
        {
            var snap = Snapshot("R3", "spine");
            snap["you"]["inventory"] = new JArray("off-08");
            snap["you"]["nearbyItems"] = new JArray("off-09");
            void Blocked(bool gated = false)
            {
                var view = SageArLogic.Parse(snap);
                Assert.IsNull(SageArLogic.Item(view, gated, true).ToWire());
                Assert.IsNull(SageArLogic.Item(view, gated, false).ToWire());
            }
            Blocked(true);
            SelfHold(snap, "w1", "sage-ward", "spine", 0);
            Blocked();
            snap["you"]["hold"] = null;
            snap["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p1','targetId':'p2'}]");
            Blocked();
            snap["haunt"]["revives"] = new JArray();
            foreach (string key in new[] { "stone", "downed" })
            {
                snap["you"][key] = true;
                Blocked();
                snap["you"][key] = false;
            }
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

        private static JObject Snapshot(string phase, string node)
        {
            var snap = JObject.Parse(@"{
                'scenarioId':'H9-01.name-and-wards', 'stopGeneration':0,
                'you':{'id':'p1','nodeId':'hall','connected':true,'trackingState':'tracking','bless':{'readyInMs':0}},
                'sage':{'nodeId':'mouth','suppressed':false},
                'nodes':[{'id':'hall','connections':['spine']}],
                'haunt':{
                    'phase':'R1','name':{'progress':0},
                    'wards':{'door':{'nodeId':'tribute-door','state':'open'},'mirror':{'nodeId':'spine','state':'open'}},
                    'placements':{'required':[],'placed':[]},'cast':null,'attacks':[],'revives':[]
                }
            }");
            snap["haunt"]["phase"] = phase;
            snap["haunt"]["name"]["attemptId"] = phase == "R3" ? "name-r3-a1" : "name-r2-a1";
            snap["you"]["nodeId"] = node;
            return snap;
        }

        private static void SelfHold(JObject snap, string id, string kind, string node, int remainingMs)
        {
            snap["you"]["hold"] = new JObject
            {
                ["id"] = id, ["kind"] = kind, ["nodeId"] = node, ["remainingMs"] = remainingMs
            };
        }

        private static void AssertWire(SageCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
