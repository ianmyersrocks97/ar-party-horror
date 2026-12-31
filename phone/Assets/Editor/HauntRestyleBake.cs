using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

/// <summary>
/// The two Unity ends of tools/bake-haunt-proxies.mjs. Copy to phone/Assets/Editor.
///   Haunt/Restyle/Write sculpts    every monster as &lt;key&gt;.json in phone/Temp/haunt-bake: rest pose, real metres, y up, its strongest bone
///   (then, outside Unity)          node bake-haunt-proxies.mjs blocks|origami key.json key-blocks.json|key-origami.json
///   Haunt/Restyle/Read bakes       Resources/Monsters/&lt;key&gt;-blocks.asset and -origami.asset, on the same bones, where HauntStyle.Proxy looks
/// </summary>
public static class HauntRestyleBake
{
    public static string Folder = "Temp/haunt-bake";

    public struct Look { public string skin; public float height, tile, wet, gore, flap, writhe; public Color tint, eye; }

    /// <summary>The Looks table of MonsterBody.cs, read from its source because it is private.</summary>
    public static Dictionary<string, Look> Looks(string source)
    {
        var colours = new Dictionary<string, Color> { ["Color.white"] = Color.white };
        float F(string s) => float.Parse(s.TrimEnd('f'), CultureInfo.InvariantCulture);
        Color Paint(string s)
        {
            Match c = Regex.Match(s, @"C\(([\d.]+)f?, ([\d.]+)f?, ([\d.]+)f?\)");
            return c.Success ? new Color(F(c.Groups[1].Value), F(c.Groups[2].Value), F(c.Groups[3].Value)) : colours[s];
        }
        foreach (Match m in Regex.Matches(source, @"(\w+) = (C\([\d.f, ]+\))[,;]")) colours[m.Groups[1].Value] = Paint(m.Groups[2].Value);
        var all = new Dictionary<string, Look>();
        const string colour = @"(C\([\d.f, ]+\)|[\w.]+)";
        foreach (Match m in Regex.Matches(source, @"\[""([\w-]+)""\] = new Look\(""(\w+)"", ([\d.]+)f?, " + colour + ", " + colour + @"([^\n]*)\),"))
        {
            float Named(string name, float or) { Match v = Regex.Match(m.Groups[6].Value, name + @": ([\d.]+)f?"); return v.Success ? F(v.Groups[1].Value) : or; }
            all[m.Groups[1].Value] = new Look { skin = m.Groups[2].Value, height = F(m.Groups[3].Value), tint = Paint(m.Groups[4].Value), eye = Paint(m.Groups[5].Value),
                tile = Named("tile", 1.1f), wet = Named("wet", .45f), gore = Named("gore", .5f), flap = Named("flap", 0f), writhe = Named("writhe", .15f) };
        }
        if (all.Count < 50) throw new Exception("MonsterBody.Looks is not written the way it was: only " + all.Count + " read");
        return all;
    }

    /// <summary>A sculpt's one mesh with its numbers readable, and its height before scaling, measured as MonsterBody.Build does.</summary>
    public static Mesh Sculpt(GameObject prefab, out float height, out string[] bones)
    {
        height = 0.1f;
        bones = null;
        var skinned = prefab.GetComponentsInChildren<SkinnedMeshRenderer>();
        var plain = prefab.GetComponentsInChildren<MeshFilter>();
        if (skinned.Length + plain.Length != 1) throw new Exception(prefab.name + " has " + (skinned.Length + plain.Length) + " meshes, the baker needs one");
        Mesh mesh = skinned.Length == 1 ? skinned[0].sharedMesh : plain[0].sharedMesh;
        if (skinned.Length == 1)
        {
            bones = Array.ConvertAll(skinned[0].bones, b => b.name);
            Matrix4x4 toModel = prefab.transform.worldToLocalMatrix * skinned[0].transform.localToWorldMatrix;
            for (int i = 0; i < 8; i++)
                height = Mathf.Max(height, toModel.MultiplyPoint3x4(mesh.bounds.center + Vector3.Scale(mesh.bounds.extents, new Vector3(i & 1, i >> 1 & 1, i >> 2) * 2 - Vector3.one)).y);
        }
        else height = Mathf.Max(height, mesh.bounds.max.y);
        if (mesh.isReadable) return mesh;
        Mesh copy = UnityEngine.Object.Instantiate(mesh);
        var so = new SerializedObject(copy);
        so.FindProperty("m_IsReadable").boolValue = true;
        so.ApplyModifiedPropertiesWithoutUndo();
        return copy;
    }

