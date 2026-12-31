using System;
using ARPartyHorror.Haunt.Bodycam;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Local anticipation and host-confirmed reactions. Never sends commands,
    /// moves anchors, changes targeting, or opens a gore window.</summary>
    public static class MonsterReactions
    {
        // Some rites use a different target ID from the resource name.
        static string BossId(string key)
        {
            switch (key)
            {
                case "crimson-jack": return "jack";
                case "fairy": return "fairy-queen";
                case "mimic": return "android";
                case "lamp": return "smoke";
                default: return key;
            }
        }

        static bool Matches(MonsterBody body, string id) => !string.IsNullOrEmpty(id) &&
            (body.StreamId == id || body.StreamId == "boss" && (id == body.Key || id == BossId(body.Key)));

        static bool Responsive(MonsterBody body) => body && body.isActiveAndEnabled &&
            !body.Still && body.Posture != MonsterPosture.FrozenMidStride && !string.IsNullOrEmpty(body.StreamId);

        // All interaction presenters (buttons, hands-free, items and rites) use the
        // same outgoing gate. A swing is a reason to guard, never evidence of a hit.
        public static void Command(string type, string target, Vector3? eye)
        {
            if (MonsterBody.Paused || string.IsNullOrEmpty(type)) return;
            switch (type)
            {
                case "holdAck": case "reportMotion": case "trackingState": case "move":
                case "allStop": case "resume": case "begin": case "start": case "cancel":
                case "setLook": case "selectProfession": case "shopBuy": case "castGameVote":
                case "caseAnswer": case "skipBreather": return;
            }
            bool combat = type.StartsWith("hit", StringComparison.Ordinal) || type == "strike" ||
                type == "silverStrike" || type == "strikeAnkle" || type == "finishClownStrike";
            if (combat && string.IsNullOrEmpty(target)) target = "boss";

            MonsterBody closest = null;
            float nearest = 5f * 5f;
            foreach (var body in MonsterBody.Active)
            {
                if (!Responsive(body) || body.Stunned) continue;
                if (Matches(body, target))
                {
                    body.Notice(combat ? 1 : .7f, eye);
                    return;
                }
                if (combat || !eye.HasValue) continue;
                float distance = (body.SculptPosition - eye.Value).sqrMagnitude;
                if (distance < nearest) { nearest = distance; closest = body; }
            }
            if (closest) closest.Notice(type == "sidestep" || type == "raiseShield" ? .7f : .32f, eye);
        }

        static string Id(JObject obj, string name) =>
            obj?[name]?.Type == JTokenType.String ? (string)obj[name] : null;

        static float? Number(JToken v) =>
            v?.Type == JTokenType.Integer || v?.Type == JTokenType.Float ? (float?)v : null;

        static JObject State(JObject haunt, MonsterBody body)
        {
            if (haunt == null) return null;
            if (body.StreamId == "boss")
                return haunt["boss"] as JObject ?? haunt[body.Key] as JObject ?? haunt[BossId(body.Key)] as JObject;
            return Find(haunt["enemies"] as JArray, body.StreamId) ?? Find(haunt["creatures"] as JArray, body.StreamId);
        }

        static JObject Find(JArray items, string id)
        {
            if (items != null)
                for (int i = 0; i < items.Count; i++)
                    if (items[i] is JObject obj && Id(obj, "id") == id) return obj;
            return null;
        }

        static float? Health(JObject obj) => Number(obj?["health"]) ?? Number(obj?["hp"]);

        // A paired desktop sends room-space contacts, without an actor id. Only
        // choose a visible active enemy when the contact actually overlaps its torso.
        public static MonsterBody ImpactAt(Vector3 point)
        {
            if (MonsterBody.Paused) return null;
            MonsterBody closest = null;
            float nearest = float.PositiveInfinity;
            foreach (var body in MonsterBody.Active)
            {
                if (!Responsive(body) || !body.CastsLampShadow) continue;
                Vector3 delta = point - body.SculptPosition;
                float height = body.Height;
                if (delta.y < 0 || delta.y > height * 1.05f) continue;
                delta.y -= Mathf.Clamp(delta.y, height * .2f, height * .79f);
                float distance = delta.sqrMagnitude;
                float radius = Mathf.Clamp(.3f * height, .15f, .58f);
                if (distance <= radius * radius && distance < nearest)
                {
                    closest = body;
                    nearest = distance;
                }
            }
            if (closest) closest.Flinch();
            return closest;
        }

        /// <summary>The style's own hit effect. what is HiveGoreBridge.Transition: "splatter" for a hit, "gib" when it is beaten.</summary>
        internal static void Burst(MonsterBody body, string what, Vector3 eye)
        {
            if (what == null) return;
            Vector3 feet = body.SculptPosition;
            StyleDebris.Pop(feet + Vector3.up * (body.Height * .53f), feet.y, eye - feet, body.Height, what == "gib");
        }

        public static void Snapshot(JObject before, JObject now, Vector3? eye = null)
        {
            if (MonsterBody.Paused || now == null) return;
            var attacks = now["attacks"] as JArray;
            foreach (var body in MonsterBody.Active)
            {
                if (!Responsive(body)) continue;
                var current = State(now, body);
                var old = State(before, body);
                if (Health(current) < Health(old) ||
                    (Number(current?["stunnedMs"]) > 0 && (Number(old?["stunnedMs"]) ?? 0) <= 0 && old != null))
                    body.Flinch();
                // Enemies burst in HauntMonsters, before a beaten one is hidden. A boss has no slot there, and no id in some rites.
                if (body.StreamId == "boss" && eye.HasValue && Health(current) < Health(old))
                    Burst(body, Health(current) <= 0 ? "gib" : "splatter", eye.Value);

                float remaining = float.PositiveInfinity;
                if (attacks != null)
                    for (int i = 0; i < attacks.Count; i++)
                    {
                        if (!(attacks[i] is JObject attack)) continue;
                        string id = Id(attack, "creatureId") ?? Id(attack, "sourceId") ?? Id(attack, "enemyId") ?? Id(attack, "kind");
                        if (Matches(body, id) && Number(attack["hitInMs"]) is float ms && ms >= 0)
                            remaining = Mathf.Min(remaining, ms);
                    }
                if (body.StreamId == "boss")
                {
                    var windup = current?["windup"] as JObject ?? current?["tell"] as JObject;
                    if (Number(windup?["hitInMs"]) is float ms && ms >= 0) remaining = Mathf.Min(remaining, ms);
                }
                if (remaining < 650 && !body.Stunned) body.Reach(1 - remaining / 800f);
            }
        }
    }
}
