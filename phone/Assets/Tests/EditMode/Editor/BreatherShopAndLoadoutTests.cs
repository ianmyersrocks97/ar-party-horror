#if UNITY_EDITOR && UNITY_INCLUDE_TESTS
using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests.EditMode
{
    [TestFixture]
    public sealed class BreatherShopAndLoadoutTests
    {
        [Test]
        public void ParseShopState_HandlesNullAndMalformedSnapshotsSafely()
        {
            BreatherShopView fromNull = BreatherShopLogic.ParseShopState(null);
            Assert.IsNotNull(fromNull);
            Assert.AreEqual("", fromNull.phase);
            Assert.IsFalse(fromNull.isHost);
            Assert.AreEqual(0, fromNull.coins);
            Assert.IsNull(fromNull.professionId);
            Assert.IsFalse(fromNull.spotterArmed);
            Assert.IsFalse(fromNull.shopOpen);
            Assert.AreEqual(0, fromNull.breatherRemainingMs);
            Assert.IsEmpty(fromNull.catalog);
            Assert.IsEmpty(fromNull.professions);
            Assert.IsEmpty(fromNull.ownedItems);

            BreatherShopView fromEmpty = BreatherShopLogic.ParseShopState(new JObject());
            Assert.IsNotNull(fromEmpty);
            Assert.IsEmpty(fromEmpty.catalog);
            Assert.IsEmpty(fromEmpty.professions);
            Assert.IsEmpty(fromEmpty.ownedItems);

            // Null `you`, malformed `haunt` sub-objects, and garbage elements inside arrays.
            var malformed = new JObject
            {
                ["you"] = JValue.CreateNull(),
                ["haunt"] = new JObject
                {
                    ["phase"] = 123,
                    ["host"] = JValue.CreateNull(),
                    ["shop"] = "not-an-object",
                    ["professions"] = "not-an-array",
                    ["breather"] = JValue.CreateNull()
                }
            };
            BreatherShopView parsedNullYou = BreatherShopLogic.ParseShopState(malformed);
            Assert.AreEqual("", parsedNullYou.phase);
            Assert.IsFalse(parsedNullYou.isHost);
            Assert.IsFalse(parsedNullYou.shopOpen);
            Assert.AreEqual(0, parsedNullYou.breatherRemainingMs);
            Assert.IsEmpty(parsedNullYou.catalog);
            Assert.IsEmpty(parsedNullYou.professions);
            Assert.IsEmpty(parsedNullYou.ownedItems);

            // Arrays containing nulls, primitives, missing IDs, and bad numeric/boolean field types.
            var noisy = new JObject
            {
                ["you"] = new JObject
                {
                    ["id"] = "p1",
                    ["coins"] = "lots",
                    ["professionId"] = 99,
                    ["spotterArmed"] = "yes",
                    ["items"] = new JArray
                    {
                        JValue.CreateNull(),
                        "bad-item",
                        new JObject { ["name"] = "NoIds" },
                        new JObject { ["instanceId"] = "inst-1", ["id"] = "salt", ["name"] = "Salt", ["uses"] = "two" }
                    }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = "BREATHER_1",
                    ["breather"] = new JObject { ["remainingMs"] = -500 },
                    ["shop"] = new JObject
                    {
                        ["open"] = true,
                        ["catalog"] = new JArray
                        {
                            JValue.CreateNull(),
                            42,
                            new JObject { ["id"] = "", ["name"] = "EmptyId", ["cost"] = 10 },
                            new JObject { ["id"] = "salt", ["cost"] = "free", ["uses"] = "one" },
                            new JObject { ["id"] = "salt", ["name"] = "Duplicate", ["cost"] = 99 }
                        }
                    },
                    ["professions"] = new JArray
                    {
                        JValue.CreateNull(),
                        "bad-prof",
                        new JObject { ["id"] = "", ["name"] = "NoId", ["capacity"] = 3 },
                        new JObject { ["id"] = "scout", ["capacity"] = -1 },
                        new JObject { ["id"] = "scout", ["capacity"] = 5 }
                    }
                }
            };

            BreatherShopView parsedNoisy = BreatherShopLogic.ParseShopState(noisy);
            Assert.AreEqual("BREATHER_1", parsedNoisy.phase);
            Assert.AreEqual(0, parsedNoisy.coins);
            Assert.IsNull(parsedNoisy.professionId);
            Assert.IsFalse(parsedNoisy.spotterArmed);
            Assert.AreEqual(0, parsedNoisy.breatherRemainingMs);
            Assert.IsTrue(parsedNoisy.shopOpen);

            Assert.AreEqual(1, parsedNoisy.ownedItems.Count);
            Assert.AreEqual("inst-1", parsedNoisy.ownedItems[0].instanceId);
            Assert.AreEqual(0, parsedNoisy.ownedItems[0].uses);

            Assert.AreEqual(1, parsedNoisy.catalog.Count);
            Assert.AreEqual("salt", parsedNoisy.catalog[0].id);
            Assert.AreEqual("salt", parsedNoisy.catalog[0].name);
            Assert.AreEqual(0, parsedNoisy.catalog[0].cost);

            Assert.AreEqual(1, parsedNoisy.professions.Count);
            Assert.AreEqual("scout", parsedNoisy.professions[0].id);
            Assert.AreEqual(BreatherShopLogic.DefaultItemCapacity, parsedNoisy.professions[0].capacity);
        }

        [Test]
        public void ParseShopState_ParsesFullShopProfessionsItemsAndHostStatus()
        {
            JObject snapshot = BuildFullSnapshot(
                phase: "BREATHER_1",
                myId: "player-host",
                hostId: "player-host",
                coins: 75,
                professionId: "karen",
                spotterArmed: true,
                shopOpen: true,
                remainingMs: 32500);

            BreatherShopView view = BreatherShopLogic.ParseShopState(snapshot);

            Assert.AreEqual("BREATHER_1", view.phase);
            Assert.IsTrue(view.isHost);
            Assert.IsFalse(view.downed);
            Assert.AreEqual(75, view.coins);
            Assert.AreEqual("karen", view.professionId);
            Assert.IsTrue(view.spotterArmed);
            Assert.IsTrue(view.shopOpen);
            Assert.AreEqual(32500, view.breatherRemainingMs);

            Assert.AreEqual(2, view.catalog.Count);
            Assert.AreEqual("flare", view.catalog[0].id);
            Assert.AreEqual("src-flare", view.catalog[0].sourceId);
            Assert.AreEqual("Signal Flare", view.catalog[0].name);
            Assert.AreEqual(30, view.catalog[0].cost);
            Assert.AreEqual(1, view.catalog[0].uses);
            Assert.AreEqual("self", view.catalog[0].target);
            Assert.AreEqual("Reveals Minotaur", view.catalog[0].effect);

            Assert.AreEqual(2, view.professions.Count);
            Assert.AreEqual("karen", view.professions[1].id);
            Assert.AreEqual("Karen", view.professions[1].name);
            Assert.AreEqual(3, view.professions[1].capacity);

            Assert.AreEqual(1, view.ownedItems.Count);
            Assert.AreEqual("inst-flare-1", view.ownedItems[0].instanceId);
            Assert.AreEqual("flare", view.ownedItems[0].id);
            Assert.AreEqual("src-flare", view.ownedItems[0].sourceId);
            Assert.AreEqual("Signal Flare", view.ownedItems[0].name);
            Assert.AreEqual(1, view.ownedItems[0].uses);

            // Non-host check when haunt.host != you.id
            JObject guestSnapshot = BuildFullSnapshot(
                phase: "BREATHER_2",
                myId: "player-guest",
                hostId: "player-host",
                coins: 10,
                professionId: null,
                spotterArmed: false,
                shopOpen: true,
                remainingMs: 12000);
            BreatherShopView guestView = BreatherShopLogic.ParseShopState(guestSnapshot);
            Assert.IsFalse(guestView.isHost);
            Assert.IsNull(guestView.professionId);
            Assert.IsFalse(guestView.spotterArmed);
        }

        [Test]
        public void ResolveCapacity_DefaultsToTwoAndUsesKarenCapacityThree()
        {
            var professions = new List<ProfessionEntry>
            {
                new ProfessionEntry("medic", "src-medic", "Medic", 2, "Faster revive"),
                new ProfessionEntry("karen", "src-karen", "Karen", 3, "Extra bag slot"),
                new ProfessionEntry("broken", "src-broken", "Broken", 0, "Invalid cap")
            };

            Assert.AreEqual(2, BreatherShopLogic.ResolveCapacity(null, professions));
            Assert.AreEqual(2, BreatherShopLogic.ResolveCapacity("", professions));
            Assert.AreEqual(2, BreatherShopLogic.ResolveCapacity("karen", null));
            Assert.AreEqual(2, BreatherShopLogic.ResolveCapacity("unknown-role", professions));
            Assert.AreEqual(2, BreatherShopLogic.ResolveCapacity("medic", professions));
            Assert.AreEqual(3, BreatherShopLogic.ResolveCapacity("karen", professions));
            Assert.AreEqual(3, BreatherShopLogic.ResolveCapacity("KAREN", professions));
            Assert.AreEqual(2, BreatherShopLogic.ResolveCapacity("broken", professions));
        }

        [Test]
        public void CanAfford_ValidatesCoinsCostAndNullEntry()
        {
            var item = new ShopCatalogEntry("flare", "src-flare", "Flare", 30, 1, "self", "Reveal");
            var negativeCost = new ShopCatalogEntry("bad", "src-bad", "Bad", -5, 1, "self", "Invalid");

            Assert.IsFalse(BreatherShopLogic.CanAfford(100, null));
            Assert.IsFalse(BreatherShopLogic.CanAfford(29, item));
            Assert.IsTrue(BreatherShopLogic.CanAfford(30, item));
            Assert.IsTrue(BreatherShopLogic.CanAfford(75, item));
            Assert.IsFalse(BreatherShopLogic.CanAfford(10, negativeCost));
        }

        [Test]
        public void CanBuy_EnforcesShopOpenItemExistsCoinsAndBagCapacity()
        {
            Assert.IsFalse(BreatherShopLogic.CanBuy(null, "flare", out string nullReason));
            Assert.AreEqual("NO_STATE", nullReason);

            var professions = new List<ProfessionEntry>
            {
                new ProfessionEntry("medic", "src-medic", "Medic", 2, "Faster revive"),
                new ProfessionEntry("karen", "src-karen", "Karen", 3, "Extra bag slot")
            };
            var catalog = new List<ShopCatalogEntry>
            {
                new ShopCatalogEntry("flare", "src-flare", "Signal Flare", 30, 1, "self", "Reveals Minotaur"),
                new ShopCatalogEntry("medkit", "src-medkit", "Medkit", 60, 1, "ally", "Heals teammate")
            };

            // 1. Shop closed
            var state = new BreatherShopView
            {
                phase = "BREATHER_1",
                shopOpen = false,
                coins = 100,
                professionId = null,
                catalog = catalog,
                professions = professions,
                ownedItems = new List<OwnedShopItem>()
            };
            Assert.IsFalse(BreatherShopLogic.CanBuy(state, "flare", out string closedReason));
            Assert.AreEqual("SHOP_CLOSED", closedReason);

            // 2. Unknown item
            state.shopOpen = true;
            Assert.IsFalse(BreatherShopLogic.CanBuy(state, "nonexistent", out string unknownReason));
            Assert.AreEqual("UNKNOWN_ITEM", unknownReason);
            Assert.IsFalse(BreatherShopLogic.CanBuy(state, "", out string emptyReason));
            Assert.AreEqual("UNKNOWN_ITEM", emptyReason);

            // 3. Insufficient coins
            state.coins = 25;
            Assert.IsFalse(BreatherShopLogic.CanBuy(state, "flare", out string poorReason));
            Assert.AreEqual("INSUFFICIENT_COINS", poorReason);

            // 4. Eligible purchase with exact coins
            state.coins = 30;
            Assert.IsTrue(BreatherShopLogic.CanBuy(state, "flare", out string okReason));
            Assert.IsNull(okReason);

            // 5. Bag full under default capacity (2)
            state.coins = 100;
            state.ownedItems.Add(new OwnedShopItem("i1", "flare", "src-flare", "Signal Flare", 1));
            state.ownedItems.Add(new OwnedShopItem("i2", "flare", "src-flare", "Signal Flare", 1));
            Assert.IsFalse(BreatherShopLogic.CanBuy(state, "flare", out string fullDefaultReason));
            Assert.AreEqual("BAG_FULL", fullDefaultReason);

            // 6. Karen increases capacity to 3 -> 3rd item is allowed, 4th is blocked
            state.professionId = "karen";
            Assert.IsTrue(BreatherShopLogic.CanBuy(state, "medkit", out string karenOkReason));
            Assert.IsNull(karenOkReason);

            state.ownedItems.Add(new OwnedShopItem("i3", "medkit", "src-medkit", "Medkit", 1));
            Assert.IsFalse(BreatherShopLogic.CanBuy(state, "flare", out string fullKarenReason));
            Assert.AreEqual("BAG_FULL", fullKarenReason);
        }

        [Test]
        public void PhaseHelpersAndCountdownFormat_MatchProtocolPhases()
        {
            Assert.IsTrue(BreatherShopLogic.IsLobbyPhase("LOBBY"));
            Assert.IsFalse(BreatherShopLogic.IsLobbyPhase("PREP"));

            Assert.IsTrue(BreatherShopLogic.IsBreatherPhase("BREATHER_1"));
            Assert.IsTrue(BreatherShopLogic.IsBreatherPhase("BREATHER_2"));
            Assert.IsFalse(BreatherShopLogic.IsBreatherPhase("R1"));

            Assert.IsTrue(BreatherShopLogic.IsRoundPhase("R1"));
            Assert.IsTrue(BreatherShopLogic.IsRoundPhase("R2"));
            Assert.IsTrue(BreatherShopLogic.IsRoundPhase("R3"));
            Assert.IsFalse(BreatherShopLogic.IsRoundPhase("COMPLETE"));
            Assert.IsFalse(BreatherShopLogic.IsRoundPhase("FAILED"));
            Assert.IsFalse(BreatherShopLogic.IsRoundPhase("STOPPED"));

            Assert.AreEqual("0:00", BreatherShopLogic.FormatCountdown(0));
            Assert.AreEqual("0:00", BreatherShopLogic.FormatCountdown(-100));
            Assert.AreEqual("0:01", BreatherShopLogic.FormatCountdown(1));
            Assert.AreEqual("0:45", BreatherShopLogic.FormatCountdown(45000));
            Assert.AreEqual("1:05", BreatherShopLogic.FormatCountdown(64100));
        }

        [Test]
        public void ResolveUseItemTarget_MatchesHauntJsCatalogForBrickMedkitSnackShieldAndDownedBuy()
        {
            var realCatalog = new List<ShopCatalogEntry>
            {
                new ShopCatalogEntry("brick", "D209", "The Brick", 20, 2, "enemy", "Deal 20 damage"),
                new ShopCatalogEntry("medkit", "D198", "Meal Prep Box", 25, 1, "self", "Restore 30 HP"),
                new ShopCatalogEntry("snack", "D255", "Snack Pack", 25, 1, "self_or_teammate", "Restore 20 HP"),
                new ShopCatalogEntry("shield", "D199", "Spotter Handshake", 30, 1, "self_or_teammate", "Prevent lethal hit")
            };

            var brick = new OwnedShopItem("item-1", "brick", "D209", "The Brick", 2);
            var medkit = new OwnedShopItem("item-2", "medkit", "D198", "Meal Prep Box", 1);
            var snack = new OwnedShopItem("item-3", "snack", "D255", "Snack Pack", 1);
            var shield = new OwnedShopItem("item-4", "shield", "D199", "Spotter Handshake", 1);

            var state = new BreatherShopView
            {
                phase = "R1",
                shopOpen = true,
                coins = 50,
                hp = 100,
                downed = true,
                catalog = realCatalog,
                ownedItems = new List<OwnedShopItem> { brick, medkit, snack, shield },
                strikeTargets = new List<string>()
            };

            // Downed player cannot buy or use items.
            Assert.IsFalse(BreatherShopLogic.CanBuy(state, "brick", out string downedReason));
            Assert.AreEqual("PLAYER_DOWNED", downedReason);
            Assert.IsFalse(BreatherShopLogic.ResolveUseItemTarget(state, brick, out _));

            // R1 with empty strikeTargets disables brick (no Minotaur in R1).
            state.downed = false;
            Assert.IsFalse(BreatherShopLogic.ResolveUseItemTarget(state, brick, out _));

            // R1 with in-range calf passes strikeTargets[0].
            state.strikeTargets.Add("R1-calf-001");
            Assert.IsTrue(BreatherShopLogic.ResolveUseItemTarget(state, brick, out string calfTarget));
            Assert.AreEqual("R1-calf-001", calfTarget);

            // R2 with empty strikeTargets omits targetId (hits Minotaur).
            state.phase = "R2";
            state.strikeTargets.Clear();
            Assert.IsTrue(BreatherShopLogic.ResolveUseItemTarget(state, brick, out string minotaurTarget));
            Assert.IsNull(minotaurTarget);

            // Full HP disables medkit and snack; injured enables both.
            Assert.IsFalse(BreatherShopLogic.ResolveUseItemTarget(state, medkit, out _));
            Assert.IsFalse(BreatherShopLogic.ResolveUseItemTarget(state, snack, out _));
            state.hp = 70;
            Assert.IsTrue(BreatherShopLogic.ResolveUseItemTarget(state, medkit, out _));
            Assert.IsTrue(BreatherShopLogic.ResolveUseItemTarget(state, snack, out _));

            // Shield disabled while spotterArmed, enabled otherwise.
            Assert.IsTrue(BreatherShopLogic.ResolveUseItemTarget(state, shield, out _));
            state.spotterArmed = true;
            Assert.IsFalse(BreatherShopLogic.ResolveUseItemTarget(state, shield, out _));
        }

        private static JObject BuildFullSnapshot(
            string phase,
            string myId,
            string hostId,
            int coins,
            string professionId,
            bool spotterArmed,
            bool shopOpen,
            int remainingMs)
        {
            return new JObject
            {
                ["type"] = "snapshot",
                ["you"] = new JObject
                {
                    ["id"] = myId,
                    ["coins"] = coins,
                    ["professionId"] = professionId != null ? (JToken)professionId : JValue.CreateNull(),
                    ["spotterArmed"] = spotterArmed,
                    ["downed"] = false,
                    ["items"] = new JArray
                    {
                        new JObject
                        {
                            ["instanceId"] = "inst-flare-1",
                            ["id"] = "flare",
                            ["sourceId"] = "src-flare",
                            ["name"] = "Signal Flare",
                            ["uses"] = 1
                        }
                    }
                },
                ["haunt"] = new JObject
                {
                    ["phase"] = phase,
                    ["host"] = hostId,
                    ["shop"] = new JObject
                    {
                        ["open"] = shopOpen,
                        ["catalog"] = new JArray
                        {
                            new JObject
                            {
                                ["id"] = "flare",
                                ["sourceId"] = "src-flare",
                                ["name"] = "Signal Flare",
                                ["cost"] = 30,
                                ["uses"] = 1,
                                ["target"] = "self",
                                ["effect"] = "Reveals Minotaur"
                            },
                            new JObject
                            {
                                ["id"] = "medkit",
                                ["sourceId"] = "src-medkit",
                                ["name"] = "Medkit",
                                ["cost"] = 60,
                                ["uses"] = 1,
                                ["target"] = "ally",
                                ["effect"] = "Heals teammate"
                            }
                        }
                    },
                    ["professions"] = new JArray
                    {
                        new JObject
                        {
                            ["id"] = "medic",
                            ["sourceId"] = "src-medic",
                            ["name"] = "Medic",
                            ["capacity"] = 2,
                            ["effect"] = "Faster revives"
                        },
                        new JObject
                        {
                            ["id"] = "karen",
                            ["sourceId"] = "src-karen",
                            ["name"] = "Karen",
                            ["capacity"] = 3,
                            ["effect"] = "Carry 3 items"
                        }
                    },
                    ["breather"] = new JObject
                    {
                        ["remainingMs"] = remainingMs
                    }
                }
            };
        }
    }
}
#endif
