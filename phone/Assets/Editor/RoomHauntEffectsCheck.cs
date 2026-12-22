#if UNITY_EDITOR
using System;
using System.IO;
using ARPartyHorror.Haunt;
using UnityEditor;
using UnityEngine;
using UnityEngine.Rendering;

/// <summary>
/// Draws every room effect in a stand-in room through the real URP renderer and saves pictures to builds/room-effects.
/// Run WITHOUT -nographics: Unity.exe -batchmode -quit -projectPath phone -executeMethod RoomHauntEffectsCheck.Render
/// </summary>
public static class RoomHauntEffectsCheck
{
    private const int Width = 540, Height = 1170;

    public static void Render()
    {
        string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "../../builds/room-effects"));
        Directory.CreateDirectory(folder);
        Vector3 eye = new Vector3(0f, 1.4f, 0f), ahead = Vector3.forward;

        var wall = Quad("wall", new Vector3(0f, 1.25f, 3f), Quaternion.identity, new Vector3(7f, 2.5f, 1f), new Color(0.72f, 0.66f, 0.55f));
        Quad("floor", new Vector3(0f, 0f, 1.5f), Quaternion.Euler(90f, 0f, 0f), new Vector3(7f, 5f, 1f), new Color(0.45f, 0.32f, 0.22f));

        var target = new RenderTexture(Width, Height, 24);
        var camera = new GameObject("camera").AddComponent<Camera>();
        camera.transform.position = eye;
        camera.fieldOfView = 62f;
        camera.nearClipPlane = 0.05f;
        camera.targetTexture = target;

        var fx = new GameObject("effects").AddComponent<RoomHauntEffects>();
        fx.UseCamera(camera);
        byte[] plain = Shoot(camera, target, folder, "0-empty-room");

        foreach (RoomSurfaceEffect effect in Enum.GetValues(typeof(RoomSurfaceEffect)))
        {
            Require(fx.ShowSurface(effect, new Vector3(0f, 1.4f, 3f), Vector3.back, 2f, eye), effect + " did not start");
            for (int i = 0; i < 50; i++) fx.Advance(0.1f, eye, ahead);
            Differs(plain, Shoot(camera, target, folder, "1-wall-" + effect), effect.ToString());
            fx.HideAll();
        }
        camera.transform.rotation = Quaternion.Euler(28f, 0f, 0f);
        plain = Shoot(camera, target, folder, "2-floor-empty");
        fx.ShowSurface(RoomSurfaceEffect.Shadow, new Vector3(0f, 0f, 2f), Vector3.up, 1.6f, eye);
        for (int i = 0; i < 50; i++) fx.Advance(0.1f, eye, ahead);
        Differs(plain, Shoot(camera, target, folder, "2-floor-Shadow"), "floor shadow");
        fx.HideAll();

        camera.transform.rotation = Quaternion.identity;
        plain = Shoot(camera, target, folder, "0-empty-room");
        Vector3 aside = Quaternion.Euler(0f, 30f, 0f) * ahead;   // near it, not on it
        Require(fx.ShowSpirit(new Vector3(0f, 0f, 2.4f), 2.5f), "spirit did not start");
        for (int i = 0; i < 10; i++) fx.Advance(0.1f, eye, aside);
        Differs(plain, Shoot(camera, target, folder, "3-spirit-forming"), "forming spirit");
        for (int i = 0; i < 25; i++) fx.Advance(0.1f, eye, aside);
        Differs(plain, Shoot(camera, target, folder, "3-spirit-whole"), "spirit");
        for (int i = 0; i < 5; i++) fx.Advance(0.1f, eye, ahead);
        Require(fx.SpiritScattering, "spirit did not scatter when aimed at");
        Differs(plain, Shoot(camera, target, folder, "3-spirit-scattering"), "scattering spirit");

        foreach (string name in new[] { RoomHauntEffects.SurfaceShader, RoomHauntEffects.SpiritShader })
            Require(!ShaderUtil.ShaderHasError(Shader.Find(name)), name + " has compile errors");
        Debug.Log("ROOM_EFFECTS_CHECK_PASS graphics=" + SystemInfo.graphicsDeviceType + " folder=" + folder);
        UnityEngine.Object.DestroyImmediate(wall);
    }

    private static GameObject Quad(string name, Vector3 at, Quaternion turn, Vector3 size, Color tint)
    {
        // Stripes and blocks, so bending is visible.
        var picture = new Texture2D(256, 256);
        for (int y = 0; y < 256; y++)
            for (int x = 0; x < 256; x++)
                picture.SetPixel(x, y, tint * (x / 8 % 2 == 0 ? 1f : 0.82f) * (y / 32 % 2 == x / 32 % 2 ? 1f : 0.9f));
        picture.Apply();
        var quad = GameObject.CreatePrimitive(PrimitiveType.Quad);
        quad.name = name;
        quad.transform.SetPositionAndRotation(at, turn);
        quad.transform.localScale = size;
        quad.GetComponent<MeshRenderer>().sharedMaterial =
            new Material(Shader.Find("Universal Render Pipeline/Unlit")) { mainTexture = picture };
        return quad;
    }

    private static byte[] Shoot(Camera camera, RenderTexture target, string folder, string name)
    {
        camera.Render();
        var before = RenderTexture.active;
        RenderTexture.active = target;
        var picture = new Texture2D(Width, Height, TextureFormat.RGB24, false);
        picture.ReadPixels(new Rect(0, 0, Width, Height), 0, 0);
        picture.Apply();
        RenderTexture.active = before;
        File.WriteAllBytes(Path.Combine(folder, name + ".png"), picture.EncodeToPNG());
        return picture.GetRawTextureData();
    }

    private static void Differs(byte[] a, byte[] b, string what)
    {
        long changed = 0;
        for (int i = 0; i < a.Length; i++) if (Math.Abs(a[i] - b[i]) > 24) changed++;
        Debug.Log("ROOM_EFFECTS " + what + " changed=" + (100.0 * changed / a.Length).ToString("0.00") + "%");
        Require(changed > a.Length / 500, what + " is invisible");
    }

    private static void Require(bool ok, string message)
    {
        if (!ok) throw new Exception("ROOM_EFFECTS_CHECK_FAIL " + message);
    }
}
#endif
