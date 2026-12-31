using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    public enum Heard { Nothing, Speech, Scream }

    /// <summary>Turns raw microphone blocks into "someone is talking" or "someone is shouting". Keeps no sound.</summary>
    public sealed class VoiceMeter
    {
        // Tune on real phones. Levels are RMS of a 20 ms frame, 0..1.
        public const float SpeechLevel = 0.015f, ScreamLevel = 0.3f, LoudWithoutDetector = 0.05f;
        private const int Window = 15, SpeechFrames = 10, ScreamFrames = 4;   // 200 ms voiced within 300 ms; 80 ms of shouting

        private readonly Func<short[], int, bool> isVoice;
        private short[] frame = new short[0];
        private int filled, voicedBits, loudRun;

        /// <param name="isVoice">Speech detector for one 20 ms mono frame at the given rate, or null to go by loudness alone.</param>
        public VoiceMeter(Func<short[], int, bool> isVoice) { this.isVoice = isVoice; }

        public void Clear()
        {
            Array.Clear(frame, 0, frame.Length);
            filled = voicedBits = loudRun = 0;
        }

        public Heard Feed(float[] block, int rate, int channels)
        {
            int size = rate / 50;
            if (size <= 0 || channels <= 0) return Heard.Nothing;
            if (frame.Length != size) { frame = new short[size]; Clear(); }
            var heard = Heard.Nothing;
            for (int i = 0; i + channels <= block.Length; i += channels)
            {
                float sum = 0f;
                for (int c = 0; c < channels; c++) sum += block[i + c];
                frame[filled++] = (short)(Mathf.Clamp(sum / channels, -1f, 1f) * short.MaxValue);
                if (filled < size) continue;
                filled = 0;
                Heard now = Frame(rate);
                if (now > heard) heard = now;
            }
            return heard;
        }

        private Heard Frame(int rate)
        {
            float level = Level(frame);
            bool voiced = level > SpeechLevel && (isVoice != null ? isVoice(frame, rate) : level > LoudWithoutDetector);
            voicedBits = (voicedBits << 1 | (voiced ? 1 : 0)) & ((1 << Window) - 1);
            loudRun = level > ScreamLevel ? loudRun + 1 : 0;
            if (loudRun >= ScreamFrames) return Heard.Scream;
            int count = 0;
            for (int bits = voicedBits; bits != 0; bits &= bits - 1) count++;
            return count >= SpeechFrames ? Heard.Speech : Heard.Nothing;
        }

        public static float Level(short[] frame)
        {
            double power = 0;
            foreach (short s in frame) power += (double)s * s;
            return (float)Math.Sqrt(power / frame.Length) / short.MaxValue;
        }
    }

    public enum MicPriority { Ambient = 0, Dread = 10, Scare = 20, Tutorial = 30, HauntMechanic = 40 }

    /// <summary>Single device-wide lease arbiter for Unity's shared Microphone API across all HAUNT owners.</summary>
    public static class MicArbiter
    {
        private static object activeOwner;
        private static MicPriority activePriority;
        private static Action activePreempt;
        private static int leaseGen;

        public static bool HasOwner => activeOwner != null;
        public static MicPriority ActivePriority => activeOwner != null ? activePriority : MicPriority.Ambient;
        public static bool IsOwner(object owner) => owner != null && ReferenceEquals(activeOwner, owner);

        public static bool TryAcquire(object owner, MicPriority priority, Action onPreempted)
        {
            if (owner == null) return false;
            if (activeOwner == null)
            {
                activeOwner = owner;
                activePriority = priority;
                activePreempt = onPreempted;
                leaseGen++;
                return true;
            }
            if (ReferenceEquals(activeOwner, owner))
            {
                activePriority = priority;
                activePreempt = onPreempted;
                return true;
            }
            if (priority <= activePriority) return false;

            var prevPreempt = activePreempt;
            activeOwner = null;
            activePriority = MicPriority.Ambient;
            activePreempt = null;
            int myGen = ++leaseGen;
            try
            {
                prevPreempt?.Invoke();
            }
            catch
            {
                // Keep arbiter consistent (already cleared) and rethrow so bugs aren't hidden.
                throw;
            }
            if (leaseGen != myGen) return IsOwner(owner);

            activeOwner = owner;
            activePriority = priority;
            activePreempt = onPreempted;
            return true;
        }

        public static void Release(object owner)
        {
            if (!IsOwner(owner)) return;
            activeOwner = null;
            activePriority = MicPriority.Ambient;
            activePreempt = null;
            leaseGen++;
        }

        public static void Reset()
        {
            activeOwner = null;
            activePriority = MicPriority.Ambient;
            activePreempt = null;
            leaseGen++;
        }
    }

    /// <summary>The phone's microphone, only while a scare runs. The Android build uses the WebRTC speech detector.</summary>
    public sealed class RoomEar : IDisposable
    {
        private readonly CamazotzMicrophone microphone;
        private readonly VoiceMeter meter;
        private Heard block;

        public bool Running => microphone.Running;
        /// <summary>Loudness of the last block, 0..1.</summary>
        public float Level => microphone.Level;

        public RoomEar(MicPriority priority = MicPriority.Ambient)
        {
            microphone = new CamazotzMicrophone(priority);
            meter = new VoiceMeter(IsVoice);
            microphone.Preempted = () => meter.Clear();
            microphone.Block = (samples, rate, channels) => block = meter.Feed(samples, rate, channels);
        }

        /// <param name="deaf">The phone itself is whispering: keep the microphone going but believe nothing.</param>
        public Heard Listen(float now, bool deaf)
        {
            block = Heard.Nothing;
            microphone.Poll(now);
            if (!deaf) return block;
            meter.Clear();
            return Heard.Nothing;
        }

        public void Stop()
        {
            if (microphone.Running) microphone.Stop();
            meter.Clear();
        }

#if UNITY_ANDROID && !UNITY_EDITOR
        private IntPtr detector;
        private bool broken;

        public void Dispose()
        {
            Stop();
            if (detector != IntPtr.Zero) WebRtcVad_Free(detector);
            detector = IntPtr.Zero;
            broken = true;
        }

        private bool IsVoice(short[] frame, int rate)
        {
            if (!broken && detector == IntPtr.Zero)
            {
                try
                {
                    detector = WebRtcVad_Create();
                    // Mode 3: fewest false alarms.
                    broken = detector == IntPtr.Zero || WebRtcVad_Init(detector) != 0 || WebRtcVad_set_mode(detector, 3) != 0;
                }
                catch (Exception e) when (e is DllNotFoundException || e is EntryPointNotFoundException)
                {
                    broken = true;
                }
                if (broken) Debug.LogWarning("[RoomEar] no speech detector; going by loudness.");
            }
            // It only knows 8, 16, 32 and 48 kHz and answers -1 for anything else.
            int answer = broken ? -1 : WebRtcVad_Process(detector, rate, frame, (UIntPtr)frame.Length);
            return answer >= 0 ? answer == 1 : VoiceMeter.Level(frame) > VoiceMeter.LoudWithoutDetector;
        }

        [DllImport("webrtcvad")] private static extern IntPtr WebRtcVad_Create();
        [DllImport("webrtcvad")] private static extern void WebRtcVad_Free(IntPtr handle);
        [DllImport("webrtcvad")] private static extern int WebRtcVad_Init(IntPtr handle);
        [DllImport("webrtcvad")] private static extern int WebRtcVad_set_mode(IntPtr handle, int mode);
        [DllImport("webrtcvad")] private static extern int WebRtcVad_Process(IntPtr handle, int rate, short[] frame, UIntPtr length);
#else
        public void Dispose() { Stop(); }

        private static bool IsVoice(short[] frame, int rate) => VoiceMeter.Level(frame) > VoiceMeter.LoudWithoutDetector;
#endif
    }
}
