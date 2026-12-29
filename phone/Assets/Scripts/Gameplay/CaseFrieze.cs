using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    /// <summary>One chipped inlay on a settled, unused section of wall. No target, collider or interactions.</summary>
    public sealed class CaseFrieze : IDisposable
    {
        // Drawing coordinates are 3.5 cm per unit. Leave room for a rough outer edge.
        static readonly Vector2 Half = new Vector2(.48f, .27f);
        string current;
        Mesh mesh;
        Material material;
        bool high, mounted;
        public Vector3? LowAnchor => mounted && !high ? point : (Vector3?)null;
        Vector3 point, normal;
        float next;

        public void ClearAnchor() { mounted = false; next = 0; }

        public void Dispose()
        {
            RoomHauntEffects.Release(mesh);
            RoomHauntEffects.Release(material);
            current = null;
            mesh = null;
            material = null;
            ClearAnchor();
        }

        public void Draw(string scenario, RoomScan scan, Camera cam, Transform surface)
        {
            if (current != scenario)
            {
                Dispose();
                current = scenario;
                var shader = Resources.Load<Shader>("HauntTvKiosk");
                if (!shader || !shader.isSupported) return;
                mesh = Carve(scenario, out high);
                if (mesh) material = new Material(shader);
            }
            if (!mesh || !scan.hasFloor) return;
            Vector3 eye = cam.transform.position;
            if (Time.unscaledTime >= next)
            {
                next = Time.unscaledTime + .5f;
                Vector3? last = mounted ? point : (Vector3?)null;
                mounted = Place(scan, eye, high, out point, out normal, last);
                if (mounted) WallMounts.Cut(material, point, normal);
            }
            if (!mounted || !Visible(scan, eye, point, normal) ||
                surface && (surface.position - point).sqrMagnitude < 1.44f) return;
            var basis = Matrix4x4.TRS(point + normal * .008f, Quaternion.LookRotation(-normal), Vector3.one);
            Graphics.DrawMesh(mesh, basis, material, 2, cam, 0, null, ShadowCastingMode.Off, false, null, LightProbeUsage.Off, null);
        }

        public static bool Visible(RoomScan scan, Vector3 eye, Vector3 p, Vector3 n)
        {
            if (Vector3.Dot(eye - p, n) < .65f || (eye - p).sqrMagnitude > 25f) return false;
            var front = p + n * .25f;
            return (WallGuard.Pull(scan.walls, eye, front, .04f) - front).sqrMagnitude <= .01f;
        }

        public static bool Place(RoomScan scan, Vector3 eye, bool high, out Vector3 at, out Vector3 normal,
            Vector3? last = null)
        {
            at = normal = default;
            if (!scan.hasFloor) return false;
            float y = scan.floorY + (high ? 1.84f : .62f);
            if (scan.ceiling > 0f && y + Half.y >= scan.floorY + scan.ceiling) return false;
            float best = float.MaxValue;
            foreach (var wall in scan.walls)
            {
                if (wall.fresh || wall.bottom > y - Half.y || wall.top < y + Half.y) continue;
                Vector3 width = wall.b - wall.a;
                width.y = 0;
                if (width.magnitude < 1.5f) continue;
                var n = Vector3.Cross(width, Vector3.up).normalized;
                if (Vector3.Dot(wall.inward, n) < 0) n = -n;
                // Preserve the old point as a panel grows. Only a changed wall, door
                // or competing mount can displace paint. Walking changes visibility.
                for (int end = last.HasValue ? -1 : 0; end < 2; end++)
                {
                    var p = end == 0 ? wall.a + width.normalized * .64f : wall.b - width.normalized * .64f;
                    if (end == -1)
                    {
                        var prior = last.Value;
                        float along = Vector3.Dot(prior - wall.a, width.normalized);
                        if (along < Half.x || along > width.magnitude - Half.x ||
                            Mathf.Abs(Vector3.Dot(prior - wall.a, n)) > .08f) continue;
                        p = wall.a + width.normalized * along;
                    }
                    p.y = y;
                    float range = Vector3.Distance(eye, p);
                    float score = end == -1 ? -1 : range;
                    if (score >= best || !WallMounts.Free(p, n, Half) || !RoomMemory.Bare(scan, p, n, Half)) continue;
                    bool gap = false;
                    foreach (var door in scan.doors)
                    {
                        var delta = door.centre - p;
                        delta.y = 0;
                        if (delta.magnitude < door.width*.5f + Half.x + .15f) { gap = true; break; }
                    }
                    if (gap) continue;
                    if (end != -1 && !Visible(scan, eye, p, n)) continue;
                    best = score;
                    at = p;
                    normal = n;
                }
            }
            return best < float.MaxValue;
        }

        sealed class Inlay
        {
            readonly List<Vector3> vertices = new List<Vector3>();
            readonly List<Color32> colors = new List<Color32>();
            readonly List<int> indices = new List<int>();
            readonly Color pigment;
            public Inlay(int rgb)
            {
                pigment = new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);
            }

            // Each stroke has a light-catching bevel and a darker cut. Deterministic chips break the edge.
            public void Stroke(params int[] path)
            {
                for (int i = 2; i < path.Length; i += 2)
                {
                    var a = new Vector3(path[i-2], path[i-1], 0);
                    var b = new Vector3(path[i], path[i+1], 0);
                    int chips = Mathf.CeilToInt((b - a).magnitude / 1.6f);
                    Vector3 dir = (b - a).normalized;
                    Vector3 side = new Vector3(-dir.y, dir.x, 0);
                    for (int j = 0; j < chips; j++)
                    {
                        float rough = Mathf.Repeat(vertices.Count * .089f, 1);
                        Vector3 x = Vector3.Lerp(a, b, (float)j/chips) - dir * .025f;
                        Vector3 y = Vector3.Lerp(a, b, (float)(j+1)/chips) - dir * .055f;
                        Vector3 v = side * (.35f + rough * .15f);
                        Color hue = Color.Lerp(pigment, new Color(1,.92f,.7f), rough * .27f);
                        int start = vertices.Count;
                        Add(x-v, hue*.36f); Add(x+v, hue*.66f);
                        Add(y+v*.87f, hue*.55f); Add(y-v*.87f, hue*.28f);
                        Add((x+y)*.5f + side*.095f + Vector3.back*.09f, hue);
                        for (int k = 0; k < 4; k++)
                        {
                            indices.Add(start+k);
                            indices.Add(start+(k+1)%4);
                            indices.Add(start+4);
                        }
                    }
                }
            }

            public void Mirror(params int[] path)
            {
                Stroke(path);
                for (int i=0; i<path.Length; i+=2) path[i] = -path[i];
                Stroke(path);
            }

            public void Loop(int x, int y, int r)
            {
                Stroke(x-r,y, x-r+1,y+r-1, x,y+r, x+r-1,y+r-1, x+r,y, x+r-1,y-r+1, x,y-r, x-r+1,y-r+1, x-r,y);
            }

            void Add(Vector3 p, Color color)
            {
                color.a = 1;
                vertices.Add(p * .035f);
                colors.Add(color);
            }

            public Mesh Finish(string name)
            {
                var result = new Mesh {name = name};
                result.SetVertices(vertices);
                result.SetColors(colors);
                result.SetTriangles(indices, 0, true);
                return result;
            }
        }

        public static Mesh Carve(string scenario, out bool high)
        {
            high = true;
            Inlay art;
            switch (scenario)
            {
                case "minotaur":
                    art = new Inlay(0xefa452);
                    art.Mirror(0,-5,4,-1,4,1,8,2,11,6,10,1,6,-1,6,-4,3,-5);
                    art.Stroke(-2,3,2,3,2,0,-1,0,-1,-2);
                    return art.Finish("Horn maze");
                case "H6-01.dracula":
                    art = new Inlay(0xcd536c);
                    art.Mirror(0,-2,2,4,4,2,10,5,8,0,6,-4,3,-2,0,-5);
                    art.Mirror(4,2,5,-2);
                    return art.Finish("Folded bat");
                case "H3-01.the-queen":
                    art = new Inlay(0xe3a6ec);
                    art.Mirror(0,6,4,0,9,4,6,-3,0,-3);
                    art.Stroke(-6,-5,6,-5);
                    art.Loop(0,0,2);
                    return art.Finish("Crown");
                case "H10-01.talos":
                    high = false;
                    art = new Inlay(0xcf8756);
                    art.Loop(0,0,5);
                    art.Loop(0,0,2);
                    art.Mirror(5,3,10,3,9,-3,5,-3);
                    art.Mirror(7,1,7,-1);
                    return art.Finish("Bronze joint");
                case "H8-01.golem-wipe":
                    high = false;
                    art = new Inlay(0xd29471);
                    art.Stroke(-3,-5,-7,1,-5,1,-4,0,-5,5,-3,5,-2,1,-2,6,0,6,0,1,1,5,3,5,2,1,4,4,6,3,3,-5);
                    art.Stroke(0,-5,1,-3,-1,-2,1,0);
                    return art.Finish("Cracked clay hand");
                case "H4-03.drowned-seal":
                    high = false;
                    art = new Inlay(0x69b9bd);
                    art.Loop(0,4,2);
                    art.Stroke(0,2,0,-5);
                    art.Stroke(-4,1,4,1);
                    art.Mirror(0,-5,5,-3,8,0,5,0);
                    art.Mirror(8,0,8,-3);
                    return art.Finish("Sunken anchor");
                case "H0-03.humming-clown":
                    art = new Inlay(0xed8170);
                    art.Mirror(0,2,6,3,11,5);
                    art.Mirror(1,2,3,-4,6,3);
                    art.Mirror(7,3,9,0,11,5);
                    art.Stroke(1,-2,-2,-6);
                    return art.Finish("Torn pennants");
                case "H6-03.werewolf-restraint":
                    art = new Inlay(0xaccef1);
                    art.Stroke(-1,6,-5,5,-7,2,-6,-3,-2,-5,3,-4,-1,-2,-3,2,-1,6);
                    art.Stroke(3,4,1,-1);
                    art.Stroke(6,4,4,-2);
                    art.Stroke(9,3,7,-3);
                    return art.Finish("Clawed moon");
                case "H5-03.cerberus-gate":
                    high = false;
                    art = new Inlay(0xf09e62);
                    art.Mirror(0,5,3,2,3,-4);
                    art.Mirror(3,1,6,3,9,1,9,-4);
                    art.Stroke(-10,-5,10,-5);
                    art.Stroke(0,3,0,0);
                    return art.Finish("Triple arches");
                case "H9-02.fairy-vote":
                    art = new Inlay(0xaeddb7);
                    art.Mirror(0,1,6,5,10,4,7,0,3,-1,6,-4,3,-5,0,-2);
                    art.Mirror(0,3,2,6);
                    art.Stroke(0,3,0,-5);
                    art.Mirror(4,2,6,2);
                    return art.Finish("Moth");
                case "H5-01.demon-banish":
                    art = new Inlay(0xfc7542);
                    art.Stroke(-1,-5,-6,-2,-7,3,-4,1,-1,6,-1,3,2,4,4,0,7,2,6,-2,2,-5,3,-2,0,1,-2,-2,-1,-5);
                    return art.Finish("Split ember");
                case "H9-03.troll-toll":
                    high = false;
                    art = new Inlay(0xa2b590);
                    art.Stroke(-11,3,11,3);
                    art.Mirror(0,1,4,0,7,-3,7,-5);
                    art.Mirror(9,3,9,-4);
                    art.Mirror(3,3,3,5);
                    art.Mirror(6,3,6,5);
                    art.Stroke(-4,-4,3,-4);
                    return art.Finish("Bridge");
                case "H7-03.guardian-wakes":
                    art = new Inlay(0xafbea6);
                    art.Mirror(0,6,7,4,6,0,4,-3,0,-6);
                    art.Mirror(0,3,4,2,3,0,0,-3);
                    art.Stroke(0,3,0,-3);
                    return art.Finish("Stone shield");
                case "H8-03.high-water":
                    high = false;
                    art = new Inlay(0x71c4c1);
                    art.Stroke(-10,-3,-5,-4,0,-3,5,-4,10,-3);
                    art.Mirror(3,-3,6,4,7,6);
                    art.Mirror(4,0,9,2);
                    art.Stroke(0,-3,-1,5);
                    art.Stroke(0,0,2,2);
                    return art.Finish("Reeds");
                case "H1-02.lay-them-to-rest":
                    high = false;
                    art = new Inlay(0xac9882);
                    art.Stroke(-10,-4,-8,1,-4,2,-2,-1,-3,-4,-10,-4);
                    art.Stroke(-2,-4,0,0,5,1,9,-4,-2,-4);
                    art.Stroke(-3,3,0,6,4,3,1,2,-3,3);
                    return art.Finish("Broken stones");
                case "H9-01.name-and-wards":
                    art = new Inlay(0xc9bd70);
                    art.Stroke(-10,-4,-1,-1,7,4,10,3,8,1,3,1);
                    art.Stroke(-5,-2,-7,2,-6,5,-3,3,-2,-1);
                    art.Stroke(0,-1,5,-1,8,-4,5,-5,0,-1);
                    art.Stroke(0,0,0,5,3,6,3,2);
                    return art.Finish("Oak branch");
                case "H4-01.seance-banish":
                    high = false;
                    art = new Inlay(0x81cbda);
                    art.Mirror(0,5,3,3,5,-1,10,-3);
                    art.Mirror(0,2,3,-2,7,-4);
                    art.Stroke(-10,-5,-5,-4,0,-5,3,-4,10,-5);
                    return art.Finish("River veil");
                case "H7-01.three-seals":
                    high = false;
                    art = new Inlay(0x5db9ae);
                    art.Stroke(-11,-3,-7,1,-5,1,-2,-2,1,-2,4,2,3,5,7,6,10,3,6,3,7,0,3,-4,-2,-5,-6,-2,-10,-4);
                    art.Stroke(6,5,7,5);
                    return art.Finish("Sea serpent");
                case "H3-02.no-more-hiding":
                    art = new Inlay(0xe1ca9c);
                    art.Mirror(0,-5,6,-1,9,3,10,6);
                    art.Mirror(5,-2,4,2,5,5);
                    art.Mirror(8,2,7,5);
                    art.Mirror(3,-3,1,0);
                    return art.Finish("Antlers");
                case "H1-01.burn-the-darkness":
                    high = false;
                    art = new Inlay(0xe5a169);
                    art.Stroke(-9,-4,5,-4,8,-1);
                    art.Stroke(-3,-3,-5,0,-3,3,0,5,6,6,2,3,3,0,1,-3,-1,1,-3,-3);
                    return art.Finish("Guttering flame");
                case "H8-02.pharaoh-burn":
                    art = new Inlay(0xeabe68);
                    art.Stroke(-11,2,-7,-2,5,-2,9,0,11,4,10,-2,6,-4,-7,-4,-11,2);
                    art.Stroke(-2,-2,-2,6,5,1,-2,1);
                    art.Stroke(-5,1,-4,4);
                    return art.Finish("River barque");
                case "finale:H10-03":
                    art = new Inlay(0x8bd4ec);
                    art.Loop(0,0,5);
                    art.Loop(0,0,2);
                    art.Mirror(2,0,5,2);
                    art.Mirror(6,4,9,4,9,-2,6,-2);
                    art.Stroke(0,2,-2,5);
                    art.Stroke(0,-2,2,-5);
                    return art.Finish("Turbine");
                case "H4-02.noose-cut":
                    art = new Inlay(0xbdab8e);
                    art.Stroke(-10,5,10,5);
                    art.Stroke(-5,5,-4,0,-6,-3);
                    art.Stroke(-4,0,-2,-5);
                    art.Stroke(1,5,0,1,1,-3);
                    art.Stroke(5,5,4,2,6,-1,5,-5);
                    art.Stroke(6,-1,8,-3);
                    return art.Finish("Frayed threads");
                case "H7-02.kraken-head":
                    high = false;
                    art = new Inlay(0xa390cf);
                    art.Stroke(-10,-5,-3,-4,5,-1,6,3,3,5,0,4,-1,2,1,1,2,3);
                    art.Stroke(-10,-1,-5,0,0,0,3,1);
                    art.Stroke(-6,-2,-5,-2);
                    art.Stroke(-3,-2,-2,-2);
                    return art.Finish("Curled tentacle");
                case "H2-02.shoggoth-banish":
                    high = false;
                    art = new Inlay(0x90c091);
                    art.Loop(-4,0,4);
                    art.Loop(3,-2,3);
                    art.Loop(4,4,2);
                    art.Loop(9,1,2);
                    art.Stroke(-6,0,-5,2);
                    return art.Finish("Bubbles");
                case "H6-02.light-ritual":
                    art = new Inlay(0xe48258);
                    art.Mirror(0,-4,3,2,7,5,11,4,9,2,8,-2,6,0,4,-3,2,-1);
                    art.Mirror(7,5,6,0);
                    art.Mirror(0,1,2,4,1,0);
                    return art.Finish("Cave wings");
                case "H3-03.the-moult":
                case "H3-03.the-moult.solo-no-traitor":
                    high = false;
                    art = new Inlay(0xd7ada1);
                    art.Mirror(1,5,5,4,8,0,6,-3,2,-5,3,-1,1,1,3,2,1,5);
                    art.Mirror(6,2,4,1);
                    art.Mirror(7,-1,5,-2);
                    return art.Finish("Split shell");
                case "H2-03.star-spawn-clock":
                    art = new Inlay(0xb39cfc);
                    art.Stroke(-3,-4,-5,0,-3,4,0,5,3,4);
                    art.Stroke(5,2,5,-1,3,-4,0,-5);
                    art.Stroke(-6,0,-10,-4,-5,-4,5,1,10,5,5,5);
                    art.Loop(0,0,2);
                    return art.Finish("Broken orbit");
                case "H5-02.lamp-wish":
                    art = new Inlay(0xd7b461);
                    art.Stroke(-7,-3,4,-3,9,0,6,-4,3,-5,-4,-5,-7,-3);
                    art.Stroke(6,0,2,0,-1,2,0,4,-1,6,-4,5,-3,3);
                    art.Stroke(-7,-3,-8,0,-5,0,-3,-3);
                    return art.Finish("Smoke plume");
                case "H2-01.deep-one-name":
                    high = false;
                    art = new Inlay(0x68baa8);
                    art.Mirror(0,5,2,2,5,1,8,2,10,5);
                    art.Mirror(0,-2,3,-1,4,1);
                    art.Mirror(4,-2,7,-5,10,-2);
                    art.Stroke(-4,-2,-2,-5,1,-5,4,-2);
                    return art.Finish("Fish scales");
                case "H10-02.third-call":
                    art = new Inlay(0x8ad0db);
                    art.Mirror(2,2,4,0,2,-2);
                    art.Mirror(4,4,7,0,4,-4);
                    art.Mirror(7,5,11,0,7,-5);
                    return art.Finish("Twin echoes");
                case "H1-03.own-mess":
                    high = false;
                    art = new Inlay(0xb6c961);
                    art.Mirror(0,6,2,-1,6,4,5,-2,10,1,6,-5,0,-4);
                    art.Mirror(1,-3,3,-2);
                    return art.Finish("Spines");
                case "H0-02.lay-him-right":
                    high = false;
                    art = new Inlay(0xe6617a);
                    art.Mirror(0,-3,5,-2,8,3,3,2,0,6);
                    art.Mirror(0,-2,3,2);
                    art.Mirror(0,-4,7,-4,10,-1);
                    art.Mirror(6,-4,5,-2);
                    return art.Finish("Thorn bloom");
                case "H0-04.dont-look-away":
                    art = new Inlay(0xd8aa59);
                    art.Stroke(-8,-5,-1,1,4,4,9,5);
                    art.Stroke(-5,-2,-5,3,-2,0);
                    art.Stroke(-2,0,-1,5,1,2);
                    art.Stroke(-2,0,3,-1,5,0,1,2);
                    art.Stroke(4,4,9,2,11,3);
                    return art.Finish("Bent wheat");
                default: return null;
            }
        }
    }
}
