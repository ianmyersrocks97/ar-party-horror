#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class DraculaMirrorArTests
    {
        [Test]
        public void Parse_MinotaurNullAndMalformedSnapshotsReturnIsDraculaFalse()
        {
            DraculaMirrorView fromNull = DraculaMirrorLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsDracula);
            Assert.AreEqual("", fromNull.phase);
            Assert.IsEmpty(fromNull.items);
            Assert.IsEmpty(fromNull.enemies);

            DraculaMirrorView fromMinotaur = DraculaMirrorLogic.Parse(new JObject
            {
                ["type"] = "snapshot",
                ["haunt"] = new JObject { ["phase"] = "R1" },
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "hall", ["hp"] = 100 }
            });
            Assert.AreEqual("minotaur", fromMinotaur.scenarioId);
            Assert.IsFalse(fromMinotaur.IsDracula);

            DraculaMirrorView malformed = DraculaMirrorLogic.Parse(new JObject
            {
                ["scenarioId"] = 123,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["hp"] = "full",
                    ["sanity"] = "high",
                    ["downed"] = "no",
                    ["inventory"] = "not-an-array",
                    ["hold"] = "not-an-object"
                },
                ["items"] = new JArray
                {
                    JValue.CreateNull(),
                    "bad",
                    new JObject { ["typeId"] = "GARLIC" }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = 999,
                    ["wards"] = "bad",
                    ["mirror"] = "bad",
                    ["enemies"] = new JArray { JValue.CreateNull(), 42, new JObject { ["kind"] = "thrall" } },
                    ["strikeTargets"] = "bad"
                }
            });
            Assert.IsFalse(malformed.IsDracula);
            Assert.AreEqual(100, malformed.hp);
            Assert.AreEqual(100, malformed.sanity);
            Assert.IsFalse(malformed.downed);
            Assert.IsNull(malformed.activeHold);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void Parse_FullDraculaSnapshotExtractsWardsMirrorEnemiesHoldsItemsInventoryAndStrikeTargets()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H6-01.dracula",
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "tribute-door",
                    ["hp"] = 85,
                    ["sanity"] = 70,
                    ["downed"] = false,
                    ["inventory"] = new JArray { "garlic-1", "holy-water" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "hold-3",
                        ["kind"] = "garlic",
                        ["itemId"] = "garlic-1",
                        ["nodeId"] = "tribute-door",
                        ["startedAt"] = 1000,
                        ["completeAt"] = 3000,
                        ["leaseExpiresAt"] = 2000,
                        ["remainingMs"] = 1400
                    }
                },
                ["items"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "garlic-1",
                        ["typeId"] = "GARLIC",
                        ["label"] = "Garlic Braid 1",
                        ["state"] = "CARRIED",
                        ["nodeId"] = JValue.CreateNull(),
                        ["carriedBy"] = "p1",
                        ["uses"] = 1,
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
                        ["readyAt"] = 0
                    },
                    new JObject
                    {
                        ["id"] = "crucifix",
                        ["typeId"] = "D01",
                        ["label"] = "Crucifix",
                        ["state"] = "STAGED",
                        ["nodeId"] = "hall-fork",
                        ["carriedBy"] = JValue.CreateNull(),
                        ["uses"] = 2,
                        ["spent"] = false,
                        ["readyAt"] = 0
                    }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H6-01.dracula",
                    ["phase"] = "R1",
                    ["wards"] = new JObject
                    {
                        ["requiredNodes"] = new JArray { "tribute-door", "hall-fork" },
                        ["placedNodes"] = new JArray { "hall-fork" }
                    },
                    ["mirror"] = new JObject
                    {
                        ["nodeId"] = "spine",
                        ["holyWaterApplied"] = true,
                        ["crucifixConfirmed"] = false,
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject
                        {
                            ["id"] = "thrall-01",
                            ["kind"] = "thrall",
                            ["nodeId"] = "tribute-door",
                            ["health"] = 40,
                            ["alive"] = true,
                            ["stumbledUntil"] = 0
                        },
                        new JObject
                        {
                            ["id"] = "thrall-02",
                            ["kind"] = "thrall",
                            ["nodeId"] = "corner-a",
                            ["health"] = 0,
                            ["alive"] = false,
                            ["stumbledUntil"] = 0
                        }
                    },
                    ["strikeTargets"] = new JArray { "thrall-01" }
                }
            };

            DraculaMirrorView view = DraculaMirrorLogic.Parse(snap);

            Assert.IsTrue(view.IsDracula);
            Assert.AreEqual("H6-01.dracula", view.scenarioId);
            Assert.AreEqual("R1", view.phase);
            Assert.AreEqual("p1", view.myId);
            Assert.AreEqual("tribute-door", view.myNodeId);
            Assert.AreEqual(85, view.hp);
            Assert.AreEqual(70, view.sanity);
            Assert.IsFalse(view.downed);

            Assert.AreEqual(2, view.requiredWardNodes.Count);
            Assert.AreEqual(1, view.placedWardNodes.Count);
            Assert.AreEqual("hall-fork", view.placedWardNodes[0]);

            Assert.AreEqual("spine", view.mirrorNodeId);
            Assert.IsTrue(view.holyWaterApplied);
            Assert.IsFalse(view.crucifixConfirmed);
            Assert.AreEqual("", view.mirrorOutcome);

            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("hold-3", view.activeHold.id);
            Assert.AreEqual("garlic", view.activeHold.kind);
            Assert.AreEqual("garlic-1", view.activeHold.itemId);
            Assert.AreEqual("tribute-door", view.activeHold.nodeId);
            Assert.AreEqual(1400, view.activeHold.remainingMs);

            Assert.AreEqual(3, view.items.Count);
            Assert.AreEqual(2, view.inventory.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.IsTrue(view.enemies[0].alive);
            Assert.IsFalse(view.enemies[1].alive);
            Assert.AreEqual(1, view.strikeTargets.Count);
            Assert.AreEqual("thrall-01", view.strikeTargets[0]);

            // Scenario fallback from haunt.scenarioId when top-level scenarioId is absent
            DraculaMirrorView fallback = DraculaMirrorLogic.Parse(new JObject
            {
                ["haunt"] = new JObject { ["scenarioId"] = "H6-01.dracula", ["phase"] = "PREP" }
            });
            Assert.IsTrue(fallback.IsDracula);
            Assert.AreEqual("PREP", fallback.phase);
        }

        [Test]
        public void ResolvePrimaryAction_PrepPickupPrioritizesHolyWaterOverCrucifixOverGarlic()
        {
            DraculaMirrorView view = CreateBaseDraculaView("PREP", "hall");
            view.items.Add(new DraculaItemState("garlic-1", "GARLIC", "Garlic Braid 1", "STAGED", "hall", "", 1, false));
            view.items.Add(new DraculaItemState("crucifix", "D01", "Crucifix", "STAGED", "hall", "", 2, false));
            view.items.Add(new DraculaItemState("holy-water", "D02", "Holy Water", "STAGED", "hall", "", 2, false));

            DraculaActionRecommendation rec1 = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.PickupItem, rec1.kind);
            Assert.AreEqual("holy-water", rec1.itemId);
            Assert.IsFalse(rec1.requiresHold);

            // Once D02 is picked up, D01 comes before GARLIC
            view.items[2].state = "CARRIED";
            view.items[2].carriedBy = "p1";
            view.items[2].nodeId = "";

            DraculaActionRecommendation rec2 = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.PickupItem, rec2.kind);
            Assert.AreEqual("crucifix", rec2.itemId);

            // Once D01 is picked up, GARLIC is picked up
            view.items[1].state = "CARRIED";
            view.items[1].carriedBy = "p1";
            view.items[1].nodeId = "";

            DraculaActionRecommendation rec3 = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.PickupItem, rec3.kind);
            Assert.AreEqual("garlic-1", rec3.itemId);

            // Item at a different node yields None
            view.items[0].nodeId = "corner-a";
            DraculaActionRecommendation rec4 = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.None, rec4.kind);
        }

        [Test]
        public void ResolvePrimaryAction_R1PlaceGarlicAtUnplacedWardVsAlreadyPlacedWardAndContinueHold()
        {
            DraculaMirrorView view = CreateBaseDraculaView("R1", "tribute-door");
            view.items.Add(new DraculaItemState("garlic-1", "GARLIC", "Garlic Braid 1", "CARRIED", "", "p1", 1, false));
            view.inventory.Add("garlic-1");

            DraculaActionRecommendation placeRec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.PlaceGarlic, placeRec.kind);
            Assert.AreEqual("tribute-door", placeRec.nodeId);
            Assert.AreEqual("garlic-1", placeRec.itemId);
            Assert.IsTrue(placeRec.requiresHold);

            // Active hold takes top priority
            view.activeHold = new DraculaHoldState("hold-1", "garlic", "garlic-1", "tribute-door", 0, 2000, 1000, 1100);
            DraculaActionRecommendation holdRec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.ContinueHold, holdRec.kind);
            Assert.AreEqual("hold-1", holdRec.channelId);
            Assert.AreEqual("garlic", holdRec.holdKind);
            Assert.AreEqual(1100, holdRec.remainingMs);
            Assert.IsTrue(holdRec.requiresHold);

            // Once ward at tribute-door is already placed, PlaceGarlic is NOT recommended
            view.activeHold = null;
            view.placedWardNodes.Add("tribute-door");
            DraculaActionRecommendation afterPlaced = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.None, afterPlaced.kind);

            // With a strikable thrall at the already-placed ward, falls through to StrikeEnemy
            view.enemies.Add(new DraculaEnemyState("thrall-01", "thrall", "tribute-door", 40, true));
            view.strikeTargets.Add("thrall-01");
            DraculaActionRecommendation strikeRec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.StrikeEnemy, strikeRec.kind);
            Assert.AreEqual("thrall-01", strikeRec.targetId);
        }

        [Test]
        public void ResolvePrimaryAction_R2StrikesFirstEnemyInRange()
        {
            DraculaMirrorView view = CreateBaseDraculaView("R2", "hall-fork");
            view.enemies.Add(new DraculaEnemyState("swarm-01", "bat-swarm", "hall-fork", 20, true));
            view.enemies.Add(new DraculaEnemyState("swarm-02", "bat-swarm", "spine", 20, true));
            view.strikeTargets.Add("swarm-01");
            view.strikeTargets.Add("swarm-02");

            DraculaActionRecommendation rec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.StrikeEnemy, rec.kind);
            Assert.AreEqual("swarm-01", rec.targetId);
            Assert.IsFalse(rec.requiresHold);
        }

        [Test]
        public void ResolvePrimaryAction_R3HolyWaterThenCrucifixHoldThenBanished()
        {
            DraculaMirrorView view = CreateBaseDraculaView("R3", "spine");
            view.sanity = 60;
            view.items.Add(new DraculaItemState("holy-water", "D02", "Holy Water", "CARRIED", "", "p1", 2, false));
            view.items.Add(new DraculaItemState("crucifix", "D01", "Crucifix", "CARRIED", "", "p1", 2, false));
            view.inventory.Add("holy-water");
            view.inventory.Add("crucifix");

            // Step 1: Apply Holy Water at mirror (spine)
            DraculaActionRecommendation waterRec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.ApplyHolyWater, waterRec.kind);
            Assert.AreEqual("holy-water", waterRec.itemId);
            Assert.AreEqual("spine", waterRec.nodeId);
            Assert.IsFalse(waterRec.requiresHold);

            // Step 2: Holy water applied -> Begin 2s Crucifix Hold
            view.holyWaterApplied = true;
            DraculaActionRecommendation crucifixRec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.BeginCrucifixHold, crucifixRec.kind);
            Assert.AreEqual("crucifix", crucifixRec.itemId);
            Assert.AreEqual("spine", crucifixRec.nodeId);
            Assert.IsTrue(crucifixRec.requiresHold);

            // Step 2b: Active crucifix hold -> ContinueHold
            view.activeHold = new DraculaHoldState("hold-9", "crucifix", "crucifix", "spine", 5000, 7000, 6000, 800);
            DraculaActionRecommendation holdRec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.ContinueHold, holdRec.kind);
            Assert.AreEqual("crucifix", holdRec.holdKind);
            Assert.AreEqual("hold-9", holdRec.channelId);

            // Step 3: Crucifix confirmed -> Banished -> None
            view.activeHold = null;
            view.crucifixConfirmed = true;
            view.mirrorOutcome = "DRACULA_MIRROR_BANISHED";
            DraculaActionRecommendation doneRec = DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(DraculaActionKind.None, doneRec.kind);
        }

        [Test]
        public void ResolvePrimaryAction_InsufficientSanityAndSpentItemsGateR3Rituals()
        {
            DraculaMirrorView view = CreateBaseDraculaView("R3", "spine");
            view.items.Add(new DraculaItemState("holy-water", "D02", "Holy Water", "CARRIED", "", "p1", 1, false));
            view.items.Add(new DraculaItemState("crucifix", "D01", "Crucifix", "CARRIED", "", "p1", 1, false));
            view.inventory.Add("holy-water");
            view.inventory.Add("crucifix");

            // Sanity < 10 gates ApplyHolyWater
            view.sanity = 9;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Sanity == 10 allows ApplyHolyWater
            view.sanity = 10;
            Assert.AreEqual(DraculaActionKind.ApplyHolyWater, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Spent D02 or 0 uses gates ApplyHolyWater
            view.items[0].spent = true;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.items[0].spent = false;
            view.items[0].uses = 0;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Sanity < 20 (including 10 and 19) gates BeginCrucifixHold (D01 cost is 20 in dracula-mirror-ritual.json)
            view.holyWaterApplied = true;
            view.sanity = 10;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.sanity = 19;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Sanity == 20 allows BeginCrucifixHold
            view.sanity = 20;
            Assert.AreEqual(DraculaActionKind.BeginCrucifixHold, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Cooldown (readyAt > serverAtMs) gates BeginCrucifixHold until ready
            view.serverAtMs = 5000;
            view.items[1].readyAt = 12000;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.serverAtMs = 12000;
            Assert.AreEqual(DraculaActionKind.BeginCrucifixHold, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.items[1].readyAt = 0;

            // Spent D01 or 0 uses gates BeginCrucifixHold
            view.items[1].uses = 0;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void ResolvePrimaryAction_DownedGatedNonDraculaAndTerminalPhasesReturnNone()
        {
            DraculaMirrorView view = CreateBaseDraculaView("R1", "tribute-door");
            view.items.Add(new DraculaItemState("garlic-1", "GARLIC", "Garlic Braid 1", "CARRIED", "", "p1", 1, false));
            view.inventory.Add("garlic-1");

            // Sanity check: works normally
            Assert.AreEqual(DraculaActionKind.PlaceGarlic, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Actions gated (tracking lost / host paused / stopped)
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: true).kind);

            // Downed
            view.downed = true;
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.downed = false;

            // Terminal / lobby phases
            string[] blockedPhases = { "LOBBY", "COMPLETE", "FAILED", "STOPPED", "" };
            for (int i = 0; i < blockedPhases.Length; i++)
            {
                view.phase = blockedPhases[i];
                Assert.AreEqual(
                    DraculaActionKind.None,
                    DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind,
                    "Expected None in phase " + blockedPhases[i]);
            }

            // Non-Dracula scenario
            view.phase = "R1";
            view.scenarioId = "minotaur";
            Assert.AreEqual(DraculaActionKind.None, DraculaMirrorLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void FormatStatusBanner_CoversAllPhasesAndOutcomes()
        {
            DraculaMirrorView minotaur = new DraculaMirrorView { scenarioId = "minotaur", phase = "R1" };
            Assert.AreEqual("", DraculaMirrorLogic.FormatStatusBanner(minotaur));
            Assert.AreEqual("", DraculaMirrorLogic.FormatStatusBanner(null));

            DraculaMirrorView view = CreateBaseDraculaView("LOBBY", "hall");
            StringAssert.Contains("LOBBY", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "PREP";
            StringAssert.Contains("PREP", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "R1";
            Assert.AreEqual("R1: HANG GARLIC WARDS (0/2)", DraculaMirrorLogic.FormatStatusBanner(view));

            view.placedWardNodes.Add("tribute-door");
            Assert.AreEqual("R1: HANG GARLIC WARDS (1/2)", DraculaMirrorLogic.FormatStatusBanner(view));

            view.placedWardNodes.Add("hall-fork");
            StringAssert.Contains("R1:", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "BREATHER_1";
            StringAssert.Contains("BREATHER 1", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "R2";
            view.enemies.Add(new DraculaEnemyState("swarm-01", "bat-swarm", "hall", 20, true));
            Assert.AreEqual("R2: REPEL BAT SWARMS (1 LEFT)", DraculaMirrorLogic.FormatStatusBanner(view));
            view.enemies[0].alive = false;
            StringAssert.Contains("R2:", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "BREATHER_2";
            StringAssert.Contains("BREATHER 2", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "R3";
            Assert.AreEqual("R3: PURIFY MIRROR WITH HOLY WATER", DraculaMirrorLogic.FormatStatusBanner(view));

            view.holyWaterApplied = true;
            Assert.AreEqual("R3: HOLD CRUCIFIX AT MIRROR (2s)", DraculaMirrorLogic.FormatStatusBanner(view));

            view.crucifixConfirmed = true;
            Assert.AreEqual("DRACULA BANISHED", DraculaMirrorLogic.FormatStatusBanner(view));

            view.crucifixConfirmed = false;
            view.phase = "COMPLETE";
            Assert.AreEqual("DRACULA BANISHED", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "FAILED";
            StringAssert.Contains("FAILED", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "STOPPED";
            StringAssert.Contains("ALL-STOP", DraculaMirrorLogic.FormatStatusBanner(view));

            view.phase = "R1";
            view.downed = true;
            StringAssert.Contains("DOWN", DraculaMirrorLogic.FormatStatusBanner(view));
        }

        private static DraculaMirrorView CreateBaseDraculaView(string phase, string myNodeId)
        {
            var view = new DraculaMirrorView
            {
                scenarioId = DraculaMirrorLogic.DraculaScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                mirrorNodeId = DraculaMirrorLogic.DefaultMirrorNodeId
            };
            view.requiredWardNodes.Add("tribute-door");
            view.requiredWardNodes.Add("hall-fork");
            return view;
        }
    }
}
#endif
