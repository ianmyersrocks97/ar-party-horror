using System;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror
{
    /// <summary>
    /// Cold-launch with boolean Android intent extra HAUNT_FRAME_AUDIT or set
    /// the matching integer PlayerPref to 1. No file, pose, frame image or network
    /// output. Search local Unity logs for [HAUNT_FRAME_AUDIT].
    /// </summary>
    public sealed class HorrorFrameAudit : MonoBehaviour
    {
        public const string OptIn = "HAUNT_FRAME_AUDIT";
        public const int Duration = 600;

        // Nearest-rank percentiles at quarter-millisecond resolution. The last
        // bucket represents >=1 second. Preserve the exact maximum separately.
        public sealed class Samples
        {
            readonly int[] bins = new int[4001];
            double previous = double.NaN;
            public int Frames { get; private set; }
            public double Seconds { get; private set; }
            public double MaxMs { get; private set; }
            public int Over40Ms { get; private set; }
            public bool Complete => Seconds >= Duration;
            public int ThermalStatus { get; private set; } = -1;
            public int PeakThermal { get; private set; } = -1;

            public void Thermal(int status)
            {
                ThermalStatus = status >= 0 && status <= 6 ? status : -1;
                PeakThermal = Math.Max(PeakThermal, ThermalStatus);
            }

            public void Interrupt() => previous = double.NaN;

            public void Frame(double now, bool tracking)
            {
                if (Complete) return;
                if (!tracking || double.IsNaN(now) || double.IsInfinity(now))
                {
                    Interrupt();
                    return;
                }
                double dt = now - previous;
                previous = now;
                if (!(dt > 0)) return; // first frame after start, interruption or clock reset
                Frames++;
                Seconds += dt;
                double ms = dt * 1000;
                if (ms > 40) Over40Ms++;
                MaxMs = Math.Max(MaxMs, ms);
                bins[(int)Math.Min(4000, Math.Round(ms*4))]++;
            }

            public double Percentile(int percentile)
            {
                if (Frames == 0) return double.NaN;
                int rank = (int)Math.Ceiling(Frames * (Math.Max(1, Math.Min(100, percentile))/100.0));
                for (int i = 0; i < bins.Length; i++)
                    if ((rank -= bins[i]) <= 0) return i * .25;
                return double.NaN;
            }
        }

        readonly Samples samples = new Samples();
        RoomLocationTracker tracker;
        double nextSearch, nextReport, nextThermal;
        bool paused, focused = true;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Install()
        {
            if (!Requested() || FindObjectOfType<HorrorFrameAudit>()) return;
            var root = new GameObject("HAUNT local AR frame audit");
            DontDestroyOnLoad(root);
            root.AddComponent<HorrorFrameAudit>();
        }

        static bool Requested()
        {
            if (PlayerPrefs.GetInt(OptIn, 0) == 1) return true;
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                using (var activity = player.GetStatic<AndroidJavaObject>("currentActivity"))
                using (var intent = activity.Call<AndroidJavaObject>("getIntent"))
                    return intent.Call<bool>("getBooleanExtra", OptIn, false);
            }
            catch (Exception) { return false; }
#else
            return false;
#endif
        }

        static int ReadThermal()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var version = new AndroidJavaClass("android.os.Build$VERSION"))
                    if (version.GetStatic<int>("SDK_INT") < 29) return -1;
                using (var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                using (var activity = player.GetStatic<AndroidJavaObject>("currentActivity"))
                using (var power = activity.Call<AndroidJavaObject>("getSystemService", "power"))
                    return power.Call<int>("getCurrentThermalStatus");
            }
            catch (Exception) { return -1; }
#else
            return -1;
#endif
        }

        void OnEnable() => ARSession.stateChanged += StateChanged;
        void OnDisable() => ARSession.stateChanged -= StateChanged;
        void StateChanged(ARSessionStateChangedEventArgs change)
        {
            if (change.state != ARSessionState.SessionTracking) samples.Interrupt();
        }
        void OnApplicationPause(bool value) { paused = value; samples.Interrupt(); }
        void OnApplicationFocus(bool value) { focused = value; samples.Interrupt(); }

        void LateUpdate()
        {
            double now = Time.realtimeSinceStartupAsDouble;
            if (paused || !focused || ARSession.state != ARSessionState.SessionTracking)
            {
                samples.Interrupt();
                return;
            }
            if (!tracker && now >= nextSearch)
            {
                tracker = FindObjectOfType<RoomLocationTracker>();
                nextSearch = now + 1;
            }
            if (!tracker || !tracker.isActiveAndEnabled || !tracker.IsActive ||
                !tracker.TrackedCamera || !tracker.TrackedCamera.isActiveAndEnabled)
            {
                samples.Interrupt();
                return;
            }

            samples.Frame(now, true);
            if (samples.Frames == 0) return;
            if (samples.Seconds >= nextThermal || samples.Complete)
            {
                samples.Thermal(ReadThermal());
                nextThermal += 10;
            }
            if (samples.Seconds >= nextReport || samples.Complete)
            {
                Report(samples.Complete ? "complete" : "progress");
                nextReport += 60;
            }
            if (samples.Complete) Destroy(gameObject);
        }

        void OnApplicationQuit()
        {
            if (samples.Frames > 0 && !samples.Complete) Report("partial");
        }

        void Report(string state)
        {
            // -1 = unavailable, never silently assume a cool device.
            var s = samples;
            Debug.Log(FormattableString.Invariant($"[HAUNT_FRAME_AUDIT] {state} tracked_s={s.Seconds:F2} frames={s.Frames} fps={s.Frames/s.Seconds:F2} p50_ms={s.Percentile(50):F2} p95_ms={s.Percentile(95):F2} p99_ms={s.Percentile(99):F2} max_ms={s.MaxMs:F2} over40_ms={s.Over40Ms} thermal={s.ThermalStatus} peak_thermal={s.PeakThermal}"));
        }
    }
}
