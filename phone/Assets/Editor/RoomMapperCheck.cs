#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Linq;
using System.Reflection;
using ARPartyHorror;
using Newtonsoft.Json.Linq;
using UnityEditor;
using UnityEngine;
using UnityEngine.UI;

public static class RoomMapperCheck
{
    const string RunKey = "Haunt.RoomMapper.RunCheck";
    const string Output = "D:/AR-Party-Horror/gameplay-dev/native-mapper-apk-20261116";
    public static void ScheduleAndRun()
    {
        PlayerSettings.insecureHttpOption = InsecureHttpOption.AlwaysAllowed;
        AssetDatabase.SaveAssets();
        EditorPrefs.SetBool(RunKey, true);
        EditorApplication.isPlaying = true;
    }
    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void Boot()
    {
        if (!EditorPrefs.GetBool(RunKey, false)) return;
        EditorPrefs.DeleteKey(RunKey);
        new GameObject("Room mapper check").AddComponent<Runner>();
    }
    static T Field<T>(object obj, string name) { return (T)obj.GetType().GetField(name, BindingFlags.Instance | BindingFlags.NonPublic).GetValue(obj); }
    static void Invoke(object obj, string method, params object[] args) { obj.GetType().GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic).Invoke(obj, args); }
    public class Runner : MonoBehaviour
    {
        JObject evidence = new JObject { ["scope"] = "Unity Editor native flow with actual PC GPU reconstruction and official example MP4; Android picker/device not verified", ["androidPickerVerified"] = false };
        IEnumerator Start()
        {
            var run = Run();
            while (true)
            {
                object current = null; bool next = false; Exception failure = null;
                try { next = run.MoveNext(); if (next) current = run.Current; } catch (Exception error) { failure = error; }
                if (failure != null) { evidence["pass"] = false; evidence["error"] = failure.ToString(); Finish(1); yield break; }
                if (!next) break;
                yield return current;
            }
            evidence["pass"] = true; Finish(0);
        }
        IEnumerator Run()
        {
            yield return null; yield return null;
            var config = JObject.Parse(File.ReadAllText(Output + "/check-private.json"));
            var flow = FindObjectOfType<RoomMapperFlow>();
            if (!flow) throw new Exception("Native mapper did not boot.");
            Field<InputField>(flow, "linkField").text = config["phoneUrl"].ToString();
            RoomMapperCheck.Invoke(flow, "OnConnect");
            float deadline = Time.realtimeSinceStartup + 20;
            while (!Field<bool>(flow, "connected") || Field<bool>(flow, "busy")) { if (Time.realtimeSinceStartup > deadline) throw new Exception("Connect failed: " + Field<string>(flow, "lastStatus")); yield return null; }
            evidence["connected"] = true;
            RoomMapperCheck.Invoke(flow, "OnVideoSelected", config["video"].ToString());
            if (!Field<Button>(flow, "uploadButton").interactable) throw new Exception("Native upload button is not enabled for selected video.");
            Field<Button>(flow, "uploadButton").onClick.Invoke();
            deadline = Time.realtimeSinceStartup + 180;
            while (Field<bool>(flow, "busy") || string.IsNullOrEmpty(Field<string>(flow, "glbPath")))
            {
                if (Field<string>(flow, "latestJobStatus") == "failed") throw new Exception("Native map job failed: " + Field<string>(flow, "lastStatus"));
                if (Time.realtimeSinceStartup > deadline) throw new Exception("Native upload/build/download timed out: " + Field<string>(flow, "lastStatus"));
                yield return null;
            }
            var path = Field<string>(flow, "glbPath");
            evidence["downloadBytes"] = new FileInfo(path).Length;
            if (new FileInfo(path).Length < 100000) throw new Exception("No substantial GLB was downloaded.");
            RoomMapperCheck.Invoke(flow, "OnViewMap"); deadline = Time.realtimeSinceStartup + 90;
            var viewer = flow.GetComponent<RoomMapViewer>();
            while (Field<bool>(flow, "busy") || !Field<GameObject>(viewer, "model")) { if (Time.realtimeSinceStartup > deadline) throw new Exception("Native GLB viewer failed: " + Field<string>(flow, "lastStatus")); yield return null; }
            var model = Field<GameObject>(viewer, "model");
            var filters = model.GetComponentsInChildren<MeshFilter>();
            int vertices = filters.Sum(f => f.sharedMesh.vertexCount);
            if (vertices < 1000) throw new Exception("Native GLB contains too little geometry.");
            evidence["nativeMeshCount"] = filters.Length; evidence["nativeVertexCount"] = vertices;
            var camera = Field<Camera>(viewer, "viewCamera"); camera.Render();
            var previous = RenderTexture.active; RenderTexture.active = camera.targetTexture;
            var image = new Texture2D(camera.targetTexture.width, camera.targetTexture.height, TextureFormat.RGB24, false);
            image.ReadPixels(new Rect(0, 0, image.width, image.height), 0, 0); image.Apply(); RenderTexture.active = previous;
            int visible = image.GetPixels32().Count(c => c.r > 30 || c.g > 30 || c.b > 40);
            evidence["visibleMapPixels"] = visible;
            File.WriteAllBytes(Output + "/native-map-view.png", image.EncodeToPNG()); Destroy(image);
            if (visible < 1000) throw new Exception("Native map camera did not render visible geometry.");
            Debug.Log("NATIVE_MAPPER_CHECK_PASS vertices=" + vertices);
        }
        void Finish(int code)
        {
            Directory.CreateDirectory(Output); File.WriteAllText(Output + "/native-flow-verification.json", evidence.ToString());
            Debug.Log("NATIVE_MAPPER_CHECK_EXIT " + code);
            EditorApplication.Exit(code);
        }
    }
}
#endif
