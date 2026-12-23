using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;

namespace ARPartyHorror.Haunt
{
    /// <summary>One object the server says is lying in the room.</summary>
    public readonly struct PropSighting
    {
        public readonly string id, slug, nodeId;
        public PropSighting(string id, string slug, string nodeId) { this.id = id; this.slug = slug; this.nodeId = nodeId; }
    }

    /// <summary>Reads the pickable objects of every haunt from the snapshot. HauntMonsters draws them.</summary>
    public static class HauntPropsLogic
    {
        public const int MaxProps = 24;
        private const int MaxPerPile = 4;

        private static readonly Dictionary<string, string> Slugs = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["SPENT_THROWABLE"] = "brick", ["OBOL_TRIBUTE"] = "gold-coin", ["OBSIDIAN_MIRROR"] = "bagua-mirror", ["BAGUA_MIRROR"] = "bagua-mirror",
            ["BRASS_WHISTLE"] = "whistle", ["FLASH_BULB"] = "photo-camera", ["SLEDGE_PROP"] = "mjolnir", ["BLESSED_WATER"] = "zamzam",
            ["GARLIC"] = "herbal-bundle", ["BLESSING_FLASK"] = "holy-water", ["DROWNED_RELIC"] = "treasure-chest", ["SEA_SALT"] = "salt-bag",
            ["CIRCLE_CHALK"] = "salt-bag", ["SILVER_BELL"] = "gurdwara-bell", ["COLD_IRON"] = "mechanic-bolt", ["ROWAN_CHARM"] = "root-charm",
            ["TRUE_NAME_SCROLL"] = "fu-talisman", ["CLAY_MALLET"] = "gavel", ["IRON_CHISEL"] = "wrench", ["WRENCH"] = "wrench",
            ["CUTTER"] = "scissors", ["DEFUSE_KIT"] = "decoder", ["BLESS_STONE"] = "river-stone", ["SILVER_BLADE"] = "mars-sword",
            ["SILVER_BOLTS"] = "arrow-of-rama", ["BANISH_SIGIL"] = "benedict-medal", ["D286"] = "athena-owl", ["D261"] = "battery",
            ["gift-ring"] = "equality-ring", ["gift-bread"] = "challah", ["gift-coin"] = "gold-coin", ["gift-lantern"] = "crescent-lantern",
        };

        // The Minotaur's offerings only have numbers.
        private static readonly string[] Offerings =
        {
            "golden-calf", "gold-coin", "challah", "honey-jar", "candle", "coin-pouch", "chalice", "peach", "incense-burner", "lotus",
            "crescent-lantern", "treasure-chest",
        };

        public static string SlugFor(string id, string typeId)
        {
            if (typeId != null && (Slugs.TryGetValue(typeId, out string slug) || (slug = Things.SlugOf(typeId)) != null)) return slug;
            if (id == null) return null;
            if (Slugs.TryGetValue(id, out slug)) return slug;
            return id.StartsWith("off-", StringComparison.Ordinal) && int.TryParse(id.Substring(4), out int n) && n > 0
                ? Offerings[(n - 1) % Offerings.Length] : null;
        }

        public static void Read(JObject snapshot, string phase, List<PropSighting> into)
        {
            into.Clear();
            if (snapshot == null || phase == "LOBBY" || phase == "COMPLETE" || phase == "FAILED") return;
            var haunt = snapshot["haunt"] as JObject;
            Add(snapshot["offerings"], into);
            Add(snapshot["items"], into);
            Add(haunt?["items"], into);
            Add(haunt?["floorItems"], into);
            Add((haunt?["water"] as JObject)?["floorItems"], into);
            Add(haunt?["gifts"], into);
        }

        private static void Add(JToken list, List<PropSighting> into)
        {
            if (!(list is JArray items)) return;
            foreach (JToken token in items)
            {
                if (!(token is JObject o)) continue;
                string node = Str(o, "nodeId"), id = Str(o, "id"), type = Str(o, "typeId"), state = Str(o, "state");
                if (node == null || (state != null && state != "STAGED") || Str(o, "carriedBy") != null || Yes(o, "carried") || Yes(o, "spent")) continue;
                string slug = SlugFor(id, type);
                if (slug == null) continue;
                int count = o["count"] is JValue v && v.Type == JTokenType.Integer ? Math.Min((int)v, MaxPerPile) : 1;
                for (int i = 0; i < count && into.Count < MaxProps; i++) into.Add(new PropSighting((id ?? type) + "@" + node + "#" + i, slug, node));
            }
        }

        private static string Str(JObject o, string name) =>
            o[name] is JValue v && v.Type == JTokenType.String && ((string)v).Length > 0 ? (string)v : null;

        private static bool Yes(JObject o, string name) => o[name] is JValue v && v.Type == JTokenType.Boolean && (bool)v;
    }
}
