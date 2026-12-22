#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class QueenVentSealArTests
    {
        [Test]
        public void Parse_NullMalformedMinotaurAndDraculaSnapshotsReturnIsQueenFalse()
        {
            QueenVentSealView fromNull = QueenVentSealLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsQueen);
            Assert.AreEqual("", fromNull.phase);
            Assert.IsEmpty(fromNull.items);
            Assert.IsEmpty(fromNull.enemies);
            Assert.IsEmpty(fromNull.players);

            QueenVentSealView fromMinotaur = QueenVentSealLogic.Parse(new JObject
            {
                ["type"] = "snapshot",
                ["haunt"] = new JObject { ["phase"] = "R1" },
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "hall", ["hp"] = 100 }
            });
            Assert.AreEqual("minotaur", fromMinotaur.scenarioId);
            Assert.IsFalse(fromMinotaur.IsQueen);

            QueenVentSealView fromDracula = QueenVentSealLogic.Parse(new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H6-01.dracula",
                ["haunt"] = new JObject { ["scenarioId"] = "H6-01.dracula", ["phase"] = "R1" }
            });
            Assert.AreEqual("H6-01.dracula", fromDracula.scenarioId);
            Assert.IsFalse(fromDracula.IsQueen);

            QueenVentSealView malformed = QueenVentSealLogic.Parse(new JObject
            {
                ["scenarioId"] = 123,
                ["at"] = "nan",
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["hp"] = "full",
                    ["sanity"] = "high",
                    ["downed"] = "no",
                    ["webbed"] = "maybe",
                    ["inventory"] = "not-an-array",
                    ["hold"] = "not-an-object"
                },
                ["players"] = new JArray
                {
                    JValue.CreateNull(),
                    "bad",
                    new JObject { ["name"] = "nameless-no-id" }
                },
                ["items"] = new JArray
                {
                    JValue.CreateNull(),
                    "bad",
                    new JObject { ["typeId"] = "CUTTER" }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = 999,
                    ["seals"] = "bad",
                    ["thaws"] = new JArray { JValue.CreateNull(), "bad", new JObject { ["helperId"] = "p1" } },
                    ["enemies"] = new JArray { JValue.CreateNull(), 42, new JObject { ["kind"] = "spiderling" } },
                    ["strikeTargets"] = "bad"
                }
            });
            Assert.IsFalse(malformed.IsQueen);
            Assert.AreEqual(0L, malformed.serverAtMs);
            Assert.AreEqual(100, malformed.hp);
            Assert.AreEqual(100, malformed.sanity);
            Assert.IsFalse(malformed.downed);
            Assert.IsFalse(malformed.webbed);
            Assert.IsNull(malformed.activeHold);
            Assert.IsNull(malformed.activeThaw);
            Assert.IsEmpty(malformed.players);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void Parse_FullQueenSnapshotExtractsSealsThawsPlayersHoldsItemsEnemiesAndStrikeTargets()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H3-01.the-queen",
                ["at"] = 14500,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "mouth",
                    ["hp"] = 80,
                    ["sanity"] = 70,
                    ["downed"] = false,
                    ["webbed"] = true,
                    ["inventory"] = new JArray { "web-cutter", "holy-water" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "hold-4",
                        ["kind"] = "seal",
                        ["slot"] = "vent",
                        ["itemId"] = "holy-water",
                        ["nodeId"] = "mouth",
                        ["startedAt"] = 12000,
                        ["completeAt"] = 17000,
                        ["leaseExpiresAt"] = 16000,
                        ["remainingMs"] = 2500
                    }
                },
                ["players"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "p1",
                        ["name"] = "Alice",
                        ["nodeId"] = "mouth",
                        ["hp"] = 80,
                        ["sanity"] = 70,
                        ["downed"] = false,
                        ["webbed"] = true,
                        ["connected"] = true
                    },
                    new JObject
                    {
                        ["id"] = "p2",
                        ["name"] = "Bob",
                        ["nodeId"] = "mouth",
                        ["hp"] = 90,
                        ["sanity"] = 100,
                        ["downed"] = false,
                        ["webbed"] = true,
                        ["connected"] = true
                    }
                },
                ["items"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "web-cutter",
                        ["typeId"] = "CUTTER",
                        ["label"] = "Web Cutter",
                        ["state"] = "CARRIED",
                        ["nodeId"] = JValue.CreateNull(),
                        ["carriedBy"] = "p1",
                        ["uses"] = 3,
                        ["spent"] = false,
                        ["readyAt"] = 0
                    },
                    new JObject
                    {
                        ["id"] = "holy-water",
                        ["typeId"] = "D02",
                        ["label"] = "Holy Water",
                        ["state"] = "CARRIED",
                        ["nodeId"] = JValue.CreateNull(),
                        ["carriedBy"] = "p1",
                        ["uses"] = 2,
                        ["spent"] = false,
                        ["readyAt"] = 14000
                    },
                    new JObject
                    {
                        ["id"] = "zamzam-water",
                        ["typeId"] = "D23",
                        ["label"] = "Zamzam Water",
                        ["state"] = "STAGED",
                        ["nodeId"] = "corner-b",
                        ["carriedBy"] = JValue.CreateNull(),
                        ["uses"] = 2,
                        ["spent"] = false,
                        ["readyAt"] = 0
                    }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H3-01.the-queen",
                    ["phase"] = "R3",
                    ["seals"] = new JObject
                    {
                        ["vent"] = new JObject
                        {
                            ["nodeId"] = "mouth",
                            ["sealed"] = false,
                            ["sealedBy"] = JValue.CreateNull(),
                            ["sealedAt"] = JValue.CreateNull()
                        },
                        ["door"] = new JObject
                        {
                            ["nodeId"] = "tribute-door",
                            ["sealed"] = true,
                            ["sealedBy"] = "p2",
                            ["sealedAt"] = 11000
                        },
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["thaws"] = new JArray
                    {
                        new JObject
                        {
                            ["helperId"] = "p2",
                            ["targetId"] = "p3",
                            ["nodeId"] = "hall",
                            ["remainingMs"] = 900
                        },
                        new JObject
                        {
                            ["helperId"] = "p1",
                            ["targetId"] = "p2",
                            ["nodeId"] = "mouth",
                            ["remainingMs"] = 1400
                        }
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject
                        {
                            ["id"] = "spiderling-01",
                            ["kind"] = "spiderling",
                            ["nodeId"] = "mouth",
                            ["health"] = 40,
                            ["alive"] = true,
                            ["stumbledUntil"] = 0
                        },
                        new JObject
                        {
                            ["id"] = "spiderling-02",
                            ["kind"] = "spiderling",
                            ["nodeId"] = "corner-a",
                            ["health"] = 0,
                            ["alive"] = false,
                            ["stumbledUntil"] = 0
                        }
                    },
                    ["strikeTargets"] = new JArray { "spiderling-01" }
                }
            };

            QueenVentSealView view = QueenVentSealLogic.Parse(snap);

            Assert.IsTrue(view.IsQueen);
            Assert.AreEqual("H3-01.the-queen", view.scenarioId);
            Assert.AreEqual(14500L, view.serverAtMs);
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual("p1", view.myId);
            Assert.AreEqual("mouth", view.myNodeId);
            Assert.AreEqual(80, view.hp);
            Assert.AreEqual(70, view.sanity);
            Assert.IsFalse(view.downed);
            Assert.IsTrue(view.webbed);

            Assert.AreEqual("mouth", view.ventNodeId);
            Assert.IsFalse(view.ventSealed);
            Assert.AreEqual("tribute-door", view.doorNodeId);
            Assert.IsTrue(view.doorSealed);
            Assert.AreEqual("", view.sealOutcome);

            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("hold-4", view.activeHold.id);
            Assert.AreEqual("seal", view.activeHold.kind);
            Assert.AreEqual("vent", view.activeHold.slot);
            Assert.AreEqual("holy-water", view.activeHold.itemId);
            Assert.AreEqual("mouth", view.activeHold.nodeId);
            Assert.AreEqual(2500, view.activeHold.remainingMs);

            Assert.IsNotNull(view.activeThaw);
            Assert.AreEqual("p1", view.activeThaw.helperId);
            Assert.AreEqual("p2", view.activeThaw.targetId);
            Assert.AreEqual("mouth", view.activeThaw.nodeId);
            Assert.AreEqual(1400, view.activeThaw.remainingMs);
            Assert.AreEqual(2, view.thaws.Count);

            Assert.AreEqual(2, view.players.Count);
            Assert.AreEqual(3, view.items.Count);
            Assert.AreEqual(2, view.inventory.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.IsTrue(view.enemies[0].alive);
            Assert.IsFalse(view.enemies[1].alive);
            Assert.AreEqual(1, view.strikeTargets.Count);
            Assert.AreEqual("spiderling-01", view.strikeTargets[0]);

            // Scenario fallback from haunt.scenarioId when top-level scenarioId is absent
            QueenVentSealView fallback = QueenVentSealLogic.Parse(new JObject
            {
                ["haunt"] = new JObject { ["scenarioId"] = "H3-01.the-queen", ["phase"] = "PREP" }
            });
            Assert.IsTrue(fallback.IsQueen);
            Assert.AreEqual("PREP", fallback.phase);
        }

        [Test]
        public void ResolvePrimaryAction_WebbedWithAndWithoutCutter()
        {
            QueenVentSealView view = CreateBaseQueenView("R1", "hall");
            view.webbed = true;
            // Even if staged items, webbed teammates, or strike targets exist, webbed gates them
            view.items.Add(new QueenItemState("holy-water", "D02", "Holy Water", "STAGED", "hall", "", 2, false));
            view.players.Add(new QueenPlayerState("p2", "Bob", "hall", 100, 100, false, true, true));
            view.enemies.Add(new QueenEnemyState("spiderling-01", "spiderling", "hall", 40, true));
            view.strikeTargets.Add("spiderling-01");

            // No cutter -> None
            QueenActionRecommendation noCutter = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.None, noCutter.kind);

            // Carrying usable CUTTER -> CutWeb
            var cutter = new QueenItemState("web-cutter", "CUTTER", "Web Cutter", "CARRIED", "", "p1", 3, false);
            view.items.Add(cutter);
            view.inventory.Add("web-cutter");

            QueenActionRecommendation cutRec = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.CutWeb, cutRec.kind);
            Assert.AreEqual("CUT WEB", cutRec.label);
            Assert.AreEqual("web-cutter", cutRec.itemId);
            Assert.IsFalse(cutRec.requiresHold);

            // Spent or 0 uses CUTTER -> None
            cutter.spent = true;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            cutter.spent = false;
            cutter.uses = 0;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void ResolvePrimaryAction_TeammateThawTouchAndContinueThaw()
        {
            QueenVentSealView view = CreateBaseQueenView("R2", "hall");
            view.players.Add(new QueenPlayerState("p1", "Alice", "hall", 100, 100, false, false, true));
            view.players.Add(new QueenPlayerState("p2", "Bob", "corner-a", 90, 100, false, true, true));
            view.players.Add(new QueenPlayerState("p3", "Cara", "hall", 90, 100, true, true, true));   // downed
            view.players.Add(new QueenPlayerState("p4", "Dan", "hall", 90, 100, false, true, false));  // disconnected

            // None of the teammates on hall are valid thaw targets yet
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Move webbed, alive, connected teammate p2 onto hall
            view.players[1].nodeId = "hall";
            // Also add a staged item & strike target to confirm ThawTouch has higher priority
            view.items.Add(new QueenItemState("holy-water", "D02", "Holy Water", "STAGED", "hall", "", 2, false));
            view.enemies.Add(new QueenEnemyState("r2-w1-brood-01", "broodling", "hall", 20, true));
            view.strikeTargets.Add("r2-w1-brood-01");

            QueenActionRecommendation thawRec = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.ThawTouch, thawRec.kind);
            Assert.AreEqual("THAW TEAMMATE", thawRec.label);
            Assert.AreEqual("p2", thawRec.targetId);
            Assert.IsFalse(thawRec.requiresHold);

            // Active thaw takes priority and is tap-to-cancel (not a press-and-hold)
            view.activeThaw = new QueenThawState("p1", "p2", "hall", 1300);
            QueenActionRecommendation activeThawRec = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.ContinueThaw, activeThawRec.kind);
            Assert.AreEqual("p2", activeThawRec.targetId);
            Assert.AreEqual(1300, activeThawRec.remainingMs);
            Assert.IsFalse(activeThawRec.requiresHold);
            StringAssert.Contains("THAWING TEAMMATE", activeThawRec.label);
            StringAssert.Contains("CANCEL", activeThawRec.label);

            // Another player already thawing p2 does not hide the rescue (first to finish wins)
            view.activeThaw = null;
            view.thaws.Add(new QueenThawState("p5", "p2", "hall", 1000));
            QueenActionRecommendation sharedRec = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.ThawTouch, sharedRec.kind);
            Assert.AreEqual("p2", sharedRec.targetId);

            // ...but a teammate nobody is helping comes first
            view.players.Add(new QueenPlayerState("p6", "Eve", "hall", 90, 100, false, true, true));
            Assert.AreEqual("p6", QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).targetId);
        }

        [Test]
        public void ResolvePrimaryAction_PrepPickupPrioritizesD02OverD23OverCutter()
        {
            QueenVentSealView view = CreateBaseQueenView("PREP", "hall");
            view.items.Add(new QueenItemState("web-cutter", "CUTTER", "Web Cutter", "STAGED", "hall", "", 3, false));
            view.items.Add(new QueenItemState("zamzam-water", "D23", "Zamzam Water", "STAGED", "hall", "", 2, false));
            view.items.Add(new QueenItemState("holy-water", "D02", "Holy Water", "STAGED", "hall", "", 2, false));

            QueenActionRecommendation rec1 = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.PickupItem, rec1.kind);
            Assert.AreEqual("holy-water", rec1.itemId);
            Assert.IsFalse(rec1.requiresHold);

            // Once D02 is picked up, D23 comes before CUTTER
            view.items[2].state = "CARRIED";
            view.items[2].carriedBy = "p1";
            view.items[2].nodeId = "";

            QueenActionRecommendation rec2 = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.PickupItem, rec2.kind);
            Assert.AreEqual("zamzam-water", rec2.itemId);

            // Once D23 is picked up, CUTTER is picked up
            view.items[1].state = "CARRIED";
            view.items[1].carriedBy = "p1";
            view.items[1].nodeId = "";

            QueenActionRecommendation rec3 = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.PickupItem, rec3.kind);
            Assert.AreEqual("web-cutter", rec3.itemId);

            // Item at a different node yields None
            view.items[0].nodeId = "corner-a";
            QueenActionRecommendation rec4 = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.None, rec4.kind);
        }

        [Test]
        public void ResolvePrimaryAction_R3VentAndDoorBeginSealContinueHoldAndAlreadySealed()
        {
            QueenVentSealView view = CreateBaseQueenView("R3", "mouth");
            view.sanity = 60;
            view.items.Add(new QueenItemState("holy-water", "D02", "Holy Water", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("holy-water");

            // At unsealed vent (mouth) -> BeginSeal Vent (5s hold)
            QueenActionRecommendation ventRec = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.BeginSeal, ventRec.kind);
            Assert.AreEqual("HOLD 5s: SEAL VENT", ventRec.label);
            Assert.AreEqual("mouth", ventRec.nodeId);
            Assert.AreEqual("vent", ventRec.slot);
            Assert.AreEqual("holy-water", ventRec.itemId);
            Assert.AreEqual(QueenVentSealLogic.SealDurationMs, ventRec.remainingMs);
            Assert.IsTrue(ventRec.requiresHold);

            // Active hold takes top priority
            view.activeHold = new QueenHoldState("hold-1", "seal", "vent", "holy-water", "mouth", 1000, 6000, 2500, 3200);
            QueenActionRecommendation holdRec = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.ContinueSealHold, holdRec.kind);
            Assert.AreEqual("hold-1", holdRec.channelId);
            Assert.AreEqual("vent", holdRec.slot);
            Assert.AreEqual(3200, holdRec.remainingMs);
            Assert.IsTrue(holdRec.requiresHold);
            StringAssert.Contains("HOLD SEAL VENT", holdRec.label);

            // Once vent is already sealed, standing on mouth returns None
            view.activeHold = null;
            view.ventSealed = true;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Move to unsealed door (tribute-door) with Zamzam Water (D23) -> BeginSeal Door
            view.myNodeId = "tribute-door";
            view.items.Clear();
            view.inventory.Clear();
            view.items.Add(new QueenItemState("zamzam-water", "D23", "Zamzam Water", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("zamzam-water");

            QueenActionRecommendation doorRec = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.BeginSeal, doorRec.kind);
            Assert.AreEqual("HOLD 5s: SEAL DOOR", doorRec.label);
            Assert.AreEqual("tribute-door", doorRec.nodeId);
            Assert.AreEqual("door", doorRec.slot);
            Assert.AreEqual("zamzam-water", doorRec.itemId);
            Assert.AreEqual(QueenVentSealLogic.SealDurationMs, doorRec.remainingMs);
            Assert.IsTrue(doorRec.requiresHold);

            // Once door is also sealed, standing on tribute-door returns None
            view.doorSealed = true;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void ResolvePrimaryAction_R3SealSanityCooldownAndSpentGating()
        {
            QueenVentSealView view = CreateBaseQueenView("R3", "mouth");
            var d02 = new QueenItemState("holy-water", "D02", "Holy Water", "CARRIED", "", "p1", 1, false, readyAt: 0);
            view.items.Add(d02);
            view.inventory.Add("holy-water");

            // Sanity < 10 gates BeginSeal
            view.sanity = 9;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Sanity == 10 allows BeginSeal
            view.sanity = 10;
            Assert.AreEqual(QueenActionKind.BeginSeal, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Cooldown (readyAt > serverAtMs) gates D02 until serverAtMs >= readyAt
            view.serverAtMs = 5000;
            d02.readyAt = 25000;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Carrying a ready D23 while D02 is on cooldown selects D23
            var d23 = new QueenItemState("zamzam-water", "D23", "Zamzam Water", "CARRIED", "", "p1", 2, false, readyAt: 0);
            view.items.Add(d23);
            view.inventory.Add("zamzam-water");
            QueenActionRecommendation fallbackD23 = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.BeginSeal, fallbackD23.kind);
            Assert.AreEqual("zamzam-water", fallbackD23.itemId);

            // Once D02 cooldown expires, D02 is preferred again
            view.serverAtMs = 25000;
            QueenActionRecommendation readyD02 = QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(QueenActionKind.BeginSeal, readyD02.kind);
            Assert.AreEqual("holy-water", readyD02.itemId);

            // Spent / 0 uses gates both wards
            d02.spent = true;
            d23.uses = 0;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void ResolvePrimaryAction_R1AndR2StrikeSpiderlingsAndBroodlings()
        {
            QueenVentSealView r1 = CreateBaseQueenView("R1", "hall-fork");
            r1.enemies.Add(new QueenEnemyState("spiderling-01", "spiderling", "hall-fork", 40, true));
            r1.strikeTargets.Add("spiderling-01");

            QueenActionRecommendation r1Rec = QueenVentSealLogic.ResolvePrimaryAction(r1, actionsGated: false);
            Assert.AreEqual(QueenActionKind.StrikeEnemy, r1Rec.kind);
            Assert.AreEqual("STRIKE SPIDERLING", r1Rec.label);
            Assert.AreEqual("spiderling-01", r1Rec.targetId);
            Assert.IsFalse(r1Rec.requiresHold);

            QueenVentSealView r2 = CreateBaseQueenView("R2", "spine");
            r2.enemies.Add(new QueenEnemyState("r2-w1-brood-01", "broodling", "spine", 20, true));
            r2.strikeTargets.Add("r2-w1-brood-01");

            QueenActionRecommendation r2Rec = QueenVentSealLogic.ResolvePrimaryAction(r2, actionsGated: false);
            Assert.AreEqual(QueenActionKind.StrikeEnemy, r2Rec.kind);
            Assert.AreEqual("STRIKE BROODLING", r2Rec.label);
            Assert.AreEqual("r2-w1-brood-01", r2Rec.targetId);
            Assert.IsFalse(r2Rec.requiresHold);
        }

        [Test]
        public void ResolvePrimaryAction_DownedGatedTerminalAndNonQueenReturnNone()
        {
            QueenVentSealView view = CreateBaseQueenView("R3", "mouth");
            view.items.Add(new QueenItemState("holy-water", "D02", "Holy Water", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("holy-water");

            // Baseline works
            Assert.AreEqual(QueenActionKind.BeginSeal, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Actions gated (tracking lost / host paused / stopped)
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: true).kind);

            // Downed
            view.downed = true;
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.downed = false;

            // Terminal & lobby phases
            string[] blockedPhases = { "LOBBY", "COMPLETE", "FAILED", "STOPPED", "" };
            for (int i = 0; i < blockedPhases.Length; i++)
            {
                view.phase = blockedPhases[i];
                Assert.AreEqual(
                    QueenActionKind.None,
                    QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind,
                    "Expected None in phase " + blockedPhases[i]);
            }

            // Non-Queen scenarios
            view.phase = "R3";
            view.scenarioId = "minotaur";
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            view.scenarioId = "H6-01.dracula";
            Assert.AreEqual(QueenActionKind.None, QueenVentSealLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void FormatStatusBanner_CoversAllPhasesWebbedPrefixAndWinOutcome()
        {
            Assert.AreEqual("", QueenVentSealLogic.FormatStatusBanner(null));
            Assert.AreEqual("", QueenVentSealLogic.FormatStatusBanner(new QueenVentSealView { scenarioId = "minotaur", phase = "R1" }));
            Assert.AreEqual("", QueenVentSealLogic.FormatStatusBanner(new QueenVentSealView { scenarioId = "H6-01.dracula", phase = "R1" }));

            QueenVentSealView view = CreateBaseQueenView("LOBBY", "hall");
            StringAssert.Contains("LOBBY", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "PREP";
            StringAssert.Contains("PREP", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "R1";
            view.enemies.Add(new QueenEnemyState("spiderling-01", "spiderling", "hall", 40, true));
            Assert.AreEqual("R1: CLEAR SPIDERLINGS (1 LEFT)", QueenVentSealLogic.FormatStatusBanner(view));

            // Webbed without cutter -> WEBBED — CALL TEAMMATE OR STRUGGLE prefix
            view.webbed = true;
            string webbedNoCutter = QueenVentSealLogic.FormatStatusBanner(view);
            StringAssert.StartsWith("WEBBED — CALL TEAMMATE OR STRUGGLE", webbedNoCutter);

            // Webbed with usable cutter -> WEBBED prefix with cutter hint
            view.items.Add(new QueenItemState("web-cutter", "CUTTER", "Web Cutter", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("web-cutter");
            string webbedWithCutter = QueenVentSealLogic.FormatStatusBanner(view);
            StringAssert.StartsWith("WEBBED", webbedWithCutter);
            StringAssert.Contains("CUTTER", webbedWithCutter);
            view.webbed = false;

            view.phase = "BREATHER_1";
            StringAssert.Contains("BREATHER 1", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "R2";
            view.enemies.Clear();
            view.enemies.Add(new QueenEnemyState("r2-w1-brood-01", "broodling", "hall", 20, true));
            Assert.AreEqual("R2: REPEL BROODLINGS (1 LEFT)", QueenVentSealLogic.FormatStatusBanner(view));
            view.enemies[0].alive = false;
            StringAssert.Contains("R2:", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "BREATHER_2";
            StringAssert.Contains("BREATHER 2", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "R3";
            Assert.AreEqual("R3: SEAL VENT & DOOR (0/2)", QueenVentSealLogic.FormatStatusBanner(view));

            view.ventSealed = true;
            Assert.AreEqual("R3: VENT SEALED - SEAL DOOR (1/2)", QueenVentSealLogic.FormatStatusBanner(view));

            view.ventSealed = false;
            view.doorSealed = true;
            Assert.AreEqual("R3: DOOR SEALED - SEAL VENT (1/2)", QueenVentSealLogic.FormatStatusBanner(view));

            view.ventSealed = true;
            Assert.AreEqual("QUEEN BANISHED — VENT & DOOR SEALED", QueenVentSealLogic.FormatStatusBanner(view));

            view.ventSealed = false;
            view.doorSealed = false;
            view.sealOutcome = QueenVentSealLogic.SealOutcomeWon;
            Assert.AreEqual("QUEEN BANISHED — VENT & DOOR SEALED", QueenVentSealLogic.FormatStatusBanner(view));

            view.sealOutcome = "";
            view.phase = "COMPLETE";
            Assert.AreEqual("QUEEN BANISHED — VENT & DOOR SEALED", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "FAILED";
            StringAssert.Contains("FAILED", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "STOPPED";
            StringAssert.Contains("ALL-STOP", QueenVentSealLogic.FormatStatusBanner(view));

            view.phase = "R1";
            view.downed = true;
            StringAssert.Contains("DOWN", QueenVentSealLogic.FormatStatusBanner(view));
        }

        private static QueenVentSealView CreateBaseQueenView(string phase, string myNodeId)
        {
            return new QueenVentSealView
            {
                scenarioId = QueenVentSealLogic.QueenScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                ventNodeId = QueenVentSealLogic.DefaultVentNodeId,
                doorNodeId = QueenVentSealLogic.DefaultDoorNodeId
            };
        }
    }
}
#endif
