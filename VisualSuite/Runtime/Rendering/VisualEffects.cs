using UnityEngine;

namespace Haunt.VisualSuite
{
    public enum VisualEffectsQuality
    {
        Low,
        Medium,
        High
    }

    public enum PaperLayers { Automatic = 0, Five = 5, Six = 6, Seven = 7, Eight = 8 }

    [System.Serializable]
    public struct PaperPalette
    {
        public Color Cream;
        public Color Light;
        public Color Mid;
        public Color Dark;
        public Color Ink;

        public PaperPalette(Color cream, Color light, Color mid, Color dark, Color ink)
        {
            Cream = cream;
            Light = light;
            Mid = mid;
            Dark = dark;
            Ink = ink;
        }

        public static PaperPalette Cutout => new PaperPalette(
            new Color(1f, .97f, .84f), new Color(.93f, .77f, .48f),
            new Color(.75f, .33f, .24f), new Color(.33f, .36f, .42f),
            new Color(.12f, .10f, .17f));

        public static PaperPalette Eclipse => new PaperPalette(
            new Color(1f, .945f, .821f), new Color(1f, .554f, .408f),
            new Color(.786f, .118f, .265f), new Color(.335f, .118f, .445f),
            new Color(.074f, .040f, .157f));

        public static PaperPalette Midnight => new PaperPalette(
            new Color(.95f, 1f, .96f), new Color(.60f, .83f, .76f),
            new Color(.28f, .52f, .64f), new Color(.18f, .27f, .42f),
            new Color(.10f, .08f, .17f));
    }

    public enum ImpactAccent
    {
        Cyan,
        Crimson
    }

    [DisallowMultipleComponent]
    [RequireComponent(typeof(Camera))]
    [AddComponentMenu("Rendering/Haunt Visual Effects")]
    public sealed class VisualEffects : MonoBehaviour
    {
        public bool Impact;
        public bool Clouds;
        public bool Paper;
        [Tooltip("Style the desktop sky as layered paper. Always disabled on protected passthrough.")]
        public bool PaperSky = true;
        public bool Ascii;
        [Tooltip("Restrict paper to visible virtual geometry. Automatically enabled for ARCameraBackground.")]
        public bool ProtectCameraFeed;
        public VisualEffectsQuality Quality = VisualEffectsQuality.Medium;
        public PaperPalette Palette = PaperPalette.Cutout;
        [Range(2, 4)] public int ImpactFrames = 3;
        public ImpactAccent Accent = ImpactAccent.Cyan;
        [Range(.05f, .95f)] public float InkThreshold = .37f;
        public PaperLayers DepthBands = PaperLayers.Automatic;
        [Min(.05f)] public float PaperDepthRange = 14f;
        [Range(0f, 1f)] public float PaperShadowStrength = .66f;
        [Min(.05f)] public float CloudDepthFade = 2f;
        [Range(0f, 2f)] public float ShaftStrength = .65f;
        [Tooltip("Optional world-space direction toward the sun drawn by a custom sky. Zero uses the main directional light.")]
        public Vector3 CloudSunDirection;
        [Tooltip("Set false to wrap the glyphs themselves around the triplanar surface.")]
        public bool ScreenAlignedGlyphs = true;
        [Tooltip("Share of cells using the 300 structural patterns. The remaining cells use the six Symbols alphabets.")]
        [Range(0f, 1f)] public float StructuralMix = 1f;
        [Range(5, 24)] public int AsciiCellWidth = 8;
        [Range(.25f, 4f)] public float AsciiScale = 1f;
        [Tooltip("Optional world-space clouds. An empty array uses a procedural scenic bank.")]
        public VisualCloud[] CloudLayers = System.Array.Empty<VisualCloud>();

        int impactStartFrame;
        int impactLength;
        Vector3 impactPoint;
        int asciiRevision;
        bool hasAutomaticCloudAnchor;
        Matrix4x4 automaticCloudAnchor;

        public bool IsFrozen => ImpactFrame > 0;
        public bool IsImpactPlaying => IsFrozen;

        internal int AsciiRevision => asciiRevision;
        internal Vector3 ImpactPoint => impactPoint;
        public int ImpactFrame => isActiveAndEnabled && Impact ? FrameAt(Time.frameCount) : 0;

        public void TriggerImpact(Vector3 worldPoint)
        {
            if (!isActiveAndEnabled || !Impact)
                return;

            impactPoint = worldPoint;
            impactStartFrame = Time.frameCount;
            impactLength = Mathf.Clamp(ImpactFrames, 2, 4);
        }

        /// <summary>Refreshes semantic material bindings on the next camera render.</summary>
        public void InvalidateAsciiRenderers()
        {
            unchecked { asciiRevision++; }
        }

        public void SetPalette(Color cream, Color light, Color mid, Color dark, Color ink)
        {
            Palette = new PaperPalette(cream, light, mid, dark, ink);
        }

        /// <summary>Repositions the default cloud bank relative to the camera on its next render.</summary>
        public void ResetCloudAnchor()
        {
            hasAutomaticCloudAnchor = false;
        }

        internal int FrameAt(int frameCount)
        {
            int elapsed = frameCount - impactStartFrame;
            return elapsed >= 0 && elapsed < impactLength ? elapsed + 1 : 0;
        }

        internal Matrix4x4 GetAutomaticCloudAnchor()
        {
            if (!hasAutomaticCloudAnchor)
            {
                automaticCloudAnchor = Matrix4x4.TRS(transform.position, transform.rotation, Vector3.one);
                hasAutomaticCloudAnchor = true;
            }

            return automaticCloudAnchor;
        }

        void OnDisable()
        {
            impactLength = 0;
            ResetCloudAnchor();
            InvalidateAsciiRenderers();
        }
    }
}
