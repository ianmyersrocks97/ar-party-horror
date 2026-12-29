using System;
using System.Collections;
using System.IO;
using Haunt.VisualSuite;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using static Haunt.VisualSuite.SpellcraftCommand;

/// <summary>Only created when a test explicitly passes -verifySpellcraft. Runs in Play Mode or the real Windows player.</summary>
public sealed class VerifyPlayer : MonoBehaviour
{
    WindmillHollow lab;
    string folder;
    RenderTexture target;
    Texture2D readback;
    int faults;

    IEnumerator Start()
    {
        lab = GetComponent<WindmillHollow>();
        folder = Application.isEditor
            ? Path.GetFullPath(Path.Combine(Application.dataPath, "../../builds/visual-suite/play-mode"))
            : Path.GetFullPath(Path.Combine(Application.dataPath, "../../player-proof"));
        Directory.CreateDirectory(folder);
        target = new RenderTexture(1104, 690, 24, RenderTextureFormat.ARGB32);
        target.Create();
        readback = new Texture2D(target.width, target.height, TextureFormat.RGBA32, false);
        Application.logMessageReceived += Listen;
        IEnumerator run = Exercise();
        int code = 0;
        while (true)
        {
            object next;
            try
            {
                if (!run.MoveNext()) break;
                next = run.Current;
            }
            catch (Exception ex)
            {
                Debug.LogException(ex);
                code = 1;
                break;
            }
            yield return next;
        }
        Application.logMessageReceived -= Listen;
        if (faults > 0) code = 1;
        target.Release();
        Destroy(target);
        Destroy(readback);
        Debug.Log("SPELLCRAFT PLAYER " + (code == 0 ? "PASS" : "FAIL") + " " + SystemInfo.graphicsDeviceName);
#if UNITY_EDITOR
        UnityEditor.EditorApplication.Exit(code);
#else
        Application.Quit(code);
#endif
    }

    void Listen(string text, string stack, LogType type)
    {
        if (type == LogType.Exception || type == LogType.Error || type == LogType.Assert) faults++;
    }

    static void Check(bool ok, string message)
    {
        if (!ok) throw new InvalidOperationException(message);
        Debug.Log("Verified " + message);
    }

    Color32[] Capture(string title)
    {
        var camera = lab.View;
        var prior = camera.targetTexture;
        var prev = RenderTexture.active;
        try
        {
            camera.targetTexture = target;
            var request = new UniversalRenderPipeline.SingleCameraRequest { destination = target };
            RenderPipeline.SubmitRenderRequest(camera, request);
            RenderTexture.active = target;
            readback.ReadPixels(new Rect(0, 0, target.width, target.height), 0, 0, false);
            readback.Apply(false, false);
            File.WriteAllBytes(Path.Combine(folder, title+".png"), readback.EncodeToPNG());
            var pixels = readback.GetPixels32();
            int magenta = 0, variation = 0;
            for (int i = 1; i < pixels.Length; i++)
            {
                Color32 p = pixels[i];
                if (p.r > 240 && p.b > 240 && p.g < 8) magenta++;
                if (Math.Abs(p.r - pixels[i-1].r) + Math.Abs(p.b - pixels[i-1].b) > 9) variation++;
            }
            Check(magenta < pixels.Length/1000 && variation > 200, title+" rendered without shader error pixels");
            return pixels;
        }
        finally
        {
            RenderTexture.active = prev;
            camera.targetTexture = prior;
        }
    }

    static float Change(Color32[] a, Color32[] b)
    {
        int count = 0;
        for (int i = 0; i < a.Length; i++)
            if (Math.Abs(a[i].r-b[i].r) + Math.Abs(a[i].g-b[i].g) + Math.Abs(a[i].b-b[i].b) > 48) count++;
        return (float)count / a.Length;
    }

