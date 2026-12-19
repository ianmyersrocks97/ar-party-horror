#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class TalosDefuseArTests
    {
        [Test]
        public void Parse_NullMalformedAndNonTalosSnapshotsReturnIsTalosFalse()
        {
            TalosDefuseView fromNull = TalosDefuseLogic.Parse(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("minotaur", fromNull.scenarioId);
            Assert.IsFalse(fromNull.IsTalos);
            Assert.AreEqual("", fromNull.phase);
            Assert.IsNotNull(fromNull.boss);
            Assert.IsEmpty(fromNull.items);
            Assert.IsEmpty(fromNull.enemies);
            Assert.IsEmpty(fromNull.holds);

            TalosDefuseView fromMinotaur = TalosDefuseLogic.Parse(new JObject
            {
                ["type"] = "snapshot",
                ["haunt"] = new JObject { ["phase"] = "R1" },
                ["you"] = new JObject { ["id"] = "p1", ["nodeId"] = "hall", ["hp"] = 100 }
            });
            Assert.AreEqual("minotaur", fromMinotaur.scenarioId);
            Assert.IsFalse(fromMinotaur.IsTalos);

            TalosDefuseView fromDracula = TalosDefuseLogic.Parse(new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H6-01.dracula",
                ["haunt"] = new JObject { ["scenarioId"] = "H6-01.dracula", ["phase"] = "R1" }
            });
            Assert.AreEqual("H6-01.dracula", fromDracula.scenarioId);
            Assert.IsFalse(fromDracula.IsTalos);

            TalosDefuseView fromQueen = TalosDefuseLogic.Parse(new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H3-01.the-queen",
                ["haunt"] = new JObject { ["scenarioId"] = "H3-01.the-queen", ["phase"] = "R1" }
            });
            Assert.AreEqual("H3-01.the-queen", fromQueen.scenarioId);
            Assert.IsFalse(fromQueen.IsTalos);

            TalosDefuseView malformed = TalosDefuseLogic.Parse(new JObject
            {
                ["scenarioId"] = 123,
                ["at"] = "nan",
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
                    new JObject { ["typeId"] = "DEFUSE_KIT" }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = 999,
                    ["boss"] = "bad",
                    ["holds"] = new JArray { JValue.CreateNull(), "bad", new JObject { ["remainingMs"] = 1000 } },
                    ["enemies"] = new JArray { JValue.CreateNull(), 42, new JObject { ["kind"] = "scout-drone" } },
                    ["strikeTargets"] = "bad"
                }
            });
            Assert.IsFalse(malformed.IsTalos);
            Assert.AreEqual(0L, malformed.serverAtMs);
            Assert.AreEqual(100, malformed.hp);
            Assert.AreEqual(100, malformed.sanity);
            Assert.IsFalse(malformed.downed);
            Assert.IsNull(malformed.activeHold);
            Assert.IsFalse(malformed.defuseInProgressByOther);
            Assert.IsEmpty(malformed.holds);
            Assert.IsEmpty(malformed.items);
            Assert.IsEmpty(malformed.enemies);
        }

        [Test]
        public void Parse_FullTalosSnapshotExtractsBossHoldsTeammateDefuseItemsEnemiesAndStrikeTargets()
        {
            JObject snap = new JObject
            {
                ["type"] = "snapshot",
                ["scenarioId"] = "H10-01.talos",
                ["at"] = 22500,
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["nodeId"] = "spine",
                    ["hp"] = 85,
                    ["sanity"] = 60,
                    ["downed"] = false,
                    ["inventory"] = new JArray { "defuse-kit", "emp-disruptor" },
                    ["hold"] = new JObject
                    {
                        ["id"] = "hold-3",
                        ["kind"] = "defuse",
                        ["itemId"] = "defuse-kit",
                        ["nodeId"] = "spine",
                        ["startedAt"] = 20000,
                        ["completeAt"] = 25000,
                        ["leaseExpiresAt"] = 24000,
                        ["remainingMs"] = 2500
                    }
                },
                ["items"] = new JArray
                {
                    new JObject
                    {
                        ["id"] = "defuse-kit",
                        ["typeId"] = "DEFUSE_KIT",
                        ["label"] = "Defuse Kit",
                        ["state"] = "CARRIED",
                        ["nodeId"] = JValue.CreateNull(),
                        ["carriedBy"] = "p1",
                        ["uses"] = 1,
                        ["reusable"] = true,
                        ["spent"] = false,
                        ["readyAt"] = 0
                    },
                    new JObject
                    {
                        ["id"] = "emp-disruptor",
                        ["typeId"] = "D261",
                        ["label"] = "EMP Disruptor",
                        ["state"] = "CARRIED",
                        ["nodeId"] = JValue.CreateNull(),
                        ["carriedBy"] = "p1",
                        ["uses"] = 2,
                        ["reusable"] = false,
                        ["spent"] = false,
                        ["readyAt"] = 35000
                    },
                    new JObject
                    {
                        ["id"] = "arc-wrench",
                        ["typeId"] = "WRENCH",
                        ["label"] = "Arc Wrench",
                        ["state"] = "STAGED",
                        ["nodeId"] = "corner-b",
                        ["carriedBy"] = JValue.CreateNull(),
                        ["uses"] = 3,
                        ["reusable"] = false,
                        ["spent"] = false,
                        ["readyAt"] = 0
                    }
                },
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = "H10-01.talos",
                    ["phase"] = "R3",
                    ["boss"] = new JObject
                    {
                        ["hp"] = 120,
                        ["maxHp"] = 200,
                        ["suppressed"] = false,
                        ["suppressedRemainingMs"] = 0,
                        ["empShutdown"] = true,
                        ["empRemainingMs"] = 7500,
                        ["defuseAvailable"] = true,
                        ["defuseNodeId"] = "spine",
                        ["ankleNodeId"] = "tribute-door",
                        ["outcome"] = JValue.CreateNull()
                    },
                    ["holds"] = new JArray
                    {
                        new JObject
                        {
                            ["id"] = "hold-3",
                            ["kind"] = "defuse",
                            ["playerId"] = "p1",
                            ["itemId"] = "defuse-kit",
                            ["nodeId"] = "spine",
                            ["startedAt"] = 20000,
                            ["completeAt"] = 25000,
                            ["leaseExpiresAt"] = 24000,
                            ["remainingMs"] = 2500
                        }
                    },
                    ["enemies"] = new JArray
                    {
                        new JObject
                        {
                            ["id"] = "r2-w1-shock-01",
                            ["kind"] = "shock-drone",
                            ["nodeId"] = "spine",
                            ["health"] = 20,
                            ["alive"] = true,
                            ["stumbledUntil"] = 0
                        },
                        new JObject
                        {
                            ["id"] = "r2-w1-shock-02",
                            ["kind"] = "shock-drone",
                            ["nodeId"] = "corner-a",
                            ["health"] = 0,
                            ["alive"] = false,
                            ["stumbledUntil"] = 0
                        }
                    },
                    ["strikeTargets"] = new JArray { "r2-w1-shock-01" }
                }
            };

            TalosDefuseView view = TalosDefuseLogic.Parse(snap);

            Assert.IsTrue(view.IsTalos);
            Assert.AreEqual("H10-01.talos", view.scenarioId);
            Assert.AreEqual(22500L, view.serverAtMs);
            Assert.AreEqual("R3", view.phase);
            Assert.AreEqual("p1", view.myId);
            Assert.AreEqual("spine", view.myNodeId);
            Assert.AreEqual(85, view.hp);
            Assert.AreEqual(60, view.sanity);
            Assert.IsFalse(view.downed);

            Assert.AreEqual(120, view.boss.hp);
            Assert.AreEqual(200, view.boss.maxHp);
            Assert.IsFalse(view.boss.suppressed);
            Assert.IsTrue(view.boss.empShutdown);
            Assert.AreEqual(7500, view.boss.empRemainingMs);
            Assert.IsTrue(view.boss.defuseAvailable);
            Assert.AreEqual("spine", view.boss.defuseNodeId);
            Assert.AreEqual("tribute-door", view.boss.ankleNodeId);
            Assert.AreEqual("", view.boss.outcome);

            Assert.IsNotNull(view.activeHold);
            Assert.AreEqual("hold-3", view.activeHold.id);
            Assert.AreEqual("defuse", view.activeHold.kind);
            Assert.AreEqual("defuse-kit", view.activeHold.itemId);
            Assert.AreEqual("spine", view.activeHold.nodeId);
            Assert.AreEqual(2500, view.activeHold.remainingMs);

            // Own hold in haunt.holds must NOT set defuseInProgressByOther
            Assert.IsFalse(view.defuseInProgressByOther);
            Assert.AreEqual(1, view.holds.Count);

            Assert.AreEqual(3, view.items.Count);
            Assert.IsTrue(view.items[0].reusable);
            Assert.AreEqual(35000L, view.items[1].readyAt);
            Assert.AreEqual(2, view.inventory.Count);
            Assert.AreEqual(2, view.enemies.Count);
            Assert.IsTrue(view.enemies[0].alive);
            Assert.IsFalse(view.enemies[1].alive);
            Assert.AreEqual(1, view.strikeTargets.Count);
            Assert.AreEqual("r2-w1-shock-01", view.strikeTargets[0]);

            // Another player holding defuse in haunt.holds sets defuseInProgressByOther = true
            ((JObject)snap["you"])["hold"] = JValue.CreateNull();
            ((JArray)((JObject)snap["haunt"])["holds"])[0]["playerId"] = "p2";
            TalosDefuseView otherHoldView = TalosDefuseLogic.Parse(snap);
            Assert.IsNull(otherHoldView.activeHold);
            Assert.IsTrue(otherHoldView.defuseInProgressByOther);

            // Scenario fallback from haunt.scenarioId when top-level scenarioId is absent
            TalosDefuseView fallback = TalosDefuseLogic.Parse(new JObject
            {
                ["haunt"] = new JObject { ["scenarioId"] = "H10-01.talos", ["phase"] = "PREP" }
            });
            Assert.IsTrue(fallback.IsTalos);
            Assert.AreEqual("PREP", fallback.phase);
        }

        [Test]
        public void ResolvePrimaryAction_PrepPickupPrioritizesDefuseKitOverD261OverWrench()
        {
            TalosDefuseView view = CreateBaseTalosView("PREP", "hall");
            view.items.Add(new TalosItemState("arc-wrench", "WRENCH", "Arc Wrench", "STAGED", "hall", "", 3, false));
            view.items.Add(new TalosItemState("emp-disruptor", "D261", "EMP Disruptor", "STAGED", "hall", "", 3, false));
            view.items.Add(new TalosItemState("defuse-kit", "DEFUSE_KIT", "Defuse Kit", "STAGED", "hall", "", 1, false, 0, reusable: true));

            TalosActionRecommendation rec1 = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.PickupItem, rec1.kind);
            Assert.AreEqual("defuse-kit", rec1.itemId);
            Assert.IsFalse(rec1.requiresHold);

            // Once DEFUSE_KIT is picked up, D261 comes before WRENCH
            view.items[2].state = "CARRIED";
            view.items[2].carriedBy = "p1";
            view.items[2].nodeId = "";

            TalosActionRecommendation rec2 = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.PickupItem, rec2.kind);
            Assert.AreEqual("emp-disruptor", rec2.itemId);

            // Once D261 is picked up, WRENCH is picked up
            view.items[1].state = "CARRIED";
            view.items[1].carriedBy = "p1";
            view.items[1].nodeId = "";

            TalosActionRecommendation rec3 = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.PickupItem, rec3.kind);
            Assert.AreEqual("arc-wrench", rec3.itemId);

            // Item at a different node yields None
            view.items[0].nodeId = "corner-b";
            TalosActionRecommendation rec4 = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.None, rec4.kind);
        }

        [Test]
        public void ResolvePrimaryAction_R3BeginDefuseContinueHoldTeammateHoldAndDefuseAvailableGating()
        {
            TalosDefuseView view = CreateBaseTalosView("R3", "spine");
            var defuseKit = new TalosItemState("defuse-kit", "DEFUSE_KIT", "Defuse Kit", "CARRIED", "", "p1", 1, false, 0, reusable: true);
            view.items.Add(defuseKit);
            view.inventory.Add("defuse-kit");

            // Not defuseAvailable -> cannot BeginDefuse
            view.boss.defuseAvailable = false;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // defuseAvailable at spine with DEFUSE_KIT -> BeginDefuse (5s hold)
            view.boss.defuseAvailable = true;
            view.boss.suppressed = true;
            TalosActionRecommendation beginRec = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.BeginDefuse, beginRec.kind);
            Assert.AreEqual("HOLD 5s: DEFUSE TALOS", beginRec.label);
            Assert.AreEqual("defuse-kit", beginRec.itemId);
            Assert.AreEqual("spine", beginRec.nodeId);
            Assert.AreEqual(TalosDefuseLogic.DefuseDurationMs, beginRec.remainingMs);
            Assert.IsTrue(beginRec.requiresHold);

            // Another teammate already defusing -> gates BeginDefuse
            view.defuseInProgressByOther = true;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.defuseInProgressByOther = false;

            // Active hold takes top priority
            view.activeHold = new TalosHoldState("hold-1", "defuse", "p1", "defuse-kit", "spine", 1000, 6000, 2500, 3200);
            TalosActionRecommendation holdRec = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.ContinueDefuseHold, holdRec.kind);
            Assert.AreEqual("hold-1", holdRec.channelId);
            Assert.AreEqual("defuse-kit", holdRec.itemId);
            Assert.AreEqual("spine", holdRec.nodeId);
            Assert.AreEqual(3200, holdRec.remainingMs);
            Assert.IsTrue(holdRec.requiresHold);
            StringAssert.Contains("HOLD DEFUSE TALOS", holdRec.label);
            view.activeHold = null;

            // Spent or 0 uses DEFUSE_KIT gates BeginDefuse
            defuseKit.spent = true;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            defuseKit.spent = false;
            defuseKit.uses = 0;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void ResolvePrimaryAction_R3UseEmpSanityCooldownSpentAndDefuseAvailableGating()
        {
            TalosDefuseView view = CreateBaseTalosView("R3", "hall");
            view.boss.defuseAvailable = false;
            var emp = new TalosItemState("emp-disruptor", "D261", "EMP Disruptor", "CARRIED", "", "p1", 3, false, readyAt: 0);
            view.items.Add(emp);
            view.inventory.Add("emp-disruptor");

            // Sanity < 10 gates UseEmp
            view.sanity = 9;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Sanity == 10 allows UseEmp
            view.sanity = 10;
            TalosActionRecommendation empRec = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.UseEmp, empRec.kind);
            Assert.AreEqual("FIRE EMP (10s SHUTDOWN)", empRec.label);
            Assert.AreEqual("emp-disruptor", empRec.itemId);
            Assert.IsFalse(empRec.requiresHold);

            // Cooldown (readyAt > serverAtMs) gates D261 until serverAtMs >= readyAt
            view.serverAtMs = 5000;
            emp.readyAt = 25000;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Once cooldown expires (serverAtMs >= readyAt), UseEmp is available again
            view.serverAtMs = 25000;
            Assert.AreEqual(TalosActionKind.UseEmp, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // When serverAtMs == 0 (unspecified), readyAt does not falsely block
            view.serverAtMs = 0;
            Assert.AreEqual(TalosActionKind.UseEmp, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // When boss is already defuseAvailable, do not recommend firing EMP
            view.boss.defuseAvailable = true;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.boss.defuseAvailable = false;

            // Spent or 0 uses gates UseEmp
            emp.spent = true;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            emp.spent = false;
            emp.uses = 0;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void ResolvePrimaryAction_R3StrikeAnkleBaseWrenchAndSuppressedGating()
        {
            TalosDefuseView view = CreateBaseTalosView("R3", "tribute-door");
            view.boss.suppressed = false;
            view.boss.defuseAvailable = false;

            // Base ankle strike without wrench -> null itemId
            TalosActionRecommendation baseRec = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.StrikeAnkle, baseRec.kind);
            Assert.AreEqual("STRIKE ANKLE", baseRec.label);
            Assert.IsNull(baseRec.itemId);
            Assert.AreEqual("tribute-door", baseRec.nodeId);
            Assert.IsFalse(baseRec.requiresHold);

            // Carrying usable WRENCH -> passes itemId and WRENCH ANKLE STRIKE label
            var wrench = new TalosItemState("arc-wrench", "WRENCH", "Arc Wrench", "CARRIED", "", "p1", 3, false);
            view.items.Add(wrench);
            view.inventory.Add("arc-wrench");

            TalosActionRecommendation wrenchRec = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.StrikeAnkle, wrenchRec.kind);
            Assert.AreEqual("WRENCH ANKLE STRIKE", wrenchRec.label);
            Assert.AreEqual("arc-wrench", wrenchRec.itemId);
            Assert.IsFalse(wrenchRec.requiresHold);

            // Spent wrench falls back to base STRIKE ANKLE with null itemId
            wrench.spent = true;
            TalosActionRecommendation spentFallback = TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false);
            Assert.AreEqual(TalosActionKind.StrikeAnkle, spentFallback.kind);
            Assert.AreEqual("STRIKE ANKLE", spentFallback.label);
            Assert.IsNull(spentFallback.itemId);

            // When boss is suppressed, ankle strike is gated
            view.boss.suppressed = true;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Wrong node gates ankle strike
            view.boss.suppressed = false;
            view.myNodeId = "hall";
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void ResolvePrimaryAction_R1AndR2StrikeDrones()
        {
            TalosDefuseView r1 = CreateBaseTalosView("R1", "hall-fork");
            r1.enemies.Add(new TalosEnemyState("scout-drone-01", "scout-drone", "hall-fork", 40, true));
            r1.strikeTargets.Add("scout-drone-01");

            TalosActionRecommendation r1Rec = TalosDefuseLogic.ResolvePrimaryAction(r1, actionsGated: false);
            Assert.AreEqual(TalosActionKind.StrikeEnemy, r1Rec.kind);
            Assert.AreEqual("STRIKE DRONE", r1Rec.label);
            Assert.AreEqual("scout-drone-01", r1Rec.targetId);
            Assert.IsFalse(r1Rec.requiresHold);

            TalosDefuseView r2 = CreateBaseTalosView("R2", "spine");
            r2.enemies.Add(new TalosEnemyState("r2-w1-shock-01", "shock-drone", "spine", 20, true));
            r2.strikeTargets.Add("r2-w1-shock-01");

            TalosActionRecommendation r2Rec = TalosDefuseLogic.ResolvePrimaryAction(r2, actionsGated: false);
            Assert.AreEqual(TalosActionKind.StrikeEnemy, r2Rec.kind);
            Assert.AreEqual("STRIKE DRONE", r2Rec.label);
            Assert.AreEqual("r2-w1-shock-01", r2Rec.targetId);
            Assert.IsFalse(r2Rec.requiresHold);
        }

        [Test]
        public void ResolvePrimaryAction_DownedGatedTerminalAndNonTalosReturnNone()
        {
            TalosDefuseView view = CreateBaseTalosView("R3", "spine");
            view.boss.defuseAvailable = true;
            view.items.Add(new TalosItemState("defuse-kit", "DEFUSE_KIT", "Defuse Kit", "CARRIED", "", "p1", 1, false, 0, reusable: true));
            view.inventory.Add("defuse-kit");

            // Baseline works
            Assert.AreEqual(TalosActionKind.BeginDefuse, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            // Actions gated (tracking lost / host paused / stopped)
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: true).kind);

            // Downed
            view.downed = true;
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
            view.downed = false;

            // Terminal & lobby phases
            string[] blockedPhases = { "LOBBY", "COMPLETE", "FAILED", "STOPPED", "" };
            for (int i = 0; i < blockedPhases.Length; i++)
            {
                view.phase = blockedPhases[i];
                Assert.AreEqual(
                    TalosActionKind.None,
                    TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind,
                    "Expected None in phase " + blockedPhases[i]);
            }

            // Non-Talos scenarios
            view.phase = "R3";
            view.scenarioId = "minotaur";
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            view.scenarioId = "H6-01.dracula";
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);

            view.scenarioId = "H3-01.the-queen";
            Assert.AreEqual(TalosActionKind.None, TalosDefuseLogic.ResolvePrimaryAction(view, actionsGated: false).kind);
        }

        [Test]
        public void FormatStatusBanner_CoversAllPhasesBossStatesAndWinOutcome()
        {
            Assert.AreEqual("", TalosDefuseLogic.FormatStatusBanner(null));
            Assert.AreEqual("", TalosDefuseLogic.FormatStatusBanner(new TalosDefuseView { scenarioId = "minotaur", phase = "R1" }));
            Assert.AreEqual("", TalosDefuseLogic.FormatStatusBanner(new TalosDefuseView { scenarioId = "H6-01.dracula", phase = "R1" }));
            Assert.AreEqual("", TalosDefuseLogic.FormatStatusBanner(new TalosDefuseView { scenarioId = "H3-01.the-queen", phase = "R1" }));

            TalosDefuseView view = CreateBaseTalosView("LOBBY", "hall");
            StringAssert.Contains("LOBBY", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "PREP";
            StringAssert.Contains("PREP", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "R1";
            view.enemies.Add(new TalosEnemyState("scout-drone-01", "scout-drone", "hall", 40, true));
            Assert.AreEqual("R1: CLEAR SCOUT DRONES (1 LEFT)", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "BREATHER_1";
            StringAssert.Contains("BREATHER 1", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "R2";
            view.enemies.Clear();
            view.enemies.Add(new TalosEnemyState("r2-w1-shock-01", "shock-drone", "hall", 20, true));
            Assert.AreEqual("R2: CLEAR SHOCK DRONES (1 LEFT)", TalosDefuseLogic.FormatStatusBanner(view));
            view.enemies[0].alive = false;
            StringAssert.Contains("R2:", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "BREATHER_2";
            StringAssert.Contains("BREATHER 2", TalosDefuseLogic.FormatStatusBanner(view));

            // R3: normal boss HP
            view.phase = "R3";
            view.boss.hp = 160;
            view.boss.maxHp = 200;
            view.boss.suppressed = false;
            view.boss.empShutdown = false;
            view.boss.defuseAvailable = false;
            string r3Normal = TalosDefuseLogic.FormatStatusBanner(view);
            StringAssert.Contains("160/200", r3Normal);

            // R3: suppressed
            view.boss.hp = 0;
            view.boss.suppressed = true;
            view.boss.defuseAvailable = true;
            string r3Suppressed = TalosDefuseLogic.FormatStatusBanner(view);
            StringAssert.Contains("0/200", r3Suppressed);
            StringAssert.Contains("SUPPRESSED", r3Suppressed);
            StringAssert.Contains("DEFUSE AT SPINE", r3Suppressed);

            // R3: EMP shutdown
            view.boss.hp = 120;
            view.boss.suppressed = false;
            view.boss.empShutdown = true;
            view.boss.defuseAvailable = true;
            string r3Emp = TalosDefuseLogic.FormatStatusBanner(view);
            StringAssert.Contains("120/200", r3Emp);
            StringAssert.Contains("EMP SHUTDOWN", r3Emp);
            StringAssert.Contains("DEFUSE AT SPINE", r3Emp);

            // Win via TALOS_DEFUSED outcome
            view.boss.outcome = TalosDefuseLogic.DefuseOutcomeWon;
            Assert.AreEqual("TALOS DEFUSED — FACILITY SAVED", TalosDefuseLogic.FormatStatusBanner(view));

            // Win via COMPLETE phase
            view.boss.outcome = "";
            view.phase = "COMPLETE";
            Assert.AreEqual("TALOS DEFUSED — FACILITY SAVED", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "FAILED";
            StringAssert.Contains("FAILED", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "STOPPED";
            StringAssert.Contains("ALL-STOP", TalosDefuseLogic.FormatStatusBanner(view));

            view.phase = "R1";
            view.downed = true;
            StringAssert.Contains("DOWN", TalosDefuseLogic.FormatStatusBanner(view));
        }

        private static TalosDefuseView CreateBaseTalosView(string phase, string myNodeId)
        {
            return new TalosDefuseView
            {
                scenarioId = TalosDefuseLogic.TalosScenarioId,
                phase = phase,
                myId = "p1",
                myNodeId = myNodeId,
                hp = 100,
                sanity = 100,
                boss = new TalosBossState
                {
                    hp = 200,
                    maxHp = 200,
                    defuseNodeId = TalosDefuseLogic.DefaultDefuseNodeId,
                    ankleNodeId = TalosDefuseLogic.DefaultAnkleNodeId
                }
            };
        }
    }
}
#endif
