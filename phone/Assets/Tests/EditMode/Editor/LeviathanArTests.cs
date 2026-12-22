#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H7-01 Leviathan (H7-01.three-seals) phone presenter. Frames come from <see cref="LeviathanHostFrames"/>: real per-seat snapshots
    /// recorded from the Track A unified host. The recorded runs never reach a lash, a withdrawal, a downed seat or a revive, and a
    /// few other states need one field changed; every test that does that says so ("Edit").
    /// </summary>
    [TestFixture]
    public sealed class LeviathanArTests
    {
        // ------------------------------------------------------------------ parsing real host frames

        [Test]
        public void RealSoloFramesParseTheCoilSealsAndSerpent()
        {
            var lobby = LeviathanArLogic.Parse(Frame(LeviathanHostFrames.LobbySolo), "p1", true);
            Assert.IsTrue(lobby.IsLeviathan);
            Assert.AreEqual("LOBBY", lobby.phase);
            Assert.IsTrue(lobby.soloHard);
            Assert.AreEqual(3, lobby.sealsRequired);
            Assert.AreEqual("sequential", lobby.sealMode);

            var entry = View(LeviathanHostFrames.EntrySolo);
            Assert.AreEqual("R3", entry.phase);
            Assert.IsTrue(entry.bossPresent);
            Assert.AreEqual("spine", entry.bossNode);
            Assert.IsFalse(entry.withdrawn);
            Assert.AreEqual(300000, entry.coilRemainingMs);
            Assert.IsFalse(entry.sealsOpen);
            Assert.AreEqual(4, entry.clearsNeeded);
            Assert.AreEqual(3, entry.anchors.Count);
            Assert.AreEqual("hall-fork", entry.anchors[0].nodeId);
            Assert.AreEqual(2000, entry.clearMs);
            Assert.AreEqual(5000, entry.sealMs);
            Assert.AreEqual(100, entry.hp);
            Assert.AreEqual(100, entry.sanity);

            var hold = View(LeviathanHostFrames.SealHoldSolo);
            Assert.AreEqual("hold-6", hold.holdId);
            Assert.AreEqual(LeviathanArLogic.SealKind, hold.holdKind);
            Assert.AreEqual("hall-fork", hold.holdNode);
            Assert.AreEqual(5000, hold.holdRemainingMs);
            Assert.AreEqual("p1", hold.anchors[0].holderId);

            var done = View(LeviathanHostFrames.CompleteSolo);
            Assert.AreEqual("COMPLETE", done.phase);
            Assert.AreEqual("LEVIATHAN_THREE_SEALS", done.outcome);
            StringAssert.Contains("THE COIL OPENS", LeviathanArLogic.Status(done));
        }

        [Test]
        public void RealDuoFramesParseSimultaneousSealsAndTheSharedOverlap()
        {
            var a = LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoSealHoldA), "p1", true);
            Assert.IsFalse(a.soloHard);
            Assert.AreEqual("simultaneous", a.sealMode);
            Assert.AreEqual(2, a.partyN);
            Assert.AreEqual(2, a.sealsRequired);
            Assert.IsTrue(a.anchors[0].active && a.anchors[1].active);
            Assert.IsFalse(a.anchors[2].active, "two seals: tribute-door is not an anchor");
            Assert.AreEqual("p1", a.anchors[0].holderId);
            Assert.AreEqual("p2", a.anchors[1].holderId);
            Assert.IsTrue(a.overlapActive);
            Assert.AreEqual(0, a.overlapMs);
            Assert.AreEqual(5, a.clearsNeeded);
            var b = LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoSealHoldB), "p2", true);
            Assert.AreEqual("corner-b", b.holdNode);
            Assert.AreNotEqual(a.holdId, b.holdId);
            Assert.AreEqual(5000, LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoOverlapA), "p1", true).overlapMs);
        }

        [Test]
        public void APartialLobbyFrameAndEveryMalformedShapeDoNotEnableGameplay()
        {
            // Edit: a lobby frame whose haunt block has not filled in seals, anchors, enemies or tells yet.
            var partial = View(Edit(LeviathanHostFrames.LobbySolo, f =>
            {
                foreach (string key in new[] { "seals", "anchors", "enemies", "tells", "boss", "revives" }) ((JObject)f["haunt"]).Remove(key);
            }));
            Assert.IsTrue(partial.IsLeviathan);
            Assert.AreEqual(0, partial.anchors.Count);
            Assert.IsFalse(LeviathanArLogic.CanAct(partial, false));
            Assert.IsNotNull(LeviathanArLogic.Status(partial));

            Assert.IsFalse(LeviathanArLogic.Parse(null).IsLeviathan);
            Assert.IsFalse(LeviathanArLogic.Parse(JObject.Parse("{'scenarioId':3,'haunt':'bad'}")).IsLeviathan);
            Assert.IsFalse(LeviathanArLogic.Parse(Frame(LeviathanHostFrames.SealHoldSolo), "p1", false).IsLeviathan, "stale session");
            Assert.IsFalse(LeviathanArLogic.Parse(Frame(LeviathanHostFrames.LobbyOtherHaunt), "p1", true).IsLeviathan, "another haunt's frame");
            Assert.IsFalse(LeviathanArLogic.Parse(Frame(LeviathanHostFrames.SealHoldSolo), "p2", true).IsLeviathan, "another seat's id");
            var junk = LeviathanArLogic.Parse(JObject.Parse(
                "{'scenarioId':'H7-01.three-seals','you':[1],'haunt':3,'players':7,'nodes':'x'}"));
            Assert.IsTrue(junk.IsLeviathan);
            Assert.IsFalse(LeviathanArLogic.CanAct(junk, false));
            Assert.IsNull(LeviathanArLogic.Seal(junk, false).ToWire());
            Assert.IsNull(LeviathanArLogic.Clear(junk, false).ToWire());
            Assert.IsNull(LeviathanArLogic.Combat(junk, false, false).ToWire());
            var llorona = Edit(LeviathanHostFrames.SealHoldSolo, f => f["scenarioId"] = "H4-01.seance-banish");
            llorona["haunt"]["scenarioId"] = "H4-01.seance-banish";
            Assert.IsFalse(LeviathanArLogic.Parse(llorona).IsLeviathan);

            var hostile = Edit(LeviathanHostFrames.EntrySolo, f =>
            {
                f["haunt"]["anchors"] = JArray.Parse("[null, 3, {}, {'nodeId':7}, {'nodeId':'hall-fork','crushInMs':'x'}]");
                f["haunt"]["enemies"] = JArray.Parse("[null, {'id':' '}, {'id':'e','alive':false}, {'id':'g','nodeId':'hall','alive':true}]");
                f["haunt"]["tells"] = JArray.Parse("[null, {'id':'t'}, {'id':'t','kind':'bogus','hitInMs':5}, {'id':'u','kind':'lash','hitInMs':-1}]");
            });
            var view = LeviathanArLogic.Parse(hostile, "p1", true);
            Assert.AreEqual(1, view.anchors.Count);
            Assert.AreEqual(-1, view.anchors[0].crushInMs);
            Assert.AreEqual(1, view.enemies.Count);
            Assert.AreEqual(0, view.tells.Count);
        }

        // ------------------------------------------------------------------ wire contract

        [Test]
        public void EveryVerbCarriesOnlyTheFieldsTheHostSchemaAccepts()
        {
            AssertWire(new LeviathanCommand(LeviathanAction.Strike, "leviathan"), "{'type':'strike','targetId':'leviathan'}");
            AssertWire(new LeviathanCommand(LeviathanAction.Strike, "flood-spawn-3", "sword"),
                "{'type':'strike','targetId':'flood-spawn-3','weapon':'sword'}");
            AssertWire(new LeviathanCommand(LeviathanAction.Strike, "flood-spawn-3", "punch"),
                "{'type':'strike','targetId':'flood-spawn-3','weapon':'punch'}");
            AssertWire(new LeviathanCommand(LeviathanAction.Sidestep), "{'type':'sidestep'}");
            AssertWire(new LeviathanCommand(LeviathanAction.Revive, "p3"), "{'type':'revive','targetId':'p3'}");
            AssertWire(new LeviathanCommand(LeviathanAction.CancelRevive, "p3"), "{'type':'cancelRevive'}");
            AssertWire(new LeviathanCommand(LeviathanAction.BeginSeal), "{'type':'beginSeal'}");
            AssertWire(new LeviathanCommand(LeviathanAction.FinishSeal, "c1"), "{'type':'finishSeal','channelId':'c1'}");
            AssertWire(new LeviathanCommand(LeviathanAction.BeginClear, "tribute-door"), "{'type':'beginClear','nodeId':'tribute-door'}");
            AssertWire(new LeviathanCommand(LeviathanAction.FinishClear, "c1"), "{'type':'finishClear','channelId':'c1'}");
            AssertWire(new LeviathanCommand(LeviathanAction.HoldAck, "c1"), "{'type':'holdAck','channelId':'c1'}");
            AssertWire(new LeviathanCommand(LeviathanAction.Cancel, "c1"), "{'type':'cancel','channelId':'c1'}");
            // Required ids are never defaulted, a weapon is only sword or punch, and nothing carries a time, credit or schedule.
            foreach (var bad in new[]
            {
                new LeviathanCommand(LeviathanAction.Strike), new LeviathanCommand(LeviathanAction.Strike, " "),
                new LeviathanCommand(LeviathanAction.Strike, "leviathan", "axe"), new LeviathanCommand(LeviathanAction.Strike, "leviathan", "SWORD"),
                new LeviathanCommand(LeviathanAction.Revive), new LeviathanCommand(LeviathanAction.BeginClear),
                new LeviathanCommand(LeviathanAction.BeginClear, " "), new LeviathanCommand(LeviathanAction.FinishSeal),
                new LeviathanCommand(LeviathanAction.FinishClear, " "), new LeviathanCommand(LeviathanAction.HoldAck),
                new LeviathanCommand(LeviathanAction.Cancel), new LeviathanCommand(LeviathanAction.None),
            })
                Assert.IsNull(bad.ToWire(), bad.action.ToString());
        }

        [Test]
        public void ThereIsNoItemNoMotionAndNoPoseVerb()
        {
            foreach (string name in Enum.GetNames(typeof(LeviathanAction)))
            {
                StringAssert.DoesNotContain("Item", name);
                StringAssert.DoesNotContain("Pickup", name);
                StringAssert.DoesNotContain("Drop", name);
                StringAssert.DoesNotContain("Motion", name);
                StringAssert.DoesNotContain("Pose", name);
                StringAssert.DoesNotContain("Report", name);
            }
            // The host answers every pickup and drop ITEM_UNAVAILABLE: the phone says nothing and shows no item row.
            Assert.IsNull(LeviathanArLogic.ErrorText("ITEM_UNAVAILABLE", View(LeviathanHostFrames.EntrySolo)));
            var shop = BreatherShopLogic.ParseShopState(Frame(LeviathanHostFrames.EntrySolo));
            Assert.IsTrue(shop.isEncounterInventory);
            CollectionAssert.IsEmpty(shop.encounterItems);
        }

        // ------------------------------------------------------------------ seals

        [Test]
        public void ASealIsOnlyOfferedAtAFreeLiveAnchorOnceTheDoorsAreCleared()
        {
            var open = View(LeviathanHostFrames.SealsOpenSolo);
            AssertWire(LeviathanArLogic.Seal(open, false), "{'type':'beginSeal'}");
            Assert.AreEqual("Hold the seal", LeviathanArLogic.SealLabel(open, false, out bool enabled));
            Assert.IsTrue(enabled);
            Assert.IsNull(LeviathanArLogic.Seal(open, true).ToWire(), "gated");

            // Seals locked: one of four doors cleared. Never a begin, only the reading.
            var locked = View(LeviathanHostFrames.SealsLockedSolo);
            Assert.IsNull(LeviathanArLogic.Seal(locked, false).ToWire());
            Assert.AreEqual("Seals locked · 1 of 4 doors cleared", LeviathanArLogic.SealLabel(locked, false, out enabled));
            Assert.IsFalse(enabled);
            Assert.AreEqual("1 of 4 doors cleared · seals locked", LeviathanArLogic.ErrorText("SEALS_LOCKED", locked));

            // Not at an anchor: no seal and no reading.
            var away = View(Edit(LeviathanHostFrames.SealsOpenSolo, f => f["you"]["nodeId"] = "hall"));
            Assert.IsNull(LeviathanArLogic.Seal(away, false).ToWire());
            Assert.IsNull(LeviathanArLogic.SealLabel(away, false, out _));
            // Only in round 3.
            var r2 = View(Edit(LeviathanHostFrames.SealsOpenSolo, f => f["haunt"]["phase"] = "R2"));
            Assert.IsNull(LeviathanArLogic.Seal(r2, false).ToWire());
            // Already latched (a solo seal is set for the rest of the round), held by a teammate, crushing, denied or busy.
            var latched = View(Edit(LeviathanHostFrames.SealsOpenSolo, f => f["haunt"]["anchors"][0]["sealed"] = true));
            Assert.IsNull(LeviathanArLogic.Seal(latched, false).ToWire());
            var taken = View(Edit(LeviathanHostFrames.SealsOpenSolo, f => f["haunt"]["anchors"][0]["holderId"] = "p2"));
            Assert.IsNull(LeviathanArLogic.Seal(taken, false).ToWire());
            var crush = View(Edit(LeviathanHostFrames.SealsOpenSolo, f =>
                f["haunt"]["tells"] = JArray.Parse("[{'id':'atk-9','kind':'coil-crush','sourceId':'leviathan','targetId':null,'nodeId':'hall-fork','hitInMs':3000}]")));
            Assert.IsNull(LeviathanArLogic.Seal(crush, false).ToWire(), "COIL_INCOMING is refused before it is sent");
            var denied = View(Edit(LeviathanHostFrames.SealsOpenSolo, f => f["haunt"]["anchors"][0]["denied"] = true));
            Assert.IsNull(LeviathanArLogic.Seal(denied, false).ToWire());
            Assert.IsNull(LeviathanArLogic.Seal(View(LeviathanHostFrames.SealHoldSolo), false).ToWire(), "ALREADY_CHANNELLING");
            var duoSpare = View(Edit(LeviathanHostFrames.DuoPartnerIdle, f =>
            {
                f["you"]["nodeId"] = "tribute-door";
                f["haunt"]["sealsOpen"] = true;
            }));
            Assert.IsNull(LeviathanArLogic.Seal(duoSpare, false).ToWire(), "a duo has no third anchor");
        }

        [Test]
        public void SoloSealHoldAcksEveryHalfSecondAndFinishesOnlyAfterItsOwnFiveSeconds()
        {
            var open = View(LeviathanHostFrames.SealsOpenSolo);
            var press = new LeviathanHoldPress();
            press.Begin(LeviathanArLogic.Seal(open, false), open, 0);
            var hold = View(LeviathanHostFrames.SealHoldSolo);
            AssertWire(press.Step(hold, false, 0.05f), "{'type':'holdAck','channelId':'hold-6'}");
            Assert.AreEqual(LeviathanAction.None, press.Step(hold, false, 0.3f).action);
            AssertWire(press.Step(hold, false, 0.56f), "{'type':'holdAck','channelId':'hold-6'}");
            Assert.AreEqual(LeviathanAction.None, LeviathanArLogic.Finish(View(Edit(LeviathanHostFrames.SealHoldSolo,
                f => f["you"]["hold"]["remainingMs"] = 500))).action, "HOLD_TOO_SHORT would be the answer");

            var full = View(Edit(LeviathanHostFrames.SealHoldSolo, f => f["you"]["hold"]["remainingMs"] = 0));
            AssertWire(press.Step(full, false, 0.7f), "{'type':'finishSeal','channelId':'hold-6'}");
            Assert.AreEqual(LeviathanAction.None, press.Step(full, false, 0.8f).action, "neither an ack nor a finish is due");
            AssertWire(press.Step(full, false, 1.1f), "{'type':'holdAck','channelId':'hold-6'}");
            AssertWire(press.Step(full, false, 1.3f), "{'type':'finishSeal','channelId':'hold-6'}");
            // The host latched the seal: the hold disappears from the next frame and nothing more is sent for it.
            Assert.AreEqual(LeviathanAction.None, press.Step(View(LeviathanHostFrames.SealedOneSolo), false, 1.4f).action);
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void DuoSealFinishWaitsForTheSharedFiveSecondOverlapNotJustTheOwnHold()
        {
            var press = new LeviathanHoldPress();
            var idle = View(Edit(LeviathanHostFrames.DuoSealHoldA, f => f["you"]["hold"] = null));
            press.Begin(LeviathanArLogic.Seal(View(Edit(LeviathanHostFrames.DuoSealHoldA, f =>
            {
                f["you"]["hold"] = null;
                f["haunt"]["anchors"][0]["holderId"] = null;
            })), false), idle, 0);
            var held = View(LeviathanHostFrames.DuoSealHoldA);
            AssertWire(press.Step(held, false, 0.05f), "{'type':'holdAck','channelId':'" + held.holdId + "'}");

            // Own hold is complete but the partner joined late: the overlap clock decides, never the own clock.
            var partnerLate = View(Edit(LeviathanHostFrames.DuoSealHoldA, f =>
            {
                f["you"]["hold"]["remainingMs"] = 0;
                f["haunt"]["seals"]["overlapMs"] = 2000;
            }));
            Assert.AreEqual(LeviathanAction.None, LeviathanArLogic.Finish(partnerLate).action);
            var short4999 = View(Edit(LeviathanHostFrames.DuoSealHoldA, f => f["haunt"]["seals"]["overlapMs"] = 4999));
            Assert.AreEqual(LeviathanAction.None, LeviathanArLogic.Finish(short4999).action);
            var inactive = View(Edit(LeviathanHostFrames.DuoOverlapA, f => f["haunt"]["seals"]["overlapActive"] = false));
            Assert.AreEqual(LeviathanAction.None, LeviathanArLogic.Finish(inactive).action, "a dropped partner resets the overlap");

            var ready = View(LeviathanHostFrames.DuoOverlapA);
            Assert.AreEqual(5000, ready.overlapMs);
            AssertWire(LeviathanArLogic.Finish(ready), "{'type':'finishSeal','channelId':'" + ready.holdId + "'}");
            AssertWire(press.Step(ready, false, 0.3f), "{'type':'finishSeal','channelId':'" + ready.holdId + "'}");
            StringAssert.Contains("5s of 5s together", LeviathanArLogic.Status(ready));
        }

        [Test]
        public void AckNeverGapsMoreThanTheLeaseAllowsOverAFullFiveSecondHold()
        {
            var open = View(LeviathanHostFrames.SealsOpenSolo);
            var press = new LeviathanHoldPress();
            press.Begin(LeviathanArLogic.Seal(open, false), open, 0);
            var hold = View(LeviathanHostFrames.SealHoldSolo);
            float last = -1;
            int acks = 0;
            // The presenter steps every frame; the gap must stay at or under 500 ms against the 1500 ms lease.
            for (float t = 0f; t <= 5f; t += 0.016f)
            {
                var command = press.Step(hold, false, t);
                if (command.action != LeviathanAction.HoldAck) continue;
                if (last >= 0) Assert.LessOrEqual(t - last, 0.52f);
                last = t;
                acks++;
            }
            Assert.GreaterOrEqual(acks, 10);
        }

        // ------------------------------------------------------------------ clearing denied doors

        [Test]
        public void ADeniedDoorIsClearedFromNextDoorNeverFromInsideOrFarAway()
        {
            var far = View(LeviathanHostFrames.DeniedSolo);
            Assert.AreEqual("tribute-door", far.deniedNode);
            Assert.IsNull(LeviathanArLogic.Clear(far, false).ToWire(), "hall is not next to tribute-door (NOT_NEAR_DENIAL)");
            StringAssert.Contains("tribute door is crushed shut · clear it from next door", LeviathanArLogic.Status(far));

            var near = View(Edit(LeviathanHostFrames.DeniedSolo, f => f["you"]["nodeId"] = "hall-fork"));
            AssertWire(LeviathanArLogic.Clear(near, false), "{'type':'beginClear','nodeId':'tribute-door'}");
            var spine = View(Edit(LeviathanHostFrames.DeniedSolo, f => f["you"]["nodeId"] = "spine"));
            AssertWire(LeviathanArLogic.Clear(spine, false), "{'type':'beginClear','nodeId':'tribute-door'}");
            var inside = View(Edit(LeviathanHostFrames.DeniedSolo, f => f["you"]["nodeId"] = "tribute-door"));
            Assert.IsNull(LeviathanArLogic.Clear(inside, false).ToWire(), "never from inside the crushed node");
            StringAssert.Contains("LEAVE", LeviathanArLogic.Status(inside));
            Assert.IsNull(LeviathanArLogic.Clear(near, true).ToWire(), "gated");
            var none = View(LeviathanHostFrames.EntrySolo);
            Assert.IsNull(LeviathanArLogic.Clear(none, false).ToWire(), "NOT_DENIED is refused before it is sent");
            var r1 = View(Edit(LeviathanHostFrames.DeniedSolo, f =>
            {
                f["you"]["nodeId"] = "hall-fork";
                f["haunt"]["phase"] = "R1";
            }));
            Assert.IsNull(LeviathanArLogic.Clear(r1, false).ToWire());
            // The round-two rehearsal clears the same way.
            var rehearsal = View(Edit(LeviathanHostFrames.ClearHoldR2, f => f["you"]["hold"] = null));
            AssertWire(LeviathanArLogic.Clear(rehearsal, false), "{'type':'beginClear','nodeId':'hall-fork'}");
        }

        [Test]
        public void ClearHoldFinishesAfterTwoSecondsAndAReleaseBeforeThenCancels()
        {
            var denied = View(Edit(LeviathanHostFrames.DeniedSolo, f => f["you"]["nodeId"] = "hall-fork"));
            var press = new LeviathanHoldPress();
            press.Begin(LeviathanArLogic.Clear(denied, false), denied, 0);
            var hold = View(LeviathanHostFrames.ClearHoldSolo);
            Assert.AreEqual(LeviathanArLogic.ClearKind, hold.holdKind);
            Assert.AreEqual("hall-fork", hold.holdNode);
            AssertWire(press.Step(hold, false, 0.05f), "{'type':'holdAck','channelId':'" + hold.holdId + "'}");
            Assert.AreEqual(LeviathanAction.None, LeviathanArLogic.Finish(hold).action, "2000 ms remain");
            StringAssert.Contains("Clearing the door · 2s", LeviathanArLogic.Status(hold));
            press.Release();
            AssertWire(press.Step(hold, false, 0.2f), "{'type':'cancel','channelId':'" + hold.holdId + "'}");
            Assert.IsFalse(press.Active);

            press.Begin(LeviathanArLogic.Clear(denied, false), denied, 1);
            var done = View(Edit(LeviathanHostFrames.ClearHoldSolo, f => f["you"]["hold"]["remainingMs"] = 0));
            Assert.AreEqual(LeviathanAction.HoldAck, press.Step(done, false, 1.05f).action);
            AssertWire(press.Step(done, false, 1.2f), "{'type':'finishClear','channelId':'" + done.holdId + "'}");
            // Letting go on the final tick still finishes the door.
            press.Begin(LeviathanArLogic.Clear(denied, false), denied, 2);
            Assert.AreEqual(LeviathanAction.HoldAck, press.Step(done, false, 2.05f).action);
            press.Release();
            AssertWire(press.Step(done, false, 2.1f), "{'type':'finishClear','channelId':'" + done.holdId + "'}");
        }

        [Test]
        public void AnInterruptedOrDroppedHoldCancelsOrEndsWithoutSendingAnythingStale()
        {
            var open = View(LeviathanHostFrames.SealsOpenSolo);
            var press = new LeviathanHoldPress();
            press.Begin(LeviathanArLogic.Seal(open, false), open, 0);
            var hold = View(LeviathanHostFrames.SealHoldSolo);
            Assert.AreEqual(LeviathanAction.HoldAck, press.Step(hold, false, 0.1f).action);
            // Walking off the anchor interrupts: cancel, never a finish.
            var moved = View(Edit(LeviathanHostFrames.SealHoldSolo, f => f["you"]["nodeId"] = "spine"));
            AssertWire(press.Step(moved, false, 0.2f), "{'type':'cancel','channelId':'hold-6'}");
            Assert.IsFalse(press.Active);

            // Tracking lost or a localization gate interrupts the same way.
            press.Begin(LeviathanArLogic.Seal(open, false), open, 1);
            Assert.AreEqual(LeviathanAction.HoldAck, press.Step(hold, false, 1.05f).action);
            AssertWire(press.Step(hold, true, 1.1f), "{'type':'cancel','channelId':'hold-6'}");

            // The host dropping the hold (a hit, a crush) removes it from the frame: just end.
            press.Begin(LeviathanArLogic.Seal(open, false), open, 2);
            Assert.AreEqual(LeviathanAction.HoldAck, press.Step(hold, false, 2.05f).action);
            Assert.AreEqual(LeviathanAction.None, press.Step(open, false, 2.2f).action);
            Assert.IsFalse(press.Active);

            // A new round or a new stop generation is a different hold.
            press.Begin(LeviathanArLogic.Seal(open, false), open, 3);
            Assert.AreEqual(LeviathanAction.HoldAck, press.Step(hold, false, 3.05f).action);
            Assert.AreEqual(LeviathanAction.None,
                press.Step(View(Edit(LeviathanHostFrames.SealHoldSolo, f => f["haunt"]["phase"] = "COMPLETE")), false, 3.2f).action);
            Assert.IsFalse(press.Active);
            press.Begin(LeviathanArLogic.Seal(open, false), open, 4);
            Assert.AreEqual(LeviathanAction.None,
                press.Step(View(Edit(LeviathanHostFrames.SealHoldSolo, f => f["stopGeneration"] = 1)), false, 4.05f).action);
            Assert.IsFalse(press.Active);

            // A begin the host never answered times out silently.
            press.Begin(LeviathanArLogic.Seal(open, false), open, 5);
            Assert.AreEqual(LeviathanAction.None, press.Step(open, false, 7.6f).action);
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void AHostFreezeKeepsThePressAndRetriesTheBeginOnResume()
        {
            var open = View(LeviathanHostFrames.SealsOpenSolo);
            var press = new LeviathanHoldPress();
            var begin = LeviathanArLogic.Seal(open, false);
            press.Begin(begin, open, 0);
            press.RejectBegin("HOST_PAUSED");
            Assert.IsTrue(press.Active);
            var paused = View(Edit(LeviathanHostFrames.SealsOpenSolo, f => f["haunt"]["hostPaused"] = true));
            Assert.AreEqual(LeviathanAction.None, press.Step(paused, false, 5f, true).action, "the lease clock is stopped");
            AssertWire(press.Step(open, false, 5.1f), "{'type':'beginSeal'}");
            press.RejectBegin("WRONG_PHASE");
            Assert.IsFalse(press.Active);
        }

        [Test]
        public void HostAnswersThatEndAHoldAreDroppedAndEveryErrorStateHasWordsOrIsSilent()
        {
            foreach (string code in new[] { "STALE_CHANNEL", "NO_ACTIVE_HOLD", "HOLD_INTERRUPTED" })
                Assert.IsTrue(LeviathanArLogic.DropsHold(code), code);
            foreach (string code in new[] { "HOLD_TOO_SHORT", "PARTNERS_NOT_READY", "ROSTER_UNSETTLED", "SEALS_LOCKED", "COOLDOWN" })
                Assert.IsFalse(LeviathanArLogic.DropsHold(code), code + " keeps the hold");
            var view = View(LeviathanHostFrames.SealsLockedSolo);
            foreach (string code in new[]
            {
                "SEALS_LOCKED", "COIL_INCOMING", "NODE_DENIED", "ANCHOR_BUSY", "SEAL_ALREADY_SET", "NOT_AT_SEAL", "HOLD_TOO_SHORT",
                "PARTNERS_NOT_READY", "HOLD_INTERRUPTED", "ROSTER_UNSETTLED", "STALE_CHANNEL", "NO_ACTIVE_HOLD", "NOT_DENIED",
                "NOT_NEAR_DENIAL", "CLEAR_RESERVED", "NOT_IN_PLAY", "LEVIATHAN_WITHDRAWN", "OUT_OF_RANGE", "COOLDOWN", "NOT_ADJACENT",
                "FORBIDDEN_NODE", "NO_CHARGE", "SIDESTEP_TOO_EARLY", "WRONG_PHASE", "PLAYER_DOWNED", "ALREADY_CHANNELLING",
                "HOST_PAUSED", "STOPPED", "STALE_GENERATION", "TRACKING_LOST", "BAD_COMMAND",
            })
            {
                string text = LeviathanArLogic.ErrorText(code, view);
                Assert.IsFalse(string.IsNullOrWhiteSpace(text), code);
                StringAssert.DoesNotContain("_", text, code);
            }
            Assert.IsNull(LeviathanArLogic.ErrorText("SOMETHING_NEW", view));
            Assert.IsNull(LeviathanArLogic.ErrorText(null, view));
            StringAssert.Contains("Keep holding", LeviathanArLogic.ErrorText("PARTNERS_NOT_READY", view));
        }

        // ------------------------------------------------------------------ strike, sidestep, rescue

        [Test]
        public void StrikePicksAFloodSpawnWithinOneHopFirstAndTheSerpentOnlyWhenPresentAwakeAndNear()
        {
            var r1 = View(LeviathanHostFrames.R1Solo);
            AssertWire(LeviathanArLogic.Combat(r1, false, false), "{'type':'strike','targetId':'flood-spawn-1'}");
            // R3 entry: the only spawn is at corner-b and the serpent at spine, both beyond one hop of hall.
            var entry = View(LeviathanHostFrames.EntrySolo);
            Assert.IsNull(LeviathanArLogic.Combat(entry, false, false).ToWire(), "OUT_OF_RANGE is refused before it is sent");
            // At hall-fork the serpent is one hop away and there is no spawn: strike the serpent.
            var near = View(LeviathanHostFrames.SealsLockedSolo);
            AssertWire(LeviathanArLogic.Combat(near, false, false), "{'type':'strike','targetId':'leviathan'}");
            // Edit: a spawn at the same node is preferred to the serpent.
            var both = View(Edit(LeviathanHostFrames.SealsLockedSolo, f => f["haunt"]["enemies"] = JArray.Parse(
                "[{'id':'flood-spawn-9','kind':'flood-spawn','nodeId':'hall-fork','health':20,'maxHealth':20,'alive':true}]")));
            AssertWire(LeviathanArLogic.Combat(both, false, false), "{'type':'strike','targetId':'flood-spawn-9'}");
            // Edit: a withdrawn serpent is not a target (LEVIATHAN_WITHDRAWN), and none exists in the rounds before three.
            var withdrawn = View(Edit(LeviathanHostFrames.SealsLockedSolo, f =>
            {
                f["haunt"]["boss"]["state"] = "WITHDRAWN";
                f["haunt"]["boss"]["withdrawn"] = true;
                f["haunt"]["boss"]["suppressionRemainingMs"] = 9000;
            }));
            Assert.IsNull(LeviathanArLogic.Combat(withdrawn, false, false).ToWire());
            var r2 = View(Edit(LeviathanHostFrames.SealsLockedSolo, f => f["haunt"]["phase"] = "R2"));
            Assert.IsNull(LeviathanArLogic.Combat(r2, false, false).ToWire(), "NOT_IN_PLAY");
            Assert.IsNull(LeviathanArLogic.Combat(View(LeviathanHostFrames.SealHoldSolo), false, false).ToWire(), "ALREADY_CHANNELLING");
            Assert.IsNull(LeviathanArLogic.Combat(near, true, false).ToWire(), "gated");
        }

        [Test]
        public void SidestepOpensInTheLastHalfSecondOfAnAttackLockedOnThisSeat()
        {
            // Edit: the recorded runs never reach a lash, so one is added to a real frame (same tell shape the host sends).
            JObject Lash(int hitInMs, string target = "p1", string kind = "lash") => Edit(LeviathanHostFrames.SealsLockedSolo, f =>
                f["haunt"]["tells"] = JArray.Parse("[{'id':'atk-7','kind':'" + kind + "','sourceId':'leviathan','targetId':'" + target +
                    "','nodeId':'hall-fork','hitInMs':" + hitInMs + "}]"));
            var early = View(Lash(1500));
            Assert.AreEqual(1500, early.incomingMs);
            Assert.IsFalse(early.canSidestep);
            Assert.IsNull(LeviathanArLogic.Combat(early, false, true).ToWire(), "SIDESTEP_TOO_EARLY is refused before it is sent");
            StringAssert.Contains("SERPENT STRIKE · Incoming", LeviathanArLogic.Status(early));
            var close = View(Lash(500));
            AssertWire(LeviathanArLogic.Combat(close, false, true), "{'type':'sidestep'}");
            StringAssert.Contains("Sidestep now", LeviathanArLogic.Status(close));
            AssertWire(LeviathanArLogic.Combat(View(Lash(400, kind: "flood-spawn-strike")), false, true), "{'type':'sidestep'}");
            // Aimed at someone else: nothing for this seat. A crush is aimed at no one.
            var other = View(Lash(300, "p2"));
            Assert.AreEqual(-1, other.incomingMs);
            Assert.IsNull(LeviathanArLogic.Combat(other, false, true).ToWire(), "NO_CHARGE is refused before it is sent");
            Assert.AreEqual(0, other.incomingIds.Count);
            var crush = View(Edit(LeviathanHostFrames.SealsLockedSolo, f =>
                f["haunt"]["tells"] = JArray.Parse("[{'id':'atk-8','kind':'coil-crush','sourceId':'leviathan','targetId':null,'nodeId':'corner-b','hitInMs':300}]")));
            Assert.IsFalse(crush.canSidestep);
        }

        [Test]
        public void ReviveUsesTheGraphTheHostReviveStateAndIsBlockedWhileBusy()
        {
            // Edit: the recorded runs never down a seat. p2 is downed next to p1 in a real duo frame.
            Action<JObject> downPartner = f =>
            {
                f["players"][1]["downed"] = true;
                f["players"][1]["nodeId"] = "hall-fork";
            };
            var down = View(Edit(LeviathanHostFrames.DuoClearHold, f => { downPartner(f); f["you"]["hold"] = null; }));
            AssertWire(LeviathanArLogic.Rescue(down, false), "{'type':'revive','targetId':'p2'}");
            var busy = View(Edit(LeviathanHostFrames.DuoClearHold, downPartner));
            Assert.IsNull(LeviathanArLogic.Rescue(busy, false).ToWire(), "ALREADY_CHANNELLING while holding");
            var far = View(Edit(LeviathanHostFrames.DuoClearHold, f =>
            {
                downPartner(f);
                f["you"]["hold"] = null;
                f["players"][1]["nodeId"] = "mouth";
            }));
            Assert.IsNull(LeviathanArLogic.Rescue(far, false).ToWire(), "WRONG_NODE: more than one hop");
            var taken = View(Edit(LeviathanHostFrames.DuoClearHold, f =>
            {
                downPartner(f);
                f["you"]["hold"] = null;
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p3','targetId':'p2','remainingMs':900}]");
            }));
            AssertWire(LeviathanArLogic.Rescue(taken, false), "{'type':'revive','targetId':'p2'}");
            var rescuing = View(Edit(LeviathanHostFrames.DuoClearHold, f =>
            {
                downPartner(f);
                f["you"]["hold"] = null;
                f["you"]["revive"] = JObject.Parse("{'targetId':'p2','remainingMs':1200}");
                f["haunt"]["revives"] = JArray.Parse("[{'reviverId':'p1','targetId':'p2','remainingMs':1200}]");
            }));
            AssertWire(LeviathanArLogic.Rescue(rescuing, false), "{'type':'cancelRevive'}");
            Assert.IsNull(LeviathanArLogic.Combat(rescuing, false, false).ToWire());
            Assert.IsNull(LeviathanArLogic.Seal(rescuing, false).ToWire());
            StringAssert.Contains("Reviving Partner · 2s", LeviathanArLogic.Status(rescuing));
        }

        [Test]
        public void GatingHostPauseStopAndLostTrackingBlockEveryAction()
        {
            Assert.IsFalse(LeviathanArLogic.LocalizationLost(true, false, false));
            Assert.IsFalse(LeviathanArLogic.LocalizationLost(false, true, false));
            Assert.IsFalse(LeviathanArLogic.LocalizationLost(true, true, true));
            Assert.IsTrue(LeviathanArLogic.LocalizationLost(true, true, false));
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
                var seal = View(Edit(LeviathanHostFrames.SealsOpenSolo, blocker));
                Assert.IsNull(LeviathanArLogic.Seal(seal, false).ToWire());
                Assert.IsNull(LeviathanArLogic.Combat(seal, false, false).ToWire());
                var clear = View(Edit(LeviathanHostFrames.DeniedSolo, f => { f["you"]["nodeId"] = "hall-fork"; blocker(f); }));
                Assert.IsNull(LeviathanArLogic.Clear(clear, false).ToWire());
            }
            // A breather has no seal, clear or strike.
            var breather = View(Edit(LeviathanHostFrames.SealsOpenSolo, f => f["haunt"]["phase"] = "BREATHER_2"));
            Assert.IsNull(LeviathanArLogic.Seal(breather, false).ToWire());
            Assert.IsNull(LeviathanArLogic.Combat(breather, false, false).ToWire());
            Assert.IsNull(LeviathanArLogic.Clear(breather, false).ToWire());
        }

        [Test]
        public void ATapBindsToTheTargetOnScreenAndAStaleTapIsRejected()
        {
            var at = View(LeviathanHostFrames.SealsLockedSolo);
            var shown = LeviathanArLogic.Combat(at, false, false);
            var next = View(Edit(LeviathanHostFrames.SealsLockedSolo, f => f["haunt"]["enemies"] = JArray.Parse(
                "[{'id':'flood-spawn-9','kind':'flood-spawn','nodeId':'hall-fork','health':20,'maxHealth':20,'alive':true}]")));
            var press = new LeviathanTapPress();
            press.Begin(5, 1, at, shown, shown);
            press.Revalidate(1, next, LeviathanArLogic.Combat(next, false, false));
            Assert.IsNull(press.Release(5, 1, next, LeviathanArLogic.Combat(next, false, false)).ToWire(), "the target changed under the finger");
            press.Begin(5, 1, at, shown, shown);
            Assert.IsNull(press.Release(6, 1, at, shown).ToWire(), "another finger cannot release it");
            press.Begin(5, 1, at, shown, shown);
            Assert.IsNull(press.Release(5, 2, at, shown).ToWire(), "a new session cannot reuse it");
            press.Begin(5, 1, at, shown, shown);
            AssertWire(press.Release(5, 1, at, shown), "{'type':'strike','targetId':'leviathan'}");
        }

        // ------------------------------------------------------------------ privacy

        [Test]
        public void OnlyTheOwnSeatsPrivateStateIsRenderedAndOtherSeatsAndStaleFramesAreIgnored()
        {
            var a = LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoSealHoldA), "p1", true);
            var b = LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoSealHoldB), "p2", true);
            Assert.AreNotEqual(a.holdId, b.holdId);
            string textA = LeviathanArLogic.Status(a);
            string textB = LeviathanArLogic.Status(b);
            StringAssert.DoesNotContain(b.holdId, textA);
            StringAssert.DoesNotContain(a.holdId, textB);
            // p2's frame is useless to a phone signed in as p1, a stale session or a replay for another seat.
            Assert.IsFalse(LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoSealHoldB), "p1", true).IsLeviathan);
            Assert.IsFalse(LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoSealHoldB), "p2", false).IsLeviathan);

            // Hostile shapes: holds, meters and leases hung on the roster, the haunt, the boss or a director never become this seat's.
            var hostile = Edit(LeviathanHostFrames.EntrySolo, f =>
            {
                var intrusion = JObject.Parse("{'id':'hold-99','kind':'leviathan-seal','nodeId':'hall','remainingMs':0,'hp':1,'sanity':1}");
                ((JObject)f["players"][0])["hold"] = intrusion.DeepClone();
                ((JObject)f["players"][0])["hp"] = 1;
                ((JObject)f["haunt"])["hold"] = intrusion.DeepClone();
                ((JObject)f["haunt"]["boss"])["hold"] = intrusion.DeepClone();
                f["director"] = new JObject { ["hold"] = intrusion.DeepClone(), ["coil"] = new JObject { ["nextAt"] = 9 } };
            });
            var view = LeviathanArLogic.Parse(hostile, "p1", true);
            Assert.IsNull(view.holdId);
            Assert.AreEqual(100, view.hp);
            StringAssert.DoesNotContain("hold-99", LeviathanArLogic.Status(view));
            foreach (string frame in new[]
            {
                LeviathanHostFrames.SealHoldSolo, LeviathanHostFrames.DuoSealHoldA, LeviathanHostFrames.ClearHoldSolo,
                LeviathanHostFrames.CrushTellSolo, LeviathanHostFrames.DuoOverlapA,
            })
            {
                string status = LeviathanArLogic.Status(View(frame));
                StringAssert.DoesNotContain("hold-", status);
                StringAssert.DoesNotContain("atk-", status);
                StringAssert.DoesNotContain("flood-spawn", status);
                StringAssert.DoesNotContain("p1", status);
                StringAssert.DoesNotContain("p2", status);
                Assert.IsFalse(status.Contains("lease", StringComparison.OrdinalIgnoreCase), status);
            }
        }

        // ------------------------------------------------------------------ cues derived from consecutive own-seat frames

        [Test]
        public void StateTransitionsRaiseEachHostCueOnceAndAReplayRaisesNone()
        {
            Assert.AreEqual("tribute door is crushed shut", OneCue(LeviathanHostFrames.CrushTellSolo, LeviathanHostFrames.DeniedSolo));
            Assert.AreEqual("Door cleared · 1 of 4 doors cleared", OneCue(LeviathanHostFrames.ClearHoldSolo, LeviathanHostFrames.SealsLockedSolo,
                (a, b) => { a["haunt"]["clearsDone"] = 0; }));
            Assert.AreEqual("Seal started · keep holding", OneCue(LeviathanHostFrames.SealsOpenSolo, LeviathanHostFrames.SealHoldSolo));
            Assert.AreEqual("Seal set · 1/3", OneCue(LeviathanHostFrames.SealHoldSolo, LeviathanHostFrames.SealedOneSolo));
            Assert.AreEqual(0, Cues(LeviathanHostFrames.SealHoldSolo, LeviathanHostFrames.SealHoldSolo).Count, "a replayed frame is silent");

            // The door that opens the seals reads differently from an ordinary clear.
            Assert.AreEqual("The coil gives · the seals are open", OneCue(LeviathanHostFrames.ClearHoldSolo, LeviathanHostFrames.SealsOpenSolo,
                (a, b) => { a["haunt"]["clearsDone"] = 3; }));
            // The round-two rehearsal erases its denial without counting a clear.
            Assert.AreEqual("Door cleared", OneCue(LeviathanHostFrames.ClearHoldR2, LeviathanHostFrames.CrushTellR2,
                (a, b) => { b["you"]["nodeId"] = "hall"; b["haunt"]["tells"] = new JArray(); b["haunt"]["deniedNode"] = null; }));

            // Edits: the serpent withdrawing and recovering, a seat going down and being revived, the verdicts.
            var up = View(LeviathanHostFrames.SealsLockedSolo);
            var away = View(Edit(LeviathanHostFrames.SealsLockedSolo, f =>
            {
                f["haunt"]["boss"]["state"] = "WITHDRAWN";
                f["haunt"]["boss"]["withdrawn"] = true;
                f["haunt"]["boss"]["suppressionRemainingMs"] = 12000;
            }));
            Assert.AreEqual("The serpent withdraws", Single(up, away));
            var back = View(Edit(LeviathanHostFrames.SealsLockedSolo, f => f["haunt"]["boss"]["recoveries"] = 1));
            Assert.AreEqual("The serpent recovers (1/3)", Single(away, back));
            var down = View(Edit(LeviathanHostFrames.SealsLockedSolo, f =>
            {
                f["you"]["downed"] = true;
                f["players"][0]["downed"] = true;
            }));
            Assert.AreEqual("You are down", Single(up, down));
            Assert.AreEqual("You are back up", Single(down, up));
            var mateDown = View(Edit(LeviathanHostFrames.DuoClearHold, f => f["players"][1]["downed"] = true));
            var mateUp = View(LeviathanHostFrames.DuoClearHold);
            Assert.AreEqual("Partner is down", Single(mateUp, mateDown));
            Assert.AreEqual("Partner is back up", Single(mateDown, mateUp));
            var failed = View(Edit(LeviathanHostFrames.SealsLockedSolo, f =>
            {
                f["haunt"]["phase"] = "FAILED";
                f["haunt"]["boss"]["outcome"] = "PARTY_WIPED";
            }));
            Assert.AreEqual("THE COIL CLOSES · everyone is down", Single(up, failed));
            Assert.AreEqual("THE COIL OPENS · the seals hold", Single(View(LeviathanHostFrames.SealedOneSolo), View(LeviathanHostFrames.CompleteSolo)));
            Assert.AreEqual("THE COIL OPENS · the seals hold", Single(View(LeviathanHostFrames.DuoOverlapA), View(LeviathanHostFrames.DuoCompleteA)));
            StringAssert.Contains("COIL CLOSES", LeviathanArLogic.Status(failed));

            // A new seat, a new stop generation or a new round never inherits the previous seat's transition.
            var cues = new List<string>();
            LeviathanArLogic.Cues(View(LeviathanHostFrames.SealHoldSolo), LeviathanArLogic.Parse(Frame(LeviathanHostFrames.DuoSealHoldB), "p2", true), cues);
            Assert.AreEqual(0, cues.Count);
            LeviathanArLogic.Cues(View(LeviathanHostFrames.SealsOpenSolo),
                View(Edit(LeviathanHostFrames.SealHoldSolo, f => f["stopGeneration"] = 1)), cues);
            Assert.AreEqual(0, cues.Count);
            LeviathanArLogic.Cues(View(LeviathanHostFrames.R1Solo), View(LeviathanHostFrames.EntrySolo), cues);
            Assert.AreEqual(0, cues.Count, "only the terminal verdict crosses a round");
            LeviathanArLogic.Cues(View(LeviathanHostFrames.LobbySolo), View(LeviathanHostFrames.CompleteSolo), cues);
            Assert.AreEqual(0, cues.Count, "a verdict needs a played round before it");
        }

        [Test]
        public void ATeammateStartingASealIsAnnouncedButOwnSealsAreNotDoubleCounted()
        {
            var before = View(Edit(LeviathanHostFrames.DuoPartnerIdle, f => f["haunt"]["anchors"][0]["holderId"] = null));
            var after = View(LeviathanHostFrames.DuoPartnerIdle);
            Assert.AreEqual("A teammate starts a seal", Single(before, after));
            // Both seats start together: this seat's own start is the only cue (the teammate line would double it).
            var bothFree = View(Edit(LeviathanHostFrames.DuoSealHoldA, f =>
            {
                f["you"]["hold"] = null;
                f["haunt"]["anchors"][0]["holderId"] = null;
                f["haunt"]["anchors"][1]["holderId"] = null;
            }));
            Assert.AreEqual("Seal started · keep holding", Single(bothFree, View(LeviathanHostFrames.DuoSealHoldA)));
        }

        [Test]
        public void EachCrushAndLashWindupIsAnnouncedOnceKeyedByTellId()
        {
            var crush = View(LeviathanHostFrames.CrushTellSolo);
            var seen = new HashSet<string>(StringComparer.Ordinal);
            var cues = new List<string>();
            Assert.AreEqual(1, LeviathanArLogic.FreshWindups(seen, crush, cues));
            Assert.AreEqual("The coil tightens · tribute door crushes in 4s", cues[0]);
            Assert.AreEqual(0, LeviathanArLogic.FreshWindups(seen, crush, cues), "the same tell id is never announced again");
            Assert.AreEqual(0, LeviathanArLogic.FreshWindups(seen, View(Edit(LeviathanHostFrames.CrushTellSolo,
                f => f["haunt"]["tells"][0]["hitInMs"] = 900)), cues), "a ticking tell stays the same windup");
            Assert.AreEqual(1, cues.Count);

            // Edit: a crush on this seat's own node tells it to move; a lash is only announced when locked on this seat.
            var here = View(Edit(LeviathanHostFrames.CrushTellSolo, f => f["haunt"]["tells"][0]["nodeId"] = "hall"));
            cues.Clear();
            LeviathanArLogic.FreshWindups(new HashSet<string>(), here, cues);
            StringAssert.EndsWith("· MOVE", cues[0]);
            var fresh = View(Edit(LeviathanHostFrames.SealsLockedSolo, f => f["haunt"]["tells"] = JArray.Parse(
                "[{'id':'atk-31','kind':'lash','sourceId':'leviathan','targetId':'p1','nodeId':'hall-fork','hitInMs':1500}," +
                "{'id':'atk-32','kind':'lash','sourceId':'leviathan','targetId':'p2','nodeId':'corner-b','hitInMs':1500}]")));
            seen.Clear();
            cues.Clear();
            Assert.AreEqual(1, LeviathanArLogic.FreshWindups(seen, fresh, cues), "the other seat's lash is not this seat's windup");
            Assert.AreEqual("The serpent lashes at you", cues[0]);
            Assert.AreEqual(0, LeviathanArLogic.FreshWindups(seen, fresh, cues));
            var spawn = View(Edit(LeviathanHostFrames.SealsLockedSolo, f => f["haunt"]["tells"] = JArray.Parse(
                "[{'id':'atk-40','kind':'flood-spawn-strike','sourceId':'flood-spawn-2','targetId':'p1','nodeId':'hall-fork','hitInMs':400}]")));
            cues.Clear();
            Assert.AreEqual(1, LeviathanArLogic.FreshWindups(seen, spawn, cues));
            Assert.AreEqual("A flood-spawn lunges at you · Sidestep now", cues[0]);
        }

        // ------------------------------------------------------------------ status text and bands

        [Test]
        public void StatusExplainsEachStageWithoutLeakingIdsOrPrivateMeters()
        {
            string lobby = LeviathanArLogic.Status(View(LeviathanHostFrames.LobbySolo));
            StringAssert.Contains("Solo: hard", lobby);
            StringAssert.Contains("3 seals, one at a time", lobby);
            StringAssert.Contains("2 seals, held together", LeviathanArLogic.Status(View(Edit(LeviathanHostFrames.DuoClearHold, f =>
                f["haunt"]["phase"] = "PREP"))));
            StringAssert.Contains("STAGE 1 · Clear the flood-spawn · 3 left", LeviathanArLogic.Status(View(LeviathanHostFrames.R1Solo)));
            StringAssert.Contains("STAGE 2 · Wave 2/2", LeviathanArLogic.Status(View(LeviathanHostFrames.CrushTellR2)));
            StringAssert.Contains("Coil crushing hall fork in 4s", LeviathanArLogic.Status(View(LeviathanHostFrames.CrushTellR2)));

            string entry = LeviathanArLogic.Status(View(LeviathanHostFrames.EntrySolo));
            StringAssert.Contains("Coil closes in 300s", entry);
            StringAssert.Contains("0 of 4 doors cleared · seals locked", entry);
            StringAssert.Contains("The serpent coils at spine", entry);
            string open = LeviathanArLogic.Status(View(LeviathanHostFrames.SealsOpenSolo));
            StringAssert.Contains("SEALS OPEN · 0/3 set, one at a time", open);
            StringAssert.Contains("SEALS OPEN · 1/3 set", LeviathanArLogic.Status(View(Edit(LeviathanHostFrames.SealsOpenSolo,
                f => f["haunt"]["seals"]["sealedCount"] = 1))));
            StringAssert.Contains("Holding the seal · 5s", LeviathanArLogic.Status(View(LeviathanHostFrames.SealHoldSolo)));
            StringAssert.Contains("SEALS OPEN · hold 2 together · 0s of 5s", LeviathanArLogic.Status(View(LeviathanHostFrames.DuoSealHoldA)));
            StringAssert.Contains("Holding the seal · 0s of 5s together", LeviathanArLogic.Status(View(LeviathanHostFrames.DuoSealHoldA)));
            StringAssert.Contains("COIL CRUSH HERE in 4s · MOVE", LeviathanArLogic.Status(View(Edit(LeviathanHostFrames.CrushTellSolo,
                f => f["haunt"]["tells"][0]["nodeId"] = "hall"))));

            var serpent = View(Edit(LeviathanHostFrames.SealsLockedSolo, f =>
            {
                f["haunt"]["boss"]["state"] = "WITHDRAWN";
                f["haunt"]["boss"]["withdrawn"] = true;
                f["haunt"]["boss"]["suppressionRemainingMs"] = 9000;
                f["haunt"]["boss"]["recoveries"] = 2;
            }));
            StringAssert.Contains("The serpent withdrew 9s · recovered 2/3", LeviathanArLogic.Status(serpent));
            StringAssert.Contains("The serpent has recovered 2/3",
                LeviathanArLogic.Status(View(Edit(LeviathanHostFrames.SealsLockedSolo, f => f["haunt"]["boss"]["recoveries"] = 2))));

            Assert.AreEqual("ALL-STOP", LeviathanArLogic.Status(View(Edit(LeviathanHostFrames.EntrySolo, f => f["haunt"]["phase"] = "STOPPED"))));
            Assert.AreEqual("HOST PAUSED", LeviathanArLogic.Status(View(Edit(LeviathanHostFrames.EntrySolo, f => f["haunt"]["hostPaused"] = true))));
            StringAssert.Contains("DOWNED", LeviathanArLogic.Status(View(Edit(LeviathanHostFrames.EntrySolo, f => f["you"]["downed"] = true))));
            foreach (var pair in new[]
            {
                ("COIL_CLOSED", "the coil closed before the seals held"), ("PARTY_WIPED", "everyone is down"),
                ("INSUFFICIENT_ROSTER", "too few players are left"), ("LEVIATHAN_RECOVERED_X3", "the serpent recovered three times"),
                ("ROUND_TIME_UP", "the round ran out of time"), (null, "the haunt failed"),
            })
                Assert.AreEqual(pair.Item2, LeviathanArLogic.FailureText(pair.Item1));

            // Every real frame stays within five short lines (three stacked warnings is the worst case) and carries no id.
            foreach (string frame in new[]
            {
                LeviathanHostFrames.R1Solo, LeviathanHostFrames.CrushTellR2, LeviathanHostFrames.EntrySolo, LeviathanHostFrames.CrushTellSolo,
                LeviathanHostFrames.DeniedSolo, LeviathanHostFrames.ClearHoldSolo, LeviathanHostFrames.SealHoldSolo, LeviathanHostFrames.DuoCrushTell,
                LeviathanHostFrames.DuoOverlapA,
            })
            {
                string status = LeviathanArLogic.Status(View(frame));
                Assert.LessOrEqual(status.Split('\n').Length, 5, status);
                Assert.IsFalse(status.Contains("\r"));
            }
            string longName = new string('x', 300) + "\r\nbreak";
            var longMate = View(Edit(LeviathanHostFrames.DuoClearHold, f =>
            {
                f["players"][1]["name"] = longName;
                f["players"][1]["downed"] = true;
                f["players"][1]["nodeId"] = "hall-fork";
                f["you"]["hold"] = null;
                f["you"]["revive"] = JObject.Parse("{'targetId':'p2','remainingMs':900}");
            }));
            string longStatus = LeviathanArLogic.Status(longMate);
            Assert.IsFalse(longStatus.Contains("\r"));
            Assert.LessOrEqual(longStatus.Split('\n').Length, 5);
        }

        [Test]
        public void TouchRowBandsAreDisjointFromEachOtherAndFromEveryOtherHud()
        {
            var touch = new[]
            {
                HauntArHudBands.LeviathanSealBand, HauntArHudBands.LeviathanClearBand, HauntArHudBands.LeviathanRescueBand,
                HauntArHudBands.LeviathanStrikeBand, HauntArHudBands.LeviathanDodgeBand,
            };
            for (int i = 0; i < touch.Length; i++)
            {
                for (int j = i + 1; j < touch.Length; j++) Assert.IsFalse(touch[i].Intersects(touch[j]), i + " vs " + j);
                foreach (float top in new[] { 1f, 0.94f })
                    foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                        Assert.IsFalse(touch[i].Intersects(other), i + " vs " + other.yMin);
            }
        }

        [TestCase("LOBBY"), TestCase("PREP"), TestCase("BREATHER_1"), TestCase("BREATHER_2")]
        [TestCase("R1"), TestCase("R2"), TestCase("R3"), TestCase("STOPPED")]
        public void StatusBandClearsShopSafetyAndTouchRowsOnFlatAndNotchedPhones(string phase)
        {
            var view = View(Edit(LeviathanHostFrames.EntrySolo, f => f["haunt"]["phase"] = phase));
            foreach (float top in new[] { 1f, 0.98f, 0.94f, 0.90f })
            foreach (bool paused in new[] { false, true })
            {
                bool safety = paused || phase == "STOPPED";
                bool breather = phase.StartsWith("BREATHER");
                var band = LeviathanArLogic.StatusBand(view, top, paused);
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
        public void RealHostFrameRoutesToLeviathanAndKeepsTheNormalPoseCadence()
        {
            var view = MinotaurClient.ParseSnapshot(Frame(LeviathanHostFrames.SealHoldSolo), 3, 0);
            Assert.IsTrue(view.IsLeviathanHaunt);
            Assert.IsTrue(view.IsWave13Haunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            Assert.IsFalse(view.IsLloronaHaunt || view.IsSageHaunt || view.IsGuardianHaunt || view.IsFloodHaunt || view.IsBruteHaunt || view.IsDemonHaunt);
            Assert.IsTrue(MinotaurArWorldPresenter.ShouldHideMinotaurOnlyVisuals(view));
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual("p1", view.hostId);
            // The serpent uses no stillness, so the idle pose cadence is left alone (unlike Brute, Sage and La Llorona).
            Assert.AreEqual(1f, MinotaurClient.PoseHeartbeat(view, 1f));
            Assert.AreEqual(0.15f, MinotaurClient.PoseHeartbeat(view, 0.15f));
            Assert.IsFalse(MinotaurHandsFreeLogic.OwnsSidestep(view));
            var llorona = Edit(LeviathanHostFrames.SealHoldSolo, f => f["scenarioId"] = "H4-01.seance-banish");
            Assert.IsFalse(MinotaurClient.ParseSnapshot(llorona, 3, 0).IsLeviathanHaunt);
        }

        // ------------------------------------------------------------------ helpers

        private static JObject Frame(string json) => JObject.Parse(json);

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static LeviathanArView View(string json) => LeviathanArLogic.Parse(Frame(json), (string)Frame(json)["you"]["id"], true);
        private static LeviathanArView View(JObject frame) => LeviathanArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static List<string> Cues(string before, string after)
        {
            var cues = new List<string>();
            LeviathanArLogic.Cues(View(before), View(after), cues);
            return cues;
        }

        private static string OneCue(string before, string after, Action<JObject, JObject> edit = null)
        {
            var a = Frame(before);
            var b = Frame(after);
            edit?.Invoke(a, b);
            return Single(View(a), View(b));
        }

        private static string Single(LeviathanArView before, LeviathanArView after)
        {
            var cues = new List<string>();
            LeviathanArLogic.Cues(before, after, cues);
            Assert.AreEqual(1, cues.Count, string.Join(" | ", cues));
            return cues[0];
        }

        private static void AssertWire(LeviathanCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
