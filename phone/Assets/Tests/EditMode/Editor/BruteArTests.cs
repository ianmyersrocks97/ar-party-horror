#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System.Collections.Generic;
using System.Linq;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    public sealed class BruteArTests
    {
        // Shape mirrors the engine snapshot: commands use the authorized `you` projection.
        private static JObject Snapshot(string phase = "R3", string node = "spine") => JObject.Parse(@"{
            'scenarioId':'H1-02.lay-them-to-rest','at':1000,'stopGeneration':2,
            'you':{'id':'me','nodeId':'" + node + @"','connected':true,'trackingState':'tracking',
                'inventory':['throw-1'],'nearbyItems':['throw-2'],'strikeTargets':['sh-1','brute'],'strikeReadyInMs':0},
            'players':[{'id':'me','name':'Maya','connected':true},
                {'id':'striker','name':'Sam','connected':true},{'id':'down','name':'Dev','downed':true,'connected':true,'nodeId':'hall-fork'}],
            'nodes':[{'id':'spine','connections':['hall-fork','mouth','tribute-door']},{'id':'mouth','connections':['spine']}],
            'haunt':{'phase':'" + phase + @"','barricade':{'hp':10,'maxHp':50},
                'brute':{'present':true,'state':'blocking','nodeId':'tribute-door','failedFalls':1,'maxFalls':3},
                'enemies':[{'id':'sh-1','nodeId':'hall','alive':true,'stunnedMs':0},
                    {'id':'sh-2','nodeId':'elsewhere','alive':true,'stunnedMs':0}],
                'attacks':[],'revives':[],'tags':[]}
        }");

        private static JObject Haunt(JObject snapshot) => (JObject)snapshot["haunt"];
        private static JObject Boss(JObject snapshot) => (JObject)Haunt(snapshot)["brute"];
        private static BruteView View(JObject snapshot) => BruteLogic.Parse(snapshot, "me", true);

        private static List<BruteAction> Actions(JObject snapshot, int elapsedMs = 0)
        {
            var actions = new List<BruteAction>();
            BruteLogic.GetActions(View(snapshot), elapsedMs, actions);
            return actions;
        }

        private static JObject Fall(JObject snapshot, int ms, string striker = "striker")
        {
            Boss(snapshot)["state"] = "fallen";
            var fall = new JObject { ["remainingMs"] = ms, ["strikerId"] = striker };
            Boss(snapshot)["fall"] = fall;
            return fall;
        }

        private static void Hold(JObject snapshot, string kind = "board", string id = "channel-A", int remaining = 1000)
        {
            snapshot["you"]["hold"] = new JObject
            {
                ["id"] = id, ["kind"] = kind, ["remainingMs"] = remaining,
                ["leaseExpiresAt"] = (long)snapshot["at"] + 1500
            };
        }

        [Test]
        public void ScopeAndPrivateFieldsRequireOwnCurrentSeat()
        {
            JObject snapshot = Snapshot();
            Hold(snapshot);
            snapshot["director"] = JObject.Parse("{'ping':{'target':'secret'}}");
            Haunt(snapshot)["holds"] = JArray.Parse("[{'id':'foreign-hold','kind':'wipe'}]");
            foreach (BruteView view in new[] { BruteLogic.Parse(snapshot, "other", true), BruteLogic.Parse(snapshot, "me", false) })
            {
                Assert.That(view.IsBrute, Is.True);
                Assert.That(view.HasSeat, Is.False);
                Assert.That(view.HoldId, Is.Null);
                Assert.That(view.Inventory, Is.Empty);
                Assert.That(view.ItemsHere, Is.Empty);
                Assert.That(view.StrikeTargets, Is.Empty);
                Assert.That(BruteLogic.FormatStatusBanner(view, 0), Does.Not.Contain("secret"));
            }
            Assert.That(View(snapshot).HoldId, Is.EqualTo("channel-A"));
            Assert.That(View(null).IsBrute, Is.False);
            Assert.That(View(JObject.Parse("{'round':42,'you':false}")).IsBrute, Is.False);
        }

        [TestCase("LOBBY", false)]
        [TestCase("PREP", true)]
        [TestCase("BREATHER_1", true)]
        [TestCase("BREATHER_2", true)]
        [TestCase("STOPPED", false)]
        [TestCase("COMPLETE", false)]
        [TestCase("FAILED", false)]
        public void NonPlayPhasesOfferOnlyPermittedInventoryActions(string phase, bool inventoryAllowed)
        {
            var kinds = Actions(Snapshot(phase)).Select(action => action.Kind);
            if (inventoryAllowed) Assert.That(kinds, Is.EqualTo(new[] { BruteActionKind.PickupItem, BruteActionKind.DropItem }));
            else Assert.That(kinds, Is.Empty);
        }

        [Test]
        public void RoundOneAndPreSpawnRoundTwoAllowShamblersButNeverBruteOrBoard()
        {
            JObject first = Snapshot("R1");
            JObject second = Snapshot("R2");
            Boss(second)["present"] = false;
            foreach (JObject snapshot in new[] { first, second })
            {
                var actions = Actions(snapshot);
                Assert.That(actions.Any(a => a.Kind == BruteActionKind.Strike && a.TargetId == "sh-1"), Is.True);
                Assert.That(actions.Any(a => a.TargetId == "brute" || a.Kind == BruteActionKind.BeginBoard), Is.False);
            }
        }

        [Test]
        public void RoundTwoRepairIsAvailableAtSpineEvenAfterBreakButNotAtDoor()
        {
            JObject snapshot = Snapshot("R2");
            ((JObject)Haunt(snapshot)["barricade"])["hp"] = 0;
            Assert.That(Actions(snapshot)[0].Kind, Is.EqualTo(BruteActionKind.BeginBoard));
            Assert.That(Actions(snapshot).Any(a => a.TargetId == "brute"), Is.False);
            snapshot["you"]["nodeId"] = "tribute-door";
            Assert.That(Actions(snapshot).Any(a => a.Kind == BruteActionKind.BeginBoard), Is.False);
            snapshot["you"]["nodeId"] = "spine";
            Haunt(snapshot)["barricade"]["repair"] = new JObject { ["boarderId"] = "striker", ["progressMs"] = 1000 };
            Assert.That(Actions(snapshot).Any(a => a.Kind == BruteActionKind.BeginBoard), Is.False);
        }

        [Test]
        public void WipeRequiresMouthLiveWindowStandingBoardsAndDistinctMultiplayerStriker()
        {
            JObject snapshot = Snapshot(node: "mouth");
            Assert.That(BruteLogic.Combat(View(snapshot)).TargetId, Is.EqualTo("brute"));
            JObject fall = Fall(snapshot, 3001);
            bool CanWipe(int elapsed = 0) => Actions(snapshot, elapsed).Any(a => a.Kind == BruteActionKind.BeginWipe);
            Assert.That(CanWipe(), Is.True);
            Assert.That(CanWipe(1), Is.False);
            Assert.That(Actions(snapshot).Any(a => a.TargetId == "brute"), Is.False);
            fall["strikerId"] = "me";
            Assert.That(CanWipe(), Is.False);
            Haunt(snapshot)["soloHard"] = true;
            Assert.That(CanWipe(), Is.True);
            Haunt(snapshot)["barricade"]["hp"] = 0;
            Assert.That(CanWipe(), Is.False);
            Haunt(snapshot)["barricade"]["hp"] = 50;
            snapshot["you"]["nodeId"] = "spine";
            Assert.That(CanWipe(), Is.False);
        }

        [Test]
        public void CommittedStrikerCanDefendButCannotStartRepairOrRevive()
        {
            JObject snapshot = Snapshot();
            Fall(snapshot, 9000, "me")["wipe"] = new JObject { ["wiperId"] = "striker", ["progressMs"] = 1200 };
            var actions = Actions(snapshot);
            Assert.That(actions.Any(a => a.Kind == BruteActionKind.BeginBoard || a.Kind == BruteActionKind.Revive), Is.False);
            Assert.That(actions.Any(a => a.Kind == BruteActionKind.Strike && a.TargetId == "sh-1"), Is.True);
        }

        [Test]
        public void PublicFeedbackUsesCommittedTagsAndWindupAndShowsTerminalOutcome()
        {
            JObject snapshot = Snapshot();
            Boss(snapshot)["windup"] = JObject.Parse("{'kind':'brute-board','hitInMs':1500}");
            Haunt(snapshot)["tags"] = JArray.Parse("[{'victimId':'me','remainingMs':4000}]");
            string initial = BruteLogic.FormatStatusBanner(View(snapshot), 0);
            Assert.That(initial, Does.Contain("winding up at boards"));
            Assert.That(initial, Does.Contain("Chain Tag on Maya"));
            Assert.That(initial, Does.Not.Contain("Sam"));
            Haunt(snapshot)["tags"][0]["targetId"] = "striker";
            Haunt(snapshot)["tags"][0]["nodeId"] = "mouth";
            Assert.That(BruteLogic.FormatStatusBanner(View(snapshot), 0), Does.Contain("Sam at mouth"));
            Haunt(snapshot)["outcome"] = "BRUTE_RECOVERED_X3";
            Assert.That(BruteLogic.FormatStatusBanner(View(snapshot), 0), Is.EqualTo("The Brute recovered three times"));
            Haunt(snapshot)["outcome"] = "BRUTE_LAID_TO_REST";
            Assert.That(BruteLogic.FormatStatusBanner(View(snapshot), 0), Is.EqualTo("Brute laid to rest"));
        }

        [Test]
        public void TargetedTellOnlyOffersDodgeInFinalHalfSecondAndStunOnlyForEligibleShambler()
        {
            JObject snapshot = Snapshot("R3");
            Haunt(snapshot)["attacks"] = JArray.Parse(@"[
                {'id':'boards','kind':'brute-board','hitInMs':10},
                {'id':'other','kind':'chain','targetId':'striker','hitInMs':50},
                {'id':'mine','kind':'brute-hero','targetId':'me','hitInMs':700}
            ]");
            Assert.That(BruteLogic.CanDodge(View(snapshot), 199), Is.False);
            Assert.That(BruteLogic.CanDodge(View(snapshot), 200), Is.True);
            Assert.That(BruteLogic.CanDodge(View(snapshot), 700), Is.False);
            BruteAction use = Actions(snapshot).Single(a => a.Kind == BruteActionKind.UseItem);
            Assert.That(use.ItemId, Is.EqualTo("throw-1"));
            Assert.That(use.TargetId, Is.EqualTo("sh-1"));
            Haunt(snapshot)["enemies"][0]["stunnedMs"] = 1;
            Assert.That(Actions(snapshot).Any(a => a.Kind == BruteActionKind.UseItem), Is.False);
        }

        [TestCase("H7-03.guardian-wakes", false)]
        [TestCase("H8-03.high-water", false)]
        [TestCase("H1-02.lay-them-to-rest", false)]
        [TestCase("H9-01.name-and-wards", false)]
        [TestCase("H0-03.humming-clown", true)]
        [TestCase("H5-03.cerberus-gate", true)]
        [TestCase("minotaur", true)]
        public void SharedPhysicalSidestepDispatchPreservesLegacyHaunts(string scenarioId, bool dispatch)
        {
            var view = new MinotaurView { scenarioId = scenarioId };
            var motion = new SpatialMotionSnapshot { SidestepDetected = true, LateralImpulseMeters = 0.5f };
            Assert.That(SpatialHandsFreeLogic.ShouldDispatchPhysicalSidestep(view, motion), Is.EqualTo(dispatch));
            motion.SidestepDetected = false;
            Assert.That(SpatialHandsFreeLogic.ShouldDispatchPhysicalSidestep(view, motion), Is.False);
        }

        [Test]
        public void BruteKeepsManualDodgeAndGestureStrikeWithHostOwnedPhysicalDodge()
        {
            JObject snapshot = Snapshot();
            Haunt(snapshot)["attacks"] = JArray.Parse(@"[
                {'id':'swing-1','kind':'brute-hero','sourceId':'brute','targetId':'me','hitInMs':501,'cue':'BRUTE_WINDUP'}
            ]");
            Assert.That(Actions(snapshot).Any(a => a.Kind == BruteActionKind.Sidestep), Is.False);
            BruteAction displayed = Actions(snapshot, 1).Single(a => a.Kind == BruteActionKind.Sidestep);
            Assert.That(BruteLogic.TryWire(displayed, out string verb, out var payload), Is.True);
            Assert.That(verb, Is.EqualTo("sidestep"));
            Assert.That(payload, Is.Null);
            Assert.That(Actions(snapshot, 501).Any(a => a.Kind == BruteActionKind.Sidestep), Is.False);
            Assert.That(BruteLogic.Combat(View(snapshot)).TargetId, Is.EqualTo("brute"));

            Haunt(snapshot)["attacks"][0]["id"] = "swing-2";
            Assert.That(Actions(snapshot, 1).Contains(displayed), Is.False);
        }

        [Test]
        public void PausedBruteDodgeCanBeRetriedOnlyByMatchingTheSentCommand()
        {
            JObject snapshot = Snapshot();
            Haunt(snapshot)["attacks"] = JArray.Parse(@"[
                {'id':'swing-1','kind':'brute-hero','targetId':'me','hitInMs':501}
            ]");
            BruteAction displayed = Actions(snapshot, 1).Single(a => a.Kind == BruteActionKind.Sidestep);
            var dodge = new TouchDodgeAttempt();
            dodge.Sent(displayed.TargetId, "first");
            dodge.Observe(View(snapshot).IncomingId);

            Assert.That(dodge.Rejected("unrelated", retry: true), Is.False);
            Assert.That(dodge.Blocks(displayed.TargetId), Is.True);
            Haunt(snapshot)["hostPaused"] = true;
            Assert.That(dodge.Rejected("first", retry: true), Is.True);
            Assert.That(dodge.Blocks(displayed.TargetId), Is.False);
            Assert.That(Actions(snapshot, 1).Contains(displayed), Is.False);
            Haunt(snapshot)["hostPaused"] = false;
            Assert.That(Actions(snapshot).Contains(displayed), Is.False);
            Assert.That(Actions(snapshot, 1).Contains(displayed), Is.True);
            Assert.That(Actions(snapshot, 501).Contains(displayed), Is.False);

            dodge.Sent(displayed.TargetId, "retry");
            Assert.That(dodge.Rejected("first", retry: true), Is.False);
            Assert.That(dodge.Blocks(displayed.TargetId), Is.True);
            dodge.Observe("swing-2");
            Assert.That(dodge.Rejected("retry", retry: true), Is.False);
            Assert.That(dodge.Blocks(displayed.TargetId), Is.False);
        }

        [Test]
        public void ReviveUsesGraphAndContentionAndOffersOnlyCancelWhileBusy()
        {
            JObject snapshot = Snapshot();
            Assert.That(Actions(snapshot).Single(a => a.Kind == BruteActionKind.Revive).TargetId, Is.EqualTo("down"));
            Haunt(snapshot)["revives"] = JArray.Parse("[{'reviverId':'striker','targetId':'down','remainingMs':800}]");
            Assert.That(Actions(snapshot).Single(a => a.Kind == BruteActionKind.Revive).TargetId, Is.EqualTo("down"));
            Haunt(snapshot)["revives"][0]["reviverId"] = "me";
            snapshot["you"]["revive"] = JObject.Parse("{'targetId':'down'}");
            Assert.That(View(snapshot).ReviveMs, Is.EqualTo(800));
            Assert.That(Actions(snapshot).Select(a => a.Kind), Is.EqualTo(new[] { BruteActionKind.CancelRevive }));
            BruteAction cancel = Actions(snapshot).Single();
            Assert.That(cancel.TargetId, Is.EqualTo("down"));
            Assert.That(BruteLogic.TryWire(cancel, out string verb, out var payload), Is.True);
            Assert.That(verb, Is.EqualTo("cancelRevive"));
            Assert.That(payload, Is.Null);
            snapshot["you"]["revive"]["targetId"] = "striker";
            Assert.That(Actions(snapshot).Contains(cancel), Is.False);
            snapshot["you"]["trackingState"] = "lost";
            Assert.That(Actions(snapshot), Is.Empty);
        }

        [Test]
        public void ReviveAndWipeUsePublicSeatsWithoutPeerTracking()
        {
            JObject snapshot = Snapshot(node: "mouth");
            Fall(snapshot, 9000);
            snapshot["players"][2]["nodeId"] = "spine";
            Assert.That(Actions(snapshot).Any(a => a.Kind == BruteActionKind.BeginWipe), Is.True);
            Assert.That(Actions(snapshot).Single(a => a.Kind == BruteActionKind.Revive).TargetId, Is.EqualTo("down"));

            snapshot["nodes"][0]["forbidden"] = true;
            Assert.That(Actions(snapshot).Any(a => a.Kind == BruteActionKind.Revive), Is.False);
            snapshot["players"][1]["connected"] = false;
            Assert.That(Actions(snapshot).Any(a => a.Kind == BruteActionKind.BeginWipe), Is.False);
        }

        [TestCase(BruteActionKind.BeginBoard, "board", BruteActionKind.FinishBoard)]
        [TestCase(BruteActionKind.BeginWipe, "wipe", BruteActionKind.FinishWipe)]
        public void PressWaitsForChannelAndCreditAndRenewsAtHalfSecond(BruteActionKind begin, string kind, BruteActionKind finish)
        {
            JObject snapshot = Snapshot(node: kind == "board" ? "spine" : "mouth");
            var press = new BruteHoldPress();
            press.Begin(begin, 2, 0f);
            Assert.That(press.Next(View(snapshot), 0.2f, false).Kind, Is.EqualTo(BruteActionKind.None));
            Hold(snapshot, kind);
            press.Observe(View(snapshot), 0.25f);
            Assert.That(press.Next(View(snapshot), 0.25f, false).Kind, Is.EqualTo(BruteActionKind.HoldAck));
            press.Sent(BruteActionKind.HoldAck, 0.25f);
            press.Observe(View(snapshot), 0.5f);
            Assert.That(press.Next(View(snapshot), 0.749f, false).Kind, Is.EqualTo(BruteActionKind.None));
            Assert.That(press.Next(View(snapshot), 0.75f, false).ChannelId, Is.EqualTo("channel-A"));
            snapshot["you"]["hold"]["remainingMs"] = 0;
            Assert.That(press.Next(View(snapshot), 0.8f, true).Kind, Is.EqualTo(BruteActionKind.None));
            BruteAction action = press.Next(View(snapshot), 0.8f, false);
            Assert.That(action.Kind, Is.EqualTo(finish));
            Assert.That(action.ChannelId, Is.EqualTo("channel-A"));
            press.Sent(action.Kind, 0.8f);
            press.Release();
            Assert.That(press.Next(View(snapshot), 1f, false).Kind, Is.EqualTo(BruteActionKind.None));
        }

        [Test]
        public void ReleaseBeforeSnapshotCancelsOnceAndStaleOrExpiredChannelsDoNothing()
        {
            JObject snapshot = Snapshot();
            var press = new BruteHoldPress();
            press.Begin(BruteActionKind.BeginBoard, 2, 0f);
            press.Release();
            Hold(snapshot);
            press.Observe(View(snapshot), 0.2f);
            BruteAction cancel = press.Next(View(snapshot), 0.2f, false);
            Assert.That(cancel.Kind, Is.EqualTo(BruteActionKind.Cancel));
            Assert.That(cancel.ChannelId, Is.EqualTo("channel-A"));
            press.Sent(cancel.Kind, 0.2f);
            press.Observe(View(snapshot), 0.3f);
            Assert.That(press.Active, Is.False);

            foreach (string interrupt in new[] { "move", "tracking", "loss", "stale", "generation", "expiry" })
            {
                snapshot = Snapshot();
                press.Begin(BruteActionKind.BeginBoard, 2, 0f);
                Hold(snapshot);
                press.Observe(View(snapshot), 0.2f);
                switch (interrupt)
                {
                    case "move": snapshot["you"]["nodeId"] = "hall"; break;
                    case "tracking": snapshot["you"]["trackingState"] = "lost"; break;
                    case "loss": snapshot["you"]["hold"] = JValue.CreateNull(); break;
                    case "stale": Hold(snapshot, id: "channel-B"); break;
                    case "generation": snapshot["stopGeneration"] = 3; break;
                    case "expiry": snapshot["at"] = 2500; break;
                }
                press.Observe(View(snapshot), 0.4f);
                BruteAction decision = press.Next(View(snapshot), 0.4f, false);
                Assert.That(decision.Kind, Is.EqualTo(interrupt == "move" || interrupt == "tracking"
                    ? BruteActionKind.Cancel : BruteActionKind.None), interrupt);
            }
        }

        [TestCase("board", BruteActionKind.HoldAck)]
        [TestCase("board", BruteActionKind.FinishBoard)]
        [TestCase("wipe", BruteActionKind.HoldAck)]
        [TestCase("wipe", BruteActionKind.FinishWipe)]
        public void HostPausePreservesInFlightPressAndRespectsReleaseOnThaw(string kind, BruteActionKind inFlight)
        {
            foreach (bool release in new[] { false, true })
            {
                bool board = kind == "board";
                JObject snapshot = Snapshot(node: board ? "spine" : "mouth");
                Hold(snapshot, kind, remaining: inFlight == BruteActionKind.HoldAck ? 500 : 0);
                var press = new BruteHoldPress();
                press.Begin(board ? BruteActionKind.BeginBoard : BruteActionKind.BeginWipe, 2, 0f, "begin");
                press.Observe(View(snapshot), 0.1f);
                Assert.That(press.Next(View(snapshot), 0.1f, false).Kind, Is.EqualTo(inFlight));
                press.Sent(inFlight, 0.1f, "in-flight");
                Assert.That(press.Rejected("HOST_PAUSED", "unrelated"), Is.False);
                Assert.That(press.Rejected("HOST_PAUSED", "in-flight"), Is.True);
                Assert.That(press.Active, Is.True);
                Assert.That(press.Released, Is.False);
                Assert.That(press.Finishing, Is.False);

                // The error can race ahead of the first frozen snapshot.
                Assert.That(press.Next(View(snapshot), 1f, false).Kind, Is.EqualTo(BruteActionKind.None));
                Haunt(snapshot)["hostPaused"] = true;
                press.Observe(View(snapshot), 1f);
                if (release) press.Release();
                Assert.That(press.Next(View(snapshot), 30f, true).Kind, Is.EqualTo(BruteActionKind.None));
                Haunt(snapshot)["hostPaused"] = false;
                press.Observe(View(snapshot), 31f);
                BruteAction retry = press.Next(View(snapshot), 31f, false);
                Assert.That(retry.Kind, Is.EqualTo(release ? BruteActionKind.Cancel : inFlight));
                Assert.That(retry.ChannelId, Is.EqualTo("channel-A"));
                press.Sent(retry.Kind, 31f, "retry");
                Assert.That(press.Rejected("HOST_PAUSED", "in-flight"), Is.False);
                Assert.That(press.Next(View(snapshot), 31.1f, false).Kind, Is.EqualTo(BruteActionKind.None));
            }
        }

        [Test]
        public void RejectedAckCannotRetryAnUnresolvedFinishOrForgetAnEarlierRelease()
        {
            JObject snapshot = Snapshot();
            Hold(snapshot);
            var press = new BruteHoldPress();
            press.Begin(BruteActionKind.BeginBoard, 2, 0f, "begin");
            press.Observe(View(snapshot), 0.1f);
            press.Sent(BruteActionKind.HoldAck, 0.1f, "ack");
            snapshot["you"]["hold"]["remainingMs"] = 0;
            press.Observe(View(snapshot), 0.2f);
            press.Sent(BruteActionKind.FinishBoard, 0.2f, "finish");
            Assert.That(press.Rejected("HOST_PAUSED", "ack"), Is.True);
            press.Observe(View(snapshot), 0.3f);
            Assert.That(press.Finishing, Is.True);
            Assert.That(press.Next(View(snapshot), 0.3f, false).Kind, Is.EqualTo(BruteActionKind.None));
            press.Release();
            Assert.That(press.Rejected("HOST_PAUSED", "finish"), Is.True);
            press.Observe(View(snapshot), 10f);
            Assert.That(press.Next(View(snapshot), 10f, false).Kind, Is.EqualTo(BruteActionKind.Cancel));
        }

        [Test]
        public void HostPauseCannotStartOrAdoptAnotherChannel()
        {
            var press = new BruteHoldPress();
            press.Begin(BruteActionKind.BeginBoard, 2, 0f, "begin");
            Assert.That(press.Rejected("HOST_PAUSED", "begin"), Is.True);
            Assert.That(press.Active, Is.False);

            JObject snapshot = Snapshot();
            Hold(snapshot);
            press.Begin(BruteActionKind.BeginBoard, 2, 1f, "next-begin");
            press.Observe(View(snapshot), 1.1f);
            press.Sent(BruteActionKind.HoldAck, 1.1f, "ack");
            Assert.That(press.Rejected("HOST_PAUSED", "ack"), Is.True);
            Hold(snapshot, id: "channel-B");
            press.Observe(View(snapshot), 10f);
            Assert.That(press.Active, Is.False);
            Assert.That(press.Next(View(snapshot), 10f, false).Kind, Is.EqualTo(BruteActionKind.None));
        }

        [TestCase(BruteActionKind.BeginBoard, "beginBoard", "")]
        [TestCase(BruteActionKind.FinishBoard, "finishBoard", "channelId")]
        [TestCase(BruteActionKind.BeginWipe, "beginWipe", "")]
        [TestCase(BruteActionKind.FinishWipe, "finishWipe", "channelId")]
        [TestCase(BruteActionKind.HoldAck, "holdAck", "channelId")]
        [TestCase(BruteActionKind.Cancel, "cancel", "channelId")]
        [TestCase(BruteActionKind.Sidestep, "sidestep", "")]
        [TestCase(BruteActionKind.Strike, "strike", "targetId")]
        [TestCase(BruteActionKind.UseItem, "useItem", "itemId,targetId")]
        [TestCase(BruteActionKind.PickupItem, "pickupItem", "itemId")]
        [TestCase(BruteActionKind.DropItem, "dropItem", "itemId")]
        [TestCase(BruteActionKind.Revive, "revive", "targetId")]
        [TestCase(BruteActionKind.CancelRevive, "cancelRevive", "")]
        public void WireUsesExactEngineVerbAndPayload(BruteActionKind kind, string expectedVerb, string fields)
        {
            var action = new BruteAction(kind, itemId: "item", targetId: "target", channelId: "channel");
            Assert.That(BruteLogic.TryWire(action, out string verb, out var payload), Is.True);
            Assert.That(verb, Is.EqualTo(expectedVerb));
            var frame = new JObject();
            payload?.Invoke(frame);
            Assert.That(string.Join(",", frame.Properties().Select(p => p.Name)), Is.EqualTo(fields));
            foreach (string field in fields.Split(',').Where(f => f.Length > 0))
                Assert.That((string)frame[field], Is.EqualTo(field.Substring(0, field.Length - 2)));
        }

        [Test]
        public void MissingChannelAndThrowableAgainstBruteNeverReachWire()
        {
            foreach (BruteActionKind kind in new[] { BruteActionKind.Cancel, BruteActionKind.HoldAck, BruteActionKind.FinishBoard, BruteActionKind.FinishWipe })
                Assert.That(BruteLogic.TryWire(new BruteAction(kind), out _, out _), Is.False);
            Assert.That(BruteLogic.TryWire(new BruteAction(BruteActionKind.UseItem, itemId: "item", targetId: "brute"), out _, out _), Is.False);
        }
    }
}
#endif
