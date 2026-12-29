using System.Collections.Generic;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>A free piece of real wall that something hangs in.</summary>
    public sealed class WallMount
    {
        public Vector3 at, inward;
        public Quaternion Facing => Quaternion.LookRotation(inward);
    }

    /// <summary>Hands out free pieces of wall, so that nothing hangs in the air, on a window, or on something else.</summary>
    public static class WallMounts
    {
        /// <summary>Shorter pieces of wall are open doors, frames and the sides of furniture.</summary>
        public const float LeastWall = 1f;
        public const float Height = 1.2f, MaxMeters = 2.6f, Gap = 0.08f, Between = 0.34f;   // room for a door to swing
        /// <summary>What this phone knows of the room; the same object for as long as the app runs.</summary>
        public static RoomScan Room;
        private static readonly List<WallMount> Taken = new List<WallMount>();

        public static void Release(WallMount mount) { Taken.Remove(mount); }

        /// <summary>The nearest free wall to a place on the floor. The place is floor somebody walked on, so it is surely inside.</summary>
        public static bool TryTake(Vector3 floor, Vector2 half, out WallMount mount, float most = MaxMeters, WallCabinet owner = null)
        {
            mount = null;
            if (Room == null) return false;
            float best = most, y = (Room.hasFloor ? Room.floorY : floor.y) + Height;   // the place may be a table
            Vector3 at = default, inward = default;
            foreach (WallPanel wall in Room.walls)
            {
                if (wall.fresh || !Side(wall, floor, out Vector3 n, out float off) || off > most) continue;
                Vector3 along = Flat(wall.b - wall.a);
                float length = along.magnitude, reach = length * 0.5f - half.x - 0.05f;
                if (reach < 0f || length < LeastWall) continue;
                if (wall.top > wall.bottom && (wall.top < y - half.y || wall.bottom > y + half.y)) continue;   // the front of a counter, or a board above a door
                along /= length;
                Vector3 middle = Flat(wall.a + wall.b) * 0.5f, foot = Flat(floor) - n * off;
                float want = Mathf.Clamp(Vector3.Dot(foot - middle, along), -reach, reach);
                for (int step = 0; step < 60; step++)
                {
                    float x = want + (step + 1) / 2 * 0.1f * (step % 2 == 0 ? 1f : -1f);
                    if (Mathf.Abs(x) > reach + 0.001f) continue;
                    Vector3 here = middle + along * x;
                    float away = (here - Flat(floor)).magnitude;
                    if (away >= best) continue;
                    here.y = y;
                    if (ThingBody.Tracker && ThingBody.Tracker.Zones.InDoor(here)) continue;
                    if (!Free(here, n, half) || WallCabinet.Near(here, .68f, owner) ||
                        !RoomMemory.Bare(Room, here, n, half + Vector2.one * Gap)) continue;
                    // On the far side of another wall is another room.
                    Vector3 front = here + n * 0.3f;
                    if ((WallGuard.Pull(Room.walls, floor, front, 0.05f) - front).sqrMagnitude > 0.01f) continue;
                    best = away;
                    at = here;
                    inward = n;
                    break;
                }
            }
            if (best >= most) return false;
            mount = new WallMount { at = at, inward = inward };
            Taken.Add(mount);
            return true;
        }

        /// <summary>The wall is corrected by a few centimetres now and then; what hangs in it glides along. A wall that is gone changes nothing.</summary>
        public static void Follow(WallMount mount, float dt)
        {
            if (Room == null) return;
            foreach (WallPanel wall in Room.walls)
            {
                if (wall.fresh || Flat(wall.b - wall.a).sqrMagnitude < LeastWall * LeastWall) continue;
                Vector3 n = Vector3.Cross(Flat(wall.b - wall.a), Vector3.up).normalized;
                if (Vector3.Dot(n, mount.inward) < 0f) n = -n;
                if (wall.inward != Vector3.zero && Vector3.Dot(n, wall.inward) <= 0f) continue;
                float off = Vector3.Dot(Flat(wall.a - mount.at), n), length = Flat(wall.b - wall.a).magnitude;
                float part = Vector3.Dot(Flat(mount.at - wall.a), Flat(wall.b - wall.a) / length);
                if (Vector3.Dot(n, mount.inward) < 0.94f || Mathf.Abs(off) > 0.3f || part < -0.3f || part > length + 0.3f) continue;
                float k = 1f - Mathf.Exp(-dt * 3f);
                mount.at += n * (off * k);
                mount.inward = Vector3.Slerp(mount.inward, n, k).normalized;
                return;
            }
        }

        internal static bool Free(Vector3 at, Vector3 inward, Vector2 half)
        {
            foreach (WallMount other in Taken)
            {
                Vector3 way = other.at - at;
                if (Vector3.Dot(other.inward, inward) > 0.7f && Mathf.Abs(Vector3.Dot(way, inward)) < 0.6f && Flat(way).magnitude < half.x * 2f + Between) return false;
            }
            return true;
        }

        private static bool Side(WallPanel wall, Vector3 inside, out Vector3 n, out float off)
        {
            n = Vector3.Cross(Flat(wall.b - wall.a), Vector3.up).normalized;
            off = Vector3.Dot(Flat(inside - wall.a), n);
            if (off < 0f) { off = -off; n = -n; }
            return off > 0.1f && (wall.inward == Vector3.zero || Vector3.Dot(wall.inward, n) > 0f);
        }

        private static Vector3 Flat(Vector3 v) => new Vector3(v.x, 0f, v.z);

        // The pivot is at the cabinet opening. Its back is Deep behind that point,
        // regardless of yaw. The trim extends 3 cm to each side and 5.5 cm forward.
        public const float Clearance = .02f;
        const float Setback = WallCabinet.Deep + Clearance;

        /// <summary>Keep a floor cabinet on the walked side of the wall, looking into the room.</summary>
        public static bool TryStand(Vector3 inside, ref Vector3 pivot, ref Vector3 front, WallCabinet owner = null)
        {
            front = Flat(front).normalized;
            if (front == Vector3.zero) front = Vector3.forward;
            var scan = Room;
            float nearest = .22f;
            Vector3 wanted = pivot, normal = front;
            if (scan != null)
            {
                foreach (var wall in scan.walls)
                {
                    if (wall.fresh || !Side(wall, inside, out Vector3 n, out _) || Vector3.Dot(n, front) < .7f) continue;
                    Vector3 tangent = Flat(wall.b - wall.a);
                    float length = tangent.magnitude;
                    if (length < LeastWall) continue;
                    float along = Vector3.Dot(pivot - wall.a, tangent / length);
                    if (along < .3f || length - along < .3f) continue;
                    float shift = Setback - Vector3.Dot(pivot - wall.a, n);
                    if (Mathf.Abs(shift) >= nearest) continue;
                    Vector3 face = pivot + n * shift;
                    float height = face.y + WallCabinet.StandHeight;
                    if (wall.top > wall.bottom && (wall.top < height - .32f || wall.bottom > height + .32f)) continue;
                    nearest = Mathf.Abs(shift);
                    wanted = face;
                    normal = n;
                }
            }
            Vector3 right = Vector3.Cross(Vector3.up, normal);
            // Along the wall first, then farther into the room. Host interaction
            // nodes stay where they are. Never move a box through a divider.
            for (int row = 0; row < 3; row++)
            for (int i = 0; i < 5; i++)
            {
                float across = i == 0 ? 0 : (i < 3 ? .35f : .76f) * (i % 2 == 1 ? 1 : -1);
                Vector3 at = wanted + right * across + normal * (row == 0 ? 0f : row == 1 ? .36f : .76f);
                if (WallCabinet.Near(at, .72f, owner)) continue;
                if (scan != null && !StandFits(scan, inside, right, normal, ref at)) continue;
                pivot = at;
                front = normal;
                return true;
            }
            return false;
        }

        static bool StandFits(RoomScan scan, Vector3 inside, Vector3 right, Vector3 n, ref Vector3 pivot)
        {
            Vector3 centre = pivot - n * .1225f;
            if (ThingBody.Tracker && ThingBody.Tracker.Zones.InDoor(centre)) return false;
            // Reject the far side of an intervening wall, even if there is enough space there.
            if ((WallGuard.Pull(scan.walls, inside, centre, 0f) - centre).sqrMagnitude > .0001f) return false;
            foreach (var wall in scan.walls)
                if (CasePlinth.Cuts(wall.a - centre, wall.b - centre, right, n, .28f, .188f)) return false;
            foreach (var top in scan.tops)
                if (CasePlinth.Overlaps(top, centre, right, n, .28f, .188f)) return false;
            foreach (var low in scan.lowObstacles)
                if (CasePlinth.Overlaps(low, centre, right, n, .28f, .188f)) return false;
            foreach (var door in scan.doors)
                if (Flat(centre - door.centre).magnitude < door.width * .5f + .35f) return false;
            if (!RoomMemory.Bare(scan, centre + Vector3.up * WallCabinet.StandHeight, n, new Vector2(.32f, .36f))) return false;

            // Use one local floor patch under all four feet. A distant lower floor,
            // a tabletop or an incomplete scan must not drag the cabinet vertically.
            if (!scan.hasFloor) return true;
            Vector3 side = right * .22f, back = pivot - n * (WallCabinet.Deep - .01f);
            float y = float.NegativeInfinity;
            foreach (var floor in scan.floors)
            {
                if (floor.Length < 3 || Mathf.Abs(floor[0].y - scan.floorY) > .15f || floor[0].y <= y) continue;
                if (CasePlinth.Inside(floor, pivot - side) && CasePlinth.Inside(floor, pivot + side) &&
                    CasePlinth.Inside(floor, back - side) && CasePlinth.Inside(floor, back + side)) y = floor[0].y;
            }
            if (!float.IsNegativeInfinity(y)) pivot.y = y;
            return true;
        }

        private static readonly int At = Shader.PropertyToID("_WallAt"), N = Shader.PropertyToID("_WallN"),
            X = Shader.PropertyToID("_WallX"), Y = Shader.PropertyToID("_WallY");

        /// <summary>Cuts a material off at the wall. With an opening it is also seen behind the wall, through that opening only.</summary>
        public static void Cut(Material material, Vector3 at, Vector3 inward, Vector2 opening = default)
        {
            Vector3 right = Vector3.Cross(Vector3.up, -inward);
            material.EnableKeyword("HAUNT_WALL");
            material.SetVector(At, new Vector4(at.x, at.y, at.z, opening == default ? 1f : 2f));
            material.SetVector(N, inward);
            material.SetVector(X, new Vector4(right.x, right.y, right.z, opening.x));
            material.SetVector(Y, new Vector4(0f, 1f, 0f, opening.y));
        }

        public static void Uncut(Material material) { material.DisableKeyword("HAUNT_WALL"); }
    }

    /// <summary>
    /// A small old cupboard sunk 30 cm into a real wall, only its frame standing out. Light leaks from it; it opens when somebody comes
    /// close and shows what is inside; only then is that object loaded, and it goes back to the pool when the door shuts. Without a wall
    /// near by the same cupboard stands on the floor.
    /// </summary>
    public sealed class WallCabinet : MonoBehaviour
    {
        public const string ShaderName = "Hidden/Haunt/Cabinet";
        public const float OpenMeters = 2f, Deep = 0.3f, StandHeight = 1.16f;   // high enough to look into without bending
        public static readonly Vector2 Half = new Vector2(0.24f, 0.28f);
        private const float Board = 0.022f, Rim = 0.045f;
        private static readonly int LampId = Shader.PropertyToID("_Lamp"), SeedId = Shader.PropertyToID("_Seed");
        private static Mesh body, door, foot;

        private Material wood, paint, halo;
        private Transform hinge, model, stand;
        private GameObject shade;
        private string slug;
        private float open;
        private bool heard;

        /// <summary>The host has not said yet what is in it: the door waits.</summary>
        public bool Locked;
        /// <summary>It was searched: the door stays open, so everybody sees that.</summary>
        public bool Searched;
        /// <summary>The player stands before it and looks at it.</summary>
        public bool Faced { get; private set; }
        public bool Shows => model != null;

        public WallMount Mount { get; private set; }
        public bool Placed { get; private set; }
        // Some cabinets stand on feet away from their designated wall or play spot.
        static readonly List<WallCabinet> Active = new List<WallCabinet>();

        internal static bool Near(Vector3 point, float distance, WallCabinet except = null)
        {
            foreach (var cabinet in Active)
            {
                if (!cabinet || cabinet == except || !cabinet.isActiveAndEnabled) continue;
                var delta = cabinet.transform.position - point;
                delta.y = 0f;
                if (delta.sqrMagnitude < distance * distance) return true;
            }
            return false;
        }
        public float Opened => open;
        // HUD text can be drawn over another cabinet even when the depth buffer hides the item.
        public bool BehindCabinet(Vector3 eye)
        {
            Vector3 ray = transform.position - eye;
            foreach (var other in Active)
            {
                if (!other || other == this || !other.isActiveAndEnabled) continue;
                Transform otherPose = other.transform;
                Vector3 from = otherPose.InverseTransformPoint(eye);
                Vector3 dir = otherPose.InverseTransformDirection(ray);
                var solid = new Bounds(Vector3.back * (Deep * .5f), new Vector3(.54f, .62f, Deep));
                if (solid.IntersectRay(new Ray(from, dir), out float hit) && hit < ray.magnitude) return true;
            }
            return false;
        }
        public Vector3 ItemAt => model != null ? model.position : transform.TransformPoint(0f, 0f, -Deep * 0.48f);
        public Vector3 Top => transform.position + Vector3.up * (Half.y + 0.1f) + transform.forward * 0.08f;

        public static WallCabinet Make(Transform parent, string slug)
        {
            var cabinet = new GameObject("Wall cabinet").AddComponent<WallCabinet>();
            cabinet.transform.SetParent(parent, false);
            cabinet.slug = slug;
            cabinet.Build();
            return cabinet;
        }

        private void Build()
        {
            Shader shader = Shader.Find(ShaderName);
            if (shader == null) { Debug.LogWarning("[WallCabinet] " + ShaderName + " is not in the build."); return; }
            wood = new Material(shader) { name = "Cabinet" };
            wood.SetFloat(SeedId, (GetInstanceID() & 1023) / 64f);
            if (body == null) { body = BodyMesh(); door = DoorMesh(); foot = FootMesh(); }
            Part("Body", body);
            hinge = Part("Door", door);
            hinge.localPosition = new Vector3(-Half.x + Rim * 0.6f, 0f, 0.03f);
            stand = Part("Foot", foot);

        }

        /// <summary>Another object, or null for none.</summary>
        public void Put(string next)
        {
            if (next == slug) return;
            Clear();
            slug = next;
        }

        private void Clear()
        {
            if (model == null) return;
            Things.GiveBack(slug, model.gameObject);
            model = null;
            RoomHauntEffects.Release(paint);
            paint = null;
        }

        /// <summary>Sets the object on the bottom board.</summary>
        private void Stock()
        {
            GameObject made = Things.Borrow(slug, transform);
            if (made == null) { slug = null; return; }
            model = made.transform;
            paint = new Material(made.GetComponentInChildren<MeshRenderer>().sharedMaterial);
            foreach (var part in made.GetComponentsInChildren<MeshRenderer>()) part.sharedMaterial = paint;
            Vector3 size = made.GetComponentInChildren<MeshFilter>().sharedMesh.bounds.size;
            bool lying = size.y < 0.35f * Mathf.Min(1f, Mathf.Max(size.x, size.z)), edge = !lying && size.x < 0.35f * size.z;
            // Flat things lean against the back so their face is seen, like in Things.Icon.
            model.localRotation = Quaternion.Euler(lying ? 65f : 0f, 0f, 0f) * Quaternion.Euler(0f, edge ? -70f : 15f, 0f);
            Bounds box = Reach();
            float scale = Mathf.Min((Half.x - Board) * 1.75f / box.size.x, (Half.y - Board) * 1.75f / box.size.y, (Deep - 0.04f) / box.size.z);
            model.localScale = Vector3.one * scale;
            box = Reach();
            model.localPosition = new Vector3(-box.center.x, -Half.y + Board - box.min.y, -Deep * 0.48f - box.center.z);
            Cut(paint);
        }

        /// <summary>The item's box as it is turned, in the cabinet's own space, with the item's middle at zero.</summary>
        private Bounds Reach()
        {
            var box = new Bounds();
            bool any = false;
            model.localPosition = Vector3.zero;
            foreach (var part in model.GetComponentsInChildren<MeshFilter>())
            {
                Matrix4x4 to = transform.worldToLocalMatrix * part.transform.localToWorldMatrix;
                Bounds own = part.sharedMesh.bounds;
                for (int i = 0; i < 8; i++)
                {
                    var side = new Vector3((i & 1) * 2 - 1, (i & 2) - 1, (i & 4) / 2 - 1);
                    Vector3 corner = to.MultiplyPoint3x4(own.center + Vector3.Scale(own.extents, side));
                    if (!any) { box = new Bounds(corner, Vector3.zero); any = true; }
                    else box.Encapsulate(corner);
                }
            }
            return box;
        }

        private Transform Part(string name, Mesh mesh)
        {
            var part = new GameObject(name);
            part.transform.SetParent(transform, false);
            part.layer = 2;   // Ignore Raycast
            part.AddComponent<MeshFilter>().sharedMesh = mesh;
            RoomHauntEffects.Dress(part.AddComponent<MeshRenderer>(), wood);
            return part.transform;
        }

        /// <summary>Hangs in a wall, or stands on the floor facing <paramref name="front"/>.</summary>
        public void Hang(WallMount mount, Vector3 floor, Vector3 front)
        {
            Mount = mount;
            if (!Placed) Active.Add(this);
            Placed = true;
            if (mount != null) transform.SetPositionAndRotation(mount.at, mount.Facing);
            else
            {
                front.y = 0f;
                transform.SetPositionAndRotation(floor + Vector3.up * StandHeight, Quaternion.LookRotation(front.sqrMagnitude < 0.01f ? Vector3.forward : front));
            }
            if (wood == null) return;
            stand.gameObject.SetActive(mount == null);
            Cut(wood);
            if (paint != null) Cut(paint);
            ShowShade();
        }

        private void Cut(Material material)
        {
            if (Mount != null) WallMounts.Cut(material, Mount.at, Mount.inward, Half);
            else WallMounts.Uncut(material);
        }

        /// <summary>The soft dark edge every solid thing leaves on a wall. Without it the cupboard looks stuck on.</summary>
        private void ShowShade()
        {
            if (Mount == null) { if (shade != null) shade.SetActive(false); return; }
            if (shade == null)
            {
                halo = RoomHauntEffects.NewMaterial(RoomHauntEffects.SurfaceShader);
                if (halo == null) return;
                halo.SetFloat("_Mode", 6f);
                halo.SetFloat("_Level", 1f);
                shade = GameObject.CreatePrimitive(PrimitiveType.Quad);
                shade.name = "Shade";
                RoomHauntEffects.Release(shade.GetComponent<Collider>());
                RoomHauntEffects.Dress(shade.GetComponent<MeshRenderer>(), halo);
                shade.transform.SetParent(transform, false);
                shade.transform.localPosition = new Vector3(0f, -0.02f, 0.004f);
                shade.transform.localRotation = Quaternion.Euler(0f, 180f, 0f);
                shade.transform.localScale = new Vector3(Half.x * 2f + 0.24f, Half.y * 2f + 0.24f, 1f);
            }
            shade.SetActive(true);
        }

        /// <summary>Opens for somebody who is near and looks that way; closes again when they have gone.</summary>
        public void Step(Vector3 eye, Vector3 forward, float dt)
        {
            if (wood == null) return;
            float away = Vector3.ProjectOnPlane(eye - transform.position, Vector3.up).magnitude;
            Faced = away < OpenMeters && Vector3.Dot(eye - transform.position, transform.forward) > 0f &&
                Vector3.Angle(forward, transform.position - eye) < 35f;
            bool wanted = Locked ? false : Searched || (open > 0f ? away < OpenMeters + 0.8f : Faced);
            open = Mathf.MoveTowards(open, wanted ? 1f : 0f, dt / 1.4f);
            if (wanted && !heard) HauntSounds.Play("creak", 0.6f, transform.position);
            heard = wanted;
            hinge.localRotation = Quaternion.Euler(0f, -112f * Mathf.SmoothStep(0f, 1f, open), 0f);   // towards the player
            Vector3 lamp = transform.TransformPoint(new Vector3(0f, Half.y * 0.55f, -Deep * 0.35f));
            wood.SetVector(LampId, new Vector4(lamp.x, lamp.y, lamp.z, 0.55f + 0.6f * open));
            // Nothing is there before somebody opens, and nothing stays when nobody is near.
            if (open <= 0f || away > OpenMeters + 2f) Clear();
            else if (model == null && slug != null && Things.Fetch(slug)) Stock();
        }

        private void OnDestroy()
        {
            Active.Remove(this);
            Clear();
            RoomHauntEffects.Release(wood);
            RoomHauntEffects.Release(paint);
            RoomHauntEffects.Release(halo);
        }

        // ------------------------------------------------------------------ carpentry. +z looks into the room, the wall is at z = 0

        private sealed class Boards
        {
            private readonly List<Vector3> points = new List<Vector3>(), normals = new List<Vector3>();
            private readonly List<Color> colours = new List<Color>();
            private readonly List<int> triangles = new List<int>();

            public Boards Add(float x0, float y0, float z0, float x1, float y1, float z1, bool inside = false, bool metal = false)
            {
                Vector3 c = new Vector3(x0 + x1, y0 + y1, z0 + z1) * 0.5f, e = new Vector3(x1 - x0, y1 - y0, z1 - z0) * 0.5f;
                foreach (Vector3 n in new[] { Vector3.right, Vector3.left, Vector3.up, Vector3.down, Vector3.forward, Vector3.back })
                {
                    Vector3 u = new Vector3(n.y, n.z, n.x), v = Vector3.Cross(n, u);
                    int first = points.Count;
                    foreach (Vector2 k in new[] { new Vector2(-1, -1), new Vector2(1, -1), new Vector2(1, 1), new Vector2(-1, 1) })
                    {
                        points.Add(c + Vector3.Scale(e, n + u * k.x + v * k.y));
                        normals.Add(n);
                        colours.Add(new Color(inside ? 1f : 0f, metal ? 1f : 0f, 0f));
                    }
                    triangles.AddRange(new[] { first, first + 1, first + 2, first, first + 2, first + 3 });
                }
                return this;
            }

            public Mesh Mesh(string name)
            {
                var mesh = new Mesh { name = name };
                mesh.SetVertices(points);
                mesh.SetNormals(normals);
                mesh.SetColors(colours);
                mesh.SetTriangles(triangles, 0);
                mesh.RecalculateBounds();
                return mesh;
            }
        }

        private static Mesh BodyMesh()
        {
            float x = Half.x, y = Half.y, b = Board, r = Rim;
            return new Boards()
                .Add(-x, -y, -Deep, x, y, -Deep + b, true)
                .Add(-x, -y, -Deep, -x + b, y, 0f, true).Add(x - b, -y, -Deep, x, y, 0f, true)
                .Add(-x, -y, -Deep, x, -y + b, 0f, true).Add(-x, y - b, -Deep, x, y, 0f, true)
                // the frame stands 3 cm out of the wall and laps over the hole's edge
                .Add(-x - 0.02f, -y - 0.02f, -0.03f, -x - 0.02f + r, y + 0.02f, 0.03f).Add(x + 0.02f - r, -y - 0.02f, -0.03f, x + 0.02f, y + 0.02f, 0.03f)
                .Add(-x - 0.03f, y + 0.02f - r, -0.03f, x + 0.03f, y + 0.035f, 0.042f).Add(-x - 0.03f, -y - 0.035f, -0.03f, x + 0.03f, -y - 0.02f + r, 0.055f)
                .Mesh("Cabinet body");
        }

        private static Mesh DoorMesh()
        {
            float w = Half.x * 2f - Rim * 1.2f, h = Half.y - Rim * 0.6f, s = 0.05f;
            return new Boards()
                .Add(s, -h + s, 0.003f, w - s, h - s, 0.010f)
                .Add(0f, -h, 0f, s, h, 0.018f).Add(w - s, -h, 0f, w, h, 0.018f)
                .Add(s, -h, 0f, w - s, -h + s, 0.018f).Add(s, h - s, 0f, w - s, h, 0.018f)
                .Add(w - 0.035f, -0.03f, 0.018f, w - 0.015f, 0.03f, 0.036f, false, true)
                .Add(-0.006f, h * 0.55f, 0.004f, 0.03f, h * 0.55f + 0.05f, 0.022f, false, true)
                .Add(-0.006f, -h * 0.55f - 0.05f, 0.004f, 0.03f, -h * 0.55f, 0.022f, false, true)
                .Mesh("Cabinet door");
        }

        private static Mesh FootMesh()
        {
            float x = Half.x - 0.02f, y = -Half.y - 0.03f, floor = -StandHeight;
            return new Boards()
                .Add(-x, floor, -Deep + 0.01f, -x + 0.05f, y, -Deep + 0.06f).Add(x - 0.05f, floor, -Deep + 0.01f, x, y, -Deep + 0.06f)
                .Add(-x, floor, -0.05f, -x + 0.05f, y, 0f).Add(x - 0.05f, floor, -0.05f, x, y, 0f)
                .Mesh("Cabinet foot");
        }
    }
}
