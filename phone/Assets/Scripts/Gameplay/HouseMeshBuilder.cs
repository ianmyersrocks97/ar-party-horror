using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Procedural whole-house geometry builder operating in Unity left-handed room space (+Z into room).
    /// Subdivides walls (~0.45 m grid) for Stage 2-3 shader breathing, punches rectangular cutouts for
    /// openings/portals, enforces inward winding, and ear-clips room floors & ceilings.
    /// </summary>
    public static class HouseMeshBuilder
    {
        public const float DefaultSubdivMeters = 0.45f;

        /// <summary>Converts a PC wall-local scar coordinate [along, y, normalOffset] to Unity room space.</summary>
        public static bool TryWallLocalToUnityRoom(HouseWallDto wall, Vector3 localPos, out Vector3 roomPos, out Vector3 roomInward)
        {
            roomPos = Vector3.zero;
            roomInward = Vector3.forward;
            if (wall == null || wall.lengthMeters <= 0.01f) return false;

            Vector2 dirRh = wall.b - wall.a;
            float len = dirRh.magnitude;
            if (len <= 0.01f) return false;
            dirRh /= len;

            Vector2 inwardRh = wall.inward.sqrMagnitude > 1e-4f ? wall.inward.normalized : new Vector2(-dirRh.y, dirRh.x);
            float xRh = wall.a.x + dirRh.x * localPos.x + inwardRh.x * localPos.z;
            float zRh = wall.a.y + dirRh.y * localPos.x + inwardRh.y * localPos.z;

            roomPos = HouseFloorPlan.RoomRhToUnityLh(new Vector3(xRh, localPos.y, zRh));
            Vector2 inLh = HouseFloorPlan.RoomRhToUnityLhXZ(inwardRh).normalized;
            roomInward = new Vector3(inLh.x, 0f, inLh.y);
            return true;
        }

        public static Mesh BuildWallMesh(HouseWallDto wall, float subdivMeters = DefaultSubdivMeters)
        {
            var mesh = new Mesh { name = $"HouseWall_{wall?.wallIndex ?? 0}" };
            if (wall == null) return mesh;

            Vector2 aLh = HouseFloorPlan.RoomRhToUnityLhXZ(wall.a);
            Vector2 bLh = HouseFloorPlan.RoomRhToUnityLhXZ(wall.b);
            Vector2 run = bLh - aLh;
            float length = run.magnitude;
            float height = wall.topY - wall.bottomY;
            if (length < 0.05f || height < 0.1f) return mesh;

            Vector2 dir = run / length;
            Vector2 inwardLh = HouseFloorPlan.RoomRhToUnityLhXZ(wall.inward);
            if (inwardLh.sqrMagnitude < 1e-4f) inwardLh = new Vector2(-dir.y, dir.x);
            inwardLh.Normalize();
            Vector3 normal = new Vector3(inwardLh.x, 0f, inwardLh.y);

            float step = Mathf.Max(0.20f, subdivMeters);
            int cols = Mathf.Max(1, Mathf.CeilToInt(length / step));
            int rows = Mathf.Max(1, Mathf.CeilToInt(height / step));

            // Collect exact cut lines so rectangular cutouts never clip half-cells awkwardly.
            var uStops = BuildStops(0f, length, cols, wall.openings, isHorizontal: true, wall.bottomY, wall.topY);
            var vStops = BuildStops(wall.bottomY, wall.topY, rows, wall.openings, isHorizontal: false, wall.bottomY, wall.topY);

            var verts = new List<Vector3>();
            var norms = new List<Vector3>();
            var uvs = new List<Vector2>();
            var uv2s = new List<Vector2>();
            var tris = new List<int>();

            int uCount = uStops.Count;
            int vCount = vStops.Count;
            for (int r = 0; r < vCount; r++)
            {
                float y = vStops[r];
                float hRatio = Mathf.Clamp01((y - wall.bottomY) / height);
                for (int c = 0; c < uCount; c++)
                {
                    float u = uStops[c];
                    Vector2 p = aLh + dir * u;
                    verts.Add(new Vector3(p.x, y, p.y));
                    norms.Add(normal);
                    uvs.Add(new Vector2(u, y - wall.bottomY));
                    uv2s.Add(new Vector2(u / length, hRatio));
                }
            }

            // Winding check: determine which quad orientation produces a normal aligned with `normal`.
            Vector3 p00 = verts[0];
            Vector3 p10 = verts[1];
            Vector3 p01 = verts[uCount];
            bool flip = Vector3.Dot(Vector3.Cross(p10 - p00, p01 - p00), normal) < 0f;

            for (int r = 0; r < vCount - 1; r++)
            {
                float yMid = (vStops[r] + vStops[r + 1]) * 0.5f;
                for (int c = 0; c < uCount - 1; c++)
                {
                    float uMid = (uStops[c] + uStops[c + 1]) * 0.5f;
                    if (InsideAnyOpening(wall.openings, uMid, yMid)) continue;

                    int i00 = r * uCount + c;
                    int i10 = i00 + 1;
                    int i01 = i00 + uCount;
                    int i11 = i01 + 1;
                    if (flip)
                    {
                        tris.Add(i00); tris.Add(i01); tris.Add(i11);
                        tris.Add(i00); tris.Add(i11); tris.Add(i10);
                    }
                    else
                    {
                        tris.Add(i00); tris.Add(i11); tris.Add(i01);
                        tris.Add(i00); tris.Add(i10); tris.Add(i11);
                    }
                }
            }

            mesh.SetVertices(verts);
            mesh.SetNormals(norms);
            mesh.SetUVs(0, uvs);
            mesh.SetUVs(1, uv2s);
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateBounds();
            return mesh;
        }

        public static Mesh BuildFloorMesh(HouseRoomDto room) => BuildPolygonSlab(room, ceiling: false);
        public static Mesh BuildCeilingMesh(HouseRoomDto room) => BuildPolygonSlab(room, ceiling: true);

        public static Mesh BuildFalseDoorwayMesh(HousePortalDto portal, float floorY = 0f)
        {
            var mesh = new Mesh { name = $"FalseDoor_{portal?.portalId ?? "single"}" };
            if (portal == null) return mesh;

            Vector2 center = HouseFloorPlan.RoomRhToUnityLhXZ(portal.center);
            Vector2 n = HouseFloorPlan.RoomRhToUnityLhXZ(portal.normal);
            if (n.sqrMagnitude < 1e-4f) n = Vector2.up;
            n.Normalize();
            Vector2 t = new Vector2(-n.y, n.x);

            float hw = Mathf.Max(0.35f, portal.width * 0.5f);
            float h = Mathf.Max(1.8f, portal.height);
            Vector3 normal = new Vector3(n.x, 0f, n.y);
            Vector3 offset = normal * 0.01f;

            Vector3 p0 = new Vector3(center.x - t.x * hw, floorY, center.y - t.y * hw);
            Vector3 p1 = new Vector3(center.x + t.x * hw, floorY, center.y + t.y * hw);
            Vector3 p2 = new Vector3(center.x + t.x * hw, floorY + h, center.y + t.y * hw);
            Vector3 p3 = new Vector3(center.x - t.x * hw, floorY + h, center.y - t.y * hw);

            // Double-sided so the sealed false doorway renders cleanly from both adjacent rooms.
            mesh.SetVertices(new[]
            {
                p0 + offset, p1 + offset, p2 + offset, p3 + offset,
                p1 - offset, p0 - offset, p3 - offset, p2 - offset,
            });
            mesh.SetNormals(new[]
            {
                normal, normal, normal, normal,
                -normal, -normal, -normal, -normal,
            });
            var quadUv0 = new[]
            {
                new Vector2(0f, 0f), new Vector2(portal.width, 0f), new Vector2(portal.width, h), new Vector2(0f, h),
                new Vector2(0f, 0f), new Vector2(portal.width, 0f), new Vector2(portal.width, h), new Vector2(0f, h),
            };
            var quadUv1 = new[]
            {
                new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(1f, 1f), new Vector2(0f, 1f),
                new Vector2(0f, 0f), new Vector2(1f, 0f), new Vector2(1f, 1f), new Vector2(0f, 1f),
            };
            mesh.SetUVs(0, quadUv0);
            mesh.SetUVs(1, quadUv1);

            bool flipFront = Vector3.Dot(Vector3.Cross(p1 - p0, p3 - p0), normal) < 0f;
            var tris = new List<int>(12);
            if (flipFront) tris.AddRange(new[] { 0, 3, 2, 0, 2, 1, 4, 7, 6, 4, 6, 5 });
            else tris.AddRange(new[] { 0, 2, 3, 0, 1, 2, 4, 6, 7, 4, 5, 6 });
            mesh.SetTriangles(tris, 0);
            mesh.RecalculateBounds();
            return mesh;
        }

        private static Mesh BuildPolygonSlab(HouseRoomDto room, bool ceiling)
        {
            var mesh = new Mesh { name = $"House{(ceiling ? "Ceiling" : "Floor")}_{room?.id ?? 0}" };
            if (room == null || room.polygon == null || room.polygon.Count < 3) return mesh;

            float y = ceiling ? room.ceilingY : room.floorY;
            var poly = new List<Vector2>(room.polygon.Count);
            for (int i = 0; i < room.polygon.Count; i++)
                poly.Add(HouseFloorPlan.RoomRhToUnityLhXZ(room.polygon[i]));

            // Remove consecutive duplicate vertices and collinear points before triangulation.
            poly = CleanPolygon(poly);
            if (poly.Count < 3) return mesh;

            if (SignedArea(poly) < 0f) poly.Reverse();
            List<int> indices = EarClip(poly);
            if (indices.Count < (poly.Count - 2) * 3)
            {
                indices = FanTriangulate(poly.Count);
            }
            if (indices.Count < 3) return mesh;

            var verts = new List<Vector3>(poly.Count);
            var norms = new List<Vector3>(poly.Count);
            var uvs = new List<Vector2>(poly.Count);
            var uv2s = new List<Vector2>(poly.Count);
            Vector3 n = ceiling ? Vector3.down : Vector3.up;

            for (int i = 0; i < poly.Count; i++)
            {
                verts.Add(new Vector3(poly[i].x, y, poly[i].y));
                norms.Add(n);
                uvs.Add(poly[i]);
                uv2s.Add(new Vector2(0.5f, ceiling ? 1f : 0f));
            }

            // Verify first triangle normal matches target slab normal.
            Vector3 a = verts[indices[0]], b = verts[indices[1]], c = verts[indices[2]];
            if (Vector3.Dot(Vector3.Cross(b - a, c - a), n) < 0f)
            {
                for (int i = 0; i < indices.Count; i += 3)
                {
                    int tmp = indices[i + 1];
                    indices[i + 1] = indices[i + 2];
                    indices[i + 2] = tmp;
                }
            }

            mesh.SetVertices(verts);
            mesh.SetNormals(norms);
            mesh.SetUVs(0, uvs);
            mesh.SetUVs(1, uv2s);
            mesh.SetTriangles(indices, 0);
            mesh.RecalculateBounds();
            return mesh;
        }

        private static bool IsAperture(string kind) =>
            kind == "doorway" || kind == "door" || kind == "window";

        private static List<float> BuildStops(float min, float max, int segments, List<WallOpeningDto> openings, bool isHorizontal, float bottomY, float topY)
        {
            var stops = new List<float>(segments + 10);
            for (int i = 0; i <= segments; i++)
                stops.Add(Mathf.Lerp(min, max, (float)i / segments));

            if (openings != null)
            {
                for (int i = 0; i < openings.Count; i++)
                {
                    var op = openings[i];
                    if (op == null || !IsAperture(op.kind)) continue;
                    if (isHorizontal)
                    {
                        float a = Mathf.Clamp(op.offsetAlong - op.width * 0.5f, min, max);
                        float b = Mathf.Clamp(op.offsetAlong + op.width * 0.5f, min, max);
                        stops.Add(a);
                        stops.Add(b);
                    }
                    else
                    {
                        stops.Add(Mathf.Clamp(op.bottomY, bottomY, topY));
                        stops.Add(Mathf.Clamp(op.topY, bottomY, topY));
                    }
                }
            }

            stops.Sort();
            var dedup = new List<float>(stops.Count);
            for (int i = 0; i < stops.Count; i++)
                if (dedup.Count == 0 || stops[i] - dedup[dedup.Count - 1] > 0.01f)
                    dedup.Add(stops[i]);
            return dedup;
        }

        private static bool InsideAnyOpening(List<WallOpeningDto> openings, float uMid, float yMid)
        {
            if (openings == null) return false;
            for (int i = 0; i < openings.Count; i++)
            {
                var op = openings[i];
                if (op == null || !IsAperture(op.kind)) continue;
                float halfW = op.width * 0.5f;
                if (uMid > op.offsetAlong - halfW + 0.005f &&
                    uMid < op.offsetAlong + halfW - 0.005f &&
                    yMid > op.bottomY + 0.005f &&
                    yMid < op.topY - 0.005f)
                {
                    return true;
                }
            }
            return false;
        }

        private static List<Vector2> CleanPolygon(List<Vector2> input)
        {
            var dedup = new List<Vector2>(input.Count);
            for (int i = 0; i < input.Count; i++)
            {
                Vector2 p = input[i];
                if (dedup.Count == 0 || Vector2.Distance(p, dedup[dedup.Count - 1]) > 0.002f)
                    dedup.Add(p);
            }
            if (dedup.Count > 1 && Vector2.Distance(dedup[0], dedup[dedup.Count - 1]) <= 0.002f)
                dedup.RemoveAt(dedup.Count - 1);

            bool changed = true;
            while (changed && dedup.Count > 3)
            {
                changed = false;
                for (int i = 0; i < dedup.Count; i++)
                {
                    Vector2 a = dedup[(i + dedup.Count - 1) % dedup.Count];
                    Vector2 b = dedup[i];
                    Vector2 c = dedup[(i + 1) % dedup.Count];
                    if (Mathf.Abs(Cross2(b - a, c - b)) <= 1e-5f)
                    {
                        dedup.RemoveAt(i);
                        changed = true;
                        break;
                    }
                }
            }
            return dedup;
        }

        private static List<int> FanTriangulate(int count)
        {
            var outIdx = new List<int>(Mathf.Max(0, (count - 2) * 3));
            for (int i = 1; i < count - 1; i++)
            {
                outIdx.Add(0);
                outIdx.Add(i);
                outIdx.Add(i + 1);
            }
            return outIdx;
        }

        private static float SignedArea(List<Vector2> poly)
        {
            float sum = 0f;
            for (int i = 0, j = poly.Count - 1; i < poly.Count; j = i++)
                sum += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
            return sum * 0.5f;
        }

        private static List<int> EarClip(List<Vector2> poly)
        {
            var result = new List<int>();
            var remaining = new List<int>(poly.Count);
            for (int i = 0; i < poly.Count; i++) remaining.Add(i);

            int guard = poly.Count * poly.Count + 8;
            while (remaining.Count > 3 && guard-- > 0)
            {
                bool clipped = false;
                for (int i = 0; i < remaining.Count; i++)
                {
                    int prev = remaining[(i + remaining.Count - 1) % remaining.Count];
                    int curr = remaining[i];
                    int next = remaining[(i + 1) % remaining.Count];
                    Vector2 a = poly[prev], b = poly[curr], c = poly[next];
                    if (Cross2(b - a, c - a) <= 1e-6f) continue;

                    bool anyInside = false;
                    for (int k = 0; k < remaining.Count; k++)
                    {
                        int idx = remaining[k];
                        if (idx == prev || idx == curr || idx == next) continue;
                        if (PointInTriangle(poly[idx], a, b, c)) { anyInside = true; break; }
                    }
                    if (anyInside) continue;

                    result.Add(prev);
                    result.Add(curr);
                    result.Add(next);
                    remaining.RemoveAt(i);
                    clipped = true;
                    break;
                }
                if (!clipped) break;
            }
            if (remaining.Count == 3)
            {
                result.Add(remaining[0]);
                result.Add(remaining[1]);
                result.Add(remaining[2]);
            }
            return result;
        }

        private static float Cross2(Vector2 a, Vector2 b) => a.x * b.y - a.y * b.x;

        private static bool PointInTriangle(Vector2 p, Vector2 a, Vector2 b, Vector2 c)
        {
            float c1 = Cross2(b - a, p - a);
            float c2 = Cross2(c - b, p - b);
            float c3 = Cross2(a - c, p - c);
            return c1 >= -1e-6f && c2 >= -1e-6f && c3 >= -1e-6f;
        }
    }
}
