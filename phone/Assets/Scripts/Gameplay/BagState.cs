using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class BagItem
    {
        public string instanceId, typeId, name, effect, target, why, from;
        public int uses, usesMax, cost, readyInMs; // uses -1: no limit; readyInMs -1: not again this round
        public bool passive, usable;
        public List<string> targets = new List<string>();
    }

    /// <summary>The belief's shout or the profession's power.</summary>
    public sealed class BagCall { public string name, effect, why; public int cost; public bool passive, usable; }
    public sealed class BagFound { public string id, typeId, name, boxId; } // boxId: null when it lies on the floor
    /// <summary>A cabinet somewhere in the house. What is in it is only told, in <see cref="BagState.here"/>, once it is open and this player near.</summary>
    public sealed class BagBox { public string id, nodeId, state; public bool scare; public bool Shut => state == "UNOPENED"; }
    public sealed class BagEffect { public string id, label; public int msLeft; public bool good; } // msLeft -1: this round, or until used
    public sealed class BagNote { public int id; public string text, kind; public bool IsBrokenHack => kind == "bad" && text.StartsWith("The shop caught ", StringComparison.Ordinal); } // truth, whisper, info or bad
    /// <summary>Structured AR/audio horror cue emitted by the Host Director or a dead-player Ghost.</summary>
    public sealed class BagCue
    {
        public int id, stage;
        public string kind, nodeId, targetId, targetName, fromId, fromName, text, phase;
        public float intensity;
        public bool truth;
    }
    public sealed class BagHack { public bool active, usable; public int percent, max; public string why; }

    /// <summary><c>you.bag</c> of a host with bagVersion 1. Broken entries are left out, never thrown.</summary>
    public sealed class BagState
    {
        public int slots = 2, equipInMs, sanity = 100, sanityMax = 100;
        public string heldId;
        public readonly List<BagItem> items = new List<BagItem>();
        public readonly List<BagFound> here = new List<BagFound>();
        public readonly List<BagBox> boxes = new List<BagBox>();
        public readonly List<BagEffect> effects = new List<BagEffect>();
        /// <summary>What lies on this player's own spot, in words, as effects without a clock.</summary>
        public readonly List<BagEffect> spot = new List<BagEffect>();
        /// <summary>Null when the host sent none.</summary>
        public BagCall phrase, job;
        /// <summary>Night hosts only: loud and unable to hide; the shop takes "bag:" orders, also in a round; hack is null for all but the hackers.</summary>
        public bool panic, shopOpen, midRound;
        public BagHack hack;
        /// <summary>Newest first; the host sends them newest last.</summary>
        public readonly List<BagNote> notes = new List<BagNote>();
        /// <summary>Ephemeral structured AR scare cues from the Host Director & dead-player Ghosts.</summary>
        public readonly List<BagCue> cues = new List<BagCue>();

        public BagItem Held => Find(heldId);
        public BagItem Find(string instanceId) => instanceId == null ? null : items.Find(i => i.instanceId == instanceId);

        public static int VersionOf(JObject snapshot) => BreatherShopLogic.SafeInt(snapshot?["bagVersion"], 0);
        /// <summary>Item type in the hand of one of <c>players[]</c>.</summary>
        public static string HeldBy(JObject player) => BreatherShopLogic.SafeString(player?["bagHeld"]);
        /// <summary>Aligned selfie face photo id on <c>players[]</c>, or null.</summary>
        public static string FacePhotoOf(JObject player) => BreatherShopLogic.SafeString(player?["facePhoto"]);

        /// <summary>Null for an old host, or while this player has no bag.</summary>
        public static BagState Read(JObject snapshot)
        {
            if (VersionOf(snapshot) < 1 || !((snapshot["you"] as JObject)?["bag"] is JObject bag)) return null;
            var state = new BagState
            {
                slots = Mathf.Clamp(Int(bag, "slots", 2), 0, 12), heldId = Str(bag, "heldId"), equipInMs = Math.Max(0, Int(bag, "equipInMs", 0)),
                sanity = Int(bag, "sanity", 100), sanityMax = Math.Max(1, Int(bag, "sanityMax", 100)),
            };
            foreach (JObject o in Each(bag, "items"))
            {
                string id = Str(o, "instanceId"), type = Str(o, "typeId");
                if (id == null || type == null || state.Find(id) != null) continue;
                var item = new BagItem
                {
                    instanceId = id, typeId = type, name = Name(o, type), effect = Str(o, "effect") ?? "", target = Str(o, "target") ?? "none", why = Str(o, "why") ?? "", from = Str(o, "from") ?? "",
                    uses = Int(o, "uses", 1), usesMax = Int(o, "usesMax", 1), cost = Math.Max(0, Int(o, "cost", 0)), readyInMs = Math.Max(-1, Int(o, "readyInMs", 0)),
                    passive = Yes(o, "passive"), usable = Yes(o, "usable"),
                };
                if (o["targets"] is JArray targets)
                    foreach (JToken t in targets) { string to = BreatherShopLogic.SafeString(t); if (!string.IsNullOrEmpty(to) && !item.targets.Contains(to)) item.targets.Add(to); }
                state.items.Add(item);
            }
            foreach (JObject o in Each(bag, "here"))
                if (Str(o, "id") is string id && Str(o, "typeId") is string type) state.here.Add(new BagFound { id = id, typeId = type, name = Name(o, type), boxId = Str(o, "boxId") });
            foreach (JObject o in Each(bag, "boxes"))
                if (Str(o, "id") is string id && Str(o, "nodeId") is string node && Str(o, "state") is string now && !state.boxes.Exists(b => b.id == id))
                    state.boxes.Add(new BagBox { id = id, nodeId = node, state = now, scare = Yes(o, "scare") });
            foreach (JObject o in Each(bag, "effects"))
                if (Str(o, "label") is string label) state.effects.Add(new BagEffect { id = Str(o, "id") ?? label, label = label, msLeft = Math.Max(-1, Int(o, "msLeft", 0)), good = Yes(o, "good") });
            foreach (JObject o in Each(bag, "notes"))
                if (Str(o, "text") is string text) state.notes.Insert(0, new BagNote { id = Int(o, "id", 0), text = text, kind = Str(o, "kind") ?? "info" });
            foreach (JObject o in Each(bag, "cues"))
                if (Str(o, "kind") is string kind)
                    state.cues.Add(new BagCue
                    {
                        id = Int(o, "id", 0), kind = kind, nodeId = Str(o, "nodeId"), targetId = Str(o, "targetId"), targetName = Str(o, "targetName"),
                        fromId = Str(o, "fromId"), fromName = Str(o, "fromName"), text = Str(o, "text") ?? "", phase = Str(o, "phase"),
                        stage = Int(o, "stage", 1), intensity = o["intensity"] is JValue iv ? (float)iv : 0.7f, truth = Yes(o, "truth"),
                    });
            if (bag["spot"] is JArray here)
                foreach (JToken t in here)
                    if (BreatherShopLogic.SafeString(t) is string id && SpotWords.TryGetValue(id, out string words)) state.spot.Add(new BagEffect { id = id, label = "HERE: " + words, good = id != "cursed" });
            state.panic = Yes(bag, "panic");
            if (bag["shop"] is JObject shop)
            {
                state.shopOpen = Yes(shop, "open"); state.midRound = Yes(shop, "midRound");
                if (shop["hack"] is JObject h) state.hack = new BagHack { active = Yes(h, "active"), usable = Yes(h, "usable"), percent = Mathf.Clamp(Int(h, "percent", 0), 0, 100), max = Mathf.Clamp(Int(h, "max", 30), 1, 100), why = Str(h, "why") ?? "" };
            }
            state.phrase = Call(bag["phrase"] as JObject, "text");
            state.job = Call(bag["job"] as JObject, "name");
            return state;
        }

        /// <summary>Sanity slipped away because the room is dark: the host takes 1 or 2 at a time below a quarter of light, unless a candle burns.</summary>
        public static bool Darkened(BagState before, BagState now, float? light) =>
            before != null && now != null && light < 0.25f && now.sanity < before.sanity && before.sanity - now.sanity <= 2 && !now.effects.Exists(e => e.id == "light");

        private static readonly Dictionary<string, string> SpotWords = new Dictionary<string, string>
            { ["peace"] = "no attacks", ["bar"] = "monsters kept out", ["calm"] = "calm", ["truth"] = "no lies", ["cursed"] = "cursed" };

        private static BagCall Call(JObject o, string name) => o == null || Str(o, name) == null ? null : new BagCall
            { name = Str(o, name), effect = Str(o, "effect") ?? "", why = Str(o, "why") ?? "", cost = Math.Max(0, Int(o, "cost", 0)), passive = Yes(o, "passive"), usable = Yes(o, "usable") };

        /// <summary>The words for a target: a player's name, or a creature's id made readable.</summary>
        public static string TargetName(JObject snapshot, string id, string me)
        {
            if (id == me) return "YOURSELF";
            foreach (JObject p in Each(snapshot, "players"))
                if (Str(p, "id") == id) return (Str(p, "name") ?? "PLAYER").ToUpperInvariant();
            string[] parts = (id ?? "").Split(new[] { '-', '_', ':' }, StringSplitOptions.RemoveEmptyEntries);
            return string.Join(" ", parts).ToUpperInvariant();
        }

        private static IEnumerable<JObject> Each(JObject o, string name)
        {
            if (o?[name] is JArray all)
                foreach (JToken t in all)
                    if (t is JObject one) yield return one;
        }

        private static string Str(JObject o, string name) { string s = BreatherShopLogic.SafeString(o[name]); return string.IsNullOrEmpty(s) ? null : s; }
        private static int Int(JObject o, string name, int without) => BreatherShopLogic.SafeInt(o[name], without);
        private static bool Yes(JObject o, string name) => BreatherShopLogic.SafeBool(o[name], false);
        private static string Name(JObject o, string type) { string s = Str(o, "name") ?? Things.NameOf(type); return s.Length > 0 ? s : type; }
    }

    /// <summary>
    /// Opening the bag is a chore: phone sideways and handle pulled up, together, for three seconds. Letting go, turning back, a hit or
    /// ALL-STOP starts it over. A phone without a tilt sensor only holds the handle.
    /// </summary>
    public sealed class BagLatch
    {
        public const float Seconds = 3f;
        public bool IsOpen { get; private set; }
        public float Progress { get; private set; }
        private bool spent; // this pull is used up: let go first

        /// <summary>side: 0 upright, -1 or 1 sideways.</summary>
        public void Step(float dt, bool held, bool pulled, int side, bool sensor, bool stopped)
        {
            if (!held) spent = false;
            if (stopped || (IsOpen && sensor && side == 0)) { Close(); return; }
            if (IsOpen) return;
            if (spent || !held || (sensor && (!pulled || side == 0))) { Progress = 0f; return; }
            Progress += Mathf.Min(dt, 0.1f) / Seconds; // a stall is not holding
            if (Progress >= 0.9999f) { Close(); IsOpen = true; }
        }

        public void Hit() { if (!IsOpen) Close(); }
        public void Close() { IsOpen = false; Progress = 0f; spent = true; }

        /// <summary>Which way the phone lies: -1 with its right edge up, 1 with its left edge up. Keeps the last answer in between and while lying flat.</summary>
        public static int SideOf(Vector3 down, int before)
        {
            if (new Vector2(down.x, down.y).magnitude < 0.35f * down.magnitude || down.sqrMagnitude < 0.05f) return before;
            float roll = Mathf.Atan2(down.x, -down.y) * Mathf.Rad2Deg;
            return Mathf.Abs(roll) < 35f ? 0 : Mathf.Abs(roll) > 60f && Mathf.Abs(roll) < 120f ? (int)Mathf.Sign(roll) : before;
        }
    }
}
