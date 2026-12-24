using UnityEngine;

namespace ARPartyHorror.Haunt.Bodycam
{
    /// <summary>
    /// Runtime knobs for the B2-19 bodycam pass. Lives in its own asmdef (no URP dependency) so any
    /// script (settings menu, scare director, HUD) can call it even when the URP package is absent.
    /// The URP feature reads these every frame; nothing here allocates.
    /// </summary>
    public static class BodycamDarknessSettings
    {
        /// <summary>Master switch. false = the render pass is not even enqueued (zero GPU cost).</summary>
        public static bool BodycamEnabled = true;

        /// <summary>
        /// Accessibility / battery toggle: false drops grain, chroma aberration, scanlines, macroblocks,
        /// tracking band and dropout. Darkness, flashlight, vignette and grade stay.
        /// </summary>
        public static bool GrainAndDistortionEnabled = true;

        /// <summary>0 = real camera feed untouched, 1 = full synthetic darkness. Physical lights stay ON.</summary>
        public static float DarknessStrength = 0.85f;

        /// <summary>0..1.5 flashlight brightness (0 = off, ambient floor only).</summary>
        public static float FlashlightIntensity = 1f;

        /// <summary>Screen-space (0..1) flashlight cone centre. Static centre: no fake camera shake in AR.</summary>
        public static Vector2 FlashlightCenter = new Vector2(0.5f, 0.5f);
        /// <summary>Cone full-bright radius / zero-light radius, in screen-height units.</summary>
        public static float FlashlightInnerRadius = 0.12f;
        public static float FlashlightOuterRadius = 0.55f;
        /// <summary>0..1 how much the flashlight flickers (intensity only, never position).</summary>
        public static float FlashlightFlicker = 0.06f;

        /// <summary>Light left in the dark (0..0.3). The floor the feed is darkened to.</summary>
        public static float AmbientFloor = 0.07f;

        /// <summary>KID mode mirrors AmbientLaneMixer (grain 'light', clamped sensor grain).</summary>
        public static bool KidMode = false;

        /// <summary>Maximum grain strength allowed when KidMode is enabled (light-grain clamp).</summary>
        public static float KidModeMaxGrainStrength = 0.045f;

        public static float GrainStrength = 0.11f;
        public static float GrainSize = 1.6f;          // pixels per grain cell
        public static float VignetteStrength = 0.55f;
        public static float ScanlineStrength = 0.10f;
        public static float MacroblockStrength = 0.35f; // 0..1 frequency of fake compression blocks
        public static float TrackingBandStrength = 0.5f;

        /// <summary>Subtle wide-angle bodycam barrel lens distortion (0 = off, typical 0.04..0.10).</summary>
        public static float BarrelDistortionStrength = 0.06f;

        /// <summary>Subtle horizontal analog chroma bleed strength (0 = off, typical 0.10..0.25).</summary>
        public static float ChromaBleedStrength = 0.16f;

        /// <summary>B2-19: keep baseline CA at 0.2-0.4; pulse above it on scares via PulseChroma.</summary>
        public static float ChromaBaseline = 0.3f;

        /// <summary>Genre tint hook: rgb multiplier, strength 0..1.</summary>
        public static Color GenreTint = new Color(0.85f, 1f, 0.9f, 1f);
        public static float GenreTintStrength = 0.25f;

        /// <summary>Blown-highlight / lifted-black grade.</summary>
        public static float Exposure = 1.15f;
        public static float AcesMix = 0.65f;
        public static float BlackLift = 0.035f;
        public static float Saturation = 0.85f;

        /// <summary>0..1 momentary signal dropout (scare hook). Decays by itself.</summary>
        public static float Dropout;

        /// <summary>Room light from the host: 1 = as it is, lower = blackout or flicker. Set every frame by RoomLight.</summary>
        public static float RoomLight = 1f;

        /// <summary>0..1 steady static while the phone has lost its place. Unlike Dropout it does not decay.</summary>
        public static float Interference;

        /// <summary>ARCore live environment depth texture and its display transform matrix (null/false on unsupported phones).</summary>
        public static Texture EnvironmentDepthTexture;
        public static Matrix4x4 DisplayMatrix = Matrix4x4.identity;
        public static bool HasDisplayMatrix;

        /// <summary>Depth-based hallway fog density (per metre beyond 1.4m) and effective flashlight reach in metres.</summary>
        public static float DepthFogDensity = 0.24f;
        public static float FlashlightRangeMeters = 4.2f;

        /// <summary>0..1 cold-spot frost / breath condensation creeping inward from screen edges (ghost cold &amp; hush traps).</summary>
        public static float FrostIntensity;

        /// <summary>Extra flicker added by DreadDirector flashlight sputter (clamped to safe <= 3 Hz in shader).</summary>
        public static float SputterFlicker;

        static float _chromaPulse;
        static float _chromaPulseDecayPerSec = 2.5f;

        /// <summary>Spike chromatic aberration (0..1 extra on top of the baseline); decays automatically.</summary>
        public static void PulseChroma(float amount, float decayPerSecond = 2.5f)
        {
            _chromaPulse = Mathf.Clamp01(Mathf.Max(_chromaPulse, amount));
            _chromaPulseDecayPerSec = Mathf.Max(0.1f, decayPerSecond);
        }

        public static void PulseDropout(float amount) { Dropout = Mathf.Clamp01(Mathf.Max(Dropout, amount)); }

        public static void PulseFrost(float amount) { FrostIntensity = Mathf.Clamp01(Mathf.Max(FrostIntensity, amount)); }

        public static void SetGenreTint(Color tint, float strength)
        {
            GenreTint = tint;
            GenreTintStrength = Mathf.Clamp01(strength);
        }

        /// <summary>Effective grain strength after applying the KidMode light-grain clamp.</summary>
        public static float EffectiveGrainStrength =>
            KidMode
                ? Mathf.Min(Mathf.Max(0f, GrainStrength), Mathf.Max(0f, KidModeMaxGrainStrength))
                : Mathf.Max(0f, GrainStrength);

        /// <summary>Total CA the shader should use this frame.</summary>
        public static float CurrentChroma => Mathf.Clamp01(ChromaBaseline + _chromaPulse);

        /// <summary>Called once per rendered frame by the URP pass.</summary>
        public static void Tick(float unscaledDeltaTime)
        {
            if (_chromaPulse > 0f) _chromaPulse = Mathf.Max(0f, _chromaPulse - _chromaPulseDecayPerSec * unscaledDeltaTime);
            if (Dropout > 0f) Dropout = Mathf.Max(0f, Dropout - 4f * unscaledDeltaTime);
            if (FrostIntensity > 0f) FrostIntensity = Mathf.Max(0f, FrostIntensity - 0.22f * unscaledDeltaTime);
            if (SputterFlicker > 0f) SputterFlicker = Mathf.Max(0f, SputterFlicker - 0.8f * unscaledDeltaTime);
        }
    }
}
