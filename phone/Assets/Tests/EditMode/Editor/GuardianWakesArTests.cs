#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System.Linq;
using System.Reflection;
using ARPartyHorror.Haunt;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public sealed class GuardianWakesArTests
    {
        [TestCase("LOBBY", true), TestCase("PREP", true)]
        [TestCase("BREATHER_1", false), TestCase("BREATHER_2", false)]
        public void NotchedGuardianBannerKeepsSetupGuidanceClearOfShopAndSafety(string phase, bool show)
        {
            var view = GuardianWakesLogic.Parse(Snapshot(phase, "hall"));
            HudBand band = GuardianWakesLogic.StatusBand(view, 0.94f, false);
            Assert.That(band.visible, Is.EqualTo(show));
            if (show)
            {
                Assert.That(band.yMin, Is.EqualTo(HauntArHudBands.MidBannerBand.yMin));
                Assert.That(GuardianWakesLogic.Status(view, 0), Is.Not.Empty);
            }
            Assert.That(GuardianWakesLogic.StatusBand(view, 0.94f, true).visible, Is.False);
        }

        [Test]
        public void R1CutsFromHallAndSelectsTheExactWebWithNoItem()
        {
            JObject snap = Snapshot("R1", "hall");
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            GuardianAction cut = Action(view, "beginCutWeb");
            Assert.That(cut.IsHold, Is.True);
            Assert.That(cut.gazeNode, Is.EqualTo("hall-fork"));
            Assert.That(Payload(cut).ToString(Newtonsoft.Json.Formatting.None), Is.EqualTo("{\"webId\":\"web-1\"}"));
            Assert.That(Action(view, "useItem"), Is.Null);
            Assert.That(Action(view, "strike").value, Is.EqualTo("spiderling-1"));
            Assert.That(GuardianWakesLogic.Status(view, 0), Does.Contain("three spiderlings"));

            snap["haunt"]["webs"][0]["reserved"] = true;
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginCutWeb"), Is.Null);
            snap["haunt"]["webs"][0]["reserved"] = false;
            snap["haunt"]["webs"][1]["state"] = "intact";
            Assert.That(GuardianWakesLogic.Actions(GuardianWakesLogic.Parse(snap), 0)
                .Where(a => a.verb == "beginCutWeb").Select(a => a.value), Is.EqualTo(new[] { "web-1", "web-2" }));
        }

        [Test]
        public void WebMovementAllowsOnlyEntryRetreatUntilCut()
        {
            JObject snap = Snapshot("R1", "hall-fork");
            snap["you"]["webEntry"] = "hall";
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            Assert.That(GuardianWakesLogic.Actions(view, 0).Where(a => a.verb == "move").Select(a => a.value),
                Is.EqualTo(new[] { "hall" }));
            Assert.That(Action(view, "strike"), Is.Null);

            snap["you"]["webEntry"] = JValue.CreateNull();
            Assert.That(GuardianWakesLogic.Actions(GuardianWakesLogic.Parse(snap), 0)
                .Where(a => a.verb == "move").Select(a => a.value), Is.EquivalentTo(new[] { "hall", "spine" }));
            snap["you"]["webEntry"] = "hall";
            snap["haunt"]["webs"][0]["state"] = "cut";
            Assert.That(GuardianWakesLogic.Actions(GuardianWakesLogic.Parse(snap), 0)
                .Any(a => a.verb == "move" && a.value == "spine"), Is.True);
        }

        [Test]
        public void R2ShowsWaveAndBlocksUprightGuardianDoorAndStrike()
        {
            JObject snap = Snapshot("R2", "corner-a");
            snap["haunt"]["boss"] = Boss("tribute-door", fallen: false);
            snap["haunt"]["boss"]["invulnerable"] = true;
            snap["haunt"]["wave"] = new JObject { ["index"] = 1, ["total"] = 2 };
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            Assert.That(GuardianWakesLogic.Status(view, 0), Does.Contain("Wave 1 of 2"));
            Assert.That(GuardianWakesLogic.Actions(view, 0).Any(a => a.value == "tribute-door" || a.value == "talos"), Is.False);

            snap["haunt"]["wave"]["index"] = 2;
            snap["haunt"]["boss"]["nodeId"] = "spine";
            snap["haunt"]["webs"][1]["state"] = "intact";
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(GuardianWakesLogic.Status(view, 0), Does.Contain("invulnerable"));
            Assert.That(Action(view, "beginCutWeb").value, Is.EqualTo("web-2"));
            Assert.That(GuardianWakesLogic.Actions(view, 0).Any(a => a.verb == "move" && a.value == "tribute-door"), Is.True);
        }

        [Test]
        public void OptionalShuttleUsesOnlyAuthorizedItemIdsAndRequiresSameWeb()
        {
            JObject snap = Snapshot("PREP", "hall");
            snap["haunt"]["items"] = new JArray(new JObject { ["id"] = "foreign-item", ["typeId"] = "D286", ["nodeId"] = "hall" });
            snap["players"][1]["inventory"] = new JArray("foreign-item");
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "pickupItem"), Is.Null);

            snap["you"]["nearbyItems"] = new JArray("self-shuttle");
            Assert.That(Payload(Action(GuardianWakesLogic.Parse(snap), "pickupItem"))["itemId"].Value<string>(), Is.EqualTo("self-shuttle"));
            snap["you"]["nearbyItems"] = new JArray();
            snap["you"]["inventory"] = new JArray("self-shuttle");
            var item = new JObject { ["id"] = "self-shuttle", ["typeId"] = "D286", ["usesLeft"] = 3, ["readyInMs"] = 200 };
            snap["you"]["items"] = new JArray(item);
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "dropItem").value, Is.EqualTo("self-shuttle"));

            snap["haunt"]["phase"] = "R1";
            // The live engine opens the first web on round entry. PREP has no webs.
            snap["haunt"]["webs"][0]["state"] = "intact";
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "useItem", 200), Is.Null);
            snap["you"]["nodeId"] = "hall-fork";
            snap["players"][0]["nodeId"] = "hall-fork";
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "useItem", 199), Is.Null);
            GuardianAction use = Action(GuardianWakesLogic.Parse(snap), "useItem", 200);
            Assert.That(Payload(use).Properties().Select(p => p.Name), Is.EqualTo(new[] { "itemId" }));
            snap["you"]["sanity"] = 9;
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "useItem", 200), Is.Null);
            snap["you"]["sanity"] = 10;
            item["usesLeft"] = 0;
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "useItem", 200), Is.Null);
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginCutWeb"), Is.Not.Null);
        }

        [Test]
        public void R3NameAndGuardianDamageRequireReviewedGates()
        {
            JObject snap = Snapshot("R3", "spine");
            snap["haunt"]["boss"] = Boss("mouth", fallen: false);
            snap["haunt"]["trueName"] = "should-never-render";
            snap["director"] = new JObject { ["nameSpoken"] = true, ["channelId"] = "foreign" };
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "speakTrueName"), Is.Null);
            CutAll(snap);
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            Assert.That(Action(view, "strike"), Is.Null);
            Assert.That(view.hold, Is.Null);
            Assert.That(Payload(Action(view, "speakTrueName")).Count, Is.Zero);
            snap["haunt"]["nameSpoken"] = true;
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(Action(view, "speakTrueName"), Is.Null);
            Assert.That(Action(view, "strike").value, Is.EqualTo("talos"));
            Assert.That(GuardianWakesLogic.Status(view, 0), Does.StartWith("NAME SPOKEN").And.Not.Contain("should-never-render"));
        }

        [Test]
        public void WipeChecksCrossingStrikerDistinctnessAndExclusiveDeadline()
        {
            JObject snap = Fall();
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            Assert.That(Action(view, "beginWipe", 999), Is.Not.Null);
            Assert.That(Action(view, "beginWipe", 1000), Is.Null);

            snap["haunt"]["boss"]["strikerId"] = "p1";
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(Action(view, "beginWipe"), Is.Null);
            Assert.That(GuardianWakesLogic.Status(view, 0), Does.Contain("ally must wipe"));

            snap["haunt"]["soloHard"] = true;
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginWipe"), Is.Not.Null);
            snap["haunt"]["soloHard"] = false;
            snap["haunt"]["boss"]["strikerId"] = "p2";
            snap["players"][1]["connected"] = false;
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginWipe"), Is.Null);
            snap["players"][1]["connected"] = true;
            snap["haunt"]["revives"] = new JArray(new JObject { ["reviverId"] = "p2", ["targetId"] = "p3" });
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginWipe"), Is.Null);
        }

        [Test]
        public void MultiplayerWipeUsesPublicSeatAndRequiresPrivateSelfTracking()
        {
            JObject snap = Fall();
            Assert.That(snap["players"][1]["trackingState"], Is.Null);
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginWipe"), Is.Not.Null);

            ((JObject)snap["you"]).Remove("trackingState");
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginWipe"), Is.Null);
            snap["you"]["trackingState"] = "lost";
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginWipe"), Is.Null);
        }

        [TestCase("downed")]
        [TestCase("stone")]
        [TestCase("missing")]
        public void MultiplayerWipeRejectsKnownUnavailableStriker(string unavailable)
        {
            JObject snap = Fall();
            if (unavailable == "missing") ((JArray)snap["players"]).RemoveAt(1);
            else snap["players"][1][unavailable] = true;

            Assert.That(Action(GuardianWakesLogic.Parse(snap), "beginWipe"), Is.Null);
        }

        [Test]
        public void GrindAndBitesUseFinalHalfSecondAndStepNeverEnablesSidestep()
        {
            JObject snap = Snapshot("R2", "hall");
            snap["haunt"]["boss"] = Boss("spine", fallen: false);
            snap["haunt"]["boss"]["tell"] = new JObject { ["code"] = "GUARDIAN_STEP", ["hitInMs"] = 1000 };
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            Assert.That(GuardianWakesLogic.Status(view, 800), Is.EqualTo("Guardian stepping"));
            Assert.That(Action(view, "sidestep", 800), Is.Null);
            snap["haunt"]["tells"] = new JArray(
                new JObject { ["id"] = "unrelated", ["kind"] = "spider-bite", ["targetId"] = "p2", ["hitInMs"] = 100 },
                new JObject { ["id"] = "grind", ["kind"] = "stone-grind", ["targetId"] = "p1", ["hitInMs"] = 1000 });
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(Action(view, "sidestep", 499), Is.Null);
            Assert.That(Action(view, "sidestep", 500), Is.Not.Null);
            Assert.That(GuardianWakesLogic.Status(view, 500), Does.Contain("SIDESTEP NOW"));
            Assert.That(Action(view, "sidestep", 1000), Is.Null);
            snap["you"]["nodeId"] = "hall-fork";
            snap["haunt"]["webs"][0]["state"] = "intact";
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "sidestep", 500), Is.Null);
        }

        [Test]
        public void PausedGuardianDodgeRetryPreservesTellIdentityAndDuplicateSuppression()
        {
            JObject snap = Snapshot("R2", "hall");
            snap["haunt"]["tells"] = new JArray(
                new JObject { ["id"] = "grind", ["kind"] = "stone-grind", ["targetId"] = "p1", ["hitInMs"] = 800 });
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            GuardianAction displayed = Action(view, "sidestep", 300);
            var dodge = new TouchDodgeAttempt();
            dodge.Sent(displayed.value, "first");
            dodge.Observe(GuardianWakesLogic.Incoming(view, 0).id);
            Assert.That(dodge.Rejected(null, retry: true), Is.False);
            Assert.That(dodge.Blocks("grind"), Is.True);
            snap["haunt"]["hostPaused"] = true;
            string offered = displayed.value;
            float nextTapAt = 0.55f;
            Assert.That(GuardianWakesLogic.RejectDodge(dodge, "HOST_PAUSED", "first", ref offered, ref nextTapAt), Is.True);
            Assert.That(offered, Is.Null);
            Assert.That(nextTapAt, Is.Zero);
            Assert.That(dodge.Blocks("grind"), Is.False);
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "sidestep", 300), Is.Null);
            snap["haunt"]["hostPaused"] = false;
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(Action(view, "sidestep", 299), Is.Null);
            Assert.That(Action(view, "sidestep", 300).Key, Is.EqualTo(displayed.Key));
            Assert.That(Action(view, "sidestep", 800), Is.Null);

            dodge.Sent(displayed.value, "retry");
            Assert.That(dodge.Rejected("first", retry: true), Is.False);
            Assert.That(dodge.Blocks("grind"), Is.True);
            var frame = new JObject();
            displayed.WritePayload(frame);
            Assert.That(frame.Count, Is.Zero);

            snap["haunt"]["tells"][0]["id"] = "bite";
            GuardianAction next = Action(GuardianWakesLogic.Parse(snap), "sidestep", 300);
            Assert.That(next.Key, Is.Not.EqualTo(displayed.Key));
            dodge.Clear();
            dodge.Sent(next.value, "next");
            Assert.That(dodge.Rejected("retry", retry: true), Is.False);
            Assert.That(dodge.Blocks("bite"), Is.True);
        }

        [Test]
        public void EarlyDodgeReopensOnlyTheMatchingAttemptForAFreshPressInTheFinalHalfSecond()
        {
            JObject snap = Snapshot("R2", "hall");
            snap["haunt"]["tells"] = new JArray(
                new JObject { ["id"] = "bite", ["kind"] = "spider-bite", ["targetId"] = "p1", ["hitInMs"] = 501 });
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            GuardianAction pressed = Action(view, "sidestep", 1);
            Assert.That(pressed, Is.Not.Null);
            var dodge = new TouchDodgeAttempt();
            dodge.Sent(pressed.value, "early");
            string offered = pressed.value;
            float nextTapAt = 0.251f;

            const string tooEarly = "SIDESTEP_TOO_EARLY";
            Assert.That(GuardianWakesLogic.RejectDodge(dodge, tooEarly, "old", ref offered, ref nextTapAt), Is.False);
            Assert.That(dodge.Blocks("bite"), Is.True);
            Assert.That(offered, Is.EqualTo("bite"));
            Assert.That(nextTapAt, Is.EqualTo(0.251f));

            Assert.That(GuardianWakesLogic.RejectDodge(dodge, tooEarly, "early", ref offered, ref nextTapAt), Is.True);
            Assert.That(offered, Is.Null);
            Assert.That(nextTapAt, Is.Zero);
            Assert.That(dodge.Blocks("bite"), Is.False);
            // The host's corrective snapshot restarts local interpolation with 501 ms remaining.
            view = GuardianWakesLogic.Parse(snap);
            dodge.Observe(GuardianWakesLogic.Incoming(view, 0).id);
            Assert.That(Action(view, "sidestep", 0), Is.Null);
            GuardianAction retry = Action(view, "sidestep", 1);
            Assert.That(retry, Is.Not.Null);
            Assert.That(retry.Key, Is.EqualTo(pressed.Key));
            Assert.That(retry.gazeNode, Is.Null);
            Assert.That(Payload(retry).Count, Is.Zero);
            Assert.That(Action(view, "sidestep", 501), Is.Null);

            // A duplicate rejection cannot unlock the retried attack or clear its cooldown.
            dodge.Sent(retry.value, "fresh");
            offered = retry.value;
            nextTapAt = 0.300f;
            dodge.Observe(GuardianWakesLogic.Incoming(view, 0).id);
            Assert.That(GuardianWakesLogic.RejectDodge(dodge, tooEarly, "early", ref offered, ref nextTapAt), Is.False);
            Assert.That(dodge.Blocks("bite"), Is.True);
            Assert.That(offered, Is.EqualTo("bite"));
            Assert.That(nextTapAt, Is.EqualTo(0.300f));
            dodge.Observe(null);
            Assert.That(dodge.Blocks("bite"), Is.False);
        }

        [Test]
        public void NonRetryableDodgeErrorKeepsTheTellLatchedUntilItChanges()
        {
            var dodge = new TouchDodgeAttempt();
            dodge.Sent("grind", "sent");
            string offered = "grind";
            float nextTapAt = 3.25f;
            Assert.That(GuardianWakesLogic.RejectDodge(dodge, "NO_CHARGE", "sent", ref offered, ref nextTapAt), Is.True);
            Assert.That(GuardianWakesLogic.RejectDodge(dodge, "SIDESTEP_TOO_EARLY", "sent", ref offered, ref nextTapAt), Is.False);
            Assert.That(dodge.Blocks("grind"), Is.True);
            Assert.That(offered, Is.EqualTo("grind"));
            Assert.That(nextTapAt, Is.EqualTo(3.25f));
            dodge.Observe("bite");
            Assert.That(dodge.Blocks("grind"), Is.False);
        }

        [TestCase("R1", "beginCutWeb", GuardianWakesLogic.WebHold, "finishCutWeb", 2000)]
        [TestCase("R3", "beginWipe", GuardianWakesLogic.WipeHold, "finishWipe", 3000)]
        public void LocalHoldWaitsForPrivateChannelThenHeartbeatsAndFinishes(string phase, string beginVerb, string kind,
            string finishVerb, int duration)
        {
            JObject snap = phase == "R1" ? Snapshot(phase, "hall") : Fall();
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, beginVerb), view, 0f);
            Assert.That(input.Step(view, 50, 0.05f), Is.Null);
            snap["you"]["hold"] = Hold(kind, view.nodeId, duration);
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            GuardianAction ack = input.Step(view, 100, 0.1f);
            Assert.That(ack.verb, Is.EqualTo("holdAck"));
            Assert.That(Payload(ack)["channelId"].Value<string>(), Is.EqualTo("own-channel"));
            input.Sent(ack.verb, 0.1f);
            Assert.That(input.Step(view, 400, 0.4f), Is.Null);
            Assert.That(input.Step(view, 601, 0.601f).verb, Is.EqualTo("holdAck"));
            snap["you"]["hold"]["leaseExpiresAt"] = 1000 + duration + 1000;
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            input.Sent("holdAck", duration / 1000f - 0.1f);
            Assert.That(input.Step(view, duration - 1, duration / 1000f - 0.001f), Is.Null);
            GuardianAction finish = input.Step(view, duration, duration / 1000f);
            Assert.That(finish.verb, Is.EqualTo(finishVerb));
            Assert.That(Payload(finish)["channelId"].Value<string>(), Is.EqualTo("own-channel"));
            input.Sent(finish.verb, duration / 1000f);
            Assert.That(input.Step(view, duration + 10, duration / 1000f + 0.01f), Is.Null);
        }

        [Test]
        public void ReleaseBeforeBeginResponseCancelsOnlyMatchingPrivateChannel()
        {
            JObject snap = Snapshot("R1", "hall");
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, "beginCutWeb"), view, 0);
            input.Release();
            Assert.That(input.Step(view, 0, 0), Is.Null);
            snap["you"]["hold"] = Hold(GuardianWakesLogic.WipeHold, "hall", 3000);
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            Assert.That(input.Step(view, 25, 0.025f), Is.Null);

            snap["you"]["hold"] = Hold(GuardianWakesLogic.WebHold, "hall", 2000);
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            GuardianAction cancel = input.Step(view, 50, 0.05f);
            Assert.That(cancel.verb, Is.EqualTo("cancel"));
            Assert.That(cancel.value, Is.EqualTo("own-channel"));
        }

        [Test]
        public void HostPauseFreezesIntentAndInterruptionNeverAdoptsAReplacement()
        {
            JObject snap = Fall();
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, "beginWipe"), view, 0);
            snap["you"]["hold"] = Hold(GuardianWakesLogic.WipeHold, "mouth", 3000);
            snap["haunt"]["hostPaused"] = true;
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            Assert.That(input.Step(view, 0, 70f), Is.Null);
            Assert.That(input.ChannelId, Is.EqualTo("own-channel"));

            snap["haunt"]["hostPaused"] = false;
            snap["you"]["hold"]["id"] = "different-channel";
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(input.Observe(view), Is.True);
            Assert.That(input.Step(view, 0, 70.1f), Is.Null);
        }

        [TestCase("holdAck", false), TestCase("holdAck", true)]
        [TestCase("finishCutWeb", false), TestCase("finishCutWeb", true)]
        [TestCase("finishWipe", false), TestCase("finishWipe", true)]
        public void HostPauseRejectingAnInFlightCommandWaitsForThawAndRetriesOnlyTheObservedHold(
            string rejectedVerb, bool lifted)
        {
            bool wipe = rejectedVerb == "finishWipe";
            int duration = wipe ? 3000 : 2000;
            JObject snap = wipe ? Fall() : Snapshot("R1", "hall");
            var view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, wipe ? "beginWipe" : "beginCutWeb"), view, 0f);
            snap["you"]["hold"] = Hold(wipe ? GuardianWakesLogic.WipeHold : GuardianWakesLogic.WebHold, view.nodeId, duration);
            if (rejectedVerb != "holdAck")
            {
                snap["at"] = 1000 + duration;
                snap["you"]["hold"]["leaseExpiresAt"] = 1000 + duration + 500;
            }
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            var sent = input.Step(view, 0, 3f);
            if (rejectedVerb != "holdAck")
            {
                input.Sent(sent.verb, 3f);
                sent = input.Step(view, 0, 3.01f);
            }
            Assert.That(sent.verb, Is.EqualTo(rejectedVerb));
            input.Sent(sent.verb, 3.01f);
            input.Rejected("HOST_PAUSED", begin: false);
            if (lifted) input.Release();

            // Error arrives first. A pointer-up here cannot send a cancel against the stale view.
            Assert.That(input.Step(view, 0, 3.02f), Is.Null);
            snap["haunt"]["hostPaused"] = true;
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            Assert.That(input.Step(view, 0, 3.03f), Is.Null);
            Assert.That(input.ChannelId, Is.EqualTo("own-channel"));

            snap["haunt"]["hostPaused"] = false;
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            var retry = input.Step(view, 0, 3.1f);
            Assert.That(retry.verb, Is.EqualTo(lifted ? "cancel" : "holdAck"));
            Assert.That(Payload(retry)["channelId"].Value<string>(), Is.EqualTo("own-channel"));
            input.Sent(retry.verb, 3.1f);
            if (lifted || rejectedVerb == "holdAck")
            {
                Assert.That(input.Step(view, 10, 3.11f), Is.Null);
                return;
            }
            var finish = input.Step(view, 10, 3.11f);
            Assert.That(finish.verb, Is.EqualTo(rejectedVerb));
            Assert.That(Payload(finish)["channelId"].Value<string>(), Is.EqualTo("own-channel"));
        }

        [Test]
        public void RejectedBeginAndChangedChannelCannotResumeAnOldPress()
        {
            JObject snap = Fall();
            var view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, "beginWipe"), view, 0f);
            input.Rejected("HOST_PAUSED", begin: true);
            Assert.That(input.Action, Is.Null);

            input.Begin(Action(view, "beginWipe"), view, 1f);
            snap["you"]["hold"] = Hold(GuardianWakesLogic.WipeHold, "mouth", 3000);
            input.Observe(GuardianWakesLogic.Parse(snap));
            input.Sent("holdAck", 1.1f);
            input.Rejected("HOST_PAUSED", begin: false);
            input.Release();
            snap["you"]["hold"]["id"] = "replacement";
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(input.Observe(view), Is.True);
            Assert.That(input.Step(view, 0, 1.2f), Is.Null);
            Assert.That(input.Action, Is.Null);
        }

        [TestCase(false)]
        [TestCase(true)]
        public void HostFreezeKeepsPressedSurfaceAndQueuesOnlyRealTouchRelease(bool releaseDuringPause)
        {
            var eventSystemType = System.Type.GetType("UnityEngine.EventSystems.EventSystem, UnityEngine.UI", true);
            var pointerType = System.Type.GetType("UnityEngine.EventSystems.PointerEventData, UnityEngine.UI", true);
            Object existingEventSystem = Object.FindObjectOfType(eventSystemType);
            var go = new GameObject("Guardian test");
            try
            {
                var client = go.AddComponent<MinotaurClient>();
                var presenter = go.AddComponent<GuardianWakesArPresenter>();
                const BindingFlags fields = BindingFlags.Instance | BindingFlags.NonPublic;
                var presenterType = typeof(GuardianWakesArPresenter);
                var buttonField = presenterType.GetField("actionButton", fields);
                if (buttonField.GetValue(presenter) == null)
                    presenterType.GetMethod("Awake", fields).Invoke(presenter, null);

                var button = (Component)buttonField.GetValue(presenter);
                Component holdButton = button.GetComponent("B4HoldButton");
                Assert.That(holdButton, Is.Not.Null);
                var input = (GuardianHoldInput)presenterType.GetField("holdInput", fields).GetValue(presenter);
                JObject snap = Fall();
                GuardianWakesView view = GuardianWakesLogic.Parse(snap);
                input.Begin(Action(view, "beginWipe"), view, 0f);
                snap["you"]["hold"] = Hold(GuardianWakesLogic.WipeHold, "mouth", 3000);
                snap["haunt"]["hostPaused"] = true;
                view = GuardianWakesLogic.Parse(snap);
                input.Observe(view);

                presenterType.GetField("client", fields).SetValue(presenter, client);
                presenterType.GetField("current", fields).SetValue(presenter, view);
                presenterType.GetField("pointerHold", fields).SetValue(presenter, true);
                object pointer = System.Activator.CreateInstance(pointerType, new object[] { Object.FindObjectOfType(eventSystemType) });
                pointerType.GetProperty("pointerId").SetValue(pointer, 1);
                var buttonProperty = pointerType.GetProperty("button");
                buttonProperty.SetValue(pointer, System.Enum.Parse(buttonProperty.PropertyType, "Left"));
                holdButton.GetType().GetMethod("OnPointerDown").Invoke(holdButton, new[] { pointer });

                presenterType.GetMethod("Draw", fields).Invoke(presenter, new object[] { 1f, false });
                Assert.That(button.gameObject.activeSelf, Is.True);
                Assert.That(input.Released, Is.False);
                Assert.That(input.Step(view, 0, 1f), Is.Null);

                if (releaseDuringPause)
                {
                    holdButton.GetType().GetMethod("OnPointerUp").Invoke(holdButton, new[] { pointer });
                    Assert.That(input.Released, Is.True);
                    Assert.That(input.Step(view, 0, 2f), Is.Null);
                }

                snap["haunt"]["hostPaused"] = false;
                view = GuardianWakesLogic.Parse(snap);
                input.Observe(view);
                GuardianAction resumed = input.Step(view, 0, 3f);
                Assert.That(resumed.verb, Is.EqualTo(releaseDuringPause ? "cancel" : "holdAck"));
                Assert.That(Payload(resumed)["channelId"].Value<string>(), Is.EqualTo("own-channel"));
            }
            finally
            {
                Object.DestroyImmediate(go);
                if (existingEventSystem == null)
                {
                    var createdEventSystem = (Component)Object.FindObjectOfType(eventSystemType);
                    if (createdEventSystem != null) Object.DestroyImmediate(createdEventSystem.gameObject);
                }
            }
        }

        [Test]
        public void HostFreezeDoesNotSpendPendingBeginTimeout()
        {
            JObject snap = Fall();
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, "beginWipe"), view, 0f);

            Assert.That(input.Step(view, 0, 0.5f, hostPaused: true), Is.Null);
            Assert.That(input.Step(view, 0, 30f, hostPaused: true), Is.Null);
            Assert.That(input.Step(view, 0, 30.1f), Is.Null);
            Assert.That(input.Action, Is.Not.Null);
            Assert.That(input.Step(view, 0, 31.2f), Is.Null);
            Assert.That(input.Action, Is.Null);
        }

        [Test]
        public void RotatedCameraKeepsPausedGazeHoldUntilPlayerLooksAway()
        {
            var go = new GameObject("Guardian gaze test");
            go.SetActive(false);
            try
            {
                var presenter = go.AddComponent<GuardianWakesArPresenter>();
                var handsFree = go.AddComponent<SpatialArHandsFreeController>();
                var source = go.AddComponent<RoomLocationPoseSource>();
                var location = go.AddComponent<RoomGameLocation>();
                var camera = go.AddComponent<Camera>();
                Vector3 position = new Vector3(1.25f, 1.4f, -0.75f);
                Quaternion rotation = Quaternion.Euler(18f, 73f, -11f);
                camera.transform.SetPositionAndRotation(position, rotation);
                source.Configure(null, location, camera);

                location.SetRoomActive(true);
                Assert.That(location.SetRoomAlignment("guardian-frame", Matrix4x4.identity,
                    System.Array.Empty<RoomLocationMarker>()), Is.True);
                location.SetTrackingState(true, position, Time.unscaledTime);
                double[][] basis = CoordinateFrameMath.ToNestedRowMajor(Matrix4x4.Rotate(Quaternion.Euler(180f, 0f, 0f)));
                var package = new RoomPackageV2
                {
                    frameId = "guardian-frame", reconstructionToRoom = basis, roomToReconstruction = basis
                };
                Vector3 mouthInUnityRoom = position + rotation * Vector3.forward - Vector3.up;
                Assert.That(package.TryUnityRoomPointToCanonicalRoom(mouthInUnityRoom, out Vector3 mouth,
                    RoomFrameConvention.OpenCvYDown), Is.True);
                package.nodeBindings.Add(new RoomNodeBindingV2 { nodeId = "mouth", position = new double[] { mouth.x, mouth.y, mouth.z } });
                typeof(RoomLocationPoseSource).GetProperty("ActivePackage").SetValue(source, package);

                const BindingFlags fields = BindingFlags.Instance | BindingFlags.NonPublic;
                var presenterType = typeof(GuardianWakesArPresenter);
                presenterType.GetField("handsFreeController", fields).SetValue(presenter, handsFree);
                presenterType.GetField("poseSource", fields).SetValue(presenter, source);
                presenter.HandsFreeMode = true;
                var input = (GuardianHoldInput)presenterType.GetField("holdInput", fields).GetValue(presenter);
                JObject snap = Fall();
                GuardianWakesView view = GuardianWakesLogic.Parse(snap);
                input.Begin(Action(view, "beginWipe"), view, 0f);
                snap["you"]["hold"] = Hold(GuardianWakesLogic.WipeHold, "mouth", 3000);
                snap["haunt"]["hostPaused"] = true;
                view = GuardianWakesLogic.Parse(snap);
                input.Observe(view);
                presenterType.GetField("current", fields).SetValue(presenter, view);
                presenterType.GetField("gazeHold", fields).SetValue(presenter, true);

                var evaluate = presenterType.GetMethod("EvaluateGaze", fields);
                var tick = presenterType.GetMethod("TickGaze", fields);
                var front = (GazeLockState)evaluate.Invoke(presenter, new object[] { input.Action, 0.7f, 0.65f });
                Assert.That(front.inRange && front.inCone && front.locked, Is.True);
                tick.Invoke(presenter, new object[] { 1f });
                tick.Invoke(presenter, new object[] { 2f });
                Assert.That(input.Released, Is.False);

                camera.transform.rotation = rotation * Quaternion.Euler(0f, 180f, 0f);
                var rear = (GazeLockState)evaluate.Invoke(presenter, new object[] { input.Action, 0f, 0.65f });
                Assert.That(rear.inRange, Is.True);
                Assert.That(rear.inCone || rear.locked, Is.False);
                tick.Invoke(presenter, new object[] { 3f });
                Assert.That(input.Released, Is.False);
                tick.Invoke(presenter, new object[] { 3.5f });
                Assert.That(input.Released, Is.True);
                Assert.That(input.Step(view, 0, 3.5f), Is.Null);

                snap["haunt"]["hostPaused"] = false;
                view = GuardianWakesLogic.Parse(snap);
                input.Observe(view);
                Assert.That(input.Step(view, 0, 4f).verb, Is.EqualTo("cancel"));
            }
            finally
            {
                Object.DestroyImmediate(go);
            }
        }

        [TestCase("STOPPED", "mouth", "tracking", false, true, 1)]
        [TestCase("R3", "spine", "tracking", false, true, 0)]
        [TestCase("R3", "mouth", "lost", false, true, 0)]
        [TestCase("R3", "mouth", "tracking", true, true, 0)]
        [TestCase("R3", "mouth", "tracking", false, false, 0)]
        public void InterruptedHoldsDoNotAckOrFinish(string phase, string node, string tracking, bool downed, bool connected, int generation)
        {
            JObject snap = Fall();
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, "beginWipe"), view, 0f);
            snap["you"]["hold"] = Hold(GuardianWakesLogic.WipeHold, "mouth", 3000);
            input.Observe(GuardianWakesLogic.Parse(snap));

            snap["haunt"]["phase"] = phase;
            snap["you"]["nodeId"] = node;
            snap["you"]["trackingState"] = tracking;
            snap["you"]["downed"] = downed;
            snap["you"]["connected"] = connected;
            snap["stopGeneration"] = generation;
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            Assert.That(input.Action, Is.Null);
            Assert.That(input.Step(view, 3100, 3.1f), Is.Null);
        }

        [Test]
        public void ExactLeaseAndFallEndDoNotSendFinishAndFinalResultsAreReadable()
        {
            JObject snap = Fall();
            GuardianWakesView view = GuardianWakesLogic.Parse(snap);
            var input = new GuardianHoldInput();
            input.Begin(Action(view, "beginWipe"), view, 0f);
            snap["you"]["hold"] = Hold(GuardianWakesLogic.WipeHold, "mouth", 3000);
            snap["at"] = 2500;
            view = GuardianWakesLogic.Parse(snap);
            input.Observe(view);
            Assert.That(input.Step(view, 0, 1.5f), Is.Null);
            snap["you"]["hold"]["leaseExpiresAt"] = 6000;
            view = GuardianWakesLogic.Parse(snap);
            Assert.That(input.Step(view, 4000, 4f), Is.Null);
            snap["haunt"]["phase"] = "FAILED";
            snap["haunt"]["boss"]["outcome"] = GuardianWakesLogic.ThirdRecovery;
            Assert.That(GuardianWakesLogic.Status(GuardianWakesLogic.Parse(snap), 0), Does.Contain("three times"));
            snap["haunt"]["phase"] = "COMPLETE";
            snap["haunt"]["boss"]["outcome"] = GuardianWakesLogic.Win;
            Assert.That(GuardianWakesLogic.Status(GuardianWakesLogic.Parse(snap), 0), Is.EqualTo("GUARDIAN UNMADE"));
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            JObject snap = Fall();
            snap["players"][1]["downed"] = true;
            snap["haunt"]["revives"] = new JArray(new JObject { ["reviverId"] = "p3", ["targetId"] = "p2" });
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "revive").value, Is.EqualTo("p2"));
        }

        [Test]
        public void ReviveAndStrikerCommitmentUsePublicRolesAndOwnReviveState()
        {
            JObject snap = Fall();
            snap["players"][1]["downed"] = true;
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "revive").value, Is.EqualTo("p2"));
            snap["you"]["revive"] = new JObject { ["targetId"] = "p2" };
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "cancelRevive"), Is.Not.Null);
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "strike"), Is.Null);
            snap["you"]["revive"] = JValue.CreateNull();
            snap["haunt"]["boss"]["strikerId"] = "p1";
            snap["haunt"]["wipe"]["active"] = true;
            snap["haunt"]["wipe"]["wiperId"] = "p3";
            Assert.That(Action(GuardianWakesLogic.Parse(snap), "revive"), Is.Null);
        }

        [Test]
        public void ForeignAndMalformedSnapshotsAreInert()
        {
            Assert.That(GuardianWakesLogic.Parse(null).active, Is.False);
            JObject snap = Snapshot("R1", "hall");
            snap["scenarioId"] = "another-haunt";
            Assert.That(GuardianWakesLogic.Actions(GuardianWakesLogic.Parse(snap), 0), Is.Empty);
            snap["scenarioId"] = GuardianWakesLogic.GuardianScenarioId;
            snap["you"] = new JArray("not-self");
            snap["at"] = "not-a-clock";
            Assert.That(GuardianWakesLogic.Actions(GuardianWakesLogic.Parse(snap), 0), Is.Empty);
        }

        private static GuardianAction Action(GuardianWakesView view, string verb, int elapsed = 0) =>
            GuardianWakesLogic.Actions(view, elapsed).FirstOrDefault(a => a.verb == verb);

        private static JObject Payload(GuardianAction action)
        {
            Assert.That(action, Is.Not.Null);
            var payload = new JObject();
            action.WritePayload(payload);
            return payload;
        }

        private static JObject Hold(string kind, string node, int duration) => new JObject
        {
            ["id"] = "own-channel", ["kind"] = kind, ["nodeId"] = node, ["startedAt"] = 1000,
            ["completeAt"] = 1000 + duration, ["leaseExpiresAt"] = 2500
        };

        private static JObject Fall()
        {
            JObject snap = Snapshot("R3", "mouth");
            CutAll(snap);
            snap["haunt"]["nameSpoken"] = true;
            snap["haunt"]["boss"] = Boss("spine", fallen: true);
            snap["haunt"]["wipe"] = new JObject { ["nodeId"] = "mouth", ["durationMs"] = 3000, ["windowRemainingMs"] = 4000 };
            return snap;
        }

        private static JObject Boss(string node, bool fallen) => new JObject
        {
            ["id"] = "talos", ["present"] = true, ["nodeId"] = node, ["fallen"] = fallen, ["strikerId"] = "p2"
        };

        private static void CutAll(JObject snapshot)
        {
            foreach (JToken web in snapshot["haunt"]["webs"]) web["state"] = "cut";
        }

        private static JObject Node(string id, params string[] edges) => new JObject
        {
            ["id"] = id, ["label"] = id, ["forbidden"] = id == "stairs", ["connections"] = new JArray(edges)
        };

        // Wire shape from the host's publicSeat projection. Tracking lives only in you.
        private static JObject PublicSeat(string id, string name, string node) => new JObject
        {
            ["id"] = id, ["name"] = name, ["nodeId"] = node, ["connected"] = true,
            ["downed"] = false, ["stone"] = false
        };

        private static JObject Snapshot(string phase, string node)
        {
            return new JObject
            {
                ["scenarioId"] = GuardianWakesLogic.GuardianScenarioId,
                ["at"] = 1000,
                ["stopGeneration"] = 0,
                ["you"] = new JObject
                {
                    ["id"] = "p1", ["nodeId"] = node, ["connected"] = true, ["trackingState"] = "tracking",
                    ["sanity"] = 100, ["inventory"] = new JArray(), ["nearbyItems"] = new JArray()
                },
                ["players"] = new JArray(
                    PublicSeat("p1", "One", node),
                    PublicSeat("p2", "Two", "spine")),
                ["nodes"] = new JArray(
                    Node("hall", "hall-fork", "corner-a", "stairs"), Node("hall-fork", "hall", "spine"),
                    Node("spine", "hall-fork", "mouth", "corner-b"), Node("corner-a", "hall", "tribute-door"),
                    Node("corner-b", "spine"), Node("mouth", "spine", "tribute-door"),
                    Node("tribute-door", "corner-a", "mouth"), Node("stairs", "hall")),
                ["haunt"] = new JObject
                {
                    ["phase"] = phase,
                    ["webCutDurationMs"] = 2000,
                    ["webs"] = new JArray(
                        new JObject { ["id"] = "web-1", ["nodeId"] = "hall-fork", ["state"] = phase == "R1" ? "intact" : "absent" },
                        new JObject { ["id"] = "web-2", ["nodeId"] = "corner-a", ["state"] = "absent" },
                        new JObject { ["id"] = "web-3", ["nodeId"] = "corner-b", ["state"] = "absent" }),
                    ["enemies"] = new JArray(new JObject { ["id"] = "spiderling-1", ["kind"] = "spiderling", ["nodeId"] = "hall", ["alive"] = true })
                }
            };
        }
    }
}
#endif
