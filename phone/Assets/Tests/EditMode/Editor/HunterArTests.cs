#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H3-02 Hunter phone presenter. Frames come from <see cref="HunterHostFrames"/>: real per-seat snapshots recorded from the
    /// Track A unified host. A test that needs a state no recorded run reaches changes one field of a real frame and says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class HunterArTests
    {
        // ------------------------------------------------------------------ solo, lobby, breathers

        [Test]
        public void SoloImpossibleIsDeclaredBeforeStartAndClearsWithASecondSeat()
        {
            var solo = View(HunterHostFrames.LobbySolo);
            Assert.IsTrue(solo.IsHunter);
            Assert.IsTrue(solo.soloImpossible);
            StringAssert.Contains("Solo: impossible", HunterArLogic.Status(solo));
            var duo = View(HunterHostFrames.LobbyDuo);
            Assert.IsFalse(duo.soloImpossible);
            StringAssert.DoesNotContain("impossible", HunterArLogic.Status(duo));
            StringAssert.Contains("Solo: impossible", HunterArLogic.ErrorText("SOLO_IMPOSSIBLE"));
            StringAssert.Contains("Keep moving", HunterArLogic.Status(View(HunterHostFrames.Breather)));
        }

        // ------------------------------------------------------------------ items

        [Test]
        public void TheSpentThrowableIsPickedUpInPrepAndThrownOnlyAtAnUnstunnedHatchlingInReach()
        {
            AssertWire(HunterArLogic.Item(View(HunterHostFrames.Prep), false, true), "{'type':'pickupItem','itemId':'throwable-1'}");
            Assert.IsNull(HunterArLogic.Item(View(HunterHostFrames.Prep), false, false).ToWire(), "nothing is thrown in PREP");
            var carrying = View(HunterHostFrames.R1Throwable);
            AssertWire(HunterArLogic.Item(carrying, false, false),
                "{'type':'useItem','itemId':'throwable-1','targetId':'hatchling-001'}");
            Assert.IsNull(HunterArLogic.Item(carrying, true, false).ToWire());
            var stunned = View(Edit(HunterHostFrames.R1Throwable, f => f["haunt"]["enemies"][0]["stunnedMs"] = 900));
            Assert.IsNull(HunterArLogic.Item(stunned, false, false).ToWire());
            var full = View(Edit(HunterHostFrames.Prep, f => f["you"]["inventory"] = new JArray("a", "b")));
            Assert.IsNull(HunterArLogic.Item(full, false, true).ToWire());
        }

        // ------------------------------------------------------------------ mirror, cold clock, reveal

        [Test]
        public void TheColdMirrorCountsDownThenHolds()
        {
            var cold = View(HunterHostFrames.R3Cold);
            Assert.Greater(cold.mirrorOpensInMs, 0);
            Assert.IsNull(HunterArLogic.Mirror(cold, false).ToWire());
            string label = HunterArLogic.MirrorLabel(cold, false, out bool enabled);
            Assert.AreEqual($"Mirror cold · {(cold.mirrorOpensInMs + 999) / 1000}s", label);
            Assert.IsFalse(enabled);
            StringAssert.Contains("Mirror cold · opens in", HunterArLogic.Status(cold));
            var ready = View(HunterHostFrames.R3Ready);
            AssertWire(HunterArLogic.Mirror(ready, false), "{'type':'beginMirror'}");
            Assert.IsNull(HunterArLogic.MirrorLabel(View(HunterHostFrames.R1), false, out _));
            var away = View(Edit(HunterHostFrames.R3Ready, f => f["you"]["nodeId"] = "hall"));
            Assert.IsNull(HunterArLogic.MirrorLabel(away, false, out _));
        }

        [Test]
        public void TheHuntersNodeExistsOnlyWhileTheMirrorRevealsIt()
        {
            var hidden = View(HunterHostFrames.R2Arrived);
            Assert.IsTrue(hidden.hunterPresent);
            Assert.IsNull(hidden.hunterNode);
            Assert.IsNull(hidden.revealId);
            StringAssert.Contains("hidden", HunterArLogic.Status(hidden));
            // Edit: a stray node on an unrevealed hunter is never taken.
            Assert.IsNull(View(Edit(HunterHostFrames.R2Arrived, f => f["haunt"]["hunter"]["nodeId"] = "corner-a")).hunterNode);
            var shown = View(HunterHostFrames.R2Revealed);
            Assert.AreEqual("spine", shown.hunterNode);
            Assert.AreEqual("reveal-1", shown.revealId);
            Assert.AreEqual("p1", shown.mirrorHolderId);
            StringAssert.Contains("REVEALED at spine · mirror: Mirror", HunterArLogic.Status(shown));
        }

        [Test]
        public void TheOneHunterButtonTagsFromMouthOrStrikesToPin()
        {
            AssertWire(HunterArLogic.AtHunter(View(HunterHostFrames.R2Revealed), false), "{'type':'tagHunter','revealId':'reveal-1'}");
            AssertWire(HunterArLogic.AtHunter(View(HunterHostFrames.RevealedUnpinned), false), "{'type':'strike','targetId':'hunter'}");
            AssertWire(HunterArLogic.AtHunter(View(HunterHostFrames.PinnedTag), false), "{'type':'tagHunter','revealId':'reveal-2'}");
            StringAssert.Contains("tags 0/3", HunterArLogic.Status(View(HunterHostFrames.PinnedTag)));
            StringAssert.Contains("tags 2/3", HunterArLogic.Status(View(HunterHostFrames.PinnedTwoTags)));
            // The mirror holder never gets it, and never gets the mirror button's twin in the same band.
            Assert.IsNull(HunterArLogic.AtHunter(View(HunterHostFrames.MirrorHeld), false).ToWire());
            Assert.IsNull(HunterArLogic.MirrorLabel(View(HunterHostFrames.PinnedTag), false, out _));
            // Edit: practice landed, tag cooling down, hunter two rooms away.
            Assert.IsNull(HunterArLogic.AtHunter(View(Edit(HunterHostFrames.R2Revealed,
                f => f["haunt"]["hunter"]["practiceTagged"] = true)), false).ToWire());
            Assert.IsNull(HunterArLogic.AtHunter(View(Edit(HunterHostFrames.PinnedTag, f => f["you"]["tagReadyInMs"] = 400)), false).ToWire());
            Assert.IsNull(HunterArLogic.AtHunter(View(Edit(HunterHostFrames.PinnedTag,
                f => f["haunt"]["hunter"]["nodeId"] = "hall")), false).ToWire());
        }

        // ------------------------------------------------------------------ the freeze beam

        [Test]
        public void TheFreezeBeamSaysDoNotStandStillAndOffersNoSidestep()
        {
            var view = View(HunterHostFrames.BeamOnMe);
            Assert.AreEqual(3000, view.beamMs);
            Assert.AreEqual(-1, view.incomingMs);
            Assert.IsNull(HunterArLogic.Combat(view, false, true).ToWire());
            string alert = HunterArLogic.BeamAlert(view);
            StringAssert.StartsWith("DO NOT STAND STILL", alert);
            StringAssert.Contains("3s", alert);
            StringAssert.Contains("WALK OR SWAY", alert);
            var cues = new List<string>();
            Assert.AreEqual(1, HunterArLogic.FreshWindups(new HashSet<string>(), view, cues));
            Assert.AreEqual("FREEZE BEAM · DO NOT STAND STILL", cues[0]);
            Assert.IsNull(HunterArLogic.BeamAlert(View(HunterHostFrames.R1)));
            // Edit: the same beam aimed at a teammate is a callout, not this phone's alarm.
            var mate = View(Edit(HunterHostFrames.BeamOnMe, f => f["haunt"]["attacks"][0]["targetId"] = "p2"));
            Assert.IsNull(HunterArLogic.BeamAlert(mate));
            cues.Clear();
            HunterArLogic.FreshWindups(new HashSet<string>(), mate, cues);
            StringAssert.Contains("tell them to move", cues[0]);
        }

        [Test]
        public void SidestepOpensInTheLastHalfSecondAndWindupsAreAnnouncedOnce()
        {
            var early = View(HunterHostFrames.MeleeTell);
            Assert.AreEqual(1000, early.incomingMs);
            Assert.IsNull(HunterArLogic.Combat(early, false, true).ToWire());
            var due = View(Edit(HunterHostFrames.MeleeTell, f => f["haunt"]["attacks"][0]["hitInMs"] = 400));
            AssertWire(HunterArLogic.Combat(due, false, true), "{'type':'sidestep'}");
            var seen = new HashSet<string>();
            var cues = new List<string>();
            Assert.AreEqual(2, HunterArLogic.FreshWindups(seen, early, cues));
            Assert.AreEqual(0, HunterArLogic.FreshWindups(seen, early, cues));
        }

        // ------------------------------------------------------------------ frozen and thaw

        [Test]
        public void AFrozenSeatCanDoNothingAndSeesItsThaw()
        {
            var frozen = View(HunterHostFrames.Frozen);
            Assert.IsTrue(frozen.frozen);
            Assert.IsFalse(frozen.able);
            Assert.IsNull(HunterArLogic.Combat(frozen, false, false).ToWire());
            Assert.IsNull(HunterArLogic.Item(frozen, false, true).ToWire());
            StringAssert.Contains("FROZEN · a teammate in your room must thaw you", HunterArLogic.Status(frozen));
            StringAssert.Contains("is thawing you · 2s", HunterArLogic.Status(View(HunterHostFrames.BeingThawed)));
        }

        [Test]
        public void ATeammateTakesTheFreezeIdFromTheRosterInTheSameRoomOnly()
        {
            var view = View(HunterHostFrames.TeammateFrozen);
            AssertWire(HunterArLogic.Thaw(view, false), "{'type':'beginThaw','targetId':'p1','freezeId':'freeze-1'}");
            StringAssert.Contains("is frozen in hall · thaw them there", HunterArLogic.Status(view));
            Assert.IsNull(HunterArLogic.Thaw(View(Edit(HunterHostFrames.TeammateFrozen, f => f["you"]["nodeId"] = "corner-a")), false).ToWire());
            // Already being thawed: no second thaw is offered, and the hold names its target.
            var holding = View(HunterHostFrames.ThawHold);
            Assert.IsNull(holding.thawTarget);
            Assert.AreEqual("p1", holding.holdTarget);
            StringAssert.Contains("Thawing Still · 2s", HunterArLogic.Status(holding));
        }

        // ------------------------------------------------------------------ holds

        [Test]
        public void AThawIsRenewedEveryHalfSecondAndFinishedOnlyWhenTheHostSaysSo()
        {
            var before = View(HunterHostFrames.TeammateFrozen);
            var holding = View(HunterHostFrames.ThawHold);
            var press = new HunterHoldPress();
            press.Begin(HunterArLogic.Thaw(before, false), before, 10f);
            AssertWire(press.Step(holding, false, 10.1f), "{'type':'holdAck','channelId':'hold-1'}");
            Assert.IsNull(press.Step(holding, false, 10.3f).ToWire());
            AssertWire(press.Step(holding, false, 10.6f), "{'type':'holdAck','channelId':'hold-1'}");
            var done = View(Edit(HunterHostFrames.ThawHold, f => f["you"]["hold"]["remainingMs"] = 0));
            AssertWire(press.Step(done, false, 10.7f), "{'type':'finishThaw','channelId':'hold-1'}");
            press.Release();
            AssertWire(press.Step(done, false, 10.8f), "{'type':'finishThaw','channelId':'hold-1'}");
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void TheMirrorIsOpenEndedAndReleaseOrInterruptionCancels()
        {
            var ready = View(HunterHostFrames.R3Ready);
            var held = View(HunterHostFrames.MirrorHeld);
            var press = new HunterHoldPress();
            press.Begin(HunterArLogic.Mirror(ready, false), ready, 0f);
            AssertWire(press.Step(held, false, 0.1f), "{'type':'holdAck','channelId':'hold-2'}");
            Assert.IsNull(HunterArLogic.Finish(held).ToWire(), "remainingMs 0 never finishes a mirror");
            press.Release();
            AssertWire(press.Step(held, false, 0.2f), "{'type':'cancel','channelId':'hold-2'}");

            press.Begin(HunterArLogic.Mirror(ready, false), ready, 1f);
            press.Step(held, false, 1.1f);
            AssertWire(press.Step(held, true, 1.2f), "{'type':'cancel','channelId':'hold-2'}");

            // A hold the host dropped ends silently: nothing stale is sent for it.
            press.Begin(HunterArLogic.Mirror(ready, false), ready, 2f);
            press.Step(held, false, 2.1f);
            Assert.IsNull(press.Step(ready, false, 2.2f).ToWire());
            Assert.IsFalse(press.Active);
            Assert.IsTrue(HunterArLogic.DropsHold("FROZEN"));
        }

        // ------------------------------------------------------------------ revive, taps, wire

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(HunterHostFrames.TeammateDowned, f =>
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p1','remainingMs':900}]")));
            AssertWire(HunterArLogic.Rescue(view, false), "{'type':'revive','targetId':'p1'}");
        }

        [Test]
        public void ReviveAndItsCancel()
        {
            AssertWire(HunterArLogic.Rescue(View(HunterHostFrames.TeammateDowned), false), "{'type':'revive','targetId':'p1'}");
            var reviving = View(HunterHostFrames.Reviving);
            AssertWire(HunterArLogic.Rescue(reviving, false), "{'type':'cancelRevive'}");
            StringAssert.Contains("Reviving Ash", HunterArLogic.Status(reviving));
            StringAssert.Contains("DOWNED", HunterArLogic.Status(View(HunterHostFrames.Downed)));
        }

        [Test]
        public void ATagBindsToTheRevealOnScreen()
        {
            var at = View(HunterHostFrames.PinnedTag);
            var shown = HunterArLogic.AtHunter(at, false);
            var next = View(Edit(HunterHostFrames.PinnedTag, f => f["haunt"]["hunter"]["revealId"] = "reveal-3"));
            var press = new HunterTapPress();
            press.Begin(5, 1, at, shown, shown);
            press.Revalidate(1, next, HunterArLogic.AtHunter(next, false));
            Assert.IsNull(press.Release(5, 1, next, HunterArLogic.AtHunter(next, false)).ToWire());
            press.Begin(5, 1, at, shown, shown);
            AssertWire(press.Release(5, 1, at, shown), "{'type':'tagHunter','revealId':'reveal-2'}");
        }

        [Test]
        public void NoVerbCanClaimStillnessPoseDamageOrTime()
        {
            foreach (HunterAction action in Enum.GetValues(typeof(HunterAction)))
            {
                var wire = new HunterCommand(action, "a", "b").ToWire();
                if (action == HunterAction.None) { Assert.IsNull(wire); continue; }
                StringAssert.DoesNotContain("report", (string)wire["type"]);
                foreach (var field in wire.Properties())
                    CollectionAssert.Contains(new[] { "type", "targetId", "itemId", "revealId", "freezeId", "channelId" }, field.Name);
            }
        }

        // ------------------------------------------------------------------ privacy, cues, routing, bands

        [Test]
        public void OtherSeatsStaleSessionsAndEndStates()
        {
            Assert.IsFalse(HunterArLogic.Parse(Frame(HunterHostFrames.ThawHold), "p1", true).IsHunter);
            Assert.IsFalse(HunterArLogic.Parse(Frame(HunterHostFrames.ThawHold), "p2", false).IsHunter);
            Assert.IsFalse(HunterArLogic.Parse(null).IsHunter);
            var partial = View(Edit(HunterHostFrames.R1, f =>
            {
                foreach (string key in new[] { "hunter", "enemies", "attacks", "thaws", "revives", "mirror" }) ((JObject)f["haunt"]).Remove(key);
            }));
            Assert.IsFalse(partial.hunterPresent);
            Assert.IsNotNull(HunterArLogic.Status(partial));
            StringAssert.Contains("exposed", HunterArLogic.Status(View(HunterHostFrames.Complete)));
            Assert.AreEqual("ALL-STOP", HunterArLogic.Status(View(HunterHostFrames.Stopped)));
            StringAssert.Contains("everyone is frozen", HunterArLogic.Status(View(Edit(HunterHostFrames.Complete, f =>
            {
                f["haunt"]["phase"] = "FAILED";
                f["haunt"]["outcome"] = "PARTY_FROZEN";
            }))));
        }

        [Test]
        public void CuesFollowConsecutiveFramesAndAReplayIsSilent()
        {
            Assert.AreEqual(0, Cues(HunterHostFrames.TeammateFrozen, HunterHostFrames.TeammateFrozen).Count);
            var shown = View(HunterHostFrames.R2Revealed);
            var hidden = View(Edit(HunterHostFrames.R2Revealed, f =>
            {
                f["haunt"]["hunter"]["revealed"] = false;
                f["haunt"]["hunter"]["nodeId"] = null;
            }));
            var cues = new List<string>();
            HunterArLogic.Cues(hidden, shown, cues);
            CollectionAssert.AreEqual(new[] { "The mirror shows the hunter at spine" }, cues);
            cues.Clear();
            HunterArLogic.Cues(shown, hidden, cues);
            CollectionAssert.AreEqual(new[] { "The hunter vanishes" }, cues);
            var cold = View(HunterHostFrames.R3Cold);
            var ready = View(Edit(HunterHostFrames.R3Cold, f => f["haunt"]["mirrorOpensInMs"] = null));
            cues.Clear();
            HunterArLogic.Cues(cold, ready, cues);
            CollectionAssert.AreEqual(new[] { "The mirror is ready" }, cues);
            var free = View(Edit(HunterHostFrames.TeammateFrozen, f => f["players"][0]["frozen"] = null));
            cues.Clear();
            HunterArLogic.Cues(free, View(HunterHostFrames.TeammateFrozen), cues);
            CollectionAssert.AreEqual(new[] { "Still is frozen" }, cues);
        }

        [Test]
        public void RealHostFrameRoutesToHunterWithTheStillnessHeartbeat()
        {
            var view = MinotaurClient.ParseSnapshot(Frame(HunterHostFrames.BeamOnMe), 3, 0);
            Assert.IsTrue(view.IsHunterHaunt);
            Assert.IsTrue(view.IsWave13Haunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            Assert.AreEqual(0.25f, MinotaurClient.PoseHeartbeat(view, 1f));
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(view));
            Assert.IsFalse(MinotaurHandsFreeLogic.OwnsSidestep(view));
        }

        [Test]
        public void TouchRowBandsAreDisjointFromEachOtherAndFromEveryOtherHud()
        {
            var touch = new[]
            {
                HauntArHudBands.HunterMirrorBand, HauntArHudBands.HunterThawBand, HauntArHudBands.HunterRescueBand,
                HauntArHudBands.HunterStrikeBand, HauntArHudBands.HunterDodgeBand, HauntArHudBands.HunterPickupBand,
                HauntArHudBands.HunterThrowBand,
            };
            for (int i = 0; i < touch.Length; i++)
            {
                for (int j = i + 1; j < touch.Length; j++) Assert.IsFalse(touch[i].Intersects(touch[j]), i + " vs " + j);
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(touch[i].Intersects(other), i + " vs " + other.yMin);
            }
            foreach (var other in HauntArHudBands.OccupiedByOthers(0f, 1f, true))
                Assert.IsFalse(HunterArLogic.ItemBand(false, true).Intersects(other), "breather pickup");
        }

        // ------------------------------------------------------------------ helpers

        private static JObject Frame(string json) => JObject.Parse(json);

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static HunterArView View(string json) => View(Frame(json));
        private static HunterArView View(JObject frame) => HunterArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static List<string> Cues(string before, string after)
        {
            var cues = new List<string>();
            HunterArLogic.Cues(View(before), View(after), cues);
            return cues;
        }

        private static void AssertWire(HunterCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
