using System;
using System.Collections.Generic;
using System.Linq;
using ARPartyHorror.Haunt.Tutorial;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>What the scanning phone could recognise again, in the room's own frame (+Z into the room, floor at 0). Every phone gets the same one.</summary>
    public sealed class RoomMap
    {
        public struct Wall { public Vector2 a, b, inward; }
        /// <summary>A window, a door, a shelf. Without a height its y says nothing.</summary>
        public struct Thing { public string kind; public Vector3 at; public Vector2 inward; public float w, h; }

        public readonly List<Wall> walls = new List<Wall>();
        public readonly List<Thing> things = new List<Thing>();
        private const int Most = 64;

        /// <summary>The same list for what is seen now and for what was scanned, so they can be compared. Curtains move.</summary>
        public static RoomMap Of(RoomScan seen, Matrix4x4 to, float since = 0f)
        {
            var map = new RoomMap();
            Vector2 Flat(Vector3 v) => new Vector2(v.x, v.z);
            foreach (WallPanel w in seen.walls)
                if (!w.fresh && w.inward != Vector3.zero && map.walls.Count < Most)
                    map.walls.Add(new Wall { a = Flat(to.MultiplyPoint3x4(w.a)), b = Flat(to.MultiplyPoint3x4(w.b)), inward = Flat(to.MultiplyVector(w.inward)).normalized });
            foreach (RoomFeature f in seen.features)
                if (f.Sure && !f.partial && f.seen >= since && f.kind != FeatureKind.Curtain && f.kind != FeatureKind.Doorway && map.things.Count < Most)
                    map.things.Add(new Thing { kind = f.kind.ToString(), at = to.MultiplyPoint3x4(f.centre), inward = Flat(to.MultiplyVector(f.inward)).normalized, w = f.width, h = f.height });
            foreach (Doorway d in seen.doors)   // gaps between walls; those seen in the picture are among them
                if (map.things.Count < Most)
                    map.things.Add(new Thing { kind = nameof(FeatureKind.Doorway), at = to.MultiplyPoint3x4(d.centre), inward = Flat(to.MultiplyVector(-d.into)).normalized, w = d.width });
            return map;
        }

        public JObject ToJson()
        {
            JValue Cut(float v) => new JValue(Mathf.Clamp(Mathf.Round(v * 1000f) / 1000f, -25f, 25f));
            return new JObject
            {
                ["walls"] = new JArray(walls.Select(w => new JArray(Cut(w.a.x), Cut(w.a.y), Cut(w.b.x), Cut(w.b.y), Cut(w.inward.x), Cut(w.inward.y)))),
                ["things"] = new JArray(things.Select(t => new JObject
                {
                    ["kind"] = t.kind, ["x"] = Cut(t.at.x), ["y"] = Cut(t.at.y), ["z"] = Cut(t.at.z),
                    ["nx"] = Cut(t.inward.x), ["nz"] = Cut(t.inward.y), ["w"] = Cut(t.w), ["h"] = Cut(t.h),
                })),
            };
        }

        /// <summary>The PC's answer about the room; empty when the scan came from an older phone, null when it is about another room.</summary>
        public static RoomMap Read(string json, string frame)
        {
            var map = new RoomMap();
            try
            {
                JObject o = JObject.Parse(json);
                if ((string)o["frameId"] != frame) return null;
                if (!(o["marks"] is JObject marks)) return map;
                foreach (JToken w in marks["walls"])
                    map.walls.Add(new Wall { a = new Vector2((float)w[0], (float)w[1]), b = new Vector2((float)w[2], (float)w[3]), inward = new Vector2((float)w[4], (float)w[5]) });
                foreach (JToken t in marks["things"])
                    map.things.Add(new Thing
                    {
                        kind = (string)t["kind"], at = new Vector3((float)t["x"], (float)t["y"], (float)t["z"]),
                        inward = new Vector2((float)t["nx"], (float)t["nz"]), w = (float)t["w"], h = (float)t["h"],
                    });
                return map;
            }
            catch (Exception) { return null; }
        }
    }

    /// <summary>
    /// Where the room is in this phone's world, from everything that can tell at the same time: anchors dropped along the way, walls,
    /// windows and doors of the shared scan, the floor, and the mark on another phone's screen. Each says how sure it is; what does not
    /// fit the others counts little. The room is always level, so there are four numbers: x, y, z and the turn. A Kalman filter in
    /// information form, with a few Gauss-Newton steps because walls are matched again after every step. No AR in here: tests feed it.
    /// </summary>
    public sealed class RoomLayers
    {
        /// <summary>A place ARCore holds on to, and where that place is in the room.</summary>
        public sealed class Tie
        {
            public Vector3 roomAt, arAt;
            public float roomTurn, arTurn;   // radians
            public bool seen;
        }

        public const int MostTies = 12;
        public const float TieMeters = 2.5f, RecentSeconds = 20f, MostStep = 0.6f, MostTurn = 20f;
        private const float WallSigma = 0.05f, ThingSigma = 0.12f, FloorSigma = 0.03f, MarkSigma = 0.03f, Doubt = 1.5f, EaseSeconds = 0.35f;

        private struct Row { public float miss, sure; public Vector4 way; }

        public readonly List<Tie> Ties = new List<Tie>();
        public RoomMap Map;
        /// <summary>What held the room at the last look, for the player and for screenshots.</summary>
        public string Holding { get; private set; } = "";

        private readonly List<Row> rows = new List<Row>();
        private Vector4 now, ease;     // x, y, z, turn: the room frame in the phone's world. ease: what the eye has not been shown yet
        private Vector4 state;         // the guess the rows are written for
        private Matrix4x4 unsure;      // covariance of the same four
        private Matrix4x4 markAr, markRoom;
        private bool marked;
        private int markMissed;

        public Matrix4x4 ArFromRoom => Place(now);
        /// <summary>The same, but corrections glide in instead of jumping.</summary>
        public Matrix4x4 Shown => Place(now + ease);
        /// <summary>One standard deviation along the floor.</summary>
        public float UnsureMeters => Mathf.Sqrt(Mathf.Max(unsure.m00, unsure.m22));

        /// <param name="sureMeters">How far off this first guess may be.</param>
        public void Begin(Matrix4x4 arFromRoom, float sureMeters, float sureDegrees)
        {
            now = Of(arFromRoom);
            ease = Vector4.zero;
            unsure = Spread(sureMeters, 0.05f, sureDegrees);
            Ties.Clear();
            Map = null;
            marked = false;
            markMissed = 0;
            Holding = "";
        }

        /// <summary>A new anchor at a place in the phone's world.</summary>
        public Tie Add(Vector3 at, Quaternion turned)
        {
            var tie = new Tie { arAt = at, arTurn = Turn(turned * Vector3.forward) };
            Hold(tie);
            Ties.Add(tie);
            return tie;
        }

        public bool WantsTie(Vector3 eye) => Ties.Count < MostTies && Ties.All(t => Flat(t.arAt - eye).magnitude > TieMeters);

        /// <summary>Another phone's mark, seen at <paramref name="ar"/>, is at <paramref name="room"/>. Used by the next <see cref="Solve"/>.</summary>
        public void SeeMark(Matrix4x4 ar, Matrix4x4 room) { markAr = ar; markRoom = room; marked = true; }

        /// <summary>The room as one mark tells it; false when the two phones do not agree on what is up.</summary>
        public static bool TryFromMark(Matrix4x4 ar, Matrix4x4 room, out Matrix4x4 arFromRoom)
        {
            arFromRoom = ar * room.inverse;
            if (Vector3.Angle(arFromRoom.MultiplyVector(Vector3.up), Vector3.up) > 15f) return false;
            Quaternion level = Quaternion.Euler(0f, Turn(arFromRoom.MultiplyVector(Vector3.forward)) * Mathf.Rad2Deg, 0f);
            // Level about the mark itself, not about a doorway metres away.
            arFromRoom = Matrix4x4.TRS((Vector3)ar.GetColumn(3) - level * (Vector3)room.GetColumn(3), level, Vector3.one);
            return true;
        }

        /// <summary>Every frame: ARCore has moved its anchors, the room goes along. Anchors near the phone count most.</summary>
        public void Carry(Vector3 eye, float dt)
        {
            ease *= Mathf.Exp(-dt / EaseSeconds);
            if (!Ties.Exists(t => t.seen)) return;
            Fit(ref now, Spread(2f, 2f, 57f), 2, () =>
            {
                foreach (Tie t in Ties)
                {
                    if (!t.seen) continue;
                    float off = 0.02f + 0.02f * Flat(t.arAt - eye).magnitude;
                    Point(t.roomAt, t.arAt, off, off);
                    Heading(t.roomTurn, t.arTurn, 0.5f + 10f * off);
                }
            });
        }

        /// <summary>About once a second: everything that is seen is held against the shared scan. True when the room moved by more than a hand.</summary>
        public bool Solve(RoomScan seen, Vector3 eye, float dt)
        {
            // Between two looks the phone's own tracking drifts by about half a centimetre and a tenth of a degree.
            float drift = 0.005f * 0.005f * dt;
            unsure.m00 += drift; unsure.m11 += drift; unsure.m22 += drift; unsure.m33 += 0.002f * 0.002f * dt;

            Vector4 before = now;
            bool mark = marked && TryFromMark(markAr, markRoom, out _), restart = false;
            marked = false;
            if (mark)
            {
                TryFromMark(markAr, markRoom, out Matrix4x4 told);
                // This phone may have lined up wrongly, or the other one. Three looks in a row that say so are believed.
                bool far = !Near(now, Of(told), eye);
                markMissed = far ? markMissed + 1 : 0;
                mark = !far;
                if (markMissed >= 3)
                {
                    markMissed = 0;
                    restart = true;
                    now = Of(told);
                    unsure = Spread(0.05f, 0.05f, 3f);
                }
            }

            RoomMap view = seen == null ? new RoomMap() : RoomMap.Of(seen, Matrix4x4.identity, seen.clock - RecentSeconds);
            bool floor = seen != null && seen.hasFloor && Mathf.Abs(seen.floorY - now.y) < 0.25f;
            float gate = Mathf.Min(MostStep, 0.2f + 2f * UnsureMeters), slant = Mathf.Min(25f, 12f + 2f * Mathf.Sqrt(unsure.m33) * Mathf.Rad2Deg);
            int walls = 0;
            var things = new List<string>();
            Vector4 at = now;
            Matrix4x4 less = Fit(ref at, unsure, 6, () =>
            {
                walls = 0;
                things.Clear();
                if (floor) rows.Add(new Row { miss = seen.floorY - state.y, sure = FloorSigma, way = new Vector4(0f, 1f, 0f, 0f) });
                if (mark)
                {
                    Point(markRoom.GetColumn(3), markAr.GetColumn(3), MarkSigma, MarkSigma);
                    Heading(Turn(markRoom.GetColumn(1)), Turn(markAr.GetColumn(1)), 3f);   // a screen is held up: the way it faces is level
                }
                if (Map == null) return;
                foreach (RoomMap.Wall w in view.walls) if (Match(w, gate, slant)) walls++;
                foreach (RoomMap.Thing t in view.things) if (Match(t, gate, slant + 10f)) things.Add(t.kind);
            });
            if (Near(now, at, eye)) { now = at; unsure = less; }
            else { walls = 0; things.Clear(); mark = false; }

            Vector4 moved = now - before;
            moved.w = Wrap(moved.w);
            ease -= moved;
            // The anchors hold the corrected room from here on, also those that are not seen at this moment.
            Matrix4x4 change = Place(now).inverse * Place(before);
            foreach (Tie t in Ties)
                if (t.seen) Hold(t);
                else { t.roomAt = change.MultiplyPoint3x4(t.roomAt); t.roomTurn = Wrap(t.roomTurn - moved.w); }

            var words = new List<string>();
            void Say(string what, int n) { if (n > 0) words.Add(n == 1 ? what : what + " x" + n); }
            Say("anchor", Ties.Count(t => t.seen));
            Say("wall", walls);
            foreach (var kind in things.GroupBy(k => k)) Say(kind.Key.ToLowerInvariant(), kind.Count());
            Say("floor", floor ? 1 : 0);
            Say("friend's mark", mark || restart ? 1 : 0);
            Holding = string.Join(", ", words);
            return Step(before, now, eye) > 0.05f || Mathf.Abs(moved.w) > 0.035f;
        }

        // ------------------------------------------------------------------ what is seen against what was scanned

        /// <summary>A wall says how far away it is and how the room is turned, not where along it you are.</summary>
        private bool Match(RoomMap.Wall w, float gate, float slant)
        {
            Vector2 p = (w.a + w.b) * 0.5f, middle = Back(p), n = Unturn(w.inward);
            float length = (w.b - w.a).magnitude, best = float.MaxValue, next = float.MaxValue;
            RoomMap.Wall hit = default;
            foreach (RoomMap.Wall m in Map.walls)
            {
                if (Vector2.Angle(m.inward, n) > slant) continue;
                Vector2 run = m.b - m.a;
                float part = Vector2.Dot(middle - m.a, run.normalized), reach = length * 0.5f - 0.3f;
                if (part + reach < 0f || part - reach > run.magnitude) continue;   // they must lie side by side somewhere
                float off = Vector2.Dot(middle - m.a, m.inward);
                if (Mathf.Abs(off) < Mathf.Abs(best)) { next = best; best = off; hit = m; }
                else if (Mathf.Abs(off) < Mathf.Abs(next)) next = off;
            }
            // A cupboard's front and the wall behind it: when both would do, neither is believed. The same wall in two pieces is no doubt.
            if (Mathf.Abs(best) > gate || Mathf.Abs(next - best) > 0.1f && Mathf.Abs(next) < Mathf.Abs(best) * 1.5f + 0.05f) return false;
            Vector2 r = Turned(middle - hit.inward * best), facing = w.inward;
            bool small = length < 0.8f;
            rows.Add(new Row
            {
                miss = Vector2.Dot(facing, p - r - new Vector2(state.x, state.z)), sure = small ? WallSigma * 2f : WallSigma,
                way = new Vector4(facing.x, 0f, facing.y, facing.x * r.y - facing.y * r.x),
            });
            Heading(Mathf.Atan2(hit.inward.x, hit.inward.y), Mathf.Atan2(facing.x, facing.y), small ? 8f : 3f);
            return true;
        }

        /// <summary>A window says where along its wall you are. Two alike too near to each other say nothing.</summary>
        private bool Match(RoomMap.Thing t, float gate, float slant)
        {
            Vector2 at = Back(new Vector2(t.at.x, t.at.z)), n = Unturn(t.inward);
            float best = float.MaxValue, next = float.MaxValue;
            RoomMap.Thing hit = default;
            foreach (RoomMap.Thing m in Map.things)
            {
                if (m.kind != t.kind || Vector2.Angle(m.inward, n) > slant) continue;
                if (m.h > 0f && t.h > 0f && Mathf.Abs(m.at.y + state.y - t.at.y) > 0.4f) continue;
                float off = (new Vector2(m.at.x, m.at.z) - at).magnitude;
                if (off < best) { next = best; best = off; hit = m; }
                else if (off < next) next = off;
            }
            if (best > gate || next < best * 1.5f + 0.1f) return false;
            Point(hit.at, t.at, ThingSigma, hit.h > 0f && t.h > 0f ? ThingSigma : 0f);
            return true;
        }

        // ------------------------------------------------------------------ the arithmetic

        private void Point(Vector3 room, Vector3 ar, float sure, float sureUp)
        {
            Vector2 r = Turned(new Vector2(room.x, room.z));
            rows.Add(new Row { miss = ar.x - r.x - state.x, sure = sure, way = new Vector4(1f, 0f, 0f, r.y) });
            rows.Add(new Row { miss = ar.z - r.y - state.z, sure = sure, way = new Vector4(0f, 0f, 1f, -r.x) });
            if (sureUp > 0f) rows.Add(new Row { miss = ar.y - room.y - state.y, sure = sureUp, way = new Vector4(0f, 1f, 0f, 0f) });
        }

        private void Heading(float room, float ar, float degrees) =>
            rows.Add(new Row { miss = Wrap(ar - room - state.w), sure = degrees * Mathf.Deg2Rad, way = new Vector4(0f, 0f, 0f, 1f) });

        /// <summary>Least squares around a guess with its own doubt. Rows that miss by more than their doubt allows pull less and less.</summary>
        private Matrix4x4 Fit(ref Vector4 guess, Matrix4x4 doubt, int turns, Action write)
        {
            Matrix4x4 start = Inverse(doubt), left = doubt;
            state = guess;
            for (int turn = 0; turn < turns; turn++)
            {
                rows.Clear();
                write();
                Vector4 back = guess - state;
                back.w = Wrap(back.w);
                Matrix4x4 sum = start;
                Vector4 pull = start * back;
                foreach (Row row in rows)
                {
                    float off = Mathf.Abs(row.miss) / row.sure, w = (off > Doubt ? Doubt / off : 1f) / (row.sure * row.sure);
                    for (int i = 0; i < 4; i++)
                    {
                        pull[i] += w * row.way[i] * row.miss;
                        for (int j = 0; j < 4; j++) sum[i, j] += w * row.way[i] * row.way[j];
                    }
                }
                left = Inverse(sum);
                state += left * pull;
                state.w = Wrap(state.w);
            }
            guess = state;
            return left;
        }

        /// <summary>Of a symmetric positive matrix. In doubles: metres and radians differ too much for floats.</summary>
        private static Matrix4x4 Inverse(Matrix4x4 m)
        {
            var a = new double[4, 8];
            for (int i = 0; i < 4; i++) { for (int j = 0; j < 4; j++) a[i, j] = 0.5 * (m[i, j] + (double)m[j, i]); a[i, 4 + i] = 1.0; }
            for (int c = 0; c < 4; c++)
            {
                double d = a[c, c];
                for (int j = 0; j < 8; j++) a[c, j] /= d;
                for (int r = 0; r < 4; r++)
                {
                    if (r == c) continue;
                    double f = a[r, c];
                    for (int j = 0; j < 8; j++) a[r, j] -= f * a[c, j];
                }
            }
            var inverse = new Matrix4x4();
            for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) inverse[i, j] = (float)a[i, 4 + j];
            return inverse;
        }

        private static Matrix4x4 Spread(float meters, float up, float degrees)
        {
            Matrix4x4 m = Matrix4x4.Scale(new Vector3(meters * meters, up * up, meters * meters));
            m.m33 = degrees * Mathf.Deg2Rad * degrees * Mathf.Deg2Rad;
            return m;
        }

        private void Hold(Tie t)
        {
            t.roomAt = ArFromRoom.inverse.MultiplyPoint3x4(t.arAt);
            t.roomTurn = Wrap(t.arTurn - now.w);
        }

        /// <summary>How far the room moves where the player stands: a small turn is far at the other end.</summary>
        private static float Step(Vector4 from, Vector4 to, Vector3 eye) =>
            Vector3.Distance(Place(to).MultiplyPoint3x4(Place(from).inverse.MultiplyPoint3x4(eye)), eye);

        private static bool Near(Vector4 from, Vector4 to, Vector3 eye) => Step(from, to, eye) <= MostStep && Mathf.Abs(Wrap(to.w - from.w)) * Mathf.Rad2Deg <= MostTurn;

        private Vector2 Turned(Vector2 r) { float s = Mathf.Sin(state.w), c = Mathf.Cos(state.w); return new Vector2(r.x * c + r.y * s, r.y * c - r.x * s); }
        private Vector2 Unturn(Vector2 r) { float s = Mathf.Sin(state.w), c = Mathf.Cos(state.w); return new Vector2(r.x * c - r.y * s, r.y * c + r.x * s); }
        private Vector2 Back(Vector2 ar) => Unturn(ar - new Vector2(state.x, state.z));

        private static Matrix4x4 Place(Vector4 p) => Matrix4x4.TRS(p, Quaternion.Euler(0f, p.w * Mathf.Rad2Deg, 0f), Vector3.one);
        private static Vector4 Of(Matrix4x4 m) => new Vector4(m.m03, m.m13, m.m23, Turn(m.GetColumn(2)));
        private static float Turn(Vector3 ahead) => Mathf.Atan2(ahead.x, ahead.z);
        private static float Wrap(float a) => Mathf.Repeat(a + Mathf.PI, 2f * Mathf.PI) - Mathf.PI;
        private static Vector3 Flat(Vector3 v) => new Vector3(v.x, 0f, v.z);
    }
}
