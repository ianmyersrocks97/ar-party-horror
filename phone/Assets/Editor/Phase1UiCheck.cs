#if UNITY_EDITOR
using System;
using System.IO;
using System.Reflection;
using System.Text;
using UnityEditor;
using UnityEngine;
using ARPartyHorror;

public static class Phase1UiCheck
{
    const string LogPath = @"C:\Users/ianmy\AppData\Local\Temp\haunt-phase1-ui-check-20261115.log";
    const string PrefKey = "Phase1UiCheck.State";
    const int StateIdle = 0;
    const int StateWantPlay = 1;

    static int checks;
    static int fails;
    static readonly StringBuilder log = new StringBuilder();

    public static void ScheduleAndRun()
    {
        EditorPrefs.SetInt(PrefKey, StateIdle);
        EditorPrefs.SetInt(PrefKey, StateWantPlay);
        Debug.Log("[PUC] schedule isPlaying=true");
        EditorApplication.isPlaying = true;
    }

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void OnAfterSceneLoad()
    {
        Debug.Log("[PUC] AfterSceneLoad state=" + EditorPrefs.GetInt(PrefKey, StateIdle));
        if (EditorPrefs.GetInt(PrefKey, StateIdle) != StateWantPlay) return;
        EditorPrefs.SetInt(PrefKey, StateIdle);
        Runner.Spawn();
    }

    static void Finish()
    {
        Debug.Log("[PUC] finish");
        EditorApplication.isPlaying = false;
        WriteLog();
        EditorApplication.Exit(exitCode);
    }

    static int exitCode;
    static void Check(string name, bool condition)
    {
        checks++;
        if (condition) log.Append("PASS " + name + "\n");
        else { fails++; log.Append("FAIL " + name + "\n"); }
    }

    static void Fail(string name)
    {
        checks++;
        fails++;
        log.Append("FAIL " + name + "\n");
    }

    static void SetField(Type t, object target, string name, object value)
    {
        var f = t.GetField(name, BindingFlags.NonPublic | BindingFlags.Instance);
        f.SetValue(target, value);
    }

    static void RunChecks()
    {
        var s_flow = UnityEngine.Object.FindObjectOfType<Phase1Flow>();
        Check("flow-instance", s_flow != null);
        if (s_flow == null) { Finish(); return; }

        var flowType = typeof(Phase1Flow);
        var uiField = flowType.GetField("ui", BindingFlags.NonPublic | BindingFlags.Instance);
        var refresh = flowType.GetMethod("RefreshUi", BindingFlags.NonPublic | BindingFlags.Instance);
        var canTag = flowType.GetMethod("CanTag", BindingFlags.NonPublic | BindingFlags.Instance);

        var mockGo = new GameObject("Phase1UiCheckMockSocket");
        var mock = mockGo.AddComponent<SocketClient>();
        var scType = typeof(SocketClient);
        var connected = scType.GetField("isConnected", BindingFlags.NonPublic | BindingFlags.Instance);
        connected.SetValue(mock, true);

        void Configure(string phase, bool inRoom, bool isHost, bool isStopped, bool readySent)
        {
            SetField(flowType, s_flow, "phase", phase);
            SetField(flowType, s_flow, "inRoom", inRoom);
            SetField(flowType, s_flow, "isHost", isHost);
            SetField(flowType, s_flow, "isStopped", isStopped);
            SetField(flowType, s_flow, "readySent", readySent);
            SetField(flowType, s_flow, "socket", mock);
            refresh.Invoke(s_flow, null);
        }

        Phase1Ui ui() => (Phase1Ui)uiField.GetValue(s_flow);

        Configure("lobby", true, true, false, false);
        Check("lobby-host-ready-active", ui().ReadyButton.gameObject.activeSelf);
        Check("lobby-host-ready-interactable", ui().ReadyButton.interactable);
        Check("lobby-host-allstop-visible", ui().AllStopButton.gameObject.activeSelf);
        Check("lobby-bg-opaque", Math.Abs(ui().BackgroundImage.color.a - 1f) < 0.001f);

        Configure("lobby", true, false, false, false);
        Check("lobby-guest-ready-active", ui().ReadyButton.gameObject.activeSelf);
        Check("lobby-guest-ready-interactable", ui().ReadyButton.interactable);

        Configure("scan", true, true, false, false);
        Check("scan-ready-active", ui().ReadyButton.gameObject.activeSelf);
        Check("scan-bg-transparent", Math.Abs(ui().BackgroundImage.color.a - 0f) < 0.001f);
        Check("scan-bg-not-raycast-target", !ui().BackgroundImage.raycastTarget);
        Check("scan-button-still-raycasts", ui().ReadyButton.targetGraphic.raycastTarget);
        Check("scan-allstop-visible", ui().AllStopButton.gameObject.activeSelf);
        Check("scan-allstop-interactable", ui().AllStopButton.interactable);
        Check("scan-cantag-enabled", (bool)canTag.Invoke(s_flow, null));

        Configure("play", true, true, false, false);
        Check("play-ready-not-active", !ui().ReadyButton.gameObject.activeSelf);
        Check("play-allstop-visible", ui().AllStopButton.gameObject.activeSelf);
        Check("play-allstop-interactable", ui().AllStopButton.interactable);
        Check("play-cantag-disabled", !(bool)canTag.Invoke(s_flow, null));

        Configure("ended", true, true, true, false);
        Check("ended-ready-not-active", !ui().ReadyButton.gameObject.activeSelf);
        Check("ended-allstop-visible", ui().AllStopButton.gameObject.activeSelf);
        Check("ended-allstop-not-interactable", !ui().AllStopButton.interactable);
        Check("ended-cantag-disabled-tagging-off", !(bool)canTag.Invoke(s_flow, null));

        GameObject.Destroy(mockGo);
        Finish();
    }

    static void WriteLog()
    {
        var summary = new StringBuilder();
        summary.AppendLine("=== Haunt Phase 1 UI check ===");
        summary.AppendLine("Checks: " + checks + "  Failures: " + fails);
        summary.AppendLine("RESULT: " + (fails == 0 ? "ALL PASS" : "FAILURES DETECTED"));
        summary.AppendLine();
        summary.Append(log);
        try
        {
            var dir = Path.GetDirectoryName(LogPath);
            if (!string.IsNullOrEmpty(dir) && !Directory.Exists(dir)) Directory.CreateDirectory(dir);
            File.WriteAllText(LogPath, summary.ToString());
        }
        catch (Exception e)
        {
            Debug.Log("[Phase1UiCheck] Could not write log: " + e);
        }
        Debug.Log(summary.ToString());
    }

    sealed class Runner : MonoBehaviour
    {
        static Runner instance;
        bool ran;

        public static void Spawn()
        {
            if (instance != null) return;
            var go = new GameObject("Phase1UiCheckRunner");
            UnityEngine.Object.DontDestroyOnLoad(go);
            instance = go.AddComponent<Runner>();
            Debug.Log("[PUC] runner spawned");
        }

        void Update()
        {
            if (ran) return;
            ran = true;
            if (EditorPrefs.GetInt(PrefKey, StateIdle) != StateIdle)
            {
                // Not our run; don't interfere.
                return;
            }
            Debug.Log("[PUC] runner update running checks");
            RunChecks();
        }
    }
}
#endif
