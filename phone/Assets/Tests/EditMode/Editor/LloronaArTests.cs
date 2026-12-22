#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// La Llorona (H4-01.seance-banish) phone presenter. Frames come from <see cref="LloronaHostFrames"/>: real per-seat snapshots
    /// recorded from the Track A unified host. A few tests edit one field of a real frame to reach a state the recorded runs do
    /// not visit (suppression, a second break, a multiplayer voice). Those edits say so.
    /// </summary>
    [TestFixture]
    public sealed class LloronaArTests
    {
        // ------------------------------------------------------------------ parsing real host frames

        [Test]
        public void RealHostFramesParseTheRitualCircleAndGhost()
        {
            var lobby = LloronaArLogic.Parse(Frame(LloronaHostFrames.LobbySolo), "p1", true);
            Assert.IsTrue(lobby.IsLlorona);
            Assert.AreEqual("LOBBY", lobby.phase);
            Assert.IsTrue(lobby.soloHard);

            var light = LloronaArLogic.Parse(Frame(LloronaHostFrames.LightHoldCaller), "p1", true);
            Assert.AreEqual("R3", light.phase);
            Assert.AreEqual("light", light.step);
            Assert.AreEqual("rite-a1", light.attemptId);
            Assert.AreEqual("p1", light.callerId);
            Assert.IsTrue(light.iAmCaller);
            Assert.IsFalse(light.iAmCircle);
            Assert.AreEqual(5000, light.durationMs);
            Assert.AreEqual("hall", light.circleNode);
            Assert.AreEqual("spine", light.mirrorNode);
            Assert.AreEqual(1, light.circleRequired);
            Assert.IsTrue(light.circleHolders.Contains("p2"));
            Assert.IsTrue(light.circleComplete);
            Assert.AreEqual(LloronaArLogic.LightKind, light.holdKind);
            Assert.AreEqual("hold-2", light.holdId);
            Assert.IsTrue(light.Carrying);
            Assert.AreEqual("mouth", light.ghostNode);
            Assert.IsFalse(light.suppressed);

            var circle = LloronaArLogic.Parse(Frame(LloronaHostFrames.CircleHolder), "p2", true);
            Assert.IsTrue(circle.iAmCircle);
            Assert.IsFalse(circle.iAmCaller);
            Assert.AreEqual(LloronaArLogic.CircleKind, circle.holdKind);
            Assert.AreEqual("hall", circle.holdNode);

            var done = LloronaArLogic.Parse(Frame(LloronaHostFrames.CompleteSolo), "p1", true);
            Assert.AreEqual("COMPLETE", done.phase);
            StringAssert.Contains("LAID TO REST", LloronaArLogic.Status(done));
        }

        [Test]
        public void AReHeldCircleShowsItsWaitToTheHolderAndTheCaller()
        {
            var holder = View(Edit(LloronaHostFrames.CircleHolder, f => f["you"]["readyInMs"] = 2100));
            Assert.AreEqual("Hold steady, 3 s", LloronaArLogic.HoldingLabel(holder));
            StringAssert.StartsWith("Holding the circle", LloronaArLogic.HoldingLabel(View(LloronaHostFrames.CircleHolder)));
            var caller = View(Edit(LloronaHostFrames.NamedCaller, f =>
            {
                f["haunt"]["ritual"]["circle"]["readyInMs"] = 2000;
                f["haunt"]["ritual"]["circle"]["complete"] = false;
            }));
            StringAssert.Contains("Circle forming, 2 s", LloronaArLogic.Status(caller));
            Assert.IsNull(LloronaArLogic.Objective(caller, false).ToWire(), "no light while the circle forms");
        }

        [Test]
        public void UnknownAndMalformedSnapshotsDoNotEnableGameplay()
        {
            Assert.IsFalse(LloronaArLogic.Parse(null).IsLlorona);
            Assert.IsFalse(LloronaArLogic.Parse(JObject.Parse("{'scenarioId':3,'haunt':'bad'}")).IsLlorona);
            Assert.IsFalse(LloronaArLogic.Parse(Frame(LloronaHostFrames.LightHoldSolo), "p1", false).IsLlorona);
            Assert.IsFalse(LloronaArLogic.Parse(Frame(LloronaHostFrames.LightHoldSolo), "p2", true).IsLlorona);
            var view = LloronaArLogic.Parse(JObject.Parse("{'scenarioId':'H4-01.seance-banish','you':[1],'haunt':3,'players':7}"));
            Assert.IsTrue(view.IsLlorona);
            Assert.IsFalse(LloronaArLogic.CanAct(view, false));
            Assert.IsNull(LloronaArLogic.Objective(view, false).ToWire());
            Assert.IsNull(LloronaArLogic.Ritual(view, false).ToWire());
            var sage = Edit(LloronaHostFrames.LightHoldSolo, f => f["scenarioId"] = "H9-01.name-and-wards");
            sage["haunt"]["scenarioId"] = "H9-01.name-and-wards";
            Assert.IsFalse(LloronaArLogic.Parse(sage).IsLlorona);
        }

        // ------------------------------------------------------------------ the solo ritual, from real frames

        [Test]
        public void SoloRitualWalksPresentNameLightAndFinishesOnFullCredit()
        {
            var carrying = View(LloronaHostFrames.CarryingSolo);
            Assert.IsNull(LloronaArLogic.Ritual(carrying, false).ToWire(), "present only at the mirror");
            StringAssert.Contains("Carry the keepsake to spine", LloronaArLogic.Status(carrying));
            var atMirror = View(Edit(LloronaHostFrames.CarryingSolo, f => f["you"]["nodeId"] = "spine"));
            AssertWire(LloronaArLogic.Ritual(atMirror, false), "{'type':'presentKeepsake','attemptId':'rite-a1'}");

            var present = View(LloronaHostFrames.PresentSolo);
            AssertWire(LloronaArLogic.Ritual(present, false), "{'type':'speakTrueName','attemptId':'rite-a1'}");

            var named = View(LloronaHostFrames.NamedSolo);
            Assert.IsNull(LloronaArLogic.Ritual(named, false).ToWire());
            AssertWire(LloronaArLogic.Objective(named, false), "{'type':'beginLight','attemptId':'rite-a1'}");
            Assert.IsNull(LloronaArLogic.Objective(Parse(LloronaHostFrames.NamedSolo, "p1", false), false).ToWire());

            var press = new LloronaHoldPress();
            press.Begin(LloronaArLogic.Objective(named, false), named, 0);
            var light = View(LloronaHostFrames.LightHoldSolo);
            AssertWire(press.Step(light, false, 0.05f), "{'type':'holdAck','channelId':'hold-1'}");
            Assert.AreEqual(LloronaAction.None, press.Step(light, false, 0.3f).action);
            AssertWire(press.Step(light, false, 0.56f), "{'type':'holdAck','channelId':'hold-1'}");

            // Edit: credit reaches the full 5000 ms (the recorded run finished within one host step).
            var full = View(Edit(LloronaHostFrames.LightHoldSolo, f =>
            {
                f["haunt"]["ritual"]["creditMs"] = 5000;
                f["you"]["hold"]["remainingMs"] = 0;
            }));
            AssertWire(press.Step(full, false, 0.7f), "{'type':'finishLight','attemptId':'rite-a1','channelId':'hold-1'}");
            Assert.AreEqual(LloronaAction.None, press.Step(full, false, 0.8f).action, "neither an ack nor a finish is due yet");
            AssertWire(press.Step(full, false, 1.1f), "{'type':'holdAck','channelId':'hold-1'}");
            AssertWire(press.Step(full, false, 1.3f), "{'type':'finishLight','attemptId':'rite-a1','channelId':'hold-1'}");
            var short1999 = View(Edit(LloronaHostFrames.LightHoldSolo, f => f["haunt"]["ritual"]["creditMs"] = 4999));
            Assert.AreEqual(LloronaAction.None, LloronaArLogic.Finish(short1999).action);
        }

        [Test]
        public void ReleasingTheLightCancelsAndAnInterruptedCircleCancelsButACleanCircleFinishes()
        {
            var named = View(LloronaHostFrames.NamedSolo);
            var press = new LloronaHoldPress();
            press.Begin(LloronaArLogic.Objective(named, false), named, 0);
            var light = View(LloronaHostFrames.LightHoldSolo);
            Assert.AreEqual(LloronaAction.HoldAck, press.Step(light, false, 0.1f).action);
            press.Release();
            AssertWire(press.Step(light, false, 0.2f), "{'type':'cancel','channelId':'hold-1'}");
            Assert.IsFalse(press.Active);

            // Duo circle holder: a clean release finishes it.
            var idleHolder = View(Edit(LloronaHostFrames.CircleHolder, ClearCircleHold));
            var begin = LloronaArLogic.Objective(idleHolder, false);
            AssertWire(begin, "{'type':'beginCircle'}");
            press.Begin(begin, idleHolder, 0);
            var holder = View(LloronaHostFrames.CircleHolder);
            AssertWire(press.Step(holder, false, 0.1f), "{'type':'holdAck','channelId':'hold-1'}");
            press.Release();
            AssertWire(press.Step(holder, false, 0.2f), "{'type':'finishCircle','channelId':'hold-1'}");

            // Moving out of the circle interrupts instead: cancel, never a clean finish.
            press.Begin(begin, idleHolder, 1);
            Assert.AreEqual(LloronaAction.HoldAck, press.Step(holder, false, 1.1f).action);
            var moved = View(Edit(LloronaHostFrames.CircleHolder, f => f["you"]["nodeId"] = "hall-fork"));
            AssertWire(press.Step(moved, false, 1.2f), "{'type':'cancel','channelId':'hold-1'}");
        }

        [Test]
        public void ABrokenRiteAttemptOrANewRoundDropsTheHoldWithoutSendingAnythingStale()
        {
            var named = View(LloronaHostFrames.NamedSolo);
            var press = new LloronaHoldPress();
            press.Begin(LloronaArLogic.Objective(named, false), named, 0);
            Assert.AreEqual(LloronaAction.HoldAck, press.Step(View(LloronaHostFrames.LightHoldSolo), false, 0.1f).action);
            var broken = View(Edit(LloronaHostFrames.LightHoldSolo, f =>
            {
                f["haunt"]["ritual"]["attemptId"] = "rite-a2";
                f["haunt"]["ritual"]["intensity"] = 1;
            }));
            Assert.AreEqual(LloronaAction.None, press.Step(broken, false, 0.7f).action);
            Assert.IsFalse(press.Active);

            var circle = new LloronaHoldPress();
            var idle = View(Edit(LloronaHostFrames.CircleHolder, ClearCircleHold));
            circle.Begin(LloronaArLogic.Objective(idle, false), idle, 0);
            var round = View(Edit(LloronaHostFrames.CircleHolder, f => f["haunt"]["phase"] = "BREATHER_2"));
            Assert.AreEqual(LloronaAction.None, circle.Step(round, false, 0.1f).action);
            Assert.IsFalse(circle.Active);
        }

        // ------------------------------------------------------------------ circle roles and solo

        [Test]
        public void TheCallerIsNeverACircleHolderAndSoloNeedsNoCircle()
        {
            var bystander = View(Edit(LloronaHostFrames.WhisperBystander, f => { }));
            AssertWire(LloronaArLogic.Objective(bystander, false), "{'type':'beginCircle'}");

            // The caller at the hall (the mirror step is elsewhere) still never offers the circle.
            var caller = View(Edit(LloronaHostFrames.NamedCaller, f => f["you"]["nodeId"] = "hall"));
            Assert.IsTrue(caller.iAmCaller);
            Assert.IsNull(LloronaArLogic.Objective(caller, false).ToWire());

            var soloAtHall = View(Edit(LloronaHostFrames.CarryingSolo, f => f["you"]["nodeId"] = "hall"));
            Assert.AreEqual(0, soloAtHall.circleRequired);
            Assert.IsNull(LloronaArLogic.Objective(soloAtHall, false).ToWire(), "solo: the mirror hold is the circle");
            StringAssert.Contains("the light is the circle", LloronaArLogic.Status(View(LloronaHostFrames.NamedSolo)));

            var duoNamed = View(LloronaHostFrames.NamedCaller);
            AssertWire(LloronaArLogic.Objective(duoNamed, false), "{'type':'beginLight','attemptId':'rite-a1'}");
            var incomplete = View(Edit(LloronaHostFrames.NamedCaller, f => f["haunt"]["ritual"]["circle"]["complete"] = false));
            Assert.IsNull(LloronaArLogic.Objective(incomplete, false).ToWire(), "the light waits for the circle");
            StringAssert.Contains("Wait for the circle", LloronaArLogic.Status(incomplete));
        }

        [Test]
        public void CirclePracticeIsOfferedInRoundTwoAndAnExistingHolderCannotStartAnother()
        {
            var practice = View(Edit(LloronaHostFrames.PracticeCircle, ClearCircleHold));
            AssertWire(LloronaArLogic.Objective(practice, false), "{'type':'beginCircle'}");
            var holding = View(LloronaHostFrames.PracticeCircle);
            Assert.IsTrue(holding.iAmCircle);
            Assert.IsNull(LloronaArLogic.Objective(holding, false).ToWire());
            StringAssert.Contains("Circle practice", LloronaArLogic.Status(holding));
            var wrongRound = View(Edit(LloronaHostFrames.PracticeCircle, f =>
            {
                ClearCircleHold(f);
                f["haunt"]["phase"] = "R1";
            }));
            Assert.IsNull(LloronaArLogic.Objective(wrongRound, false).ToWire());
        }

        [Test]
        public void HoldsAskForStillnessAndNeverSendMotionOrPoseTotals()
        {
            foreach (string frame in new[] { LloronaHostFrames.LightHoldSolo, LloronaHostFrames.CircleHolder })
            {
                var view = View(frame);
                Assert.IsTrue(LloronaArLogic.NeedsStillness(view));
                StringAssert.Contains("Keep your hands and phone still", LloronaArLogic.Status(view));
            }
            Assert.IsFalse(LloronaArLogic.NeedsStillness(View(LloronaHostFrames.NamedSolo)));
            StringAssert.DoesNotContain("Keep your hands", LloronaArLogic.Status(View(LloronaHostFrames.NamedSolo)));
            foreach (string name in Enum.GetNames(typeof(LloronaAction)))
            {
                StringAssert.DoesNotContain("Motion", name);
                StringAssert.DoesNotContain("Pose", name);
                StringAssert.DoesNotContain("Report", name);
            }
        }

        // ------------------------------------------------------------------ the five-verse rite

        [Test]
        public void AFinishedVerseIsProgressNotAWinOrAnAbandonment()
        {
            var light = View(LloronaVerseFrames.VerseLight);
            var surge = View(LloronaVerseFrames.VerseSurge);
            Assert.AreEqual(1, light.verse);
            Assert.AreEqual(5, light.verses);
            Assert.AreEqual(2, surge.verse);
            Assert.AreEqual(7, surge.surge);
            Assert.AreEqual("R3", surge.phase);
            Assert.IsFalse(surge.banished);
            StringAssert.Contains("Verse 1 of 5", LloronaArLogic.Status(light));
            StringAssert.Contains("Verse 2 of 5 · SURGE: kill 7", LloronaArLogic.Status(surge));
            var cues = new List<string>();
            LloronaArLogic.Cues(light, surge, cues);
            CollectionAssert.Contains(cues, "Verse 1 done · verse 2 of 5 · a surge rises");
            Assert.IsFalse(cues.Exists(cue => cue.Contains("abandoned") || cue.Contains("breaks")), string.Join(" / ", cues));
            cues.Clear();
            LloronaArLogic.Cues(surge, light, cues);
            CollectionAssert.Contains(cues, "Back to verse 1 of 5");
        }

        [Test]
        public void TheSurgeHoldsBackTheLightAndItsShadowsAreStruckFirst()
        {
            var named = View(LloronaVerseFrames.VerseNamed);
            Assert.AreEqual(LloronaAction.BeginLight, LloronaArLogic.Objective(named, false).action);
            var blocked = View(Edit(LloronaVerseFrames.VerseNamed, f => f["haunt"]["ritual"]["surge"] = 2));
            Assert.IsNull(LloronaArLogic.Objective(blocked, false).ToWire());
            StringAssert.Contains("The surge blocks the light", LloronaArLogic.Status(blocked));
            var mixed = View(Edit(LloronaVerseFrames.VerseSurge, f =>
            {
                var enemies = (JArray)f["haunt"]["enemies"];
                enemies[0]["surge"] = false;
                f["haunt"]["strikeTargets"] = new JArray("llorona", enemies[0]["id"], enemies[1]["id"]);
            }));
            Assert.AreEqual((string)JObject.Parse(LloronaVerseFrames.VerseSurge)["haunt"]["enemies"][1]["id"],
                LloronaArLogic.Combat(mixed, false, false).id);
        }

        [Test]
        public void SanityAndSurgeRefusalsAreExplained()
        {
            StringAssert.Contains("Sanity returns", LloronaArLogic.ErrorText("SANITY_BROKEN"));
            StringAssert.Contains("surge", LloronaArLogic.ErrorText("RITUAL_BLOCKED"));
            StringAssert.Contains("Nothing", LloronaArLogic.ErrorText("NO_CHARGE"));
            StringAssert.Contains("Too early", LloronaArLogic.ErrorText("TOO_EARLY"));
            var broken = View(Edit(LloronaVerseFrames.VerseSurge, f =>
            {
                f["you"]["sanity"] = 0;
                f["you"]["nodeId"] = "hall";
            }));
            Assert.IsNull(LloronaArLogic.Objective(broken, false).ToWire());
            StringAssert.Contains("Sanity broken", LloronaArLogic.Status(broken));
            var grasp = View(Edit(LloronaVerseFrames.VerseSurge, f => f["haunt"]["attacks"] =
                JArray.Parse("[{'id':'atk-9','creatureId':'llorona','targetId':'p1','hitInMs':1500}]")));
            StringAssert.Contains("HER GRASP · Incoming", LloronaArLogic.Status(grasp));
        }

        // ------------------------------------------------------------------ wire contract

        [Test]
        public void EveryVerbCarriesOnlyTheFieldsTheHostSchemaAccepts()
        {
            AssertWire(new LloronaCommand(LloronaAction.PickupItem, "keepsake-1"), "{'type':'pickupItem','itemId':'keepsake-1'}");
            AssertWire(new LloronaCommand(LloronaAction.DropItem, "keepsake-1"), "{'type':'dropItem','itemId':'keepsake-1'}");
            AssertWire(new LloronaCommand(LloronaAction.Strike, "llorona"), "{'type':'strike','targetId':'llorona'}");
            AssertWire(new LloronaCommand(LloronaAction.Revive, "p3"), "{'type':'revive','targetId':'p3'}");
            AssertWire(new LloronaCommand(LloronaAction.CancelRevive), "{'type':'cancelRevive'}");
            AssertWire(new LloronaCommand(LloronaAction.Sidestep), "{'type':'sidestep'}");
            AssertWire(new LloronaCommand(LloronaAction.BeginCircle), "{'type':'beginCircle'}");
            AssertWire(new LloronaCommand(LloronaAction.FinishCircle, "c1"), "{'type':'finishCircle','channelId':'c1'}");
            AssertWire(new LloronaCommand(LloronaAction.HoldAck, "c1"), "{'type':'holdAck','channelId':'c1'}");
            AssertWire(new LloronaCommand(LloronaAction.Cancel, "c1"), "{'type':'cancel','channelId':'c1'}");
            AssertWire(new LloronaCommand(LloronaAction.PresentKeepsake, attemptId: "a1"), "{'type':'presentKeepsake','attemptId':'a1'}");
            AssertWire(new LloronaCommand(LloronaAction.SpeakTrueName, attemptId: "a1"), "{'type':'speakTrueName','attemptId':'a1'}");
            AssertWire(new LloronaCommand(LloronaAction.BeginLight, attemptId: "a1"), "{'type':'beginLight','attemptId':'a1'}");
            AssertWire(new LloronaCommand(LloronaAction.FinishLight, "c1", "a1"),
                "{'type':'finishLight','attemptId':'a1','channelId':'c1'}");
            // Required ids are never defaulted, and the true name is not a field of any verb.
            foreach (var bad in new[]
            {
                new LloronaCommand(LloronaAction.PresentKeepsake), new LloronaCommand(LloronaAction.SpeakTrueName, "x"),
                new LloronaCommand(LloronaAction.BeginLight, " "), new LloronaCommand(LloronaAction.FinishLight, "c1"),
                new LloronaCommand(LloronaAction.FinishLight, attemptId: "a1"), new LloronaCommand(LloronaAction.FinishCircle),
                new LloronaCommand(LloronaAction.HoldAck, " "), new LloronaCommand(LloronaAction.Strike),
                new LloronaCommand(LloronaAction.PickupItem), new LloronaCommand(LloronaAction.None),
            })
                Assert.IsNull(bad.ToWire(), bad.action.ToString());
        }

        [Test]
        public void RitualTapsBindToTheAttemptOnScreenAndStaleTapsAreRejected()
        {
            var at = View(Edit(LloronaHostFrames.CarryingSolo, f => f["you"]["nodeId"] = "spine"));
            var pressed = LloronaArLogic.Ritual(at, false);
            Assert.IsTrue(LloronaArLogic.MatchesRitual(pressed, at, false));
            var next = View(Edit(LloronaHostFrames.CarryingSolo, f =>
            {
                f["you"]["nodeId"] = "spine";
                f["haunt"]["ritual"]["attemptId"] = "rite-a2";
            }));
            Assert.IsFalse(LloronaArLogic.MatchesRitual(pressed, next, false));

            var press = new LloronaTapPress();
            press.Begin(5, 1, at, pressed, pressed);
            press.Revalidate(1, next, LloronaArLogic.Ritual(next, false));
            Assert.IsNull(press.Release(5, 1, next, LloronaArLogic.Ritual(next, false)).ToWire());
            press.Begin(5, 1, at, pressed, pressed);
            Assert.IsNull(press.Release(6, 1, at, pressed).ToWire(), "another finger cannot release it");
            press.Begin(5, 1, at, pressed, pressed);
            Assert.IsNull(press.Release(5, 2, at, pressed).ToWire(), "a new session cannot reuse it");
            press.Begin(5, 1, at, pressed, pressed);
            AssertWire(press.Release(5, 1, at, pressed), "{'type':'presentKeepsake','attemptId':'rite-a1'}");

            // Only the caller may say the name; a teammate sees no tap.
            var teammate = View(Edit(LloronaHostFrames.PresentSolo, f =>
            {
                f["haunt"]["ritual"]["callerId"] = "p9";
                f["players"][0]["roles"] = new JArray();
            }));
            Assert.IsNull(LloronaArLogic.Ritual(teammate, false).ToWire());
        }

        // ------------------------------------------------------------------ keepsake, strike, sidestep, rescue

        [Test]
        public void TheKeepsakeIsOnlyOfferedInRoundThreeWithOneFreeSlot()
        {
            var r3 = View(LloronaHostFrames.ShadowAttack);
            AssertWire(LloronaArLogic.Item(r3, false, true), "{'type':'pickupItem','itemId':'keepsake-1'}");
            Assert.IsNull(LloronaArLogic.Item(r3, false, false).ToWire());
            Assert.IsNull(LloronaArLogic.Item(r3, true, true).ToWire(), "gated");

            // Real R1 frame: the item is listed near p1, but the host answers ITEM_UNAVAILABLE before R3.
            var r1 = View(LloronaHostFrames.TutorialVoiceSolo);
            CollectionAssert.Contains(new List<string> { (string)Frame(LloronaHostFrames.TutorialVoiceSolo)["you"]["nearbyItems"][0] }, "keepsake-1");
            Assert.IsNull(LloronaArLogic.Item(r1, false, true).ToWire());

            var carrying = View(LloronaHostFrames.CarryingSolo);
            AssertWire(LloronaArLogic.Item(carrying, false, false), "{'type':'dropItem','itemId':'keepsake-1'}");
            var full = View(Edit(LloronaHostFrames.ShadowAttack, f => f["you"]["inventory"] = new JArray("keepsake-1")));
            Assert.IsNull(LloronaArLogic.Item(full, false, true).ToWire());
            // Busy holds block both taps.
            Assert.IsNull(LloronaArLogic.Item(View(LloronaHostFrames.LightHoldSolo), false, false).ToWire());
        }

        [Test]
        public void StrikePicksShadowsFirstAndTheGhostOnlyWhenListedAndAwake()
        {
            var attack = View(LloronaHostFrames.ShadowAttack);
            AssertWire(LloronaArLogic.Combat(attack, false, false), "{'type':'strike','targetId':'shadow-8'}");
            var ghostOnly = View(LloronaHostFrames.NamedSolo);
            AssertWire(LloronaArLogic.Combat(ghostOnly, false, false), "{'type':'strike','targetId':'llorona'}");
            var quiet = View(Edit(LloronaHostFrames.NamedSolo, f =>
            {
                f["llorona"]["suppressed"] = true;
                f["llorona"]["suppressedRemainingMs"] = 9000;
            }));
            Assert.IsNull(LloronaArLogic.Combat(quiet, false, false).ToWire());
            StringAssert.Contains("She is quiet 9s", LloronaArLogic.Status(quiet));
            var beforeThree = View(Edit(LloronaHostFrames.PracticeCaller, f => f["haunt"]["strikeTargets"] = new JArray("llorona")));
            Assert.IsNull(LloronaArLogic.Combat(beforeThree, false, false).ToWire(), "the ghost is only a target in R3");
            Assert.IsNull(LloronaArLogic.Combat(View(LloronaHostFrames.LightHoldSolo), false, false).ToWire(), "busy");
        }

        [Test]
        public void SidestepOpensInTheLastHalfSecondOfAnAttackAimedAtThisSeat()
        {
            var early = View(LloronaHostFrames.ShadowAttack);
            Assert.AreEqual(1000, early.incomingMs);
            Assert.IsFalse(early.canSidestep);
            StringAssert.Contains("SHADOW ATTACK · Incoming", LloronaArLogic.Status(early));
            Assert.IsNull(LloronaArLogic.Combat(early, false, true).ToWire());
            var close = View(Edit(LloronaHostFrames.ShadowAttack, f => f["haunt"]["attacks"][0]["hitInMs"] = 500));
            AssertWire(LloronaArLogic.Combat(close, false, true), "{'type':'sidestep'}");
            StringAssert.Contains("Sidestep now", LloronaArLogic.Status(close));
            // The same public attacks are not aimed at the other seat.
            var other = View(LloronaHostFrames.WhisperBystander);
            Assert.AreEqual(-1, other.incomingMs);
            Assert.AreEqual(0, other.incomingIds.Count);
        }

        [Test]
        public void ReviveStaysOfferedWhileAnotherPlayerRevivesTheTarget()
        {
            var view = View(Edit(LloronaHostFrames.WhisperBystander, f =>
            {
                f["players"][0]["downed"] = true;
                f["players"][0]["nodeId"] = "corner-a";
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p9','targetId':'p1','remainingMs':900}]");
            }));
            AssertWire(LloronaArLogic.Rescue(view, false), "{'type':'revive','targetId':'p1'}");
        }

        [Test]
        public void ReviveUsesTheGraphAndIsBlockedWhileBusy()
        {
            var down = View(Edit(LloronaHostFrames.WhisperBystander, f =>
            {
                f["players"][0]["downed"] = true;
                f["players"][0]["nodeId"] = "corner-a";
            }));
            AssertWire(LloronaArLogic.Rescue(down, false), "{'type':'revive','targetId':'p1'}");
            var rescuing = View(Edit(LloronaHostFrames.WhisperBystander, f =>
            {
                f["players"][0]["downed"] = true;
                f["players"][0]["nodeId"] = "corner-a";
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p2','targetId':'p1','remainingMs':900}]");
            }));
            AssertWire(LloronaArLogic.Rescue(rescuing, false), "{'type':'cancelRevive'}");
            Assert.IsNull(LloronaArLogic.Combat(rescuing, false, false).ToWire());
            Assert.IsNull(LloronaArLogic.Rescue(View(LloronaHostFrames.CircleHolder), false).ToWire());
        }

        [Test]
        public void GatingHostPauseStopAndLostTrackingBlockEveryAction()
        {
            Assert.IsFalse(LloronaArLogic.LocalizationLost(true, false, false));
            Assert.IsFalse(LloronaArLogic.LocalizationLost(false, true, false));
            Assert.IsFalse(LloronaArLogic.LocalizationLost(true, true, true));
            Assert.IsTrue(LloronaArLogic.LocalizationLost(true, true, false));
            Action<JObject>[] blockers =
            {
                f => f["haunt"]["hostPaused"] = true,
                f => f["you"]["trackingState"] = "lost",
                f => f["you"]["downed"] = true,
                f => f["you"]["connected"] = false,
                f => f["stop"]["stopped"] = true,
            };
            foreach (var blocker in blockers)
            {
                var view = View(Edit(LloronaHostFrames.NamedSolo, blocker));
                Assert.IsNull(LloronaArLogic.Objective(view, false).ToWire());
                Assert.IsNull(LloronaArLogic.Combat(view, false, false).ToWire());
                Assert.IsNull(LloronaArLogic.Item(view, false, false).ToWire());
            }
            Assert.IsNull(LloronaArLogic.Objective(View(LloronaHostFrames.NamedSolo), true).ToWire());
            // A breather has no ritual, strikes or circle, but the keepsake can still be dropped there.
            var breather = View(Edit(LloronaHostFrames.NamedSolo, f => f["haunt"]["phase"] = "BREATHER_2"));
            Assert.IsNull(LloronaArLogic.Objective(breather, false).ToWire());
            Assert.IsNull(LloronaArLogic.Combat(breather, false, false).ToWire());
            AssertWire(LloronaArLogic.Item(breather, false, false), "{'type':'dropItem','itemId':'keepsake-1'}");
        }

        // ------------------------------------------------------------------ whispers (the private lies)

        [Test]
        public void WhispersComeOnlyFromOwnSeatAndAnotherPlayersLiesAreNeverRendered()
        {
            var bystander = LloronaArLogic.Parse(Frame(LloronaHostFrames.WhisperBystander), "p2", true);
            Assert.AreEqual(1, bystander.whispers.Count);
            Assert.AreEqual("false-name", bystander.whispers[0].kind);
            Assert.AreEqual("mouth", bystander.whispers[0].nodeId);
            StringAssert.Contains("RUX", LloronaArLogic.Status(bystander));

            // The other seat in the same host run sees no whisper, and p2's frame is useless to a phone signed in as p1.
            Assert.AreEqual(0, View(LloronaHostFrames.ShadowAttack).whispers.Count);
            StringAssert.DoesNotContain("RUX", LloronaArLogic.Status(View(LloronaHostFrames.ShadowAttack)));
            var wrongSeat = LloronaArLogic.Parse(Frame(LloronaHostFrames.WhisperBystander), "p1", true);
            Assert.IsFalse(wrongSeat.IsLlorona);
            Assert.AreEqual(0, wrongSeat.whispers.Count);

            // Hostile shapes: lies hung on the public roster, the haunt, the ghost, the director or a stale session never render.
            var hostile = Edit(LloronaHostFrames.ShadowAttack, f =>
            {
                var lie = JObject.Parse("{'id':'lie-r3-b1-0','kind':'fake-knock','claimNodeId':'corner-b','claimPlayerId':null,'label':null,'tutorial':false,'remainingMs':9000}");
                ((JObject)f["players"][1])["lies"] = new JArray(lie.DeepClone());
                ((JObject)f["haunt"])["lies"] = new JArray(lie.DeepClone());
                ((JObject)f["llorona"])["lies"] = new JArray(lie.DeepClone());
                f["director"] = new JObject { ["lies"] = new JArray(lie.DeepClone()) };
            });
            var view = LloronaArLogic.Parse(hostile, "p1", true);
            Assert.AreEqual(0, view.whispers.Count);
            Assert.IsFalse(LloronaArLogic.Status(view).Contains("knock", StringComparison.OrdinalIgnoreCase));
            Assert.AreEqual(0, LloronaArLogic.Parse(Frame(LloronaHostFrames.WhisperBystander), "p2", false).whispers.Count);
        }

        [Test]
        public void WhisperTextIsNeverLabelledAsFalseForEveryKindAndTutorialFlag()
        {
            string[] forbidden = { "lie", "lies", "false", "fake", "untrue", "trick", "decoy", "tutorial", "practice", "illusion" };
            foreach (bool tutorial in new[] { false, true })
            foreach (string kind in new[] { "fake-voice", "fake-knock", "false-name" })
            foreach (bool teammate in new[] { false, true })
            {
                var frame = Edit(LloronaHostFrames.WhisperBystander, f =>
                {
                    f["you"]["lies"] = new JArray(JObject.FromObject(new
                    {
                        id = "lie-r3-b1-0", kind, claimNodeId = "corner-b", claimPlayerId = teammate ? "p1" : null,
                        label = kind == "false-name" ? "VEK" : null, tutorial, remainingMs = 7000
                    }));
                });
                var view = LloronaArLogic.Parse(frame, "p2", true);
                Assert.AreEqual(1, view.whispers.Count, kind);
                string text = LloronaArLogic.WhisperText(view, view.whispers[0]);
                string all = (text + "\n" + LloronaArLogic.Status(view)).ToLowerInvariant();
                foreach (string word in forbidden)
                    Assert.IsFalse(System.Text.RegularExpressions.Regex.IsMatch(all, @"\b" + word + @"\b"), word + " in: " + all);
                StringAssert.Contains("corner b", text, "staged at the claimed node");
                if (kind == "fake-voice" && teammate) StringAssert.Contains("Killer calls from corner b", text);
            }
            // Tutorial and ordinary whispers read identically.
            string Say(bool tutorial) => LloronaArLogic.Status(LloronaArLogic.Parse(Edit(LloronaHostFrames.WhisperBystander,
                f => f["you"]["lies"][0]["tutorial"] = tutorial), "p2", true));
            Assert.AreEqual(Say(false), Say(true));
        }

        [Test]
        public void RealSoloTutorialVoiceAndKnockRenderAtTheirClaimedNodes()
        {
            var voice = View(LloronaHostFrames.TutorialVoiceSolo);
            Assert.AreEqual("fake-voice", voice.whispers[0].kind);
            Assert.IsNull(voice.whispers[0].playerId, "solo has no teammate to name");
            StringAssert.Contains("A voice calls from corner b", LloronaArLogic.Status(voice));
            var knock = View(LloronaHostFrames.KnockSolo);
            StringAssert.Contains("A knock at", LloronaArLogic.Status(knock));
            Assert.IsNotNull(knock.whispers[0].nodeId);
            // The status keeps the trust-the-roster nudge only in the lobby and prep, never attached to a particular whisper.
            StringAssert.Contains("Trust the roster", LloronaArLogic.Status(View(LloronaHostFrames.LobbySolo)));
        }

        [Test]
        public void MalformedWhispersAreIgnoredAndCappedWithoutThrowing()
        {
            var frame = Edit(LloronaHostFrames.WhisperBystander, f =>
            {
                f["you"]["lies"] = JArray.Parse(@"[
                    null, 3, {}, {'id':' ','kind':'fake-knock','remainingMs':5},
                    {'id':'a','kind':'fake-mystery','remainingMs':5},
                    {'id':'b','kind':'fake-knock','remainingMs':'5'},
                    {'id':'c','kind':'fake-knock','remainingMs':0},
                    {'id':'d','kind':'fake-knock','claimNodeId':null,'remainingMs':900},
                    {'id':'d','kind':'fake-knock','claimNodeId':'hall','remainingMs':900},
                    {'id':'e','kind':'false-name','claimNodeId':'hall','label':null,'remainingMs':900},
                    {'id':'f','kind':'fake-knock','claimNodeId':'hall','remainingMs':900},
                    {'id':'g','kind':'fake-knock','claimNodeId':'hall','remainingMs':900}]");
            });
            var view = LloronaArLogic.Parse(frame, "p2", true);
            Assert.AreEqual(LloronaArLogic.MaxWhispers, view.whispers.Count);
            Assert.AreEqual("d", view.whispers[0].id);
            StringAssert.Contains("A name is whispered", LloronaArLogic.WhisperText(view, view.whispers[1]));
            Assert.AreEqual(0, LloronaArLogic.Parse(Edit(LloronaHostFrames.WhisperBystander, f => f["you"]["lies"] = "bad"), "p2", true).whispers.Count);
        }

        // ------------------------------------------------------------------ cues derived from consecutive own-seat frames

        [Test]
        public void StateTransitionsRaiseEachHostCueOnceAndAReplayRaisesNone()
        {
            Assert.AreEqual("Keepsake presented", OneCue(LloronaHostFrames.CarryingSolo, LloronaHostFrames.PresentSolo,
                (a, b) => { a["you"]["nodeId"] = "spine"; }));
            Assert.AreEqual("Her true name is spoken", OneCue(LloronaHostFrames.PresentSolo, LloronaHostFrames.NamedSolo));
            Assert.AreEqual("The light holds", OneCue(LloronaHostFrames.NamedSolo, LloronaHostFrames.LightHoldSolo));
            Assert.AreEqual(0, Cues(LloronaHostFrames.LightHoldSolo, LloronaHostFrames.LightHoldSolo).Count, "a replayed frame is silent");

            // Edits: a break, an abandon, the suppression pair and the banishing, none of which the recorded runs reach.
            var light = View(LloronaHostFrames.LightHoldSolo);
            var reset = View(Edit(LloronaHostFrames.LightHoldSolo, f =>
            {
                var rite = f["haunt"]["ritual"];
                rite["step"] = "idle"; rite["attemptId"] = "rite-a2"; rite["intensity"] = 1; rite["callerId"] = null;
                f["you"]["hold"] = null;
            }));
            Assert.AreEqual("The rite breaks · she grows stronger", Single(light, reset));
            var named = View(LloronaHostFrames.NamedSolo);
            var abandoned = View(Edit(LloronaHostFrames.NamedSolo, f =>
            {
                var rite = f["haunt"]["ritual"];
                rite["step"] = "idle"; rite["attemptId"] = "rite-a2"; rite["callerId"] = null;
            }));
            Assert.AreEqual("The rite is abandoned · fetch the keepsake again", Single(named, abandoned));

            var quiet = View(Edit(LloronaHostFrames.NamedSolo, f => f["llorona"]["suppressed"] = true));
            Assert.AreEqual("She falters", Single(named, quiet));
            var back = View(Edit(LloronaHostFrames.NamedSolo, f => f["llorona"]["recoveries"] = 1));
            Assert.AreEqual("She recovers (1/3)", Single(quiet, back));
            var banished = View(Edit(LloronaHostFrames.NamedSolo, f => f["llorona"]["banished"] = true));
            Assert.AreEqual("LLORONA BANISHED", Single(named, banished));

            // A new seat, a new stop generation or a new round never inherits the previous seat's transition.
            var otherSeat = LloronaArLogic.Parse(Frame(LloronaHostFrames.LightHoldCaller), "p1", true);
            var cues = new List<string>();
            LloronaArLogic.Cues(View(LloronaHostFrames.NamedSolo), otherSeat, cues);
            Assert.AreEqual(1, cues.Count, "same seat id, same round: a real transition");
            cues.Clear();
            LloronaArLogic.Cues(LloronaArLogic.Parse(Frame(LloronaHostFrames.CircleHolder), "p2", true), otherSeat, cues);
            Assert.AreEqual(0, cues.Count);
            cues.Clear();
            LloronaArLogic.Cues(View(LloronaHostFrames.NamedSolo), View(Edit(LloronaHostFrames.LightHoldSolo, f => f["stopGeneration"] = 1)), cues);
            Assert.AreEqual(0, cues.Count);
        }

        [Test]
        public void ANewWhisperRaisesOneCueAndEachShadowWindupIsAnnouncedOnce()
        {
            var before = View(LloronaHostFrames.ShadowAttack);
            var after = LloronaArLogic.Parse(Frame(LloronaHostFrames.WhisperBystander), "p2", true);
            var quietBystander = LloronaArLogic.Parse(Edit(LloronaHostFrames.WhisperBystander, f => f["you"]["lies"] = new JArray()), "p2", true);
            Assert.AreEqual("She whispers…", Single(quietBystander, after));
            Assert.AreEqual(0, Cues(LloronaHostFrames.WhisperBystander, LloronaHostFrames.WhisperBystander, "p2").Count);

            var seen = new HashSet<string>(StringComparer.Ordinal);
            Assert.AreEqual(2, LloronaArLogic.FreshAttacks(seen, before));
            Assert.AreEqual(0, LloronaArLogic.FreshAttacks(seen, before), "the same attack ids are never announced again");
            var next = View(Edit(LloronaHostFrames.ShadowAttack, f => f["haunt"]["attacks"].Last.AddAfterSelf(
                JObject.Parse("{'id':'atk-11','creatureId':'shadow-9','targetId':'p1','hitInMs':900}"))));
            Assert.AreEqual(1, LloronaArLogic.FreshAttacks(seen, next));
            Assert.AreEqual(0, LloronaArLogic.FreshAttacks(seen, LloronaArLogic.Parse(Frame(LloronaHostFrames.WhisperBystander), "p2", true)));
        }

        // ------------------------------------------------------------------ status text and bands

        [Test]
        public void StatusExplainsEachRiteStepWithoutLeakingIdsOrPrivateMeters()
        {
            StringAssert.Contains("Fetch the keepsake at corner a", LloronaArLogic.Status(View(LloronaHostFrames.ShadowAttack)));
            StringAssert.Contains("Say her true name aloud", LloronaArLogic.Status(View(LloronaHostFrames.PresentSolo)));
            StringAssert.Contains("Hold the light at the mirror", LloronaArLogic.Status(View(LloronaHostFrames.NamedCaller)));
            StringAssert.Contains("Hold the circle at hall", LloronaArLogic.Status(View(Edit(LloronaHostFrames.CircleHolder, ClearCircleHold))));
            StringAssert.Contains("LIGHT 0/5000 ms", LloronaArLogic.Status(View(LloronaHostFrames.LightHoldCaller)));
            var grown = View(Edit(LloronaHostFrames.ShadowAttack, f => f["haunt"]["ritual"]["intensity"] = 2));
            StringAssert.Contains("She grows stronger (2)", LloronaArLogic.Status(grown));
            StringAssert.Contains("Sanity 100", LloronaArLogic.Status(grown), "own meter only");
            foreach (string frame in new[] { LloronaHostFrames.LightHoldCaller, LloronaHostFrames.ShadowAttack, LloronaHostFrames.CircleHolder })
            {
                string status = LloronaArLogic.Status(View(frame, frame == LloronaHostFrames.CircleHolder ? "p2" : "p1"));
                StringAssert.DoesNotContain("hold-", status);
                StringAssert.DoesNotContain("rite-a", status);
                StringAssert.DoesNotContain("keepsake-1", status);
                StringAssert.DoesNotContain("atk-", status);
            }
            Assert.AreEqual("ALL-STOP", LloronaArLogic.Status(View(Edit(LloronaHostFrames.NamedSolo, f => f["haunt"]["phase"] = "STOPPED"))));
            Assert.AreEqual("HOST PAUSED", LloronaArLogic.Status(View(Edit(LloronaHostFrames.NamedSolo, f => f["haunt"]["hostPaused"] = true))));
            string longName = new string('x', 300) + "\r\nbreak";
            var longCaller = View(Edit(LloronaHostFrames.NamedCaller, f =>
            {
                f["haunt"]["ritual"]["callerId"] = "p2";
                f["players"][1]["name"] = longName;
                f["players"][0]["roles"] = new JArray();
            }));
            string status2 = LloronaArLogic.Status(longCaller);
            Assert.IsFalse(status2.Contains("\r"));
            Assert.LessOrEqual(status2.Split('\n').Length, 4);
        }

        [Test]
        public void TouchRowBandsAreDisjointFromEachOtherAndFromEveryOtherHud()
        {
            var touch = new[]
            {
                HauntArHudBands.LloronaRitualBand, HauntArHudBands.LloronaHoldBand, HauntArHudBands.LloronaRescueBand,
                HauntArHudBands.LloronaStrikeBand, HauntArHudBands.LloronaDodgeBand,
                LloronaArLogic.ItemBand(true, true), LloronaArLogic.ItemBand(true, false),
            };
            for (int i = 0; i < touch.Length; i++)
            {
                for (int j = i + 1; j < touch.Length; j++) Assert.IsFalse(touch[i].Intersects(touch[j]), i + " vs " + j);
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(touch[i].Intersects(other), i + " vs " + other.yMin);
            }
            var take = LloronaArLogic.ItemBand(false, true);
            var drop = LloronaArLogic.ItemBand(false, false);
            Assert.IsFalse(take.Intersects(drop));
            foreach (var other in HauntArHudBands.OccupiedByOthers(0f, 0.94f, true))
            {
                Assert.IsFalse(take.Intersects(other));
                Assert.IsFalse(drop.Intersects(other));
            }
        }

        [TestCase("LOBBY"), TestCase("PREP"), TestCase("BREATHER_1"), TestCase("BREATHER_2")]
        [TestCase("R1"), TestCase("R2"), TestCase("R3"), TestCase("STOPPED")]
        public void StatusBandClearsShopSafetyAndTouchRowsOnFlatAndNotchedPhones(string phase)
        {
            var view = View(Edit(LloronaHostFrames.NamedSolo, f => f["haunt"]["phase"] = phase));
            foreach (float top in new[] { 1f, 0.98f, 0.94f, 0.90f })
            foreach (bool paused in new[] { false, true })
            {
                bool safety = paused || phase == "STOPPED";
                bool breather = phase.StartsWith("BREATHER");
                var band = LloronaArLogic.StatusBand(view, top, paused);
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

        // ------------------------------------------------------------------ routing

        [Test]
        public void RealHostFrameRoutesToLloronaAndKeepsTheFastPoseCadence()
        {
            var view = MinotaurClient.ParseSnapshot(Frame(LloronaHostFrames.LightHoldSolo), 3, 0);
            Assert.IsTrue(view.IsLloronaHaunt);
            Assert.IsTrue(view.IsWave13Haunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            Assert.IsFalse(view.IsSageHaunt || view.IsGuardianHaunt || view.IsFloodHaunt || view.IsBruteHaunt || view.IsDemonHaunt);
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(view));
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual("p1", view.hostId);
            // Stillness needs two pose samples within 500 ms, so the idle cadence is capped like Sage and Brute.
            Assert.AreEqual(0.25f, MinotaurClient.PoseHeartbeat(view, 1f));
            Assert.IsFalse(MinotaurHandsFreeLogic.OwnsSidestep(view));
            var sage = Edit(LloronaHostFrames.LightHoldSolo, f => f["scenarioId"] = "H9-01.name-and-wards");
            Assert.IsFalse(MinotaurClient.ParseSnapshot(sage, 3, 0).IsLloronaHaunt);
        }

        [Test]
        public void EncounterInventoryIsReadFromTheSeatAsOneKeepsake()
        {
            var shop = BreatherShopLogic.ParseShopState(Frame(LloronaHostFrames.CarryingSolo));
            Assert.IsTrue(shop.isEncounterInventory);
            CollectionAssert.AreEqual(new[] { "Keepsake" }, shop.encounterItems);
        }

        // ------------------------------------------------------------------ helpers

        private static JObject Frame(string json) => JObject.Parse(json);

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static void ClearCircleHold(JObject frame)
        {
            frame["you"]["hold"] = null;
            frame["haunt"]["ritual"]["circle"]["holderIds"] = new JArray();
            frame["players"][1]["roles"] = new JArray();
        }

        private static LloronaArView View(string json, string player = null) => Parse(json, player ?? DefaultSeat(json), true);
        private static LloronaArView View(JObject frame) => LloronaArLogic.Parse(frame, (string)frame["you"]["id"], true);
        private static LloronaArView Parse(string json, string player, bool current) => LloronaArLogic.Parse(Frame(json), player, current);

        private static string DefaultSeat(string json) => (string)Frame(json)["you"]["id"];

        private static List<string> Cues(string before, string after, string player = "p1")
        {
            var cues = new List<string>();
            LloronaArLogic.Cues(Parse(before, player, true), Parse(after, player, true), cues);
            return cues;
        }

        private static string OneCue(string before, string after, Action<JObject, JObject> edit = null)
        {
            var a = Frame(before);
            var b = Frame(after);
            edit?.Invoke(a, b);
            return Single(View(a), View(b));
        }

        private static string Single(LloronaArView before, LloronaArView after)
        {
            var cues = new List<string>();
            LloronaArLogic.Cues(before, after, cues);
            Assert.AreEqual(1, cues.Count, string.Join(" | ", cues));
            return cues[0];
        }

        private static void AssertWire(LloronaCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
