using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public sealed class NightCue { public string id, teaches, line; public double atMs; public bool loud; }
    public sealed class NightReveal { public string name, genre, sound; public double atMs; }
    public sealed class NightAct { public string id, name, effect; public bool needsTarget, usable; }
    public sealed class NightGhost { public int readyInMs; public readonly List<string> targets = new List<string>(); public readonly List<NightAct> acts = new List<NightAct>(); }
    public sealed class NightDeeds { public string id, name, title, did, items; public int coins, rank; public bool rankUp; }

    public sealed class NightRecap
    {
        public string name, best;
        public bool won;
        public int rounds;
        public readonly List<NightDeeds> players = new List<NightDeeds>();
        /// <summary>Mine alone; false when the host sent nothing private.</summary>
        public bool mine, rankUp;
        public int purse, coins, xp;
        public readonly List<string> lies = new List<string>();
    }

    /// <summary><c>night</c> and <c>you.night</c> of a host with night.version 1. Broken entries are left out, never thrown.</summary>
    public sealed class NightState
    {
        public bool kid, ready;
        public int haunts, coins, xp, rank = 1, nextRankXp; // nextRankXp 0: top level
        public readonly List<string> waiting = new List<string>();
        public List<NightCue> cues; // null: no lessons now
        public NightReveal reveal;
        public string merchant, merchantLine;
        public NightGhost ghost;
        public NightRecap recap;

        /// <summary>Null for an old host.</summary>
        public static NightState Read(JObject snapshot)
        {
            if (!(snapshot?["night"] is JObject n) || Int(n, "version") < 1) return null;
            var you = snapshot["you"] as JObject;
            var mine = you?["night"] as JObject;
            string me = Str(you, "id");
            var s = new NightState { kid = Yes(n, "kid"), haunts = Int(n, "haunts"), coins = Int(mine, "coins"), xp = Int(mine, "xp"), rank = Mathf.Max(1, Int(mine, "rank")), nextRankXp = Int(mine, "nextRankXp") };
            foreach (JObject p in Each(n, "players")) if (me != null && Str(p, "id") == me) s.ready = Yes(p, "ready");
            Strings(n, "waiting", s.waiting);
            if (n["tutorial"] is JObject lessons)
            {
                s.cues = new List<NightCue>();
                foreach (JObject c in Each(lessons, "cues"))
                    if (Str(c, "id") is string id && Time(c) > 0) s.cues.Add(new NightCue { id = id, atMs = Time(c), teaches = Str(c, "teaches") ?? "", line = Str(c, "line") ?? "", loud = Yes(c, "loud") });
            }
            if (n["reveal"] is JObject r && Str(r, "name") is string haunt && Time(r) > 0) s.reveal = new NightReveal { name = haunt, genre = Str(r, "genre") ?? "", sound = Str(r, "sound") ?? "creak", atMs = Time(r) };
            if (n["merchant"] is JObject m) { s.merchant = Str(m, "name") ?? "MyR5"; s.merchantLine = Str(m, "line") ?? ""; }
            if (mine?["ghost"] is JObject g)
            {
                s.ghost = new NightGhost { readyInMs = Mathf.Max(0, Int(g, "readyInMs")) };
                Strings(g, "targets", s.ghost.targets);
                foreach (JObject a in Each(g, "acts"))
                    if (Str(a, "id") is string id) s.ghost.acts.Add(new NightAct { id = id, name = Str(a, "name") ?? id, effect = Str(a, "effect") ?? "", needsTarget = Yes(a, "needsTarget"), usable = Yes(a, "usable") });
            }
            if (n["recap"] is JObject recap) s.recap = Recap(recap, mine?["recap"] as JObject);
            return s;
        }

        private static NightRecap Recap(JObject r, JObject mine)
        {
            var all = new NightRecap { name = Str(r, "name") ?? "", best = Str(r, "best") ?? "", won = Yes(r, "won"), rounds = Int(r, "rounds") };
            foreach (JObject p in Each(r, "players"))
            {
                var things = new List<string>();
                foreach (JObject i in Each(p, "items"))
                    if ((Str(i, "name") ?? Things.NameOf(Str(i, "typeId"))) is string thing && thing.Length > 0) things.Add(Int(i, "uses") > 1 ? thing + " x" + Int(i, "uses") : thing);
                var did = new List<string>();
                void Count(string field, string one, string many) { int c = Int(p, field); if (c > 0) did.Add(c + " " + (c == 1 ? one : many)); }
                Count("objectives", "task", "tasks"); Count("revives", "revive", "revives"); Count("scares", "scare", "scares");
                Count("downs", "time down", "times down"); Count("ghostActs", "haunting", "hauntings");
                all.players.Add(new NightDeeds { id = Str(p, "id"), name = Str(p, "name") ?? "Player", title = Str(p, "title") ?? "", did = did.Count > 0 ? string.Join(", ", did) : "nothing on paper", items = string.Join(", ", things),
                    coins = Int(p, "coins"), rank = Mathf.Max(1, Int(p, "rank")), rankUp = Yes(p, "rankUp") });
            }
            if (mine == null) return all;
            all.mine = true; all.purse = Int(mine, "purse"); all.coins = Int(mine, "coins"); all.xp = Int(mine, "xp"); all.rankUp = Yes(mine, "rankUp");
            Strings(mine, "falseWhispers", all.lies);
            return all;
        }

        // ------------------------------------------------------------------ rules of the phone

        /// <summary>The haunt's name stays off this phone. now is host time, null while unknown.</summary>
        public bool Conceals(string phase, double? now, bool revealed)
        {
            if (phase == "LOBBY") return true;
            if (revealed || phase != "PREP" && phase != "R1") return false;
            return reveal == null || now == null ? phase == "PREP" : now < reveal.atMs;
        }

        /// <summary>Why a ghost cannot do this now, or null. seconds: what is left of the wait.</summary>
        public static string WhyNot(NightGhost ghost, NightAct act, int seconds, string phase)
        {
            if (seconds > 0) return "In " + seconds + " s";
            if (act.id == "jam" && phase == "R3") return "Not in the last round";
            if (act.needsTarget && ghost.targets.Count == 0) return "Nobody is alive";
            return act.usable ? null : ghost.readyInMs > 0 ? "Almost ready" : "Not now";
        }

        private static readonly Regex Names = new Regex(@"\b(the\s+)?(minotaur|dracula|vampire|queen|talos|golem|drowned(\s+one)?|(humming\s+)?clown|werewolf|cerberus|fair(y|ies)|demon|troll|guardian|medusa|flood|brute|sage|witch|" +
            @"(la\s+)?llorona|weeping\s+woman|leviathan|(sea\s+)?serpent|hunter|darkness|pharaoh|mummy|mech|hanged(\s+man)?|kraken|shoggoth|moult|camazotz|star[\s-]?spawn|lamp|djinn|deep\s?ones?|mimic|spitter|crimson\s?jack|scarecrow)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        /// <summary>Every haunt's name becomes "something", in the case it was written in. Which haunt it is does not matter: all are hidden.</summary>
        public static string Masked(string text) => string.IsNullOrEmpty(text) ? text : Names.Replace(text, m =>
            m.Value == m.Value.ToUpperInvariant() ? "SOMETHING" : char.IsUpper(m.Value[0]) ? "Something" : "something");

        private static double Time(JObject o) => o["atMs"] is JValue v && (v.Type == JTokenType.Integer || v.Type == JTokenType.Float) ? Convert.ToDouble(v.Value) : 0;
        private static string Str(JObject o, string name) { string s = BreatherShopLogic.SafeString(o?[name]); return string.IsNullOrEmpty(s) ? null : s; }
        private static int Int(JObject o, string name) => BreatherShopLogic.SafeInt(o?[name], 0);
        private static bool Yes(JObject o, string name) => BreatherShopLogic.SafeBool(o?[name], false);
        private static IEnumerable<JObject> Each(JObject o, string name) { if (o?[name] is JArray all) foreach (JToken t in all) if (t is JObject one) yield return one; }
        private static void Strings(JObject o, string name, List<string> into) { if (o?[name] is JArray all) foreach (JToken t in all) if (BreatherShopLogic.SafeString(t) is string one && one.Length > 0) into.Add(one); }
    }

    /// <summary>Mom's lessons: every cue once, at its time on the host's clock.</summary>
    public sealed class NightLessons
    {
        public const double TooLateMs = 3000;
        private readonly HashSet<string> done = new HashSet<string>();

        public void Forget() => done.Clear();

        /// <summary>The cue to play now, or null. hush: something else teaches at the moment, so what comes up is dropped.</summary>
        public NightCue Step(List<NightCue> cues, double now, bool hush)
        {
            NightCue play = null;
            if (cues != null)
                foreach (NightCue c in cues)
                    if (c.atMs <= now && done.Add(c.id) && !hush && now - c.atMs <= TooLateMs) play = c;
            return play;
        }

        /// <summary>What a lesson sounds like and from which side (degrees, 180 is behind you). The clips are those of HauntSounds.</summary>
        public static (string clip, float side) SoundOf(string teaches)
        {
            switch (teaches)
            {
                case "look-at-anchor": return ("knock", 40f);
                case "check-vents": return ("scrape", -60f);
                case "door-choke": return ("door-slam", 120f);
                case "noise-radii": return ("whisper", -90f);
                case "freeze": return ("sting", 0f);
                case "walk-dont-run": return ("step-wood", 160f);
                case "false-steps": return ("step-heavy", 180f);
                case "card-opt-in": return ("page", 0f);
                case "search-anchor": return ("glass-tick", 70f);
                case "hide-corner": return ("breath-scared", -150f);
                case "all-stop-tv": return ("thud", 0f);
                case "badge": return ("clasp", 0f);
                default: return ("creak", 90f);
            }
        }
    }
}
