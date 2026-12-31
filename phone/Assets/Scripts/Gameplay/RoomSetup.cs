using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using ARPartyHorror.Haunt.Bodycam;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// A floor walked with the phone. The room's own frame starts where the player stood at the doorway: +Z into the room, floor at 0.
    /// </summary>
    public sealed class RoomWalk
    {
        /// <summary>The player's body and an arm's length count as floor too.</summary>
        public const float Reach = 0.4f, EyeHeight = 1.4f, StepMeters = 0.25f;
        public const int MostSteps = 1024;   // whole-house scan budget (up to ~64 m^2 across rooms)

        private readonly List<Vector2> path = new List<Vector2>();
        /// <summary>Where the player's body really was, in the room's own frame. The PC puts its places on these.</summary>
        public IReadOnlyList<Vector2> Path => path;

        public Matrix4x4 ArFromRoom { get; private set; } = Matrix4x4.identity;
        public Vector2 Min { get; private set; }
        public Vector2 Max { get; private set; }
        public Vector2 Size => Max - Min;

        /// <summary>Where the phone looks along the floor, also when it is held flat.</summary>
        public static Vector3 Ahead(Transform eye)
        {
            Vector3 way = new Vector3(eye.forward.x, 0f, eye.forward.z);
            if (way.sqrMagnitude < 0.1f) way = new Vector3(eye.up.x, 0f, eye.up.z) * (eye.forward.y > 0f ? -1f : 1f);
            return way.sqrMagnitude < 0.0001f ? Vector3.forward : way.normalized;
        }

        public void Begin(Vector3 eye, Vector3 ahead, float floorY)
        {
            ArFromRoom = Matrix4x4.TRS(new Vector3(eye.x, floorY, eye.z), Quaternion.LookRotation(ahead), Vector3.one);
            Min = Vector2.one * -Reach;
            Max = Vector2.one * Reach;
            path.Clear();
            path.Add(Vector2.zero);
        }

        /// <summary>The floor is often found a little later than the doorway.</summary>
        public void Floor(float y)
        {
            Matrix4x4 m = ArFromRoom;
            m.m13 = y;
            ArFromRoom = m;
        }

        public void Step(Vector3 eye)
        {
            Vector3 at = ArFromRoom.inverse.MultiplyPoint3x4(eye);
            Min = Vector2.Min(Min, new Vector2(at.x - Reach, at.z - Reach));
            Max = Vector2.Max(Max, new Vector2(at.x + Reach, at.z + Reach));
            var here = new Vector2(at.x, at.z);
            if (path.Count < MostSteps && !path.Exists(p => (p - here).sqrMagnitude < StepMeters * StepMeters)) path.Add(here);
        }

        /// <summary>The PC looks into the room along -Z.</summary>
        public (Vector2 min, Vector2 max) ForHost() => (new Vector2(Min.x, -Max.y), new Vector2(Max.x, -Min.y));

        public IEnumerable<Vector2> PathForHost() => path.Select(p => new Vector2(p.x, -p.y));
        /// <summary>What the camera saw, for the PC to measure: floor, walls, furniture, and what is in the walls.</summary>
        public JObject SpaceForHost(RoomScan seen, bool compact)
        {
            Matrix4x4 toRoom = ArFromRoom.inverse;
            JArray Point(Vector3 world) { Vector3 p = toRoom.MultiplyPoint3x4(world); return new JArray(Cut(p.x), Cut(-p.z)); }
            JArray Shapes(List<Vector3[]> from, int most, int corners)
            {
                var all = new JArray();
                foreach (Vector3[] shape in from.Where(s => s.Length >= 3).OrderByDescending(s => s.Length).Take(most))
                {
                    int step = (shape.Length + corners - 1) / corners;
                    all.Add(new JArray(shape.Where((_, i) => i % step == 0).Select(Point)));
                }
                return all;
            }
            var walls = new JArray(seen.walls.Where(w => !w.fresh).Take(64).Select(w => new JArray(Point(w.a).Concat(Point(w.b)))));
            var openings = new JArray(seen.features
                .Where(f => f.kind == FeatureKind.Door || f.kind == FeatureKind.Doorway)
                .Select(f => (f.centre, f.width))
                .Concat(seen.doors.Select(d => (d.centre, d.width))).Take(64)
                .Select(o => new JArray(Point(o.centre).Concat(new JArray(Mathf.Clamp(o.width, 0f, 10f))))));
            var space = new JObject { ["floors"] = Shapes(seen.floors, 12, 60), ["tables"] = Shapes(seen.tops, 24, 30), ["walls"] = walls, ["openings"] = openings, ["marks"] = RoomMap.Of(seen, toRoom).ToJson() };
            if (seen.ceiling > 0.5f && seen.ceiling < 20f) space["ceiling"] = seen.ceiling;
            if (compact) space["compact"] = true;
            return space;
        }

        private static float Cut(float v) => Mathf.Clamp(Mathf.Round(v * 1000f) / 1000f, -25f, 25f);

        public Vector3 OnFloor(Vector2 p) => ArFromRoom.MultiplyPoint3x4(new Vector3(p.x, 0.02f, p.y));
    }

    /// <summary>
    /// Accumulates walls, floors, openings, and furniture per RoomZones zone during multi-room walking
    /// so earlier rooms survive RoomMemory's 10-second plane forget window.
    /// </summary>
    public sealed class HouseScanAccumulator
    {
        private struct SavedWall { public int roomId; public Vector3 a, b, inward; }
        private struct SavedOpening { public int roomId; public string kind; public Vector3 centre; public float width, height; }
        private struct SavedPoly { public int roomId; public Vector3[] pts; public bool isTable; public float topY; }

        private readonly List<SavedWall> walls = new List<SavedWall>();
        private readonly List<SavedOpening> openings = new List<SavedOpening>();
        private readonly List<SavedPoly> polys = new List<SavedPoly>();
        private readonly HashSet<int> seenRooms = new HashSet<int>();
        private float ceiling = 2.6f;

        public void Reset()
        {
            walls.Clear();
            openings.Clear();
            polys.Clear();
            seenRooms.Clear();
            ceiling = 2.6f;
        }

        public void PruneRoomsAbove(int maxRoomId)
        {
            walls.RemoveAll(w => w.roomId > maxRoomId);
            openings.RemoveAll(o => o.roomId > maxRoomId);
            polys.RemoveAll(p => p.roomId > maxRoomId);
            seenRooms.RemoveWhere(id => id > maxRoomId);
        }

        public void Observe(RoomScan seen, int roomId) => Observe(seen, null, roomId);

        public void Observe(RoomScan seen, RoomZones zones, int fallbackRoomId = 0)
        {
            if (seen == null) return;
            int ResolveRoom(Vector3 worldPos) =>
                zones != null && zones.Count > 1 ? zones.At(worldPos) : fallbackRoomId;
            seenRooms.Add(zones != null ? zones.Current : fallbackRoomId);
            if (seen.ceiling > 1.8f && seen.ceiling <= 5.0f) ceiling = seen.ceiling;

            for (int i = 0; i < seen.walls.Count && walls.Count < 256; i++)
            {
                WallPanel w = seen.walls[i];
                if (w.fresh || (w.b - w.a).sqrMagnitude < 0.09f) continue;
                Vector3 mid = (w.a + w.b) * 0.5f;
                int owner = ResolveRoom(mid);
                bool dup = false;
                for (int j = 0; j < walls.Count; j++)
                {
                    if (walls[j].roomId != owner) continue;
                    Vector3 omid = (walls[j].a + walls[j].b) * 0.5f;
                    if ((mid - omid).sqrMagnitude < 0.25f * 0.25f)
                    {
                        if ((w.b - w.a).sqrMagnitude > (walls[j].b - walls[j].a).sqrMagnitude)
                            walls[j] = new SavedWall { roomId = owner, a = w.a, b = w.b, inward = w.inward };
                        dup = true;
                        break;
                    }
                }
                if (!dup) walls.Add(new SavedWall { roomId = owner, a = w.a, b = w.b, inward = w.inward });
            }

            for (int i = 0; i < seen.features.Count && openings.Count < 64; i++)
            {
                var f = seen.features[i];
                if (!f.Sure) continue;
                string kind = NormalizeOpeningKind(f.kind.ToString().ToLowerInvariant());
                if (kind == null) continue;
                AddOpening(ResolveRoom(f.centre), kind, f.centre, f.width, f.height > 0.1f ? f.height : 1.2f);
            }
            for (int i = 0; i < seen.doors.Count && openings.Count < 64; i++)
            {
                var d = seen.doors[i];
                AddOpening(ResolveRoom(d.centre), "doorway", d.centre, d.width, 2.1f);
            }

            for (int i = 0; i < seen.floors.Count && polys.Count < 128; i++)
            {
                if (seen.floors[i].Length >= 3)
                    AddPoly(ResolveRoom(Centroid(seen.floors[i])), seen.floors[i], false, 0f);
            }
            for (int i = 0; i < seen.tops.Count && polys.Count < 128; i++)
            {
                if (seen.tops[i].Length >= 3)
                    AddPoly(ResolveRoom(Centroid(seen.tops[i])), seen.tops[i], true, 0.75f);
            }
        }

        private static Vector3 Centroid(Vector3[] pts)
        {
            Vector3 c = Vector3.zero;
            for (int i = 0; i < pts.Length; i++) c += pts[i];
            return pts.Length > 0 ? c / pts.Length : c;
        }

        private void AddOpening(int roomId, string kind, Vector3 centre, float width, float height)
        {
            if (string.IsNullOrEmpty(kind)) return;
            for (int i = 0; i < openings.Count; i++)
                if ((openings[i].centre - centre).sqrMagnitude < 0.35f * 0.35f) return;
            openings.Add(new SavedOpening { roomId = roomId, kind = kind, centre = centre, width = Mathf.Clamp(width, 0.2f, 6f), height = Mathf.Clamp(height, 0.2f, 4f) });
        }

        private static float PolyAreaApprox(Vector3[] pts)
        {
            float sum = 0f;
            for (int i = 0, j = pts.Length - 1; i < pts.Length; j = i++)
                sum += pts[j].x * pts[i].z - pts[i].x * pts[j].z;
            return Mathf.Abs(sum * 0.5f);
        }

        private void AddPoly(int roomId, Vector3[] pts, bool isTable, float topY)
        {
            Vector3 c = Centroid(pts);
            float area = PolyAreaApprox(pts);
            for (int i = 0; i < polys.Count; i++)
            {
                if (polys[i].roomId != roomId || polys[i].isTable != isTable) continue;
                Vector3 oc = Centroid(polys[i].pts);
                if ((c - oc).sqrMagnitude < 0.45f * 0.45f)
                {
                    // Update refined geometry when the new observation has more vertices or larger area.
                    if (pts.Length > polys[i].pts.Length || area > PolyAreaApprox(polys[i].pts) * 1.05f)
                    {
                        var refined = new Vector3[pts.Length];
                        System.Array.Copy(pts, refined, pts.Length);
                        polys[i] = new SavedPoly { roomId = roomId, pts = refined, isTable = isTable, topY = topY };
                    }
                    return;
                }
            }
            var copy = new Vector3[pts.Length];
            System.Array.Copy(pts, copy, pts.Length);
            polys.Add(new SavedPoly { roomId = roomId, pts = copy, isTable = isTable, topY = topY });
        }

        private static string NormalizeOpeningKind(string raw)
        {
            switch (raw)
            {
                case "door": return "door";
                case "doorway": return "doorway";
                case "window": return "window";
                case "mirror": return "mirror";
                case "vent": return "vent";
                case "shelf": return "shelf";
                case "tv": return "tv";
                case "cabinet": return "cabinet";
                default: return null; // Drop unsupported detections (picture, table, switch, curtain) instead of punching holes.
            }
        }

        public JObject ToHouseJson(Matrix4x4 toRoom, RoomZones zones)
        {
            float ClampCoord(float v) => Mathf.Clamp(Mathf.Round(v * 1000f) / 1000f, -25f, 25f);
            JArray Pt(Vector3 w)
            {
                Vector3 p = toRoom.MultiplyPoint3x4(w);
                return new JArray(ClampCoord(p.x), ClampCoord(-p.z));
            }
            JArray Dir(Vector3 w)
            {
                Vector3 d = toRoom.MultiplyVector(w);
                Vector2 n = new Vector2(d.x, -d.z);
                if (n.sqrMagnitude > 1e-4f) n.Normalize();
                return new JArray(ClampCoord(n.x), ClampCoord(n.y));
            }

            var exportedPortals = zones != null ? zones.ExportPortals(toRoom) : new List<HousePortalDto>();
            var roomsArr = new JArray();
            int roomCount = zones != null ? zones.Count : 1;
            for (int r = 0; r < roomCount; r++)
            {
                var roomObj = new JObject
                {
                    ["id"] = r,
                    ["tag"] = zones != null ? zones.GetRoomTag(r) : (r == 0 ? "living_room" : "custom"),
                    ["floorY"] = 0f,
                    ["ceilingY"] = Mathf.Clamp(ceiling, 1.8f, 5.0f),
                };
                SavedPoly bestFloor = default;
                int bestLen = 0;
                for (int i = 0; i < polys.Count; i++)
                {
                    if (!polys[i].isTable && polys[i].roomId == r && polys[i].pts.Length > bestLen)
                    {
                        bestFloor = polys[i];
                        bestLen = polys[i].pts.Length;
                    }
                }
                if (bestLen >= 3)
                {
                    var polyArr = new JArray();
                    int step = Mathf.Max(1, (bestLen + 31) / 32);
                    for (int k = 0; k < bestLen; k += step) polyArr.Add(Pt(bestFloor.pts[k]));
                    if (polyArr.Count >= 3) roomObj["polygon"] = polyArr;
                }
                else if (roomCount > 1)
                {
                    int roomWallPts = 0;
                    float minX = float.MaxValue, maxX = float.MinValue, minZ = float.MaxValue, maxZ = float.MinValue;
                    for (int i = 0; i < walls.Count; i++)
                    {
                        if (walls[i].roomId != r) continue;
                        Vector3 wa = toRoom.MultiplyPoint3x4(walls[i].a);
                        Vector3 wb = toRoom.MultiplyPoint3x4(walls[i].b);
                        float ax = ClampCoord(wa.x), az = ClampCoord(-wa.z);
                        float bx = ClampCoord(wb.x), bz = ClampCoord(-wb.z);
                        minX = Mathf.Min(minX, Mathf.Min(ax, bx));
                        maxX = Mathf.Max(maxX, Mathf.Max(ax, bx));
                        minZ = Mathf.Min(minZ, Mathf.Min(az, bz));
                        maxZ = Mathf.Max(maxZ, Mathf.Max(az, bz));
                        roomWallPts += 2;
                    }
                    bool insufficientWalls = roomWallPts < 2 || (maxX - minX) < 0.4f || (maxZ - minZ) < 0.4f;
                    if (insufficientWalls)
                    {
                        Vector2 center;
                        if (r > 0)
                        {
                            HousePortalDto portal = exportedPortals.Find(p => p.toRoomId == r);
                            if (portal == null) { roomsArr.Add(roomObj); continue; }
                            Vector2 dir = portal.normal.sqrMagnitude > 1e-4f ? portal.normal.normalized : new Vector2(0f, -1f);
                            center = portal.center + dir * 1.2f;
                        }
                        else
                        {
                            HousePortalDto portal = exportedPortals.Find(p => p.fromRoomId == 0);
                            if (portal != null)
                            {
                                Vector2 dir = portal.normal.sqrMagnitude > 1e-4f ? portal.normal.normalized : new Vector2(0f, -1f);
                                center = portal.center - dir * 1.2f;
                            }
                            else
                            {
                                center = new Vector2(0f, -1.2f);
                            }
                        }
                        roomObj["polygon"] = new JArray(
                            new JArray(ClampCoord(center.x - 1f), ClampCoord(center.y - 1f)),
                            new JArray(ClampCoord(center.x + 1f), ClampCoord(center.y - 1f)),
                            new JArray(ClampCoord(center.x + 1f), ClampCoord(center.y + 1f)),
                            new JArray(ClampCoord(center.x - 1f), ClampCoord(center.y + 1f))
                        );
                    }
                }
                roomsArr.Add(roomObj);
            }

            var wallsArr = new JArray();
            for (int i = 0; i < walls.Count; i++)
            {
                var w = walls[i];
                wallsArr.Add(new JObject
                {
                    ["roomId"] = Mathf.Clamp(w.roomId, 0, Mathf.Max(0, roomCount - 1)),
                    ["a"] = Pt(w.a),
                    ["b"] = Pt(w.b),
                    ["inward"] = Dir(w.inward),
                    ["bottomY"] = 0f,
                    ["topY"] = Mathf.Clamp(ceiling, 1.8f, 5.0f),
                });
            }

            var portalsArr = new JArray();
            for (int i = 0; i < exportedPortals.Count; i++)
            {
                var p = exportedPortals[i];
                portalsArr.Add(new JObject
                {
                    ["portalId"] = p.portalId,
                    ["fromRoomId"] = p.fromRoomId,
                    ["toRoomId"] = p.toRoomId,
                    ["center"] = new JArray(ClampCoord(p.center.x), ClampCoord(p.center.y)),
                    ["normal"] = new JArray(ClampCoord(p.normal.x), ClampCoord(p.normal.y)),
                    ["width"] = p.width,
                    ["height"] = p.height,
                });
            }

            var openArr = new JArray();
            for (int i = 0; i < openings.Count; i++)
            {
                var op = openings[i];
                openArr.Add(new JObject
                {
                    ["kind"] = op.kind,
                    ["center"] = Pt(op.centre),
                    ["width"] = op.width,
                    ["bottomY"] = op.kind == "window" ? 0.9f : 0f,
                    ["topY"] = op.kind == "window" ? 2.0f : op.height,
                });
            }

            var furnArr = new JArray();
            for (int i = 0; i < polys.Count && furnArr.Count < 64; i++)
            {
                if (!polys[i].isTable) continue;
                var polyArr = new JArray();
                int step = Mathf.Max(1, (polys[i].pts.Length + 15) / 16);
                for (int k = 0; k < polys[i].pts.Length; k += step) polyArr.Add(Pt(polys[i].pts[k]));
                if (polyArr.Count < 3) continue;
                furnArr.Add(new JObject
                {
                    ["id"] = "furn-" + furnArr.Count,
                    ["roomId"] = Mathf.Clamp(polys[i].roomId, 0, Mathf.Max(0, roomCount - 1)),
                    ["kind"] = "table",
                    ["polygon"] = polyArr,
                    ["topY"] = polys[i].topY,
                });
            }

            return new JObject
            {
                ["ceilingHeightMeters"] = Mathf.Clamp(ceiling, 1.8f, 5.0f),
                ["rooms"] = roomsArr,
                ["walls"] = wallsArr,
                ["portals"] = portalsArr,
                ["openings"] = openArr,
                ["furniture"] = furnArr,
            };
        }
    }

    /// <summary>
    /// SCAN ROOM in the lobby: stand in the doorway, walk the floor, FINISH. No PC map. A room that is too small says what is missing
    /// and can be played small all the same: never a dead end.
    /// The first player walks the room; everybody else stands in the same doorway and taps once, or looks at the mark on the screen of
    /// a phone that is in the room already. From then on every layer of <see cref="RoomLayers"/> keeps the room in its place.
    /// </summary>
    public sealed class RoomSetup : MonoBehaviour
    {
        public const float LostSeconds = 25f;
        private enum Step { Closed, Ready, Doorway, Walking, Sending }

        private static readonly Color Paper = new Color(0.96f, 0.955f, 0.93f), Ink = new Color(0.09f, 0.13f, 0.22f),
            Violet = new Color(0.36f, 0.22f, 0.56f), Green = new Color(0.1f, 0.45f, 0.25f), Faint = new Color(0.27f, 0.3f, 0.36f);

        private readonly RoomWalk walk = new RoomWalk();
        private readonly HouseScanAccumulator houseAcc = new HouseScanAccumulator();
        // The host can decline a new scan. Keep edits separate until it accepts the floor.
        private readonly RoomZones draft = new RoomZones();
        private RoomZones Zones => step == Step.Walking ? draft : tracker.Zones;
        private GameObject zoneStrip;
        private Button nextZone, addDoor, undoDoor, tagRoom;
        private Text zoneLabel, zoneHint, tagLabel;
        private float noticeUntil;
        private readonly RoomScan seen = new RoomScan();
        private readonly OthersAway others = new OthersAway();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomLocationPoseSource poses;
        private TutorialStateMachine tutorial;
        private PlayerCard card;
        private IARRoomProvider provider;
        private RoomHauntEffects room;
        private Step step;
        private bool joining;      // a scan exists: line up only
        private const float MarkDown = 0.045f, LensDown = 0.02f, Thick = 0.009f, StillSeconds = 0.3f;   // metres from the top of a phone
        private float nextMap, nextMark, stillFor, bright;
        private Vector3 stillAt;
        private Quaternion stillTurn;
        private string markWords;
        private bool refused;      // chose to play without the camera
        private Camera walkedWith;
        private float opened, darkness, lost, away;
        private string trouble;

        private Canvas canvas;
        private GameObject sheet, page;
        private RawImage mark;
        private Text pageHint;
        private Button launcher, go, again, rescan, small, off, done, anew;
        private bool tooSmall;
        private Text title, words, hint, goLabel, launcherLabel;
        private LineRenderer outline;

        public bool Open => step != Step.Closed;
        private bool Showing => page != null && page.activeSelf;

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p, RoomHauntEffects effects, TutorialStateMachine intro, PlayerCard playerCard)
        {
            client = c;
            tracker = t;
            poses = p;
            tutorial = intro;
            card = playerCard;
            provider = new ArFoundationRoomProvider(t, effects);
            room = effects;
            t.Seen = () => room != null ? room.Memory.Scan : null;
            if (canvas == null) Build();
        }

        /// <summary>The room everybody plays in right now was walked with a phone.</summary>
        private bool Walked => poses.ActivePackage != null && poses.ActivePackage.reconstructionBackend == "arcore-tracked-scan";
        private bool LinedUp => tracker.LocalFrame != null && tracker.LocalFrame == poses.ActivePackage?.frameId;

        private void Update()
        {
            if (client == null || canvas == null) return;
            MinotaurView view = client.View;
            bool joined = client.IsJoined && client.IsCurrentSession(view);
            bool lobby = joined && view.phase == "LOBBY";
            // Back from the background the phone joins again by itself: a short gap must not take the camera away.
            away = joined ? 0f : away + Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            if (Open && (client.LeftRoom || !MayStay(joined, client.Stopped, view?.phase, joining && Walked, away) ||
                prepRecovery && joined && !RegistrationPhase(view.phase))) Close(true);
            // Never a dead end once the haunt runs: when this phone is not in the room everybody plays in, or the camera
            // does not find the room again, the haunt goes on with buttons.
            if (!Open && !lobby && view != null && client.IsCurrentSession(view) && tracker.LocalFrame != null)
            {
                lost = ARSession.state == ARSessionState.SessionTracking ? 0f : lost + Mathf.Min(Time.unscaledDeltaTime, 0.1f);
                if (lost > LostSeconds || poses.ActivePackage != null && !LinedUp) tracker.EndTracking();
            }
            else lost = 0f;

            bool paired = tracker.IsActive && !tracker.Solo || !string.IsNullOrEmpty(poses.ActivePackage?.jobId);
            // In a running haunt only to get back into the scanned room, for instance after the app was closed.
            bool duringBreak = joined && BreatherShopLogic.IsBreatherPhase(view.phase);
            bool back = joined && InPlay(view.phase) && Walked && !refused &&
                (!tracker.IsActive || duringBreak && tracker.NeedsTvAlignment);
            // Keep the breather timer and case/shop tabs uncovered during recovery.
            if (duringBreak != launcherAtBreak)
            {
                launcherAtBreak = duringBreak;
                B4Ui.Anchor((RectTransform)launcher.transform, .6f, duringBreak ? .267f : .832f, .95f, duringBreak ? .32f : .885f);
            }
            bool prepTv = joined && view.phase == "PREP" && Walked && LinedUp && !tracker.HasTvLink &&
                (lockedDisplay || RetryTv) && !client.ActionsPaused;
            Show(launcher.gameObject, (lobby || back || prepTv) && !client.Stopped && !Open && !paired && poses.ActivePackage != null && !tutorial.Running && !card.EditorOpen);
            string label = LinedUp && (duringBreak || RetryTv) ? "LINE UP AGAIN" : LinedUp ? "ROOM READY" : Walked ? "JOIN ROOM" : "SCAN ROOM";
            if (launcherLabel.text != label) launcherLabel.text = label;
            launcher.image.color = LinedUp ? Green : Violet;
            if (framing && (!Open || !CanCheckTv)) StopGuide();
            Show(sheet, Open && !framing);
            if (room != null && room.Eyes != null) room.Eyes.Scanning = Open && !framing;
            if (framing)
            {
                provider.Keep();
                TickGuide();
                return;
            }
            if (Open) Advance();
            LookForTv();
            bool notice = !Open && !string.IsNullOrEmpty(tvHint) && CanCheckTv;
            Show(tvNotice.gameObject, notice);
            if (notice) Set(tvNoticeText, tvHint);
            if (Showing) HoldMark();
            else LookForMark(joined);
            // What the scanning phone saw, so this one can recognise it.
            if (joined && LinedUp && tracker.Layers.Map == null && Time.unscaledTime >= nextMap)
            {
                nextMap = Time.unscaledTime + 5f;
                string frame = tracker.LocalFrame;
                client.GetPlaySpace((code, json) =>
                {
                    if (tracker.LocalFrame == frame && (code == 200 || code == 404)) tracker.Layers.Map = code == 200 ? RoomMap.Read(json, frame) : new RoomMap();
                });
            }
        }

        // ------------------------------------------------------------------ the mark on a screen

        private void ShowPage(bool on)
        {
            if (page == null || on == page.activeSelf) return;
            page.SetActive(on);
            markWords = null;
            stillFor = 0f;
            if (!on) { Screen.brightness = bright; return; }
            bright = Screen.brightness;
            Screen.brightness = 1f;
            if (mark.texture == null) mark.texture = RoomMarkerSource.Picture("screen-mark");
            // At its true size: that is how the other phone knows how far away it is.
            float dots = (Screen.dpi > 0f ? Screen.dpi : 420f) / 0.0254f / canvas.scaleFactor;
            mark.rectTransform.sizeDelta = Vector2.one * (RoomMarkerSource.ScreenMeters * dots);
            mark.rectTransform.anchoredPosition = new Vector2(0f, -MarkDown * dots);
        }

        /// <summary>Where the mark on a screen is in the world of the phone that shows it. Y out of the screen, Z to its top.</summary>
        // ponytail: lenses sit two centimetres below the top on most phones; the few centimetres others differ are inside the doubt of a mark.
        public static Matrix4x4 MarkOf(Transform lens) => Matrix4x4.TRS(
            lens.position - lens.up * (MarkDown - LensDown) - lens.forward * Thick, Quaternion.LookRotation(lens.up, -lens.forward), Vector3.one);

        private void HoldMark()
        {
            Camera cam = tracker.TrackedCamera;
            bool ready = LinedUp && tracker.HasAlignment && cam != null && ARSession.state == ARSessionState.SessionTracking;
            bool upright = Screen.orientation == ScreenOrientation.Portrait;
            if (ready)
            {
                Transform eye = cam.transform;
                bool still = Vector3.Distance(eye.position, stillAt) < 0.015f && Quaternion.Angle(eye.rotation, stillTurn) < 1.5f;
                stillFor = still ? stillFor + Time.unscaledDeltaTime : 0f;
                if (!still) { stillAt = eye.position; stillTurn = eye.rotation; }
            }
            bool tells = ready && upright && stillFor > StillSeconds;
            Set(pageHint, !ready ? "This phone looks for the room. Let its camera see the room." : !upright ? "Hold the phone upright." : markWords ?? (tells ? "Good. Hold it like that." : "Hold still."));
            if (!tells || Time.unscaledTime < nextMark) return;
            nextMark = Time.unscaledTime + 3f;   // until the answer is here
            Matrix4x4 at = tracker.Layers.ArFromRoom.inverse * MarkOf(cam.transform);
            client.ShowMark(tracker.LocalFrame, at.GetColumn(3), at.rotation, code =>
            {
                nextMark = Time.unscaledTime + 0.2f;
                markWords = code == 409 ? "Another phone is showing its mark. One at a time." : code == 204 ? null : "The PC does not answer.";
            });
        }

        private void LookForMark(bool joined)
        {
            bool liningUp = step == Step.Doorway && joining;
            if (!joined || !liningUp && !LinedUp || Time.unscaledTime < nextMark || !tracker.TrySeeScreenMark(out _)) return;
            nextMark = Time.unscaledTime + 4f;   // until the answer is here
            string frame = poses.ActivePackage?.frameId;
            Camera with = tracker.TrackedCamera;
            client.AskMark((code, json) =>
            {
                nextMark = Time.unscaledTime + (LinedUp ? 0.9f : 0.3f);
                if (framing || liningUp && (step != Step.Doorway || !joining)) return;
                if (code != 200 || with == null || with != tracker.TrackedCamera || !tracker.TrySeeScreenMark(out Matrix4x4 ar) || !TryReadMark(json, frame, out Matrix4x4 at)) return;
                if (step == Step.Doorway && joining)
                {
                    if (RoomLayers.TryFromMark(ar, at, out Matrix4x4 found) && tracker.SetLocalRoom(frame, found, 0.05f, 3f)) FinishAlignment();
                }
                else if (LinedUp && tracker.LocalFrame == frame) tracker.Layers.SeeMark(ar, at);
            });
        }

        // The TV gets a dedicated slot on the host. Never consume the other phone's short-lived mark.
        private sealed class TvAttempt
        {
            public string frame, revision, connection, phase;
            public Camera camera;
            public int join, package, epoch, stop, startImage;
            public bool registering, pending, existing;
            public long startPicture;
            public float began;
            public Matrix4x4 roomFromTv;
            public readonly TvSightings samples = new TvSightings();
        }

        private TvAttempt tv;
        private bool launcherAtBreak;
        private bool prepRecovery;
        private float nextTv;
        private string tvHint;
        private Image tvNotice;
        private Text tvNoticeText;
        private float nextDisplayCheck;
        private bool lockedDisplay;
        private string DisplayHint => RetryTv && !Open ? RetryHint :
            lockedDisplay ? "Aim at the entire crow and hold still." :
            Open && step == Step.Ready && !tracker.HasTvLink ? "Using a TV? Set the scale and lock the picture on the PC first." : null;
        private string retryTvFrame;
        private bool RetryTv => retryTvFrame != null && retryTvFrame == tracker.LocalFrame && !tracker.HasTvLink;
        private const string RetryHint = "This phone is out of alignment. Tap LINE UP AGAIN.";

        // A doorway estimate is much coarser than a crow sighting. Never reset the shared mark
        // or silently move this phone's room on the strength of a passive observation.
        private void CheckRegisteredTv(Matrix4x4 placement, Matrix4x4 registered, string revision)
        {
            if (!TvSightings.Agrees(placement, registered))
            {
                tracker.ForgetTv();
                retryTvFrame = tracker.LocalFrame;
                EndTv(RetryHint, 4f);
                return;
            }
            retryTvFrame = null;
            tracker.ConfirmTv(client, revision, registered);
            lockedDisplay = false;
            EndTv("TV aligned.", 4f);
        }

        // Explicitly choosing to line up again must work even with an older doorway lock.
        public static bool TvSetupAllowed(bool ready, bool joiningAtDoor, bool aligned) =>
            joiningAtDoor || (ready && aligned);

        public static bool RegistrationPhase(string phase) => phase == "LOBBY" || phase == "PREP";

        // Passive recognition may verify a pose, never replace a phone's room alignment.
        public static bool AutoTvAllowed(string phase, bool aligned, bool busy, bool paused) =>
            RegistrationPhase(phase) && aligned && !busy && !paused;
        private bool CanCheckTv => isActiveAndEnabled && !Showing && client.IsCurrentSession(client.View) &&
            !client.Stopped && !client.HostPaused && Walked &&
            (Open ? (RegistrationPhase(client.View.phase) || BreatherShopLogic.IsBreatherPhase(client.View.phase)) &&
                TvSetupAllowed(step == Step.Ready, step == Step.Doorway && joining, LinedUp && tracker.HasAlignment)
            : AutoTvAllowed(client.View.phase, LinedUp && tracker.HasAlignment, tutorial.Running || card.EditorOpen,
                client.ActionsPaused));

        private bool CurrentTv(TvAttempt a) => this != null && tv == a && client != null && tracker != null &&
            CanCheckTv && a.camera != null && tracker.TrackedCamera == a.camera && tracker.TrackingEpoch == a.epoch &&
            a.join == client.JoinGeneration && a.stop == client.StopGeneration && a.package == client.RoomPackageGeneration &&
            a.phase == client.View.phase && a.frame == poses.ActivePackage?.frameId &&
            a.registering == (!Open || step == Step.Ready);

        private void EndTv(string message, float wait = 2f)
        {
            tv = null;
            tvHint = message;
            nextTv = Time.unscaledTime + wait;
        }

        private TvAttempt StartTvAttempt() => tv = new TvAttempt
        {
            camera = tracker.TrackedCamera, epoch = tracker.TrackingEpoch, frame = poses.ActivePackage.frameId,
            join = client.JoinGeneration, package = client.RoomPackageGeneration, stop = client.StopGeneration,
            registering = !Open || step == Step.Ready, phase = client.View.phase, pending = true, began = Time.unscaledTime
        };

        private void LookForTv()
        {
            if (!CanCheckTv) { lockedDisplay = false; EndTv(null, 0); return; }
            float now = Time.unscaledTime;
            if (now < nextTv) return;
            if (tv != null && (!CurrentTv(tv) || now - tv.began > 4f)) { EndTv(null); return; }
            bool visible = tracker.TrySeeTv(out Matrix4x4 ar, out int image, out long picture) && TvSightings.Upright(ar);
            // A locked display can coach the player before recognition. No host request per frame.
            if (!visible && (tv != null || Open && step != Step.Ready || now < nextDisplayCheck))
            {
                if (tv != null && !tv.pending) EndTv("Keep all four crow corners in view.", .3f);
                else if (tv == null) tvHint = DisplayHint;
                return;
            }
            if (tv == null)
            {
                var attempt = StartTvAttempt();
                nextDisplayCheck = now + 5f;
                if (visible && !tracker.HasTvLink) tvHint = "Crow detected. Hold still.";
                client.AskTvMark((code, json) =>
                {
                    if (!CurrentTv(attempt)) return;
                    attempt.existing = attempt.registering && code == 200 &&
                        TvSightings.TryRead(json, attempt.frame, null, false, out attempt.revision, out attempt.roomFromTv);
                    if (attempt.registering && (code == 404 || code == 200 && !attempt.existing))
                        retryTvFrame = null;
                    if (attempt.registering && tracker.HasTvLink && (code == 404 ||
                        code == 200 && (!attempt.existing || !tracker.HasTvRevision(attempt.revision))))
                        tracker.ForgetTv();
                    lockedDisplay = code == 200 && !tracker.HasTvLink;
                    if (!visible)
                    {
                        EndTv(DisplayHint, 0);
                        return;
                    }
                    if (!Open && attempt.existing && tracker.HasTvRevision(attempt.revision))
                    {
                        EndTv(null, 5f);
                        return;
                    }
                    if (code != 200 || (!attempt.existing && !TvSightings.TryRead(json, attempt.frame, null, attempt.registering,
                        out attempt.revision, out attempt.roomFromTv)))
                    {
                        EndTv(code == 404 ? "Lock the picture on the TV first." :
                            code != 200 ? "TV check failed. Check the host connection." :
                            "Use the phone that scanned the room. Keep tracking.", 3f);
                        return;
                    }
                    var connection = JObject.Parse(json)["connection"];
                    if (connection?.Type == JTokenType.String) attempt.connection = (string)connection;
                    attempt.startImage = Time.frameCount;
                    attempt.startPicture = picture;
                    attempt.pending = false;
                    tvHint = "Hold the crow steady for three readings.";
                });
                return;
            }

            var a = tv;
            if (a.pending || image <= a.startImage || picture <= a.startPicture || !a.samples.Push(ar, image, picture, now)) return;
            a.pending = true;
            if (a.registering)
            {
                Matrix4x4 placement = tracker.Layers.ArFromRoom.inverse * a.samples.Average;
                if (!TvSightings.Upright(placement)) { EndTv("Hold the TV upright."); return; }
                if (a.existing)
                {
                    CheckRegisteredTv(placement, a.roomFromTv, a.revision);
                    return;
                }
                RegisterPicture(a, placement);
                return;
            }

            // Recheck the calibration revision immediately before applying the transform.
            client.AskTvMark((code, json) =>
            {
                if (!CurrentTv(a)) return;
                if (code != 200 || Time.unscaledTime - now > .65f ||
                    !TvSightings.TryRead(json, a.frame, a.revision, false, out _, out Matrix4x4 at) ||
                    !TvSightings.Agrees(at, a.roomFromTv) || !tracker.TrySeeTv(out Matrix4x4 latest, out _, out _) ||
                    !TvSightings.Agrees(latest, a.samples.Average) ||
                    !RoomLayers.TryFromMark(a.samples.Average, at, out Matrix4x4 found) ||
                    !tracker.SetLocalRoom(a.frame, found, .05f, 3f))
                {
                    EndTv("TV changed or lost. Hold still to try again.");
                    return;
                }
                tracker.ConfirmTv(client, a.revision, at);
                FinishAlignment();
            });
        }

        private void RegisterPicture(TvAttempt a, Matrix4x4 placement)
        {
            client.RegisterTvMark(a.frame, a.revision, a.connection, placement, (code, _) =>
            {
                if (!CurrentTv(a)) return;
                if (code == 204)
                {
                    tracker.ConfirmTv(client, a.revision, placement);
                    lockedDisplay = false;
                    if (framing) FinishAlignment();
                    EndTv("TV registered. Keep the display in place.", 4f);
                }
                else EndTv("Could not register the TV. Check the PC lock and try again.");
            });
        }

        public static bool TryReadMark(string json, string frame, out Matrix4x4 at)
        {
            at = Matrix4x4.identity;
            try
            {
                JObject o = JObject.Parse(json);
                JToken p = o["at"], q = o["turn"];
                var turn = new Quaternion((float)q[0], (float)q[1], (float)q[2], (float)q[3]);
                if ((string)o["frameId"] != frame || Mathf.Abs(Quaternion.Dot(turn, turn) - 1f) > 0.05f) return false;
                at = Matrix4x4.TRS(new Vector3((float)p[0], (float)p[1], (float)p[2]), turn.normalized, Vector3.one);
                return true;
            }
            catch (System.Exception) { return false; }
        }

        public const float AwaySeconds = 20f;
        private static bool InPlay(string phase) => phase == "PREP" || phase == "R1" || phase == "R2" || phase == "R3" ||
            BreatherShopLogic.IsBreatherPhase(phase);
        /// <summary>The scan sheet belongs to the lobby; lining up with a finished scan is also possible in a running haunt.</summary>
        public static bool MayStay(bool joined, bool stopped, string phase, bool liningUp, float away) =>
            !stopped && (joined ? phase == "LOBBY" || liningUp && InPlay(phase) : away < AwaySeconds);

        private void LateUpdate() { others.Keep(Open, canvas, card, transform.root); }
        private void OnDisable() { Close(true); others.Keep(false, canvas, card, transform.root); }
        private void OnDestroy() { if (outline != null) Things.Kill(outline.gameObject); }

        private void Begin(bool scanAnew)
        {
            if (!Open) { darkness = BodycamDarknessSettings.DarknessStrength; BodycamDarknessSettings.DarknessStrength = 0f; }
            EndTv(null, 0);
            joining = Walked && !scanAnew;
            prepRecovery = joining && LinedUp && client.View?.phase == "PREP";
            refused = false;
            step = LinedUp && !scanAnew && !launcherAtBreak && !RetryTv ? Step.Ready : Step.Doorway;
            opened = Time.unscaledTime;
            trouble = null;
            tooSmall = false;
            provider.Retry();
        }

        /// <summary>Stand in the doorway once more: for a room that sits in the wrong place.</summary>
        private void LineUpAnew() { EndTv(null, 0); step = Step.Doorway; joining = true; trouble = null; }

        private void FinishAlignment()
        {
            retryTvFrame = null;
            Close(false);
        }

        /// <summary>Without a finished scan the camera is given back and the haunt is played with buttons, as before.</summary>
        private void Close(bool giveUp)
        {
            if (!Open) return;
            if (framing) StopGuide();
            EndTv(null, 0);
            step = Step.Closed;
            ShowPage(false);
            BodycamDarknessSettings.DarknessStrength = darkness;
            if (outline != null) outline.enabled = false;
            if (giveUp && !LinedUp) { if (tracker.LocalFrame != null) tracker.EndTracking(); else provider.Release(); }
        }

        private void Advance()
        {
            provider.Keep();
            Camera cam = provider.Camera;
            bool ready = cam != null && provider.Tracking;
            if (step == Step.Walking && cam != null && cam != walkedWith)
            {
                step = Step.Doorway;   // a new camera knows nothing of the old doorway
                trouble = "The camera had to start again. Go back to the doorway.";
            }
            string problem = provider.Problem;
            if (ready)
            {
                provider.Scan(seen);
                if (step == Step.Walking)
                {
                    walk.Step(cam.transform.position);
                    draft.Tick(seen, cam.transform.position);
                    houseAcc.Observe(seen, draft, draft.Current);
                    if (seen.hasFloor) walk.Floor(seen.floorY);
                }
            }
            DrawOutline(step == Step.Walking || step == Step.Sending);

            if (step == Step.Ready && !LinedUp) step = Step.Doorway;
            if (step != Step.Ready) ShowPage(false);
            bool door = step == Step.Doorway, inside = step == Step.Ready;
            Show(alignTv.gameObject, problem == null && CanCheckTv);
            Show(zoneStrip, (inside || step == Step.Walking) && problem == null);
            if (zoneStrip.activeSelf)
            {
                RoomZones zones = Zones;
                bool editing = ready && !client.Stopped && !client.HostPaused && (step == Step.Walking || tracker.HasAlignment);
                addDoor.interactable = editing && zones.Count < RoomZones.MaxRooms;
                nextZone.interactable = undoDoor.interactable = editing && zones.Count > 1;
                if (tagRoom != null) tagRoom.interactable = editing;
                Set(zoneLabel, zones.Current == 0 ? "TV ROOM" : "ROOM " + zones.Current);
                if (tagLabel != null) Set(tagLabel, RoomZones.ShortTagLabel(zones.GetRoomTag(zones.Current)));
                if (Time.unscaledTime >= noticeUntil)
                    Set(zoneHint, zones.Count == 1 ? "More rooms? Stand in a doorway facing the next room." :
                        "Walk through a marked door or tap the room name to switch.");
            }
            Set(title, inside ? "You are in the room" : joining ? "Join the room" : door ? "Scan the room: 1 of 2" : "Scan the room: 2 of 2");
            Set(words, problem ?? (inside
                ? "Your room is saved. Tap DONE to return. You can also align the TV or show your mark to a friend."
                : door
                ? joining ? (RegistrationPhase(client.View?.phase) || BreatherShopLogic.IsBreatherPhase(client.View?.phase) ? "Aim at the TV mark or a friend's phone mark." : "Aim at a friend's phone mark.") +
                              " Or stand in the same doorway, face the room and tap I'M HERE."
                          : "Stand in the doorway. Hold the phone up, look straight into the room, tap START."
                : "Walk once around the floor you will play on. Point the phone at every wall, window, door, shelf and vent, from two steps away."));
            Set(hint, trouble ?? (problem != null ? "" : !ready ? Waiting(cam != null) : tvHint != null ? tvHint :
                inside ? "Holds on to: " + (tracker.Layers.Holding == "" ? "the doorway" : tracker.Layers.Holding) + "." :
                step == Step.Sending ? "Telling the PC..." :
                door ? "Ready." : walk.Size.x.ToString("0.0") + " x " + walk.Size.y.ToString("0.0") + " m. " + (RoomEyes.Found(seen) is string found && found != "" ? "Found: " + found + "." : "Look at the walls.")));
            Set(goLabel, inside ? "SHOW MY MARK" : !door ? "FINISH" : joining ? "I'M HERE" : "START");
            go.interactable = inside || step == Step.Walking || door && ready;
            Show(go.gameObject, problem == null);
            Show(again.gameObject, problem != null);
            Show(small.gameObject, step == Step.Walking && tooSmall && problem == null);
            Show(done.gameObject, inside && problem == null);
            Show(anew.gameObject, inside);
            if (off.gameObject.activeSelf == inside) { off.gameObject.SetActive(!inside); B4Ui.Anchor((RectTransform)go.transform, 0.04f, 0.17f, inside ? 0.66f : 0.96f, 0.36f); }
            Show(rescan.gameObject, (door && joining || inside) && (client.View == null || client.View.phase == "LOBBY"));
        }

        /// <summary>Why it takes so long; after a while with the phone's own words, so a screenshot tells what is wrong.</summary>
        private string Waiting(bool picture)
        {
            string state = Time.unscaledTime - opened > 12f ? "  [" + ARSession.state + ", " + ARSession.notTrackingReason + "]" : "";
            if (!picture) return (state == "" ? "Starting the camera..." : "The camera is slow. Close other camera apps.") + state;
            switch (ARSession.notTrackingReason)
            {
                case NotTrackingReason.InsufficientLight: return "Too dark for the camera. Turn on a light." + state;
                case NotTrackingReason.ExcessiveMotion: return "Slower, please." + state;
                case NotTrackingReason.InsufficientFeatures: return "Point at furniture or a pattern, not a blank wall." + state;
                default: return "Move the phone a little from side to side." + state;
            }
        }

        private void Go()
        {
            trouble = null;
            if (step == Step.Ready) { ShowPage(true); return; }
            Camera cam = provider.Camera;
            if (step == Step.Doorway)
            {
                if (cam == null || !provider.Tracking) return;
                walk.Begin(cam.transform.position, RoomWalk.Ahead(cam.transform), TutorialRoom.Floor(seen, cam.transform.position));
                walkedWith = cam;
                if (!joining) { draft.Reset(); houseAcc.Reset(); noticeUntil = 0f; step = Step.Walking; return; }
                LineUp(poses.ActivePackage?.frameId, null);
            }
            else if (step == Step.Walking)
            {
                Send(false);
            }
        }

        private void Send(bool compact)
        {
            if (step != Step.Walking) return;
            step = Step.Sending;
            (Vector2 min, Vector2 max) = walk.ForHost();
            JObject houseJson = houseAcc.ToHouseJson(walk.ArFromRoom.inverse, draft);
            client.SendRoomScan(min, max, walk.PathForHost(), walk.SpaceForHost(seen, compact), LineUp, houseJson);
        }

        private void LineUp(string frame, string why, bool small = false)
        {
            if (!Open) return;
            if (frame != null && (joining ? tracker.SetLocalRoom(frame, walk.ArFromRoom, 0.3f, 8f) : tracker.SetLocalRoom(frame, walk.ArFromRoom)))
            {
                if (!joining && walkedWith != null && walkedWith == tracker.TrackedCamera) tracker.Zones.CopyFrom(draft);
                FinishAlignment();
                return;
            }
            step = joining ? Step.Doorway : Step.Walking;
            tooSmall = small;
            trouble = (why ?? "The camera lost the room.") + (small ? " Walk more of the floor, or play small." : " Tap again.");
        }

        private void TurnOff()
        {
            refused = true;
            Close(false);
            if (tracker.Solo) tracker.EndTracking();
        }

        private void DrawOutline(bool on)
        {
            if (!on) { if (outline != null) outline.enabled = false; return; }
            if (outline == null)
            {
                outline = new GameObject("Walked floor").AddComponent<LineRenderer>();
                outline.transform.SetParent(transform, false);
                outline.material = new Material(Shader.Find("Sprites/Default"));
                outline.startColor = outline.endColor = new Color(0.75f, 0.55f, 1f);
                outline.widthMultiplier = 0.05f;
                outline.useWorldSpace = true;
            }
            outline.enabled = true;
            outline.positionCount = walk.Path.Count;
            for (int i = 0; i < walk.Path.Count; i++) outline.SetPosition(i, walk.OnFloor(walk.Path[i]));
        }

        private static void Show(GameObject thing, bool on) { if (thing.activeSelf != on) thing.SetActive(on); }
        private static void Set(Text text, string value) { if (text.text != value) text.text = value; }

        private void EditZone(Button action)
        {
            Camera cam = provider.Camera;
            if (!action.interactable || !provider.Tracking || cam == null || Showing ||
                client.Stopped || client.HostPaused || (step != Step.Walking && step != Step.Ready)) return;
            RoomZones zones = Zones;
            noticeUntil = 0f;
            if (action == undoDoor)
            {
                zones.Undo();
                if (step == Step.Walking) houseAcc.PruneRoomsAbove(zones.Count - 1);
            }
            else if (action == nextZone) zones.SetCurrentRoom((zones.Current + 1) % zones.Count);
            else if (action == tagRoom)
            {
                string nextTag = zones.CycleCurrentRoomTag();
                Set(zoneHint, "Room tag: " + RoomZones.ShortTagLabel(nextTag) + ".");
                noticeUntil = Time.unscaledTime + 2.5f;
            }
            else
            {
                bool added = zones.AddDoor(seen, cam.transform.position, RoomWalk.Ahead(cam.transform));
                Set(zoneHint, added ? "Door marked. Walk into the new room." : "Door already marked. Walk through to switch rooms.");
                noticeUntil = Time.unscaledTime + 3f;
            }
        }

        private bool framing;
        private readonly CrowGuide guide = new CrowGuide();
        private readonly Image[] brackets = new Image[8];
        private GameObject guidePage;
        private Button alignTv, confirmGuide, backGuide;
        private Text guideHint;

        private void BuildGuide(Font bold)
        {
            alignTv = Press(sheet.transform, "ALIGN TV BY HAND", bold, Ink, Color.white,
                .2f, 1.32f, .8f, 1.5f, () =>
                {
                    if (!Open || !CanCheckTv) return;
                    EndTv(null, 0);
                    trouble = null;
                    framing = true;
                    guide.Clear();
                    Show(sheet, false);
                    Show(guidePage, true);
                    confirmGuide.interactable = false;
                    backGuide.interactable = true;
                });
            guidePage = new GameObject("Match the crow", typeof(RectTransform));
            guidePage.transform.SetParent(canvas.transform, false);
            B4Ui.Anchor((RectTransform)guidePage.transform, 0, 0, 1, 1);
            var banner = new GameObject("Instructions").AddComponent<Image>();
            banner.transform.SetParent(guidePage.transform, false);
            banner.color = Ink;
            B4Ui.Anchor(banner.rectTransform, .04f, .78f, .96f, .88f);
            guideHint = B4Ui.MakeText(banner.transform, "Guide status", "", 38, bold, TextAnchor.MiddleCenter, Paper);
            PlayerCard.Fit(guideHint, 22);
            B4Ui.Anchor(guideHint.rectTransform, .035f, .05f, .965f, .95f);
            for (int i = 0; i < brackets.Length; i++)
            {
                var bar = new GameObject("Corner").AddComponent<Image>();
                bar.transform.SetParent(guidePage.transform, false);
                bar.raycastTarget = false;
                bar.gameObject.AddComponent<Outline>().effectDistance = new Vector2(2, -2);
                brackets[i] = bar;
                Show(bar.gameObject, false);
            }
            backGuide = Press(guidePage.transform, "BACK", bold, Ink, Color.white, .04f, .11f, .34f, .18f, StopGuide);
            confirmGuide = Press(guidePage.transform, "CONFIRM TV", bold, Green, Color.white,
                .37f, .11f, .96f, .18f, ConfirmGuide);
            Show(guidePage, false);
        }

        private void StopGuide()
        {
            framing = false;
            Show(guidePage, false);
            EndTv(null, 0);
        }

        private void ReadGuideDisplay()
        {
            var a = StartTvAttempt();
            tvHint = "Checking the TV picture…";
            client.AskTvMark((code, json) =>
            {
                if (!CurrentTv(a)) return;
                if (code != 200)
                {
                    EndTv(code == 404 ? "On the PC, set the scale and lock the picture. Leave this guide open." :
                        "Check the host connection. Retrying…");
                    return;
                }
                a.existing = TvSightings.TryRead(json, a.frame, null, false, out a.revision, out a.roomFromTv);
                if (!a.existing && (!a.registering || !RegistrationPhase(a.phase) ||
                    !TvSightings.TryRead(json, a.frame, null, true, out a.revision, out _)))
                {
                    EndTv(!a.registering ? "No TV mark yet. On the scanning phone, go BACK and tap I'M HERE at the original doorway." :
                        "Waiting for the scanning phone to register the TV in the lobby or PREP.");
                    return;
                }
                a.connection = JObject.Parse(json)["connection"]?.Value<string>();
                a.pending = false;
                guide.Clear();
            });
        }

        private bool GuidePose(out Matrix4x4 pose, out bool visible)
        {
            pose = Matrix4x4.identity;
            visible = false;
            if (tv == null || tv.pending || !CurrentTv(tv)) return false;
            if (!provider.Tracking || !tracker.FreshTvCamera(out long stamp))
                tvHint = "Camera tracking paused. Point at the floor or a corner first.";
            else if (!guide.Project(tv.camera, out pose))
                tvHint = "Hold the phone upright and level, facing the crow straight on.";
            else
            {
                visible = true;
                bool ready = guide.Steady(pose, stamp, Time.unscaledTime);
                tvHint = "Face the screen straight on. Move until all four corners match the crow picture. " +
                    (!ready ? "Hold still." : tv.existing ? "Confirm to line up this phone." : "Confirm to register the TV.");
                return ready;
            }
            guide.Clear();
            return false;
        }

        private void TickGuide()
        {
            float now = Time.unscaledTime;
            if (tv != null && (!CurrentTv(tv) || tv.pending && now - tv.began > 5f))
                EndTv("Camera or connection changed. Retrying…", .5f);
            if (tv == null && now >= nextTv)
            {
                if (tracker.TrackedCamera != null) ReadGuideDisplay();
                else tvHint = "Starting the camera…";
            }
            bool ready = GuidePose(out _, out bool visible);
            Set(guideHint, tvHint);
            confirmGuide.interactable = ready;
            backGuide.interactable = tv == null || !tv.pending || tv.revision == null;
            for (int i = 0; i < brackets.Length; ++i)
            {
                Image bar = brackets[i];
                Show(bar.gameObject, visible);
                if (!visible) continue;
                int corner = i / 2;
                RectTransform r = bar.rectTransform;
                r.anchorMin = r.anchorMax = guide.Corners[corner];
                r.pivot = new Vector2(corner & 1, corner >> 1);
                r.sizeDelta = i % 2 == 0 ? new Vector2(72, 8) : new Vector2(8, 72);
                r.anchoredPosition = Vector2.zero;
                bar.color = ready ? new Color(.25f, 1f, .7f) : Color.yellow;
            }
        }

        private void ConfirmGuide()
        {
            if (!framing || !GuidePose(out Matrix4x4 pose, out _)) return;
            var a = tv;
            a.pending = true;
            a.began = Time.unscaledTime;
            tvHint = "Confirming with the PC…";
            backGuide.interactable = confirmGuide.interactable = false;
            if (!a.existing)
            {
                // The host atomically checks the lock revision, socket, scan owner and fresh room pose.
                Matrix4x4 placement = tracker.Layers.ArFromRoom.inverse * pose;
                if (!TvSightings.Upright(placement)) { EndTv("Check the room alignment first."); return; }
                RegisterPicture(a, placement);
                return;
            }
            client.AskTvMark((code, json) =>
            {
                if (!CurrentTv(a)) return;
                if (code != 200 || Time.unscaledTime - a.began > .65f ||
                    !TvSightings.TryRead(json, a.frame, a.revision, false, out _, out Matrix4x4 at) ||
                    !TvSightings.Agrees(at, a.roomFromTv) || !tracker.FreshTvCamera(out _) ||
                    !guide.Project(a.camera, out Matrix4x4 latest) || !TvSightings.Agrees(latest, pose) ||
                    !RoomLayers.TryFromMark(pose, at, out Matrix4x4 found) ||
                    !tracker.SetLocalRoom(a.frame, found, .05f, 3f))
                {
                    EndTv("Picture or phone moved. Match the corners again.");
                    return;
                }
                tracker.ConfirmTv(client, a.revision, at);
                lockedDisplay = false;
                FinishAlignment();
                EndTv("TV aligned.", 4f);
            });
        }

        private void BuildZones(Font bold, Font plain)
        {
            var strip = new GameObject("Room zones").AddComponent<Image>();
            strip.transform.SetParent(sheet.transform, false);
            strip.color = Paper;
            B4Ui.Anchor(strip.rectTransform, 0f, 1.015f, 1f, 1.30f);
            zoneStrip = strip.gameObject;
            zoneHint = B4Ui.MakeText(strip.transform, "Door instructions", "", 31, plain, TextAnchor.MiddleLeft, Ink);
            PlayerCard.Fit(zoneHint, 18);
            B4Ui.Anchor(zoneHint.rectTransform, .04f, .60f, .96f, .97f);
            nextZone = Press(strip.transform, "TV ROOM", bold, Ink, Color.white, .04f, .08f, .28f, .58f, () => EditZone(nextZone));
            zoneLabel = nextZone.GetComponentInChildren<Text>();
            tagRoom = Press(strip.transform, "LIVING", plain, new Color(0.18f, 0.28f, 0.34f), Color.white, .30f, .08f, .50f, .58f, () => EditZone(tagRoom));
            tagLabel = tagRoom.GetComponentInChildren<Text>();
            addDoor = Press(strip.transform, "ADD DOOR", bold, Violet, Color.white, .52f, .08f, .78f, .58f, () => EditZone(addDoor));
            undoDoor = Press(strip.transform, "UNDO", plain, Faint, Color.white, .80f, .08f, .96f, .58f, () => EditZone(undoDoor));
            Show(zoneStrip, false);
        }

        private void Build()
        {
            var bold = Resources.Load<Font>("Badge/Roboto-Bold");
            var plain = Resources.Load<Font>("Badge/Roboto-Regular");
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("RoomSetupCanvas", 484, transform);
            launcher = Press(canvas.transform, "SCAN ROOM", bold, Violet, Color.white, 0.6f, 0.832f, 0.95f, 0.885f, () => Begin(false));   // where PAIR ROOM stands with a PC map
            launcherLabel = launcher.GetComponentInChildren<Text>();
            tvNotice = new GameObject("TV alignment status").AddComponent<Image>();
            tvNotice.transform.SetParent(canvas.transform, false);
            tvNotice.color = Paper;
            tvNotice.raycastTarget = false;
            B4Ui.Anchor(tvNotice.rectTransform, .04f, .818f, .58f, .88f);
            tvNoticeText = B4Ui.MakeText(tvNotice.transform, "TV hint", "", 31, bold, TextAnchor.MiddleCenter, Ink);
            tvNoticeText.raycastTarget = false;
            PlayerCard.Fit(tvNoticeText, 18);
            B4Ui.Anchor(tvNoticeText.rectTransform, .035f, .04f, .965f, .96f);
            Show(tvNotice.gameObject, false);

            var paper = new GameObject("Sheet").AddComponent<Image>();
            paper.transform.SetParent(canvas.transform, false);
            paper.color = Paper;
            B4Ui.Anchor(paper.rectTransform, 0.03f, 0.075f, 0.97f, 0.39f);
            sheet = paper.gameObject;
            BuildZones(bold, plain);
            title = Write("Title", bold, 50, Ink, 0.82f, 0.97f);
            words = Write("Words", plain, 38, Ink, 0.52f, 0.81f);
            hint = Write("Hint", bold, 32, Faint, 0.38f, 0.51f);
            go = Press(sheet.transform, "START", bold, Violet, Color.white, 0.04f, 0.17f, 0.96f, 0.36f, Go);
            goLabel = go.GetComponentInChildren<Text>();
            again = Press(sheet.transform, "TRY AGAIN", bold, Violet, Color.white, 0.04f, 0.17f, 0.96f, 0.36f, () => { opened = Time.unscaledTime; provider.Retry(); });
            done = Press(sheet.transform, "DONE", bold, Green, Color.white, 0.7f, 0.17f, 0.96f, 0.36f, () => Close(false));
            anew = Press(sheet.transform, "Line up again", plain, new Color(0f, 0f, 0f, 0.07f), Faint, 0.04f, 0.03f, 0.55f, 0.14f, LineUpAnew);
            off = Press(sheet.transform, "Play without the camera", plain, new Color(0f, 0f, 0f, 0.07f), Faint, 0.04f, 0.03f, 0.55f, 0.14f, TurnOff);
            rescan = Press(sheet.transform, "Scan again", plain, new Color(0f, 0f, 0f, 0.07f), Faint, 0.58f, 0.03f, 0.96f, 0.14f, () => Begin(true));
            small = Press(sheet.transform, "Play small", bold, Green, Color.white, 0.58f, 0.03f, 0.96f, 0.14f, () => Send(true));
            done.gameObject.SetActive(false);
            anew.gameObject.SetActive(false);
            sheet.SetActive(false);
            BuildGuide(bold);
            BuildPage(bold);
            launcher.gameObject.SetActive(false);
        }

        /// <summary>The whole screen for the picture, and nothing dark near it. ALL-STOP stays under it.</summary>
        private void BuildPage(Font bold)
        {
            var back = new GameObject("Mark page").AddComponent<Image>();
            back.transform.SetParent(canvas.transform, false);
            back.color = Color.white;
            B4Ui.Anchor(back.rectTransform, 0f, 0f, 1f, 1f);
            page = back.gameObject;
            mark = new GameObject("Mark").AddComponent<RawImage>();
            mark.transform.SetParent(page.transform, false);
            mark.raycastTarget = false;
            mark.rectTransform.anchorMin = mark.rectTransform.anchorMax = new Vector2(0.5f, 1f);
            Text tell = B4Ui.MakeText(page.transform, "Tell", "Turn this screen to your friend's camera, a hand away. Your own camera must still see the room.", 40, bold, TextAnchor.MiddleCenter, Ink);
            PlayerCard.Fit(tell, 18);
            B4Ui.Anchor(tell.rectTransform, 0.06f, 0.25f, 0.94f, 0.36f);
            pageHint = B4Ui.MakeText(page.transform, "Hint", "", 38, bold, TextAnchor.MiddleCenter, Violet);
            PlayerCard.Fit(pageHint, 18);
            B4Ui.Anchor(pageHint.rectTransform, 0.06f, 0.2f, 0.94f, 0.245f);
            Press(page.transform, "DONE", bold, Green, Color.white, 0.2f, 0.11f, 0.8f, 0.19f, () => ShowPage(false));
            page.SetActive(false);
        }

        private Text Write(string name, Font font, int size, Color color, float y0, float y1)
        {
            Text text = B4Ui.MakeText(sheet.transform, name, "", size, font, TextAnchor.MiddleLeft, color);
            PlayerCard.Fit(text, 18);
            B4Ui.Anchor(text.rectTransform, 0.04f, y0, 0.96f, y1);
            return text;
        }

        private static Button Press(Transform parent, string words, Font font, Color back, Color front, float x0, float y0, float x1, float y1, UnityEngine.Events.UnityAction act)
        {
            Button button = B4Ui.MakeButton(parent, words, words, font, back, x0, y0, x1, y1);
            Text label = button.GetComponentInChildren<Text>();
            label.color = front;
            PlayerCard.Fit(label, 18);
            button.onClick.AddListener(act);
            return button;
        }
    }
}
