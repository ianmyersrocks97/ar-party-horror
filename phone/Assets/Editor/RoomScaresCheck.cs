#if UNITY_EDITOR
using System.IO;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Bodycam;
using UnityEditor;
using UnityEngine;
using static RoomHauntEffectsCheck;

/// <summary>
/// Draws every room scare in a stand-in room with a doorway and saves pictures to builds/room-scares.
/// Run WITHOUT -nographics: Unity.exe -batchmode -quit -projectPath phone -executeMethod RoomScaresCheck.Render
/// </summary>
public static class RoomScaresCheck
{
    private const float Dt = 1f / 30f;

    public static void Render()
    {
        string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "../../builds/room-scares"));
        Directory.CreateDirectory(folder);
        Vector3 eye = new Vector3(0f, 1.4f, 0f), ahead = Vector3.forward;
        Color paint = new Color(0.72f, 0.66f, 0.55f);
        // A 0.9 m doorway, 3 cm in front of where the "detected" wall line is.
        Quad("wall left", new Vector3(-1.95f, 1.25f, 2.97f), Quaternion.identity, new Vector3(3f, 2.5f, 1f), paint);
        Quad("wall right", new Vector3(1.95f, 1.25f, 2.97f), Quaternion.identity, new Vector3(3f, 2.5f, 1f), paint);
        Quad("room behind", new Vector3(0f, 1.25f, 5f), Quaternion.identity, new Vector3(7f, 2.5f, 1f), paint * 0.35f);
        Quad("floor", new Vector3(0f, 0f, 2.5f), Quaternion.Euler(90f, 0f, 0f), new Vector3(7f, 5f, 1f), new Color(0.45f, 0.32f, 0.22f));

        var target = new RenderTexture(Width, Height, 24);
        var camera = new GameObject("camera").AddComponent<Camera>();
        camera.transform.position = eye;
        camera.fieldOfView = 62f;
        camera.nearClipPlane = 0.05f;
        camera.targetTexture = target;
        BodycamDarknessSettings.BodycamEnabled = false;
        var fx = new GameObject("scares").AddComponent<RoomScares>();
        fx.UseCamera(camera);
        byte[] plain = Shoot(camera, target, folder, "0-empty-room");

        void Look(Vector3 at)
        {
            camera.transform.rotation = Quaternion.LookRotation(at - eye);
        }
        void Play(int frames, Vector3 forward, Heard heard = Heard.Nothing)
        {
            for (int i = 0; i < frames; i++)
            {
                fx.Advance(Dt, eye, forward, null, heard);
                if (fx.Figure != null && fx.Figure.activeSelf) fx.Figure.GetComponent<MonsterBody>().Advance(Dt);
            }
            fx.Show();
        }
        Vector3 Chest() => fx.Feet + Vector3.up * 1.3f;

        // Lens: beside the hidden thing (nothing outside the circle), half on it, on it, and the photo.
        Require(fx.Begin(RoomScare.Lens, eye, ahead), "lens did not start");
        Vector3 to = Chest() - eye;
        camera.transform.rotation = Quaternion.AngleAxis(27f, Vector3.up) * Quaternion.LookRotation(to);
        Play(45, camera.transform.forward);
        Shoot(camera, target, folder, "1-lens-thing-just-outside");
        camera.transform.rotation = Quaternion.AngleAxis(12f, Vector3.up) * Quaternion.LookRotation(to);
        Play(20, camera.transform.forward);
        Shoot(camera, target, folder, "1-lens-thing-at-the-edge");
        Look(Chest());
        Play(35, camera.transform.forward);
        Require(fx.Active == RoomScare.Lens, "lens ended early");
        Shoot(camera, target, folder, "1-lens-hold-still");
        Play(40, camera.transform.forward);
        Require(fx.PhotosTaken == 1 && fx.Picture != null, "no photo");
        SavePhoto(fx.Picture, Path.Combine(folder, "2-photo.png"));

        // The lunge.
        camera.transform.rotation = Quaternion.identity;
        Require(fx.Begin(RoomScare.Lens, eye, ahead), "second lens did not start");
        Play(35, ahead);
        Play(1, ahead, Heard.Scream);
        Require(fx.Lunging, "no lunge");
        Play(14, ahead);
        Differs(plain, Shoot(camera, target, folder, "3-lunge"), "lunge");
        fx.Stop();

        // Statue, on arrival and after three look-aways, from the eye's side.
        Require(fx.Begin(RoomScare.Statue, eye, ahead), "statue did not start");
        Vector3 away = -(Chest() - eye);
        Play(3, away);
        for (int i = 0; i < 40; i++) fx.Figure.GetComponent<MonsterBody>().Advance(Dt);
        Look(Chest());
        Shoot(camera, target, folder, "4-statue-arrives");
        Play(150, away);
        Look(Chest());
        Shoot(camera, target, folder, "4-statue-close");
        fx.Stop();

        // Doorway: hidden behind the wall first, then leaning out.
        camera.transform.rotation = Quaternion.identity;
        plain = Shoot(camera, target, folder, "0-empty-room");
        var door = new Doorway { centre = new Vector3(0f, 0f, 3f), along = Vector3.right, into = ahead, width = 0.9f };
        Vector3 aside = Quaternion.Euler(0f, 30f, 0f) * ahead;
        Require(fx.BeginDoorway(door, eye, aside), "doorway did not start");
        Play(1, aside);
        for (int i = 0; i < 40; i++) fx.Figure.GetComponent<MonsterBody>().Advance(Dt);
        Shoot(camera, target, folder, "5-doorway-hidden");
        Play(45, aside);
        Shoot(camera, target, folder, "5-doorway-leaning");
        Play(45, aside);
        Differs(plain, Shoot(camera, target, folder, "5-doorway-out"), "peeker");
        BodycamDarknessSettings.BodycamEnabled = true;
        Shoot(camera, target, folder, "6-doorway-in-the-dark");

        foreach (string name in new[] { RoomScares.LensShader, MonsterBody.ShaderName })
            Require(!ShaderUtil.ShaderHasError(Shader.Find(name)), name + " has compile errors");
        Debug.Log("ROOM_SCARES_CHECK_PASS graphics=" + SystemInfo.graphicsDeviceType + " folder=" + folder);
    }

    private static void SavePhoto(RenderTexture photo, string path)
    {
        var before = RenderTexture.active;
        RenderTexture.active = photo;
        var picture = new Texture2D(photo.width, photo.height, TextureFormat.RGB24, false);
        picture.ReadPixels(new Rect(0, 0, photo.width, photo.height), 0, 0);
        picture.Apply();
        RenderTexture.active = before;
        File.WriteAllBytes(path, picture.EncodeToPNG());
    }
}
#endif
