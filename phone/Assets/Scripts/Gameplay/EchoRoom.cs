using System;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    // One interruptible sound source and one pooled overlay, submitted to the AR camera only.
    // "Camera faults" affect the illustrated instrument, never the feed, timing or room frame.
    public sealed partial class EchoRoom : IDisposable
    {
        readonly AudioClip[] clips = new AudioClip[195];
        readonly bool[] prepared = new bool[195];
        AudioSource voice;
        AudioLowPassFilter filter;
        AudioClip hiss, motor, carrier;
        Camera camera;
        Vector3 anchor;
        int active, pulse;
        float progress;
        bool disposed;

        public static bool Supports(int id)
        {
            switch (id)
            {
                case 1: case 9: case 10: case 18: case 20: case 25:
                case 26: case 27: case 32: case 33: case 38: case 40: case 41: case 42:
                case 43: case 44: case 45: case 46: case 49: case 50:
                case 101: case 102: case 103: case 106: case 107: case 108: case 109:
                case 110: case 111: case 113: case 114: case 120: case 123: case 125:
                case 133: case 136: case 137: case 142: case 143: case 144: case 147:
                case 148: case 150: case 151: case 152: case 165: case 172: case 173:
                case 185: case 193: case 194: return true;
                default: return false;
            }
        }

        static bool SoundOnly(int id) => id >= 26 && id <= 50;
        public bool Ready(int id) => !disposed && Supports(id) && prepared[id] &&
            (SoundOnly(id) ? voice && clips[id] && clips[id].loadState == AudioDataLoadState.Loaded : ink && mesh);

        // For diagnostics. The director prepares just its scheduled ID.
        public void Prepare()
        {
            for (int i = 1; i < prepared.Length; i++) if (Supports(i)) Prepare(i);
        }

        public void Prepare(int id)
        {
            if (disposed || !Supports(id) || prepared[id]) return;
            if (!SoundOnly(id) && !ink)
            {
                Shader shader = Resources.Load<Shader>("HauntEchoRoom");
                if (!shader || !shader.isSupported) return;
                ink = new Material(shader);
                mesh = new Mesh { name = "Trace on the lens" };
                mesh.MarkDynamic();
            }
            clips[id] = Sound(id);
            if (clips[id] && !voice)
            {
                var go = new GameObject("Echo • receiver");
                voice = go.AddComponent<AudioSource>();
                voice.playOnAwake = false;
                voice.spatialBlend = 0;
                voice.dopplerLevel = 0;
                go.AddComponent<AudioHighPassFilter>().cutoffFrequency = AmbientLaneMixer.Safety.HighPassHz;
                filter = go.AddComponent<AudioLowPassFilter>();
            }
            prepared[id] = true;
        }

        // The two periodic mechanical signals have whole cycles in 1000 samples.
        // The receiver needs a longer noise bed or the loop itself becomes a tone.
        static AudioClip Signal(string name, int mode)
        {
            const int crossfade = 480; // 40 ms equal-power overlap at 12 kHz
            int length = mode == 0 ? 18000 : 1000;
            var data = new float[length];
            for (int i = 0; i < length; i++)
            {
                if (mode == 0)
                {
                    float noise = Hash(i) - .5f;
                    if (i < crossfade)
                    {
                        float mix = i / (crossfade - 1f);
                        noise = (Hash(length-1+i) - .5f) * Mathf.Sqrt(1-mix) + noise * Mathf.Sqrt(mix);
                    }
                    data[i] = .84f * noise;
                    continue;
                }
                float a = 2 * Mathf.PI * i / length;
                data[i] = mode == 1 ? .4f * Mathf.Sin(9*a) + .16f * Mathf.Sin(10*a) + .11f * Mathf.Sin(27*a) :
                    .46f * Mathf.Sin(63*a) + .09f * Mathf.Sin(126*a);
            }
            var clip = AudioClip.Create(name, length, 1, 12000, false);
            clip.SetData(data, 0);
            return clip;
        }

        AudioClip Sound(int id)
        {
            string key;
            switch (id)
            {
                case 18: case 42: case 110: case 113: case 152: case 172: case 173:
                    if (!hiss) hiss = Signal("Needle", 0);
                    return hiss;
                case 26: case 49: case 114: case 148:
                    if (!motor) motor = Signal("Motor", 1);
                    return motor;
                case 43: case 144: case 151:
                    if (!carrier) carrier = Signal("Carrier", 2);
                    return carrier;
                case 27: key = "creak-2"; break;
                case 32: case 33: key = "whisper-2"; break;
                case 38: key = "mon-metal-1"; break;
                case 40: case 44: case 123: key = "glass-tick"; break;
                case 41: case 45: key = "bell"; break;
                case 46: key = "glass-tick"; break;
                case 50: key = "heartbeat-slow"; break;
                case 165: key = "creak-1"; break;
                case 185: key = "swing-1"; break;
                case 193: key = "scrape-2"; break;
                default: return null;
            }
            var clip = Resources.Load<AudioClip>("Audio/" + key);
            if (clip && clip.loadState == AudioDataLoadState.Unloaded) clip.LoadAudioData();
            return clip;
        }

        public bool Play(int id, Camera cam, bool silent = false)
        {
            Stop();
            if (!cam || !Ready(id) || silent && SoundOnly(id)) return false;
            AudioClip clip = clips[id];
            bool audible = !silent && clip && voice && clip.loadState == AudioDataLoadState.Loaded;
            active = id;
            camera = cam;
            anchor = cam.ViewportToWorldPoint(new Vector3(id == 165 ? .72f : .28f, id == 193 ? .29f : .39f, 1.8f));
            pulse = 0;
            progress = 0;
            if (audible)
            {
                voice.clip = clip;
                voice.loop = clip == hiss || clip == motor || clip == carrier;
                voice.volume = 0;
                voice.panStereo = id == 32 ? -.91f : id == 33 ? .91f : 0;
                voice.pitch = 1;
                filter.cutoffFrequency = 16000;
                if (Application.isPlaying) voice.Play();
            }
            return true;
        }

        public void Tick(float t)
        {
            if (active == 0) return;
            if (!camera || !(t >= 0 && t < 1)) { Stop(); return; }
            // A fresh host timestamp may trail our extrapolation. Do not retrigger
            // the same threshold, including pulses made with the volume envelope.
            progress = Mathf.Max(progress, t);
            if (voice && voice.clip) Mix(progress);
            if (SoundOnly(active)) return;
            Draw(progress);
        }

        static float Bell(float d) => Mathf.Max(0, 1 - d*d);
        static float Beat(float time, float period, float width)
            => Bell((Mathf.Repeat(time + width, period) - width) / width);

        void Mix(float t)
        {
            float gain = .37f, pitch = 1, cutoff = 15500;
            float u = t * 2.4f;
            int hit = 0;
            switch (active)
            {
                case 18: gain = .3f*Bell((t-.17f)*13) + .03f*(1-t); cutoff = 5800; break;
                case 26: pitch = 1.04f-.38f*t; gain = .24f * (1-Mathf.SmoothStep(0,1,t*2)); break;
                case 27: pitch = .82f; voice.panStereo = -.6f+.4f*t; break;
                case 32: case 33: pitch = .95f; gain = .49f; break;
                case 38: pitch = .49f + .06f*Mathf.Sin(5*t); cutoff = 1700; gain = .48f; break;
                case 40: hit = (int)(u / .97f); pitch = hit % 2 == 0 ? .84f : .71f; break;
                case 41: pitch = .55f; cutoff = 1900; gain = .5f; break;
                case 42: gain = .27f * Bell((t-.58f)*2); cutoff = 700 + 4000*t; break;
                case 43: // A number station sending three groups of one, two and three carrier bursts.
                    float local = u % .8f;
                    gain = local < .2f * (1 + (int)(u/.8f)) ? .21f*Beat(local-.08f,.2f,.073f) : 0;
                    break;
                case 44: hit = (int)(t * (7 - t*2)); pitch = 1.85f-.5f*t; gain = .25f; break;
                case 45: pitch = 1.68f - .72f*t + .027f*Mathf.Sin(19*t); gain = .26f; break;
                case 46: hit = Mathf.Min(4, (int)(Mathf.Sqrt(t)*7)); pitch = 1.43f+.54f*Hash(hit+15);
                    voice.panStereo = .5f + .4f*Hash(hit+22); gain = .36f/(1+hit*.21f); break;
                case 49: pitch = 2.1f+.19f*Mathf.Sin(u*12)+.09f*Mathf.Sin(45*u);
                    voice.panStereo = .74f*Mathf.Sin(5*t); gain = .16f; break;
                case 50: gain = .5f; break;
                case 110: gain = .044f; cutoff = 1200; break;
                case 113: gain = .19f*Beat(t-.3f,.41f,.06f); cutoff = 5900; break;
                case 114: cutoff = 1450-1210*Bell((t-.5f)*2); gain = .21f; pitch = 1.5f-.59f*t; break;
                case 123: pitch = 1.36f; gain = .25f; break;
                case 144: gain = .13f*Bell((t-.51f)*10); break;
                case 148: gain = .092f; pitch = .86f; break;
                case 151: pitch = 1.8f; gain = .15f*Beat(u-.18f,.48f,.068f); break;
                case 152: gain = .22f; cutoff = 600 + 3800*Mathf.Repeat(t*3.5f,1); break;
                case 165: pitch = .72f; gain = .25f; break;
                case 172: gain = .038f + .27f*Beat(u-.12f,.57f,.062f); cutoff = 3100; break;
                case 173: gain = .23f*Bell((t-.65f)*4); cutoff = 4600; break;
                case 185: pitch = 1.23f; break;
                case 193: pitch = .7f; gain = .34f; break;
            }
            voice.volume = gain * Mathf.Clamp01(t*30) * Mathf.Clamp01((1-t)*10);
            voice.pitch = pitch;
            filter.cutoffFrequency = cutoff;
            if (hit > pulse)
            {
                pulse = hit;
                if (Application.isPlaying) voice.Play();
            }
            if (voice.isPlaying && voice.volume > .001f) HauntSounds.MarkSpoke();
        }

        public void Stop()
        {
            if (voice && voice.clip) { voice.Stop(); voice.clip = null; }
            camera = null;
            active = 0;
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            Stop();
            if (voice) RoomHauntEffects.Release(voice.gameObject);
            RoomHauntEffects.Release(hiss);
            RoomHauntEffects.Release(motor);
            RoomHauntEffects.Release(carrier);
            RoomHauntEffects.Release(mesh);
            RoomHauntEffects.Release(ink);
            Array.Clear(clips, 0, clips.Length);
        }
    }
}
