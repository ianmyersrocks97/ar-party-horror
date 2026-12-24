#if UNITY_EDITOR
using System;
using System.IO;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using UnityEditor;
using UnityEngine;

/// <summary>
/// Draws cabinets, faces behind windows, eyes in vents and somebody coming through a wall in a stand-in room whose walls are solid, and
/// saves pictures to builds/wall-life. Run WITHOUT -nographics:
/// Unity.exe -batchmode -quit -projectPath phone -executeMethod WallLifeCheck.Render
/// </summary>
public static class WallLifeCheck
{
    public static void Render()
    {
        string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "../../builds/wall-life"));
        Directory.CreateDirectory(folder);
        ShaderUtil.allowAsyncCompilation = false;   // the first picture must show everything
        BodycamDarknessSettings.BodycamEnabled = false;
        Vector3 eye = new Vector3(0f, 1.45f, 0f);
        RoomHauntEffectsCheck.Quad("wall", new Vector3(0f, 1.25f, 2.6f), Quaternion.identity, new Vector3(7f, 2.5f, 1f), new Color(0.80f, 0.74f, 0.64f));
        RoomHauntEffectsCheck.Quad("floor", new Vector3(0f, 0f, 1.5f), Quaternion.Euler(90f, 0f, 0f), new Vector3(7f, 5f, 1f), new Color(0.45f, 0.32f, 0.22f));
        var target = new RenderTexture(RoomHauntEffectsCheck.Width, RoomHauntEffectsCheck.Height, 24);
        var camera = new GameObject("camera").AddComponent<Camera>();
        camera.transform.position = eye;
        camera.fieldOfView = 62f;
        camera.nearClipPlane = 0.05f;
        camera.targetTexture = target;

        var fx = new GameObject("effects").AddComponent<RoomHauntEffects>();
        fx.UseCamera(camera);
        var wall = new WallPanel { a = new Vector3(-3.5f, 1f, 2.6f), b = new Vector3(3.5f, 1f, 2.6f), bottom = 0f, top = 2.5f, inward = Vector3.back };
        fx.Memory.Scan.walls.Add(wall);
        byte[] Shoot(string name) => RoomHauntEffectsCheck.Shoot(camera, target, folder, name);
        byte[] plain = Shoot("0-empty");

        // Cabinets: shut, open, from the side, and one without a wall.
        string[] slugs = { "truth-notebook", "bagua-mirror", "candle" };
        var cabinets = new WallCabinet[slugs.Length];
        for (int i = 0; i < slugs.Length; i++)
        {
            cabinets[i] = WallCabinet.Make(fx.transform, slugs[i]);
            RoomHauntEffectsCheck.Require(WallMounts.TryTake(new Vector3(-0.85f + i * 0.85f, 0f, 1.6f), WallCabinet.Half, out WallMount mount), "no wall for a cabinet");
            cabinets[i].Hang(mount, Vector3.zero, Vector3.back);
            cabinets[i].Step(new Vector3(0f, 1.45f, -3f), Vector3.forward, 0.1f);
        }
        RoomHauntEffectsCheck.Differs(plain, Shoot("1-cabinets-shut"), "shut cabinets");
        foreach (WallCabinet cabinet in cabinets) Debug.Log("WALL_LIFE item " + cabinet.name + " at " + cabinet.ItemAt.ToString("F3") + " in " + cabinet.transform.position.ToString("F3") + " parts " + cabinet.GetComponentsInChildren<MeshRenderer>(true).Length);
        foreach (WallCabinet cabinet in cabinets) for (int i = 0; i < 20; i++) cabinet.Step(cabinet.transform.position + Vector3.back, Vector3.forward, 0.1f);
        camera.transform.position = new Vector3(0f, 1.45f, 1.1f);
        Shoot("1-cabinets-open");
        for (int i = 0; i < 3; i++)
        {
            camera.transform.position = new Vector3(cabinets[i].transform.position.x, 1.45f, 1.3f);
            Shoot("1-cabinets-open-" + slugs[i]);
        }
        camera.transform.SetPositionAndRotation(new Vector3(1.7f, 1.5f, 1.5f), Quaternion.LookRotation(new Vector3(-1.4f, -0.25f, 1.1f)));
        Shoot("1-cabinets-side");
        foreach (WallCabinet cabinet in cabinets) UnityEngine.Object.DestroyImmediate(cabinet.gameObject);
        camera.transform.SetPositionAndRotation(eye, Quaternion.Euler(18f, 0f, 0f));
        WallCabinet standing = WallCabinet.Make(fx.transform, "rune-stone");
        standing.Hang(null, new Vector3(0.3f, 0f, 1.7f), eye - new Vector3(0.3f, 0f, 1.7f));
        for (int i = 0; i < 20; i++) standing.Step(eye, Vector3.forward, 0.1f);
        Shoot("1-cabinet-standing");
        UnityEngine.Object.DestroyImmediate(standing.gameObject);
        camera.transform.rotation = Quaternion.identity;

        var life = new GameObject("life").AddComponent<WallLife>();
        life.Bind(null, null, null, fx, null);
        Vector3 aside = Quaternion.Euler(0f, 25f, 0f) * Vector3.forward;
        void Run(WallScene scene, FeatureKind kind, Vector3 at, float w, float h, float[] moments)
        {
            var on = new RoomFeature { kind = kind, centre = at, inward = Vector3.back, width = w, height = h, hits = 2 };
            RoomHauntEffectsCheck.Require(life.Begin(scene, on, at, Vector3.back, eye), scene + " did not start");
            float t = 0f;
            foreach (float moment in moments)
            {
                for (; t < moment; t += 0.05f)
                {
                    fx.Advance(0.05f, eye, aside);
                    life.Advance(0.05f, eye, aside, 0);
                    if (life.Figure != null && life.Figure.TryGetComponent(out MonsterBody body)) body.Advance(0.05f);
                }
                RoomHauntEffectsCheck.Differs(plain, Shoot("2-" + scene + "-" + kind + "-" + moment), scene + " at " + moment);
            }
            life.Stop();
            fx.HideAll();
        }
        Run(WallScene.Glass, FeatureKind.Window, new Vector3(0f, 1.5f, 2.6f), 0.9f, 1.1f, new[] { 1.6f, 4f });
        Run(WallScene.Eyes, FeatureKind.Vent, new Vector3(0f, 1.7f, 2.6f), 0.45f, 0.3f, new[] { 3f });
        Run(WallScene.Press, FeatureKind.Picture, new Vector3(0f, 1.5f, 2.6f), 0.95f, 0.95f, new[] { 3f });
        Run(WallScene.Curtain, FeatureKind.Curtain, new Vector3(0f, 1.4f, 2.6f), 2f, 2f, new[] { 2.6f });
        Run(WallScene.Through, FeatureKind.Table, new Vector3(0f, 1.5f, 2.6f), 1f, 1f, new[] { 2.5f, 3.9f, 5.5f });

        foreach (string name in new[] { WallCabinet.ShaderName, RoomHauntEffects.SurfaceShader, MonsterBody.ShaderName, Things.ShaderName })
            RoomHauntEffectsCheck.Require(!ShaderUtil.ShaderHasError(Shader.Find(name)), name + " has compile errors");
        Debug.Log("WALL_LIFE_CHECK_PASS folder=" + folder);
    }
}
#endif
