using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>A place the PC found in the walked floor. Every phone gets the same ones.</summary>
    public sealed class PlaySpot
    {
        /// <summary>In the room's own frame, as the PC sends it (-Z into the room).</summary>
        public Vector3 room, roomInward;
        /// <summary>In a wall, or against the edge of the floor.</summary>
        public bool wall;
        public object owner;
        /// <summary>The same in this phone's world; kept up to date by <see cref="PlaySpace.Follow"/>.</summary>
        public Vector3 at, inward;
    }

    /// <summary>
    /// Where monsters and cabinets have room to stand, and how fast a monster may come. The PC measures the floor once
    /// (host/src/play-space.ts); here its places are laid into this phone's world and kept away from this phone's player.
    /// </summary>
    public static class PlaySpace
    {
        public const float NearNode = 3f, Settled = 1f, Apart = 1.2f;
        public static readonly List<PlaySpot> Monsters = new List<PlaySpot>(), Items = new List<PlaySpot>();
        /// <summary>From spatial-config.json on the PC; these hold until it has answered.</summary>
        public static float SafeRadius = 1.2f, Speed = 1.4f, GraceFront = 2.5f, GraceRear = 3.5f, ViewHalfAngle = 35f;
        /// <summary>The scan these places belong to.</summary>
        public static string Frame { get; private set; }
        /// <summary>The room is found and its places are where they belong.</summary>
        public static bool On { get; private set; }

        public static void Clear() { Monsters.Clear(); Items.Clear(); Frame = null; On = false; }
        public static void Hide() { On = false; }

        /// <summary>The PC's answer; false when it is about another room.</summary>
        public static bool Read(string json, string frame)
        {
            Clear();
            JObject o;
            try { o = JObject.Parse(json); } catch (Exception) { return false; }
            if ((string)o["frameId"] != frame) return false;
            Fill(Monsters, o["enemies"]);
            Fill(Items, o["items"]);
            if (o["pacing"] is JObject p)
            {
                SafeRadius = (float?)p["safeRadius"] ?? SafeRadius;
                Speed = (float?)p["speed"] ?? Speed;
                GraceFront = Mathf.Max(0.1f, (float?)p["graceFront"] ?? GraceFront);
                GraceRear = Mathf.Max(0.1f, (float?)p["graceRear"] ?? GraceRear);
                ViewHalfAngle = (float?)p["viewHalfAngle"] ?? ViewHalfAngle;
            }
            Frame = frame;
            return true;
        }

        private static void Fill(List<PlaySpot> into, JToken from)
        {
            if (from is JArray list)
                foreach (JToken s in list)
                    into.Add(new PlaySpot
                    {
                        room = new Vector3((float)s["x"], 0f, (float)s["z"]), roomInward = new Vector3((float)s["nx"], 0f, (float)s["nz"]),
                        wall = (string)s["on"] == "wall",
                    });
        }

        public delegate bool ToWorld(Vector3 room, out Vector3 world);

        /// <summary>The phone keeps correcting where the room is; the places go along.</summary>
        public static void Follow(ToWorld toWorld)
        {
            On = false;
            foreach (List<PlaySpot> list in new[] { Monsters, Items })
                foreach (PlaySpot spot in list)
                {
                    if (!toWorld(spot.room, out spot.at) || !toWorld(spot.room + spot.roomInward, out Vector3 ahead)) return;
                    spot.inward = Flat(ahead - spot.at).normalized;
                }
            On = Monsters.Count + Items.Count > 0;
        }

        /// <summary>The nearest free place for a cabinet, or null. A thing of the rules must stay near its own place: there it is used.</summary>
        public static PlaySpot TakeItem(Vector3 floor, object owner, float most = float.MaxValue)
        {
            if (!On) return null;
            PlaySpot best = null;
            foreach (PlaySpot spot in Items)
                if (Free(spot, owner) && Flat(spot.at - floor).magnitude <= most && (best == null || Flat(spot.at - floor).sqrMagnitude < Flat(best.at - floor).sqrMagnitude)) best = spot;
            if (best != null) best.owner = owner;
            return best;
        }

        private static bool Free(PlaySpot spot, object owner) => spot.owner == null || spot.owner == owner || spot.owner is UnityEngine.Object o && o == null;

        /// <summary>How far away a monster is seen whole, and does not stand in the player's face.</summary>
        public static float Comfort(float height) => Mathf.Max(SafeRadius, 0.6f + 0.8f * height);

        /// <summary>
        /// Where a monster of the place <paramref name="node"/> stands: there, or on a free place near by when the player or another
        /// monster is too close. It stays where it was (<paramref name="now"/>) until somewhere else is clearly better.
        /// </summary>
        public static Vector3 Choose(Vector3 node, Vector3? now, Vector3 eye, float height, IEnumerable<Vector3> others)
        {
            float comfort = Comfort(height);
            var taken = new List<Vector3>(others);
            float Cost(Vector3 p)
            {
                float d = Flat(p - eye).magnitude, cost = Flat(p - node).magnitude + 4f * Mathf.Max(0f, comfort - d) + (d < SafeRadius ? 50f : 0f);
                foreach (Vector3 other in taken) cost += 4f * Mathf.Max(0f, Apart - Flat(p - other).magnitude);
                return cost;
            }
            Vector3 best = node;
            float least = Cost(node);
            if (On)
                foreach (PlaySpot spot in Monsters)
                    if (Flat(spot.at - node).magnitude <= NearNode && Cost(spot.at) < least) { least = Cost(spot.at); best = spot.at; }
            best.y = node.y;
            if (now.HasValue && Flat(now.Value - node).magnitude <= NearNode && Cost(now.Value) < least + Settled) return new Vector3(now.Value.x, node.y, now.Value.z);
            return best;
        }

        /// <summary>Coming nearer, a monster leaves the player time to react, and more of it when it comes from behind.</summary>
        public static float Pace(Vector3 eye, Vector3 look, Vector3 from, Vector3 to)
        {
            Vector3 way = Flat(from - eye);
            if (Flat(to - eye).magnitude >= way.magnitude) return Speed;
            return Mathf.Min(Speed, way.magnitude / (InView(eye, look, from) ? GraceFront : GraceRear));
        }

        public static bool InView(Vector3 eye, Vector3 look, Vector3 at) => Vector3.Angle(Flat(look), Flat(at - eye)) <= ViewHalfAngle;

        public static Vector3 Flat(Vector3 v) => new Vector3(v.x, 0f, v.z);
    }
}