    IEnumerator Exercise()
    {
        var controls = lab.Controls;
        var actions = lab.Actions;
        var looks = lab.Looks;
        var cam = lab.View;
        yield return null;
        yield return null;
        var home = Capture("home");
        Check(controls.HandleShortcut(KeyCode.Alpha2) && actions.Tool == WizardTool.Wand, "wand equipped");
        yield return null;
        Capture("wand");
        Check(controls.HandleShortcut(KeyCode.R) && controls.ToolMenuOpen, "surface menu on cottage");
        Check(controls.HandleShortcut(KeyCode.Alpha4) && !controls.ToolMenuOpen, "stone finish");
        yield return new WaitForSecondsRealtime(.18f);
        Capture("stone");
        Check(controls.HandleShortcut(KeyCode.U), "undo finish");
        Check(controls.HandleShortcut(KeyCode.Alpha3) && actions.Tool == WizardTool.Hammer, "hammer equipped");
        lab.LookAt(new Vector3(.43f, .035f, -6.3f));
        yield return null;
        Check(controls.HandleShortcut(KeyCode.F), "preview curved stair");
        yield return null;
        Capture("preview");
        Check(controls.HandleShortcut(KeyCode.F), "confirm curved stair");
        yield return null;
        Capture("stairs");
        Check(controls.HandleShortcut(KeyCode.U), "undo stairs");
        Check(controls.HandleShortcut(KeyCode.B) && controls.Placement == WizardPlacement.Chair, "cycle furniture");
        Check(controls.HandleShortcut(KeyCode.F), "place chair");
        Check(controls.Execute(ToggleBuild) && !actions.BuildEnabled && actions.UndoCount == 1, "hide furniture");
        yield return null;
        Check(controls.Execute(ToggleBuild) && actions.BuildEnabled, "restore furniture");
        Check(controls.HandleShortcut(KeyCode.U), "undo chair");
        foreach (var next in new[] { WizardPlacement.Wall, WizardPlacement.Table })
        {
            Check(controls.HandleShortcut(KeyCode.B) && controls.Placement == next, "preview " + next);
            Check(controls.HandleShortcut(KeyCode.F) && actions.UndoCount == 1, "place " + next);
            Check(controls.HandleShortcut(KeyCode.U) && actions.UndoCount == 0, "undo " + next);
        }
        Check(controls.HandleShortcut(KeyCode.Alpha1), "caster palm");
        lab.LookAt(new Vector3(-2.98f,2.33f,.22f));
        yield return null;
        Check(controls.HandleShortcut(KeyCode.Alpha5) && actions.IsCharging, "charge orb");
        yield return new WaitForSecondsRealtime(.36f);
        Capture("orb");
        Check(controls.HandleShortcut(KeyCode.Alpha5) && actions.ActiveProjectileCount > 0, "release orb");
        Check(controls.HandleShortcut(KeyCode.Alpha4), "summon stones");
        yield return new WaitForSecondsRealtime(1.3f);
        int count = actions.OrbitingBoulderCount;
        Check(count >= 3, "rocks in orbit");
        Capture("orbit");
        Check(controls.HandleShortcut(KeyCode.Alpha5) && actions.OrbitingBoulderCount == count-1, "throw a rock");
        Check(controls.Execute(ToggleImpact) && looks.Impact, "enable impact");
        Check(controls.HandleShortcut(KeyCode.I) && looks.ImpactFrame == 1 && actions.Frozen, "freeze on impact");
        var ink = Capture("ink");
        yield return null;
        Check(looks.ImpactFrame == 2, "invert on frame two");
        var inverse = Capture("inverse");
        Check(Change(ink, inverse) > .72f, "opposite ink pixels");
        yield return null;
        Check(looks.ImpactFrame == 3, "last requested impact frame");
        yield return null;
        Check(looks.ImpactFrame == 0, "restore frame four");
        controls.Execute(ToggleImpact);
        yield return new WaitForSecondsRealtime(.22f);
        controls.ResetAll();
        yield return null;
        foreach (var cmd in new[]{ToggleBuild, ToggleSpells, ToggleFlashStep}) Check(controls.Execute(cmd), cmd.ToString());
        yield return null;
        var raw = Capture("village");
        Check(controls.Execute(TogglePaper), "enable paper");
        var paper = Capture("paper");
        Check(Change(raw, paper) > .5f, "paper transforms scene");
        Check(controls.Execute(CyclePalette), "toggle palette");
        var alternate = Capture("midnight");
        Check(Change(paper, alternate) > .5f, "live color replacement");
        Check(controls.Execute(CyclePalette), "cycle to eclipse");
        var eclipse = Capture("eclipse");
        Check(Change(alternate, eclipse) > .5f, "crimson eclipse palette");
        Check(controls.Execute(ToggleAscii), "enable ASCII");
        var layered = Capture("layered");
        Check(Change(eclipse, layered) > .10f, "paper and ASCII composited");
        controls.Execute(TogglePaper);
        var ascii = Capture("ascii");
        Check(Change(ascii, raw) > .1f, "structural glyph coverage");
        Check(controls.Execute(CyclePatternMix) && looks.StructuralMix == .75f, "use both symbol alphabets");
        var mixed = Capture("ascii-mix");
        Check(Change(mixed, ascii) > .01f, "mixed grid glyphs");
        Check(controls.Execute(ToggleGlyphProjection), "switch to wrapped type");
        var wrapped = Capture("ascii-surface");
        Check(Change(wrapped, ascii) > .1f, "world-space and screen-space letters");
        controls.Execute(CyclePatternMix);
        controls.Execute(CyclePatternMix);
        controls.Execute(CyclePatternMix);
        Check(looks.StructuralMix == 0f, "reach six-family mode");
        var original = Capture("ascii-families");
        Check(Change(original, wrapped) > .001f, "mixed surface glyphs");
        Check(controls.Execute(ToggleGlyphProjection), "restore type grid");
        controls.SetQuality(VisualEffectsQuality.Low);
        Capture("low");
        controls.ResetAll();
        yield return null;
        Check(actions.BuildEnabled && actions.SpellsEnabled && actions.FlashStepEnabled &&
              !looks.Ascii && looks.StructuralMix == 1f && !looks.Paper && !looks.Impact && looks.Clouds, "reset to entry settings");
        lab.LookAt(new Vector3(.5f,1.72f,3f));
        yield return null;
        var start = lab.Avatar.position;
        float fov = cam.fieldOfView;
        Check(controls.HandleShortcut(KeyCode.Alpha6), "safe flash-step");
        Check(Vector3.Distance(start, lab.Avatar.position) > 4f && Mathf.Abs(cam.fieldOfView-fov-12) < .01f,
            "atomic movement and 12 degree punch");
        var landing = lab.Avatar.position;
        Capture("flash");
        yield return new WaitForSecondsRealtime(.22f);
        Check(lab.Avatar.position == landing && Mathf.Abs(cam.fieldOfView-fov) < .01f, "no travel frames or permanent FOV change");
        Capture("landed");
        Check(home.Length > 0, "sample completed");
    }
}