#if UNITY_EDITOR
using System;
using System.Collections;
using System.IO;
using System.Reflection;
using System.Text;
using UnityEditor;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.UI;
using ARPartyHorror;

// Real-network PlayMode check: creates a fresh guest party on the running parent host,
// then the REAL Unity SocketIO client joins, readies and all-stops. No mocks.
public static class Phase1NetworkCheck
{
    const string LogPath = @"C:\Users\ianmy\AppData\Local\Temp\haunt-phase1-network-check-20261115.log";
    const string PrefState = "Phase1NetworkCheck.State";
    const int StateIdle = 0, StateWantPlay = 1;
    const string HostUrl = "http://127.0.0.1:3218", HostName = "QAHost", GuestName = "QAUnity";
    static int checks, fails;
    static bool prefHadUrl, prefHadName;
    static string prefUrl, prefName;
    static readonly StringBuilder body = new StringBuilder();
    [Serializable] public sealed class CreatePartyResp { public bool ok; public string partyId; public string error; }

    public static void ScheduleAndRun()
    {
        EditorPrefs.SetInt(PrefState, StateWantPlay);
        Debug.Log("[PNC] schedule isPlaying=true");
        EditorApplication.isPlaying = true;
    }

    [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
    static void OnAfterSceneLoad()
    {
        if (EditorPrefs.GetInt(PrefState, StateIdle) != StateWantPlay) return;
        EditorPrefs.SetInt(PrefState, StateIdle);
        Debug.Log("[PNC] AfterSceneLoad spawn runner");
        Runner.Spawn();
    }

    static void Check(string name, bool ok)
    {
        checks++;
        if (!ok) fails++;
        body.Append(ok ? "PASS " : "FAIL ").Append(name).Append('\n');
    }
    static void Fail(string name) { checks++; fails++; body.Append("FAIL ").Append(name).Append('\n'); }

    static void Finish()
    {
        if (checks == 0) Fail("zero-checks");
        if (prefHadUrl) PlayerPrefs.SetString("phase1.url", prefUrl); else PlayerPrefs.DeleteKey("phase1.url");
        if (prefHadName) PlayerPrefs.SetString("phase1.name", prefName); else PlayerPrefs.DeleteKey("phase1.name");
        PlayerPrefs.Save();
        int exit = fails == 0 ? 0 : 1;
        var s = new StringBuilder();
        s.AppendLine("=== Haunt Phase 1 network check (real Unity SocketIO guest) ===");
        s.AppendLine("Host " + HostUrl + " | checks " + checks + " | failures " + fails);
        s.AppendLine("RESULT: " + (fails == 0 ? "ALL PASS" : "FAILURES DETECTED"));
        s.AppendLine("Scope: real Unity SocketIO client interop with the running parent host.");
        s.AppendLine("Host protocol is covered by the Node wire test; physical-phone AR, anchors and play-phase tagging stay OPEN.");
        s.AppendLine();
        s.Append(body);
        try { File.WriteAllText(LogPath, s.ToString()); } catch (Exception e) { Debug.LogWarning("[PNC] log write failed: " + e.GetType().Name); }
        Debug.Log(s.ToString());
        Debug.Log("[PNC] exit " + exit);
        try { EditorApplication.isPlaying = false; } catch { }
        EditorApplication.Exit(exit);
    }

    sealed class Runner : MonoBehaviour
    {
        Phase1Flow flow; Phase1Ui ui; SocketClient socket; Type flowType;
        bool started, finished, mainThreadOk = true, connected, joined, joinedOk, phaseChanged, allStopped, disconnected;
        float startedAt;
        int mainThreadId, errorCount;
        string joinedRoomId, joinedPhase, phaseFrom, phaseTo, stopReason, disconnectReason, lastError;

        public static void Spawn()
        {
            var go = new GameObject("Phase1NetworkCheckRunner");
            UnityEngine.Object.DontDestroyOnLoad(go);
            go.AddComponent<Runner>();
        }
        void Awake() { mainThreadId = System.Threading.Thread.CurrentThread.ManagedThreadId; }
        void Update()
        {
            if (!started) { started = true; StartCoroutine(Guard()); return; }
            if (!finished && Time.realtimeSinceStartup - startedAt > 150f) { Fail("overall-timeout"); Done(); }
        }
        IEnumerator Guard()
        {
            startedAt = Time.realtimeSinceStartup;
            prefHadUrl = PlayerPrefs.HasKey("phase1.url"); prefUrl = PlayerPrefs.GetString("phase1.url", "");
            prefHadName = PlayerPrefs.HasKey("phase1.name"); prefName = PlayerPrefs.GetString("phase1.name", "");
            var co = Run();
            while (true)
            {
                bool moved;
                try { moved = co.MoveNext(); } catch (Exception e) { Fail("exception-" + e.GetType().Name); break; }
                if (!moved) break;
                yield return co.Current;
            }
            Done();
        }
        void Done() { if (finished) return; finished = true; Unsubscribe(); Phase1NetworkCheck.Finish(); }

        IEnumerator Run()
        {
            flow = UnityEngine.Object.FindObjectOfType<Phase1Flow>();
            if (flow == null) { Fail("flow-instance"); yield break; }
            Check("flow-instance", true);
            flowType = typeof(Phase1Flow);
            ui = Field("ui") as Phase1Ui;
            socket = Field("socket") as SocketClient;
            Check("real-ui-built", ui != null && ui.UrlField != null && ui.ConnectButton != null && ui.CodeField != null);
            Check("real-socket-present", socket != null);
            if (ui == null || socket == null) yield break;
            Check("real-bootstrap-root", socket.gameObject.name == "Phase1Root");
            Subscribe();

            string partyId = null;
            using (var health = UnityWebRequest.Get(HostUrl + "/health"))
            {
                yield return health.SendWebRequest();
                Check("host-health-ok", health.result == UnityWebRequest.Result.Success && health.responseCode == 200
                    && (health.downloadHandler == null || health.downloadHandler.text.Contains("ok")));
            }
            using (var req = new UnityWebRequest(HostUrl + "/party/create", "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes("{\"hostName\":\"" + HostName + "\",\"frontCameraOptIn\":false}"));
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("Content-Type", "application/json");
                yield return req.SendWebRequest();
                bool ok = req.result == UnityWebRequest.Result.Success;
                Check("http-create-success", ok);
                if (ok)
                {
                    try
                    {
                        var r = JsonUtility.FromJson<CreatePartyResp>(req.downloadHandler.text);
                        if (r != null && r.ok) partyId = r.partyId;
                    }
                    catch (Exception) { Fail("http-create-parse"); }
                }
            }
            Check("fresh-party-created", !string.IsNullOrEmpty(partyId) && partyId.Length == 6);
            if (string.IsNullOrEmpty(partyId)) yield break;

            ui.UrlField.text = HostUrl;
            ui.NameField.text = GuestName;
            ui.CodeField.text = partyId;

            if (!Click("connect-click", ui.ConnectButton)) yield break;
            yield return WaitFor("connected-event", () => connected, 25f);
            Check("socket-isconnected", socket.IsConnected);
            Check("backend-object-exists", Backend() != null);
            Check("state-text-connected", ui.StateText != null && ui.StateText.text.StartsWith("CONNECTED"));

            yield return WaitFor("join-interactable", () => Active(ui.JoinButton), 10f);
            if (!Click("join-click", ui.JoinButton)) yield break;
            yield return WaitFor("joined-event", () => joined, 20f);
            Check("joined-ok", joined && joinedOk);
            Check("joined-room-id", joinedRoomId == partyId);
            Check("joined-phase-lobby", joinedPhase == "lobby");
            Check("socket-partyid", socket.PartyId == partyId);
            Check("flow-inroom", ReadBool("inRoom"));
            Check("flow-guest", !ReadBool("isHost"));
            Check("flow-phase-lobby", ReadString("phase") == "lobby");
            Check("state-text-guest", ui.StateText != null && ui.StateText.text.Contains("GUEST"));
            Check("ui-roomcode-guest", ui.RoomCodeText != null && ui.RoomCodeText.text.Contains(partyId) && ui.RoomCodeText.text.Contains("GUEST"));

            Check("ready-active-lobby", Active(ui.ReadyButton));
            Check("ready-interactable-lobby", ui.ReadyButton != null && ui.ReadyButton.interactable);
            if (!Click("ready-click", ui.ReadyButton)) yield break;
            yield return WaitFor("phase-changed-scan", () => phaseChanged && phaseTo == "scan", 15f);
            Check("server-ready-triggered-scan", phaseFrom == "lobby" && phaseTo == "scan");
            Check("ready-sent", ReadBool("readySent"));
            Check("flow-phase-scan", ReadString("phase") == "scan");
            Check("guest-hint-active", ui.GuestHintText != null && ui.GuestHintText.gameObject.activeInHierarchy);
            Check("allstop-active-scan", Active(ui.AllStopButton));
            Check("allstop-interactable-scan", ui.AllStopButton != null && ui.AllStopButton.interactable);
            Check("guest-cantag", !CanTag());

            if (!Click("allstop-click", ui.AllStopButton)) yield break;
            yield return WaitFor("allstop-event", () => allStopped, 15f);
            Check("server-allstop-received", allStopped);
            yield return WaitFor("flow-stopped", () => ReadBool("isStopped"), 5f);
            Check("flow-phase-ended", ReadString("phase") == "ended");
            Check("allstop-not-interactable", ui.AllStopButton == null || !ui.AllStopButton.interactable);
            Check("tagging-disabled-after-stop", !CanTag());
            Check("no-server-error", errorCount == 0);
            Check("events-main-thread", mainThreadOk);
            Check("no-unexpected-disconnect", !disconnected);
            if (disconnected || allStopped || errorCount > 0)
                body.Append("INFO ").Append(disconnectReason).Append(" | ").Append(stopReason).Append(" | ").Append(lastError).Append('\n');
        }

        void Subscribe()
        {
            socket.Connected += HConnected; socket.Disconnected += HDisconnected;
            socket.OnJoined += HJoined; socket.OnPhaseChanged += HPhaseChanged;
            socket.OnAllStop += HAllStop; socket.OnError += HError;
        }
        void Unsubscribe()
        {
            if (socket == null) return;
            try
            {
                socket.Connected -= HConnected; socket.Disconnected -= HDisconnected;
                socket.OnJoined -= HJoined; socket.OnPhaseChanged -= HPhaseChanged;
                socket.OnAllStop -= HAllStop; socket.OnError -= HError;
            }
            catch (Exception) { }
        }
        void Mark() { if (System.Threading.Thread.CurrentThread.ManagedThreadId != mainThreadId) mainThreadOk = false; }
        void HConnected() { Mark(); connected = true; }
        void HDisconnected(string reason) { Mark(); disconnected = true; disconnectReason = reason; }
        void HJoined(bool ok, string error, string playerId, string token, RoomData room)
        { Mark(); joined = true; joinedOk = ok; joinedRoomId = room != null ? room.id : null; joinedPhase = room != null ? room.phase : null; }
        void HPhaseChanged(string from, string to)
        { Mark(); if (!string.IsNullOrEmpty(to)) { phaseChanged = true; phaseFrom = from; phaseTo = to; } }
        void HAllStop(string reason, string triggeredBy) { Mark(); allStopped = true; stopReason = reason; }
        void HError(string code, string message) { Mark(); errorCount++; lastError = code; }

        IEnumerator WaitFor(string label, Func<bool> cond, float timeout)
        {
            float deadline = Time.realtimeSinceStartup + timeout;
            while (!cond() && Time.realtimeSinceStartup < deadline) yield return null;
            Check(label, cond());
        }
        bool Click(string label, Button b)
        {
            bool ok = Active(b);
            Check(label, ok);
            if (ok) b.onClick.Invoke();
            return ok;
        }
        static bool Active(Button b) { return b != null && b.gameObject.activeInHierarchy && b.interactable; }
        object Field(string name)
        {
            var f = flowType != null ? flowType.GetField(name, BindingFlags.NonPublic | BindingFlags.Instance) : null;
            return f != null ? f.GetValue(flow) : null;
        }
        bool ReadBool(string name) { object v = Field(name); return v is bool && (bool)v; }
        string ReadString(string name) { return Field(name) as string; }
        object Backend()
        {
            var f = typeof(SocketClient).GetField("socket", BindingFlags.NonPublic | BindingFlags.Instance);
            return f != null ? f.GetValue(socket) : null;
        }
        bool CanTag()
        {
            var m = flowType != null ? flowType.GetMethod("CanTag", BindingFlags.NonPublic | BindingFlags.Instance) : null;
            try { return m != null && (bool)m.Invoke(flow, null); } catch (Exception) { return false; }
        }
    }
}
#endif