    private static Vector3[] Rest(Mesh mesh, bool rigged)
    {
        if (!rigged) return mesh.vertices;
        Vector2[] a = mesh.uv, b = mesh.uv2;
        if (a.Length != mesh.vertexCount || b.Length != mesh.vertexCount) throw new Exception(mesh.name + " has no rest pose in its uv0 and uv1");
        return Array.ConvertAll(a, uv => new Vector3(uv.x, uv.y, 0)).Zip(b, (p, uv) => new Vector3(p.x, p.y, uv.x));
    }

    private static R[] Zip<A, B, R>(this A[] a, B[] b, Func<A, B, R> f) { var r = new R[a.Length]; for (int i = 0; i < r.Length; i++) r[i] = f(a[i], b[i]); return r; }

    [MenuItem("Haunt/Restyle/Write sculpts for the baker")]
    public static void Write()
    {
        Directory.CreateDirectory(Folder);
        var looks = Looks(File.ReadAllText("Assets/Scripts/Gameplay/MonsterBody.cs"));
        foreach (var look in looks) Write(look.Key, look.Value.height);
    }

    public static bool Write(string key, float standing)
    {
        var prefab = Resources.Load<GameObject>("Monsters/" + key);
        if (prefab == null) return false;   // the same sculpt in another skin
        Mesh mesh = Sculpt(prefab, out float height, out string[] bones);
        float grow = standing / height;
        var file = new JObject
        {
            ["positions"] = Flat(Rest(mesh, bones != null), grow), ["indices"] = new JArray(mesh.triangles),
            ["colors"] = new JArray(Array.ConvertAll(Flat(mesh.colors), v => (object)v)), ["boneNames"] = bones == null ? null : new JArray(bones),
        };
        if (bones != null) file["bones"] = new JArray(Array.ConvertAll(mesh.boneWeights, w => (object)w.boneIndex0));   // Unity sorts them, strongest first
        File.WriteAllText(Folder + "/" + key + ".json", file.ToString(Formatting.None));
        return true;
    }

    private static JArray Flat(Vector3[] list, float grow)
    {
        var all = new JArray();
        foreach (Vector3 v in list) { all.Add(v.x * grow); all.Add(v.y * grow); all.Add(v.z * grow); }
        return all;
    }
    private static float[] Flat(Color[] list)
    {
        var all = new float[list.Length * 4];
        for (int i = 0; i < all.Length; i++) all[i] = list[i / 4][i % 4];
        return all;
    }

    [MenuItem("Haunt/Restyle/Read bakes")]
    public static void Read()
    {
        var looks = Looks(File.ReadAllText("Assets/Scripts/Gameplay/MonsterBody.cs"));
        foreach (string path in Directory.GetFiles(Folder, "*-*.json"))
        {
            Match name = Regex.Match(Path.GetFileNameWithoutExtension(path), "^(.+)-(blocks|origami)$");
            if (name.Success && looks.TryGetValue(name.Groups[1].Value, out Look look)) Read(path, name.Groups[1].Value, name.Groups[2].Value, look.height);
        }
        AssetDatabase.SaveAssets();
    }

