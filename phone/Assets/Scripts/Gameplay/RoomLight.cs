using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>The host's clock as seen from this phone. Local time is any steady clock in milliseconds.</summary>
    public sealed class HostClock
    {
        // A message can only arrive late, never early, so the largest difference seen lately is the closest to the truth.
        // ponytail: ignores the fastest one-way trip (a few ms on home Wi-Fi); measure a round trip if phones ever look out of step.
        private const int Window = 20;
        private readonly double[] offsets = new double[Window];
        private int count;

        public void Clear() { count = 0; }
        public void Observe(double hostMs, double localMs) { offsets[count++ % Window] = hostMs - localMs; }

        public bool TryNow(double localMs, out double hostMs)
        {
            hostMs = 0;
            if (count == 0) return false;
            double best = double.MinValue;
            for (int i = 0; i < Mathf.Min(count, Window); i++) best = System.Math.Max(best, offsets[i]);
            hostMs = localMs + best;
            return true;
        }
    }

    public static class RoomLightLogic
    {
        public const float NeutralKelvin = 5000f, FlickerHz = 3f, FadeInMs = 250f, FadeOutMs = 800f;

        /// <summary>
        /// 0 black .. 1 bright, from whatever this phone reports. ARCore gives either a plain average or a full light probe, never
        /// both. ponytail: the probe curve is a guess until it has been compared on real phones; tune the 0.5 here.
        /// </summary>
        public static float? Level(ARLightEstimationData light)
        {
            if (light.averageBrightness.HasValue) return Mathf.Clamp01(light.averageBrightness.Value);
            if (!light.ambientSphericalHarmonics.HasValue) return null;
            float glow = Luminance(Ambient(light.ambientSphericalHarmonics.Value));
            return Mathf.Clamp01(glow / (glow + 0.5f));
        }

        public static float? Kelvin(ARLightEstimationData light)
        {
            if (light.averageColorTemperature.HasValue) return light.averageColorTemperature;
            if (light.ambientSphericalHarmonics.HasValue) return KelvinOf(Ambient(light.ambientSphericalHarmonics.Value));
            return light.colorCorrection.HasValue ? KelvinOf(light.colorCorrection.Value) : (float?)null;
        }

        public static Color Ambient(SphericalHarmonicsL2 sh) =>
            new Color(Mathf.Max(0f, sh[0, 0]), Mathf.Max(0f, sh[1, 0]), Mathf.Max(0f, sh[2, 0]));

        private static float Luminance(Color c) => 0.2126f * c.r + 0.7152f * c.g + 0.0722f * c.b;

        /// <summary>McCamy's formula on linear sRGB; null when there is no light to judge.</summary>
        public static float? KelvinOf(Color c)
        {
            float x = 0.4124f * c.r + 0.3576f * c.g + 0.1805f * c.b, y = Luminance(c), z = 0.0193f * c.r + 0.1192f * c.g + 0.9505f * c.b;
            float sum = x + y + z;
            if (!(sum > 0.0001f)) return null;
            float n = (x / sum - 0.3320f) / (0.1858f - y / sum);
            float k = 449f * n * n * n + 3525f * n * n + 6823.3f * n + 5520.33f;
            return float.IsNaN(k) ? (float?)null : Mathf.Clamp(k, 1800f, 12000f);
        }

        /// <summary>How the room's light is now: 1 untouched, 0.2 blackout. Same host time and seed give the same value on every phone.</summary>
        public static float Override(AtmosphereOverride o, double hostMs, bool kid)
        {
            if (o == null) return 1f;
            float age = (float)(hostMs - o.startsAtMs), left = (float)(o.startsAtMs + o.durationMs - hostMs);
            if (age <= 0f || left <= 0f) return 1f;
            float envelope = Mathf.SmoothStep(0f, 1f, age / FadeInMs) * Mathf.SmoothStep(0f, 1f, left / FadeOutMs);
            float black = kid ? Mathf.Max(o.blackoutFactor, 0.6f) : o.blackoutFactor;
            float flicker = (kid ? 0.4f : 1f) * o.flickerIntensity * Noise(age * 0.001f * FlickerHz, o.seed);
            return Mathf.Clamp(Mathf.Lerp(1f, black + flicker, envelope), 0.15f, 1.3f);
        }

        /// <summary>Smooth -1..1 wander, one new value per unit. Integer hashing, so no two phones round it differently.</summary>
        private static float Noise(float t, int seed)
        {
            int cell = Mathf.FloorToInt(t);
            return Mathf.Lerp(Hash(cell, seed), Hash(cell + 1, seed), Mathf.SmoothStep(0f, 1f, t - cell));
        }

        private static float Hash(int cell, int seed)
        {
            unchecked
            {
                uint h = (uint)cell * 374761393u + (uint)seed * 668265263u;
                h = (h ^ (h >> 13)) * 1274126177u;
                return ((h ^ (h >> 16)) & 0xffff) / 32767.5f - 1f;
            }
        }

        /// <summary>A dim room dims the monsters, but never so far that nobody can see them.</summary>
        public static Color MonsterLight(float level, float kelvin, float roomLight)
        {
            Color tint = Color.Lerp(Color.white, Mathf.CorrelatedColorTemperatureToRGB(kelvin), 0.5f);
            Color neutral = Color.Lerp(Color.white, Mathf.CorrelatedColorTemperatureToRGB(NeutralKelvin), 0.5f);
            float strength = Mathf.Lerp(0.6f, 1.4f, level) * roomLight;
            return new Color(tint.r / neutral.r * strength, tint.g / neutral.g * strength, tint.b / neutral.b * strength);
        }
    }

    /// <summary>
    /// Room light, shared. Each phone reports what its camera sees; the host answers with one level for everyone and with scares in
    /// host time. This applies both, lights the models from the real lamp's side, and covers a lost phone in static.
    /// Decoration only: no rule reads it. Safety: it lets go at once on pause, ALL-STOP or a dropped connection.
    /// </summary>
    public sealed class RoomLight : MonoBehaviour
    {
        private const float ReportSeconds = 0.5f, StaticLevel = 0.6f;   // never opaque: people are walking
        private static readonly int RoomId = Shader.PropertyToID("_HauntRoom"), LampId = Shader.PropertyToID("_HauntLamp");

        private readonly HostClock clock = new HostClock();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private AmbientLaneMixer mixer;
        private ARCameraManager cameraManager;
        private AROcclusionManager occlusionManager;
        private Camera cam;
        private Light lamp;
        private AtmosphereMessage message;
        private float level = 0.5f, kelvin = RoomLightLogic.NeutralKelvin, shownLevel = 0.5f, shownKelvin = RoomLightLogic.NeutralKelvin, nextReport, darkHold;
        private bool hasLight, wasPlaced;
        private int lastBlackoutId = -1;

        /// <summary>Fires once at peak darkness of a host-synchronized blackout (for Blackout "Musical Chairs").</summary>
        public event System.Action BlackoutPeak;

        /// <summary>Host time in ms, null before the first word of the host.</summary>
        public double? HostNow => clock.TryNow(LocalMs, out double ms) ? ms : (double?)null;
        /// <summary>The room's light for everybody, 0 to 1; null while nobody has measured it.</summary>
        public float? Baseline => message?.roomBaseline;

        private static double LocalMs => Time.realtimeSinceStartupAsDouble * 1000.0;

        public void Bind(MinotaurClient c, RoomLocationTracker t, AmbientLaneMixer m)
        {
            if (client != null) client.AtmosphereReceived -= OnAtmosphere;
            client = c;
            tracker = t;
            mixer = m;
            if (client != null) client.AtmosphereReceived += OnAtmosphere;
        }

        private void OnDestroy()
        {
            if (client != null) client.AtmosphereReceived -= OnAtmosphere;
        }

        private void OnDisable()
        {
            UseCamera(null);
            BodycamDarknessSettings.RoomLight = 1f;
            BodycamDarknessSettings.Interference = 0f;
            BodycamDarknessSettings.EnvironmentDepthTexture = null;
            BodycamDarknessSettings.HasDisplayMatrix = false;
            Shader.SetGlobalVector(RoomId, Vector4.zero);
        }

        private void OnAtmosphere(AtmosphereMessage next)
        {
            clock.Observe(next.serverTimeMs, LocalMs);
            message = next;
        }

        private void UseCamera(Camera next)
        {
            if (cameraManager != null) cameraManager.frameReceived -= OnFrame;
            cam = next;
            cameraManager = cam != null ? cam.GetComponent<ARCameraManager>() : null;
            occlusionManager = cam != null ? cam.GetComponent<AROcclusionManager>() : null;
            hasLight = wasPlaced = false;
            BodycamDarknessSettings.EnvironmentDepthTexture = null;
            BodycamDarknessSettings.HasDisplayMatrix = false;
            Shader.SetGlobalVector(LampId, Vector4.zero);
            if (lamp != null) lamp.enabled = false;
            if (cameraManager == null) return;
            // ARCore picks the light-probe mode for this set; phones that cannot do it fall back to the plain average.
            cameraManager.requestedLightEstimation = LightEstimation.AmbientIntensity | LightEstimation.AmbientColor |
                LightEstimation.AmbientSphericalHarmonics | LightEstimation.MainLightDirection | LightEstimation.MainLightIntensity;
            cameraManager.frameReceived += OnFrame;
        }

        private void OnFrame(ARCameraFrameEventArgs args)
        {
            if (args.displayMatrix.HasValue)
            {
                BodycamDarknessSettings.DisplayMatrix = args.displayMatrix.Value;
                BodycamDarknessSettings.HasDisplayMatrix = true;
            }
            var light = args.lightEstimation;
            float? seen = RoomLightLogic.Level(light);
            if (seen.HasValue) { level = seen.Value; hasLight = true; }
            kelvin = RoomLightLogic.Kelvin(light) ?? kelvin;
            if (light.ambientSphericalHarmonics.HasValue)
            {
                RenderSettings.ambientMode = AmbientMode.Custom;
                RenderSettings.ambientProbe = light.ambientSphericalHarmonics.Value;
            }
            if (!light.mainLightDirection.HasValue) return;
            Vector3 way = light.mainLightDirection.Value.normalized;
            float strength = Mathf.Clamp01(light.averageMainLightBrightness ?? 0.4f);
            if (lamp == null)
            {
                lamp = new GameObject("Room lamp").AddComponent<Light>();
                lamp.transform.SetParent(transform, false);
                lamp.type = LightType.Directional;
                lamp.shadows = LightShadows.None;   // shadow maps are off in this app (Pixel 10)
            }
            lamp.enabled = way.sqrMagnitude > 0.5f;
            if (!lamp.enabled) return;
            lamp.transform.rotation = Quaternion.LookRotation(way);
            lamp.intensity = strength;
            lamp.color = light.mainLightColor ?? Color.white;
            Shader.SetGlobalVector(LampId, new Vector4(way.x, way.y, way.z, strength * 0.6f));
        }

        private void Update()
        {
            Camera tracked = tracker != null ? tracker.TrackedCamera : null;
            if (tracked != cam) UseCamera(tracked);
            bool joined = client != null && client.IsJoined;
            if (!joined) { message = null; clock.Clear(); }
            if (joined && hasLight && Time.unscaledTime >= nextReport)
            {
                nextReport = Time.unscaledTime + ReportSeconds;
                client.SendLight(level, kelvin);
            }

            // A lost phone keeps "playing" here, so its static can show; every other pause ends the effects.
            bool playing = joined && RoomHauntLogic.Allowed(client.View, client.Stopped || client.HostPaused);
            float roomLight = playing && message != null && clock.TryNow(LocalMs, out double hostNow)
                ? RoomLightLogic.Override(message.effect, hostNow, mixer != null && mixer.KidMode) : 1f;
            BodycamDarknessSettings.RoomLight = roomLight;
            BodycamDarknessSettings.EnvironmentDepthTexture = occlusionManager != null ? occlusionManager.environmentDepthTexture : null;

            int effectId = message?.effect != null ? message.effect.id : -1;
            if (playing && roomLight <= 0.30f && effectId >= 0)
            {
                darkHold += Time.unscaledDeltaTime;
                if (darkHold >= 0.75f && lastBlackoutId != effectId) { lastBlackoutId = effectId; BlackoutPeak?.Invoke(); }
            }
            else { darkHold = 0f; }

            float ease = 1f - Mathf.Exp(-3f * Time.unscaledDeltaTime);
            shownLevel = Mathf.Lerp(shownLevel, message != null ? message.roomBaseline : level, ease);
            shownKelvin = Mathf.Lerp(shownKelvin, message != null ? message.roomColorTempK : kelvin, ease);
            // The blackout itself is drawn over the whole picture (BodycamDarkness), monsters included, so it is not applied twice.
            Color tint = cam != null ? RoomLightLogic.MonsterLight(shownLevel, shownKelvin, BodycamDarknessSettings.BodycamEnabled ? 1f : roomLight) : Color.white;
            Shader.SetGlobalVector(RoomId, new Vector4(tint.r - 1f, tint.g - 1f, tint.b - 1f, playing && message != null ? message.fogDensity : 0f));

            // Static only for a phone that had its place and lost it: not in the menus, not before the first lock.
            bool placed = tracker != null && tracker.IsActive && tracker.GameLocation != null && tracker.GameLocation.IsRoomLocationValid;
            if (placed) wasPlaced = true;
            BodycamDarknessSettings.Interference = !playing ? 0f : Mathf.MoveTowards(BodycamDarknessSettings.Interference,
                wasPlaced && !placed ? StaticLevel : 0f, Time.unscaledDeltaTime * 1.2f);
        }
    }
}
