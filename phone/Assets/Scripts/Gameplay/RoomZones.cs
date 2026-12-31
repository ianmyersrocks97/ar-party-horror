using System.Collections.Generic;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Local visibility zones in the phone's AR world. A marked threshold
    /// splits one zone without changing the shared room, origin or floor scan.</summary>
    public sealed class RoomZones
    {
        public const int MaxRooms = 12;
        public const float Margin = .22f;
        public static readonly string[] RoomTags = { "living_room", "hallway", "wet_room", "bedroom", "kitchen", "basement", "dining_room", "custom" };
        private static readonly string[] ShortTagLabels = { "LIVING", "HALL", "WET", "BED", "KITCHEN", "BASEMENT", "DINING", "CUSTOM" };
        struct Portal
        {
            public Vector2 centre, normal;
            public float halfWidth;
            public int parent;
            public float Side(Vector2 p) => Vector2.Dot(p - centre, normal);
            public float Across(Vector2 p) => Mathf.Abs(Vector2.Dot(p - centre, Vector2.Perpendicular(normal)));
        }

        // Each door opens a child zone. Zone zero is always the starting (TV) room.
        readonly List<Portal> doors = new List<Portal>(MaxRooms - 1);
        readonly Dictionary<int, string> roomTags = new Dictionary<int, string>();
        Vector2 previous;
        bool havePosition;
        int entering = -1;
        public int Current { get; private set; }
        public int Count => doors.Count + 1;

        public string GetRoomTag(int roomId) =>
            roomTags.TryGetValue(roomId, out string tag) && !string.IsNullOrEmpty(tag) ? tag : (roomId == 0 ? "living_room" : "custom");

        public void SetRoomTag(int roomId, string tag)
        {
            if (roomId < 0 || roomId >= MaxRooms || string.IsNullOrEmpty(tag)) return;
            roomTags[roomId] = tag;
        }

        public string CycleCurrentRoomTag()
        {
            string cur = GetRoomTag(Current);
            int idx = System.Array.IndexOf(RoomTags, cur);
            string next = RoomTags[(idx + 1) % RoomTags.Length];
            SetRoomTag(Current, next);
            return next;
        }

        public static string ShortTagLabel(string tag)
        {
            int idx = System.Array.IndexOf(RoomTags, tag);
            return idx >= 0 ? ShortTagLabels[idx] : "CUSTOM";
        }

        public List<HousePortalDto> ExportPortals(Matrix4x4 toRoom)
        {
            var list = new List<HousePortalDto>(doors.Count);
            for (int i = 0; i < doors.Count; i++)
            {
                Portal d = doors[i];
                Vector3 cLh = toRoom.MultiplyPoint3x4(new Vector3(d.centre.x, 0f, d.centre.y));
                Vector3 nLh = toRoom.MultiplyVector(new Vector3(d.normal.x, 0f, d.normal.y));
                Vector2 cRh = HouseFloorPlan.UnityLhToRoomRhXZ(new Vector2(cLh.x, cLh.z));
                Vector2 nRh = HouseFloorPlan.UnityLhToRoomRhXZ(new Vector2(nLh.x, nLh.z)).normalized;
                list.Add(new HousePortalDto
                {
                    portalId = $"portal-{d.parent}-{i + 1}",
                    fromRoomId = d.parent,
                    toRoomId = i + 1,
                    center = cRh,
                    normal = nRh.sqrMagnitude > 1e-4f ? nRh : new Vector2(0f, -1f),
                    width = Mathf.Clamp(d.halfWidth * 2f, 0.4f, 6f),
                    height = 2.1f,
                });
            }
            return list;
        }

        public void ImportFromHouse(HouseFloorPlanData plan) => ImportFromHouse(plan, Matrix4x4.identity, false);

        public void ImportFromHouse(HouseFloorPlanData plan, Matrix4x4 arFromRoom, bool resetCurrentRoom = false)
        {
            if (plan == null) return;
            int prevRoom = Current;
            int prevCount = doors.Count;
            int prevEntering = entering;
            bool prevHavePos = havePosition;
            Vector2 prevPos = previous;
            doors.Clear();
            roomTags.Clear();
            if (plan.rooms != null)
            {
                for (int i = 0; i < plan.rooms.Count; i++)
                {
                    var r = plan.rooms[i];
                    if (r != null) SetRoomTag(r.id, r.tag);
                }
            }
            if (plan.portals != null)
            {
                for (int i = 0; i < plan.portals.Count && doors.Count < MaxRooms - 1; i++)
                {
                    var p = plan.portals[i];
                    if (p == null) continue;
                    Vector2 cLh = HouseFloorPlan.RoomRhToUnityLhXZ(p.center);
                    Vector2 nLh = HouseFloorPlan.RoomRhToUnityLhXZ(p.normal);
                    Vector3 cAr = arFromRoom.MultiplyPoint3x4(new Vector3(cLh.x, 0f, cLh.y));
                    Vector3 nAr = arFromRoom.MultiplyVector(new Vector3(nLh.x, 0f, nLh.y));
                    Vector2 nFlat = new Vector2(nAr.x, nAr.z);
                    doors.Add(new Portal
                    {
                        centre = new Vector2(cAr.x, cAr.z),
                        normal = nFlat.sqrMagnitude > 1e-4f ? nFlat.normalized : Vector2.up,
                        halfWidth = Mathf.Clamp(p.width * 0.5f, 0.25f, 3f),
                        parent = Mathf.Clamp(p.fromRoomId, 0, MaxRooms - 1),
                    });
                }
            }
            if (resetCurrentRoom)
            {
                SetCurrentRoom(0);
            }
            else
            {
                Current = Mathf.Clamp(prevRoom, 0, Count - 1);
                if (doors.Count == prevCount)
                {
                    havePosition = prevHavePos;
                    previous = prevPos;
                    entering = (prevEntering >= 0 && prevEntering < doors.Count) ? prevEntering : -1;
                }
                else
                {
                    entering = -1;
                    havePosition = false;
                }
            }
        }

        static Vector2 Flat(Vector3 p) => new Vector2(p.x, p.z);

        public bool InDoor(Vector3 point)
        {
            Vector2 p = Flat(point);
            foreach (var door in doors)
                if (Mathf.Abs(door.Side(p)) < .55f && door.Across(p) < door.halfWidth + .35f) return true;
            return false;
        }

        public void Reset()
        {
            doors.Clear();
            roomTags.Clear();
            SetCurrentRoom(0);
        }

        public void CopyFrom(RoomZones source)
        {
            if (source == this) return;
            doors.Clear();
            doors.AddRange(source.doors);
            roomTags.Clear();
            foreach (var kv in source.roomTags) roomTags[kv.Key] = kv.Value;
            SetCurrentRoom(source.Current);
            previous = source.previous;
            havePosition = source.havePosition;
            entering = source.entering;
        }

        public void SetCurrentRoom(int id)
        {
            if (id < 0 || id >= Count) return;
            Current = id;
            entering = -1;
            havePosition = false;
        }

        public void Undo()
        {
            if (doors.Count == 0) return;
            int last = doors.Count - 1;
            SetCurrentRoom(Current == Count - 1 ? doors[last].parent : Current);
            roomTags.Remove(last + 1);
            doors.RemoveAt(last);
        }

        // Only an explicit tap at the threshold creates a zone. A gap in an unfinished
        // wall, a mirror or the starting doorway must never create one by itself.
        public bool AddDoor(RoomScan scan, Vector3 eye, Vector3 forward)
        {
            Vector2 at = Flat(eye), facing = Flat(forward).normalized;
            if (Count >= MaxRooms || facing.sqrMagnitude < .9f) return false;
            var chosen = new Portal { centre = at, normal = facing, parent = Current, halfWidth = .55f };
            float nearest = .5f * .5f;
            if (scan != null)
            {
                foreach (Doorway d in scan.doors)
                {
                    Vector2 centre = Flat(d.centre), normal = Flat(d.into).normalized;
                    float distance = (at - centre).sqrMagnitude;
                    float agreement = Vector2.Dot(facing, normal);
                    if (distance > nearest || Mathf.Abs(agreement) < .8f) continue;
                    nearest = distance;
                    chosen.centre = centre;
                    chosen.normal = agreement < 0f ? -normal : normal;
                    chosen.halfWidth = Mathf.Clamp(d.width, DoorwayFinder.MinWidth, DoorwayFinder.MaxWidth) * .5f;
                }
            }
            foreach (var d in doors)
                if ((d.centre - chosen.centre).sqrMagnitude < .65f * .65f) return false;
            doors.Add(chosen);
            // Marking at the doorway counts as reaching it, not yet stepping through.
            entering = doors.Count - 1;
            previous = at;
            havePosition = true;
            return true;
        }

        // Use the two sides of the nearest marked threshold, independent of the
        // camera. A hallway can double back into another room behind the first
        // door's plane, so a single infinite split at the TV room is insufficient.
        public int At(Vector3 worldPoint)
        {
            Vector2 point = Flat(worldPoint);
            int zone = 0;
            float nearest = float.PositiveInfinity;
            for (int i = 0; i < doors.Count; i++)
            {
                Portal d = doors[i];
                float distance = (point - d.centre).sqrMagnitude;
                if (distance >= nearest) continue;
                nearest = distance;
                zone = d.Side(point) > 0f ? i + 1 : d.parent;
            }
            return zone;
        }

        // Keep confirmed portals when ARCore loses sight of a gap. Never infer a
        // crossing from a new sighting or a jump in camera position.
        public void Tick(RoomScan scan, Vector3 eye)
        {
            Vector2 at = Flat(eye), from = previous;
            previous = at;
            if (!havePosition || (at - from).sqrMagnitude > 1.5f * 1.5f)
            {
                havePosition = true;
                entering = -1;
                return;
            }
            for (int i = 0; i < doors.Count; i++)
            {
                Portal door = doors[i];
                bool leaving = i + 1 == Current;
                if (!leaving && door.parent != Current) continue;
                float sign = leaving ? -1f : 1f;
                float before = sign * door.Side(from), now = sign * door.Side(at);
                if (before <= 0f && now > 0f)
                {
                    Vector2 crossing = Vector2.Lerp(from, at, -before / (now - before));
                    if (door.Across(crossing) <= door.halfWidth + .08f) entering = i;
                }
                if (entering != i) continue;
                if (now < -Margin || door.Across(at) > door.halfWidth + .3f) entering = -1;
                else if (now >= Margin)
                {
                    Current = leaving ? door.parent : i + 1;
                    entering = -1;
                    return;
                }
            }
        }
    }
}
