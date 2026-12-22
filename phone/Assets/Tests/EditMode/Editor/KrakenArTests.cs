#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    /// <summary>
    /// H7-02 Kraken phone presenter. Frames come from <see cref="KrakenHostFrames"/> (real engine snapshots; four seats: p2 is the
    /// traitor, p1 and p3 hold the lights, p4 throws). A test that needs a state no recorded run reaches changes one field and
    /// says "Edit".
    /// </summary>
    [TestFixture]
    public sealed class KrakenArTests
    {
        [Test]
        public void TheSoloRuleIsShownBeforeStart()
        {
            foreach (string frame in new[] { KrakenHostFrames.LobbySolo, KrakenHostFrames.LobbyParty, KrakenHostFrames.PrepCarrying })
                StringAssert.Contains("Impossible solo: needs 3 players", KrakenArLogic.Status(View(frame)));
            Assert.IsTrue(View(KrakenHostFrames.LobbySolo).IsKraken);
        }

        [Test]
        public void TheRoleNeverReachesTheStatusBannerOrCues()
        {
            var traitor = View(KrakenHostFrames.TraitorView);
            Assert.IsTrue(traitor.isTraitor);
            StringAssert.Contains("TRAITOR", KrakenArLogic.RoleText(traitor));
            StringAssert.Contains("HONEST", KrakenArLogic.RoleText(View(KrakenHostFrames.HonestView)));
            StringAssert.DoesNotContain("TRAITOR", KrakenArLogic.Status(traitor).ToUpperInvariant());
            var cues = new List<string>();
            KrakenArLogic.Cues(View(Edit(KrakenHostFrames.TraitorView, f => f["you"]["role"] = "honest")), traitor, cues);
            Assert.IsEmpty(cues);
            AssertWire(KrakenArLogic.Sabotage(traitor, false), "{'type':'sabotage','targetId':'p1'}");
            KrakenArLogic.Choose(traitor, KrakenArLogic.NextTarget(traitor));
            AssertWire(KrakenArLogic.Sabotage(traitor, false), "{'type':'sabotage','targetId':'p3'}");
            Assert.IsNull(KrakenArLogic.Sabotage(View(KrakenHostFrames.HonestView), false).ToWire());
        }

        [Test]
        public void ClearingTheCrushedRoomFromNextDoor()
        {
            var denied = View(KrakenHostFrames.R2Denied);
            AssertWire(KrakenArLogic.Hold(denied, false), "{'type':'beginClear','nodeId':'hall-fork'}");
            StringAssert.Contains("HALL FORK IS CRUSHED", KrakenArLogic.Status(denied));
            StringAssert.Contains("is crushed in 3s", KrakenArLogic.Status(View(KrakenHostFrames.CrushTell)));
            var held = View(KrakenHostFrames.ClearHeld);
            Assert.IsNull(KrakenArLogic.Finish(held).ToWire());
            AssertWire(KrakenArLogic.Finish(View(KrakenHostFrames.ClearReady)),
                "{'type':'finishClear','channelId':'" + held.holdId + "'}");
        }

        [Test]
        public void ALightIsHeldUntilTheWholeBurnIsReady()
        {
            var window = View(KrakenHostFrames.AtWindow);
            AssertWire(KrakenArLogic.Hold(window, false), "{'type':'beginLight'}");
            var lit = View(KrakenHostFrames.LitHolder);
            var ready = View(KrakenHostFrames.BurnReady);
            var press = new KrakenHoldPress();
            press.Begin(KrakenArLogic.Hold(window, false), window, 0f);
            AssertWire(press.Step(lit, false, 0.1f), "{'type':'holdAck','channelId':'" + lit.holdId + "'}");
            Assert.IsNull(KrakenArLogic.Finish(lit).ToWire());
            press.Step(ready, false, 0.7f);
            AssertWire(press.Step(ready, false, 0.8f), "{'type':'finishLight','channelId':'" + lit.holdId + "'}");
            var dry = View(Edit(KrakenHostFrames.BurnReady, f => f["haunt"]["window"]["hits"] = 2));
            Assert.IsNull(KrakenArLogic.Finish(dry).ToWire());
        }

        [Test]
        public void ReleaseStopOrLostTrackingEndsTheHoldAndItsAcks()
        {
            var window = View(KrakenHostFrames.AtWindow);
            var held = View(KrakenHostFrames.LitHolder);
            var cancel = "{'type':'cancel','channelId':'" + held.holdId + "'}";
            var lost = View(Edit(KrakenHostFrames.LitHolder, f => f["you"]["trackingState"] = "lost"));
            var stopped = View(Edit(KrakenHostFrames.LitHolder, f => f["stop"]["stopped"] = true));
            foreach (var end in new Func<KrakenHoldPress, KrakenCommand>[]
            {
                p => { p.Release(); return p.Step(held, false, 1f); },
                p => p.Step(held, true, 1f), // localization lost
                p => p.Step(lost, false, 1f),
                p => p.Step(stopped, false, 1f),
            })
            {
                var press = new KrakenHoldPress();
                press.Begin(KrakenArLogic.Hold(window, false), window, 0f);
                press.Step(held, false, 0.1f);
                AssertWire(end(press), cancel);
                Assert.IsFalse(press.Active);
                Assert.IsNull(press.Step(held, false, 5f).ToWire());
            }
        }

        [Test]
        public void WaterRestingAndTheHostHintAreShown()
        {
            var thrower = View(KrakenHostFrames.LitThrower);
            AssertWire(KrakenArLogic.Water(thrower, false), "{'type':'throwWater','itemId':'water-3'}");
            var resting = View(Edit(KrakenHostFrames.LitThrower, f => f["haunt"]["water"]["resting"] = new JArray("p4")));
            Assert.IsNull(KrakenArLogic.Water(resting, false).ToWire());
            StringAssert.Contains("You threw last burn", KrakenArLogic.Status(resting));
            StringAssert.Contains("Resting from throwing: Dee",
                KrakenArLogic.Status(View(Edit(KrakenHostFrames.LitHolder, f => f["haunt"]["water"]["resting"] = new JArray("p4")))));
            var dry = View(Edit(KrakenHostFrames.LitThrower, f => f["haunt"]["window"]["lit"] = false));
            Assert.IsNull(KrakenArLogic.Water(dry, false).ToWire());

            var down = View(KrakenHostFrames.DownedHint);
            string hint = (string)JObject.Parse(KrakenHostFrames.DownedHint)["haunt"]["hint"]["text"];
            StringAssert.Contains(hint, KrakenArLogic.Status(down));
            AssertWire(KrakenArLogic.Rescue(down, false), "{'type':'revive','targetId':'p2'}");
        }

        [Test]
        public void FlasksStrikesAndSidestep()
        {
            var prep = View(KrakenHostFrames.PrepCarrying);
            AssertWire(KrakenArLogic.Pickup(prep, false), "{'type':'pickupItem','itemId':'water-3'}");
            AssertWire(KrakenArLogic.Water(prep, false), "{'type':'dropItem','itemId':'water-1'}");
            AssertWire(KrakenArLogic.Strike(View(KrakenHostFrames.R1), false, false), "{'type':'strike','targetId':'tentacle-tip-1'}");
            AssertWire(KrakenArLogic.Strike(View(KrakenHostFrames.AtWindow), false, true), "{'type':'strike','targetId':'kraken'}");
            Assert.IsNull(KrakenArLogic.Strike(View(KrakenHostFrames.Sunk), false, true).ToWire());
            var lash = View(KrakenHostFrames.Lash);
            Assert.AreEqual(1500, lash.incomingMs);
            StringAssert.Contains("THE HEAD LASHES AT YOU · Incoming", KrakenArLogic.Status(lash));
            var due = View(Edit(KrakenHostFrames.Lash, f => f["haunt"]["tells"][1]["hitInMs"] = 400));
            AssertWire(KrakenArLogic.Dodge(due, false), "{'type':'sidestep'}");
        }

        [Test]
        public void ErrorCodesAreExplainedAndMotionIsNeverSent()
        {
            foreach (string code in new[] { "THROWER_RESTING", "LIGHTS_NOT_LIT", "WATER_MISSING", "WATER_ENOUGH", "NOT_AT_WINDOW",
                "KRAKEN_WITHDRAWN", "NODE_DENIED", "NOT_DENIED", "NOT_NEAR_DENIAL", "ALREADY_STUNNED", "NOT_IN_PLAY", "ITEM_UNAVAILABLE",
                "SABOTAGE_UNAVAILABLE", "SABOTAGE_USED", "NOT_NEAR_WINDOW", "NO_LIGHT_TARGET", "HOLD_TOO_SHORT", "HOLD_INTERRUPTED",
                "STALE_CHANNEL", "NO_ACTIVE_HOLD", "OUT_OF_RANGE", "COOLDOWN", "NO_CHARGE", "SIDESTEP_TOO_EARLY", "ALREADY_CHANNELLING",
                "ROSTER_UNSETTLED", "NOT_DOWNED", "NOT_CONNECTED", "WRONG_NODE", "PLAYER_DOWNED" })
                Assert.IsNotNull(KrakenArLogic.ErrorText(code), code);
            StringAssert.Contains("Another player throws", KrakenArLogic.ErrorText("THROWER_RESTING"));
            foreach (KrakenAction action in Enum.GetValues(typeof(KrakenAction)))
            {
                var wire = new KrakenCommand(action, "a").ToWire();
                if (action == KrakenAction.None) { Assert.IsNull(wire); continue; }
                Assert.AreNotEqual("reportMotion", (string)wire["type"]);
                foreach (var field in wire.Properties())
                    CollectionAssert.Contains(new[] { "type", "targetId", "channelId", "itemId", "nodeId" }, field.Name);
            }
        }

        [Test]
        public void OtherSeatsRoutingAndBands()
        {
            Assert.IsFalse(KrakenArLogic.Parse(JObject.Parse(KrakenHostFrames.TraitorView), "p1", true).IsKraken);
            Assert.IsFalse(KrakenArLogic.Parse(JObject.Parse(KrakenHostFrames.TraitorView), "p2", false).IsKraken);
            Assert.IsFalse(KrakenArLogic.Parse(null).IsKraken);
            var view = MinotaurClient.ParseSnapshot(JObject.Parse(KrakenHostFrames.R1), 3, 0);
            Assert.IsTrue(view.IsKrakenHaunt);
            Assert.IsTrue(view.IsNonMinotaurHaunt);
            var grid = new[]
            {
                HauntArHudBands.KrakenHoldBand, HauntArHudBands.KrakenBossBand, HauntArHudBands.KrakenRescueBand,
                HauntArHudBands.KrakenStrikeBand, HauntArHudBands.KrakenDodgeBand, HauntArHudBands.KrakenWaterBand,
                HauntArHudBands.KrakenPickupBand, HauntArHudBands.KrakenRoleBand,
            };
            // The open role panel replaces the grid and keeps only the role button.
            var panel = new[]
            {
                HauntArHudBands.KrakenRoleTextBand, HauntArHudBands.KrakenDimBand, HauntArHudBands.KrakenNextBand,
                HauntArHudBands.KrakenRoleBand,
            };
            foreach (var set in new[] { grid, panel })
                for (int i = 0; i < set.Length; i++)
                {
                    for (int j = i + 1; j < set.Length; j++) Assert.IsFalse(set[i].Intersects(set[j]), i + " vs " + j);
                    foreach (float top in new[] { 1f, 0.94f })
                        foreach (var other in HauntArHudBands.OccupiedByOthers(0f, top, false))
                            Assert.IsFalse(set[i].Intersects(other), i + " vs " + other.yMin);
                }
        }

        private static JObject Edit(string json, Action<JObject> change)
        {
            var frame = JObject.Parse(json);
            change(frame);
            return frame;
        }

        private static KrakenArView View(string json) => View(JObject.Parse(json));
        private static KrakenArView View(JObject frame) => KrakenArLogic.Parse(frame, (string)frame["you"]["id"], true);

        private static void AssertWire(KrakenCommand command, string expected)
        {
            JObject actual = command.ToWire();
            Assert.IsTrue(JToken.DeepEquals(JObject.Parse(expected), actual), actual?.ToString() ?? "No command");
        }
    }
}
#endif
