using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;

namespace ARPartyHorror.Tests
{
    public sealed class Wave13SharedHudTests
    {
        [TestCase("H7-03.guardian-wakes", "item-d286", "Athena's Shuttle")]
        [TestCase("H8-03.high-water", "sandbag-1", "Sandbag")]
        [TestCase("H1-02.lay-them-to-rest", "throwable-1", "Spent Throwable")]
        [TestCase("H9-01.name-and-wards", "off-01", "Offering")]
        public void SeatInventoryIsReadOnlyInSharedHud(string scenarioId, string itemId, string label)
        {
            var you = new JObject
            {
                ["id"] = "p1",
                ["inventory"] = new JArray(itemId),
                ["nearbyItems"] = new JArray("staged-item")
            };
            if (itemId == "item-d286")
            {
                you["items"] = new JArray(new JObject
                {
                    ["id"] = itemId, ["typeId"] = "D286", ["label"] = label,
                    ["usesLeft"] = 3, ["readyInMs"] = 0
                });
            }
            var snapshot = new JObject
            {
                ["scenarioId"] = scenarioId,
                ["you"] = you,
                ["haunt"] = new JObject
                {
                    ["scenarioId"] = scenarioId,
                    ["host"] = "p1",
                    ["phase"] = "BREATHER_1",
                    ["breather"] = new JObject { ["remainingMs"] = 5000 }
                }
            };

            var breather = BreatherShopLogic.ParseShopState(snapshot);
            Assert.That(breather.isEncounterInventory, Is.True);
            Assert.That(breather.encounterItems, Is.EqualTo(new[] { label }));
            Assert.That(breather.ownedItems, Is.Empty);
            Assert.That(breather.catalog, Is.Empty);
            Assert.That(breather.shopOpen, Is.False);
            Assert.That(breather.isHost, Is.True);
            Assert.That(breather.breatherRemainingMs, Is.EqualTo(5000));

            snapshot["haunt"]["phase"] = "R2";
            Assert.That(BreatherShopLogic.ParseShopState(snapshot).ownedItems, Is.Empty);
            Assert.That(MinotaurHandsFreeLogic.OwnsSidestep(MinotaurClient.ParseSnapshot(snapshot, 1, 0)), Is.False);

            snapshot["you"] = JValue.CreateNull();
            Assert.That(BreatherShopLogic.ParseShopState(snapshot).encounterItems, Is.Empty);
        }

        [TestCase("minotaur")]
        [TestCase("H10-01.talos")]
        [TestCase("H9-03.troll-toll")]
        public void OlderScenariosKeepSharedSidestepAndShopItemParsing(string scenarioId)
        {
            var snapshot = JObject.Parse(@"{
                'haunt': { 'phase': 'R2', 'shop': { 'open': true, 'catalog': [{ 'id': 'brick', 'cost': 2 }] } },
                'you': {
                    'coins': 5,
                    'inventory': ['encounter-item'],
                    'items': [{ 'id': 'brick', 'instanceId': 'brick-1', 'name': 'Brick', 'uses': 1 }]
                }
            }");
            snapshot["scenarioId"] = scenarioId;
            var shop = BreatherShopLogic.ParseShopState(snapshot);
            Assert.That(shop.isEncounterInventory, Is.False);
            Assert.That(shop.encounterItems, Is.Empty);
            Assert.That(shop.ownedItems[0].instanceId, Is.EqualTo("brick-1"));
            Assert.That(BreatherShopLogic.CanBuy(shop, "brick", out _), Is.True);
            Assert.That(BreatherShopLogic.ResolveUseItemTarget(shop, shop.ownedItems[0], out _), Is.True);
            Assert.That(MinotaurHandsFreeLogic.OwnsSidestep(MinotaurClient.ParseSnapshot(snapshot, 1, 0)), Is.True);
        }
    }
}
