#if UNITY_EDITOR
using System.IO;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using UnityEditor;
using UnityEngine;
using static RoomHauntEffectsCheck;

/// <summary>
/// Plays the onboarding in a stand-in room and saves a picture of every step, HUD included, to builds/tutorial.
/// Run WITHOUT -nographics: Unity.exe -batchmode -quit -projectPath phone -executeMethod TutorialCheck.Render
/// </summary>
public static class TutorialCheck
{
    private const float Dt = 1f / 30f;

    public static void Render()
    {
        string folder = Path.GetFullPath(Path.Combine(Application.dataPath, "../../builds/tutorial"));
        Directory.CreateDirectory(folder);
        const float half = SimulatedRoomProvider.Half, door = SimulatedRoomProvider.DoorHalf, side = half - door;
        Color paint = new Color(0.72f, 0.66f, 0.55f);
        Quad("north left", new Vector3(-door - side / 2f, 1.25f, half), Quaternion.identity, new Vector3(side, 2.5f, 1f), paint);
        Quad("north right", new Vector3(door + side / 2f, 1.25f, half), Quaternion.identity, new Vector3(side, 2.5f, 1f), paint);
        Quad("hall", new Vector3(0f, 1.25f, half + 2f), Quaternion.identity, new Vector3(6f, 2.5f, 1f), paint * 0.3f);
        Quad("east", new Vector3(half, 1.25f, 0f), Quaternion.Euler(0f, 90f, 0f), new Vector3(half * 2f, 2.5f, 1f), paint);
        Quad("south", new Vector3(0f, 1.25f, -half), Quaternion.Euler(0f, 180f, 0f), new Vector3(half * 2f, 2.5f, 1f), paint);
        Quad("west", new Vector3(-half, 1.25f, 0f), Quaternion.Euler(0f, 270f, 0f), new Vector3(half * 2f, 2.5f, 1f), paint);
        Quad("floor", new Vector3(0f, 0f, 1f), Quaternion.Euler(90f, 0f, 0f), new Vector3(half * 2f, half * 2f + 2f, 1f), new Color(0.45f, 0.32f, 0.22f));

        var target = new RenderTexture(Width, Height, 24);
        var camera = new GameObject("camera").AddComponent<Camera>();
        camera.fieldOfView = 62f;
        camera.nearClipPlane = 0.05f;
        camera.targetTexture = target;
        Transform eye = camera.transform;
        eye.position = new Vector3(0f, 1.4f, 0f);

        var room = new SimulatedRoomProvider { Camera = camera };
        var machine = new GameObject("tutorial").AddComponent<TutorialStateMachine>();
        machine.Setup(room, Resources.LoadAll<CommitteePrankSO>("Tutorial/Pranks"));
        var hud = new GameObject("hud").AddComponent<CommitteeHud>();
        hud.Bind(machine, null, null, null);
        hud.Canvas.renderMode = RenderMode.ScreenSpaceCamera;
        hud.Canvas.worldCamera = camera;
        hud.Canvas.planeDistance = 0.1f;

        void Shot(string name)
        {
            hud.Draw(true);
            Canvas.ForceUpdateCanvases();
            Shoot(camera, target, folder, name);
        }
        void Wait(float seconds, Heard heard = Heard.Nothing) { for (float t = 0f; t < seconds; t += Dt) machine.Advance(Dt, heard); }
        void Face(Vector3 place)
        {
            Vector3 way = place - eye.position;
            way.y = 0f;
            Quaternion to = Quaternion.LookRotation(way);
            for (int i = 0; i < 400 && Quaternion.Angle(eye.rotation, to) > 0.1f; i++) { eye.rotation = Quaternion.RotateTowards(eye.rotation, to, 3f); machine.Advance(Dt); }
        }
        void WalkTo(TutorialItem item, float stop = 0f)
        {
            Face(item.Centre);
            for (int i = 0; i < 300 && !item.Collected && machine.Prank == null && item.Metres(eye.position) > stop; i++)
            {
                eye.position = Vector3.MoveTowards(eye.position, new Vector3(item.Centre.x, eye.position.y, item.Centre.z), 0.04f);
                machine.Advance(Dt);
            }
        }

        Shot("00-lobby-button");
        machine.Open();
        Shot("01-briefing");
        machine.Accept();
        room.Problem = "Camera permission is required for room tracking.";
        machine.Advance(Dt);
        Shot("02-camera-refused");
        room.Problem = null;
        for (int i = 0; i < 90; i++) { eye.Rotate(0f, 2f, 0f); machine.Advance(Dt); }
        Shot("03-scan");
        for (int i = 0; i < 90; i++) { eye.Rotate(0f, 2f, 0f); machine.Advance(Dt); }
        Wait(1f);
        Require(machine.Phase == TutorialPhase.CollectionAndPranks, "the scan did not finish");
        Face(machine.Placed[0].Centre);
        Shot("04-item-1");
        Face(machine.Placed[2].Centre);
        Shot("05-item-not-authorized");
        WalkTo(machine.Placed[0]);
        Face(machine.Anchor.feet);
        Wait(1.2f);
        Shot("06-doorway-watched");
        Face(machine.Placed[1].Centre);
        Require(machine.Prank != null && machine.FigureShowing, "nothing came to the doorway");
        eye.rotation = Quaternion.LookRotation(new Vector3(machine.Anchor.feet.x - eye.position.x, 0f, machine.Anchor.feet.z - eye.position.z));
        machine.Advance(Dt);
        Shot("07-doorway-looked-back");
        Wait(3f);
        Shot("08-comment");
        WalkTo(machine.Placed[1]);
        Require(machine.LensAge >= 0f, "no lens calibration");
        Wait(0.9f);
        Shot("09-calibration");
        Wait(TutorialStateMachine.LensRevealAt - machine.LensAge + 0.25f);
        Require(machine.FigureShowing, "no reveal");
        Shot("10-reveal");
        Wait(5f);
        WalkTo(machine.Placed[1]);
        Require(machine.Collected == 2, "the second item was not taken");
        Shot("11-standby");
        Wait(3.4f);
        Wait(0.2f, Heard.Scream);
        Wait(5f);
        Shot("12-flinch");
        WalkTo(machine.Placed[2]);
        Require(machine.Phase == TutorialPhase.TelemetrySync, "the last item was not taken");
        Shot("13-filing");
        Wait(TutorialStateMachine.FilingSeconds + 0.5f);
        Shot("14-complete");
        File.WriteAllText(Path.Combine(folder, "profile.json"), machine.Profile.ToJson());
        machine.Waive();
        Debug.Log("TUTORIAL_CHECK_PASS folder=" + folder);
    }
}
#endif