    public static Mesh Read(string path, string key, string kind, float standing)
    {
        var file = JObject.Parse(File.ReadAllText(path));
        Mesh source = Sculpt(Resources.Load<GameObject>("Monsters/" + key), out float height, out string[] bones);
        float grow = standing / height;
        float[] p = file["positions"].ToObject<float[]>(), n = file["normals"].ToObject<float[]>(), c = file["colors"].ToObject<float[]>(), r = file["rest"].ToObject<float[]>();
        int[] bone = file["bones"].ToObject<int[]>(), corners = file["indices"].ToObject<int[]>();
        // The rest pose is in the model's space, the mesh itself is in the skeleton's. The sculpt has both, so it tells the way between them.
        Matrix4x4 toMesh = bones == null ? Matrix4x4.identity : Fit(Rest(source, true), source.vertices);
        int count = bone.Length;
        var points = new Vector3[count]; var normals = new Vector3[count]; var colours = new Color[count]; var a = new Vector2[count]; var b = new Vector2[count];
        var weights = new BoneWeight[count];
        for (int i = 0; i < count; i++)
        {
            points[i] = toMesh.MultiplyPoint3x4(new Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) / grow);
            normals[i] = toMesh.MultiplyVector(new Vector3(n[i * 3], n[i * 3 + 1], n[i * 3 + 2])).normalized;
            colours[i] = new Color(c[i * 4], c[i * 4 + 1], c[i * 4 + 2], c[i * 4 + 3]);
            a[i] = new Vector2(r[i * 4], r[i * 4 + 1]) / grow;
            b[i] = new Vector2(r[i * 4 + 2] / grow, r[i * 4 + 3]);
            weights[i] = new BoneWeight { boneIndex0 = bone[i], weight0 = 1f };
        }
        if (toMesh.determinant < 0f) for (int i = 0; i < corners.Length; i += 3) (corners[i + 1], corners[i + 2]) = (corners[i + 2], corners[i + 1]);
        var mesh = new Mesh { name = key + "-" + kind, indexFormat = count > 65535 ? UnityEngine.Rendering.IndexFormat.UInt32 : UnityEngine.Rendering.IndexFormat.UInt16 };
        mesh.vertices = points; mesh.normals = normals; mesh.colors = colours; mesh.uv = a; mesh.uv2 = b; mesh.triangles = corners;
        if (bones != null) { mesh.boneWeights = weights; mesh.bindposes = source.bindposes; }
        mesh.RecalculateBounds();
        mesh.Optimize();
        string asset = "Assets/Resources/Monsters/" + mesh.name + ".asset";
        AssetDatabase.DeleteAsset(asset);
        AssetDatabase.CreateAsset(mesh, asset);
        return mesh;
    }

    /// <summary>The straight (affine) map that takes every point of a to the same point of b. An error when there is none.</summary>
    private static Matrix4x4 Fit(Vector3[] a, Vector3[] b)
    {
        // Moved to their own middle and size first: a float matrix is not exact enough for the raw sums.
        Vector3 ma = Vector3.zero, mb = Vector3.zero;
        for (int i = 0; i < a.Length; i++) { ma += a[i] / a.Length; mb += b[i] / a.Length; }
        Matrix4x4 aa = Matrix4x4.zero, ba = Matrix4x4.zero;
        aa.m33 = ba.m33 = 1f;
        for (int i = 0; i < a.Length; i++)
            for (int row = 0; row < 3; row++)
                for (int col = 0; col < 3; col++)
                {
                    aa[row, col] += (a[i][row] - ma[row]) * (a[i][col] - ma[col]) / a.Length;
                    ba[row, col] += (b[i][row] - mb[row]) * (a[i][col] - ma[col]) / a.Length;
                }
        Matrix4x4 way = Matrix4x4.Translate(mb) * (ba * aa.inverse) * Matrix4x4.Translate(-ma);
        float worst = 0f, tall = 0f;
        for (int i = 0; i < a.Length; i++) { worst = Mathf.Max(worst, (way.MultiplyPoint3x4(a[i]) - b[i]).magnitude); tall = Mathf.Max(tall, (b[i] - mb).magnitude); }
        if (!(worst < tall * 0.01f)) throw new Exception($"the rest pose does not match the mesh: off by {worst / tall:P1}");
        return way;
    }
}
