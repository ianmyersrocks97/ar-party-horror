#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Reflection;
using ARPartyHorror;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;

// Render the actual room file with the shipping native viewer, without a phone emulator.
public static class RoomMapCoverageCheck
{
    const string RunKey = "Haunt.RoomMapCoverage.Run";
    public static void Run()
    {
        EditorPrefs.SetBool(RunKey, true);
        EditorApplication.isPlaying = true;
    }
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (!EditorPrefs.GetBool(RunKey, false)) return;
        EditorPrefs.DeleteKey(RunKey);
        new GameObject("Room coverage check").AddComponent<Runner>();
    }
    static T Field<T>(object obj, string name) => (T)obj.GetType().GetField(name, BindingFlags.Instance | BindingFlags.NonPublic).GetValue(obj);
    public sealed class Runner : MonoBehaviour
    {
        IEnumerator Start()
        {
            var configPath = Environment.GetEnvironmentVariable("HAUNT_COVERAGE_CHECK");
            var config = JObject.Parse(File.ReadAllText(configPath));
            var evidence = new JArray();
            var viewer = gameObject.AddComponent<RoomMapViewer>();
            foreach (var item in (JArray)config["files"])
            {
                var load = viewer.ShowFile(item["file"].ToString());
                float deadline = Time.realtimeSinceStartup + 90;
                while (!load.IsCompleted && Time.realtimeSinceStartup < deadline) yield return null;
                if (!load.IsCompleted || load.IsFaulted || !load.Result) { Debug.LogError("Coverage file failed: " + item); EditorApplication.Exit(1); yield break; }
                yield return null; yield return null;
                var camera = Field<Camera>(viewer, "viewCamera");
                var original = camera.targetTexture;
                var target = new RenderTexture(450, 900, 24); target.Create();
                if (item["center"] != null)
                {
                    var c = (JArray)item["center"];
                    viewer.GetType().GetField("center", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(viewer, new Vector3(-(float)c[0], (float)c[1], (float)c[2]));
                    viewer.GetType().GetField("radius", BindingFlags.Instance | BindingFlags.NonPublic).SetValue(viewer, (float)item["radius"]);
                }
                camera.targetTexture = target; camera.aspect = 0.5f; viewer.ResetView();
                if (item["cameraPosition"] != null && item["cameraForward"] != null)
                {
                    var p = (JArray)item["cameraPosition"]; var f = (JArray)item["cameraForward"];
                    var u = item["cameraUp"] as JArray;
                    camera.transform.position = new Vector3((float)p[0], (float)p[1], (float)p[2]);
                    var up = u == null ? Vector3.up : new Vector3((float)u[0], (float)u[1], (float)u[2]);
                    camera.transform.rotation = Quaternion.LookRotation(new Vector3((float)f[0], (float)f[1], (float)f[2]), up);
                    if (item["verticalFieldOfView"] != null) camera.fieldOfView = (float)item["verticalFieldOfView"];
                }
                camera.Render();
                var old = RenderTexture.active; RenderTexture.active = target;
                var image = new Texture2D(450, 900, TextureFormat.RGB24, false);
                image.ReadPixels(new Rect(0, 0, 450, 900), 0, 0); image.Apply(); RenderTexture.active = old;
                int visible = 0;
                foreach (var pixel in image.GetPixels32()) if (pixel.r > 30 || pixel.g > 30 || pixel.b > 40) visible++;
                string name = item["name"].ToString();
                File.WriteAllBytes(Path.Combine(config["output"].ToString(), name + ".png"), image.EncodeToPNG());
                evidence.Add(new JObject { ["name"] = name, ["visiblePixels"] = visible, ["visibleFraction"] = visible / 405000f,
                    ["radius"] = Field<float>(viewer, "radius"), ["distance"] = Field<float>(viewer, "distance"),
                    ["center"] = Field<Vector3>(viewer, "center").ToString("F3"), ["scope"] = "Unity Editor shipping viewer, portrait render; not a physical Android check" });
                camera.targetTexture = original; Destroy(image); target.Release(); Destroy(target); viewer.Clear();
                yield return null; yield return null;
            }
            File.WriteAllText(Path.Combine(config["output"].ToString(), config["report"].ToString()), evidence.ToString());
            EditorApplication.Exit(0);
        }
    }
}
#endif
