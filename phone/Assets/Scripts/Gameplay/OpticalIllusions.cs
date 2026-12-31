using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>Pure-C# optical illusion bounds, walking-safety fades, and KidMode gating (EditMode testable).</summary>
    public static class OpticalIllusionLogic
    {
        public const float MinPortalWidth = 0.45f;
        public const float MinPortalHeight = 0.55f;
        public static float SafeFadeInnerMeters => PlaySpace.SafeRadius;
        public const float SafeFadeOuterMeters = 1.35f;
        public const float MaxRangeMeters = 4.2f;
        public const float MaxAngleDegrees = 32f;

        public static bool IsValidPortalFeature(RoomFeature f) =>
            f != null && f.Sure && !f.partial &&
            (f.kind == FeatureKind.Doorway || f.kind == FeatureKind.Mirror || f.kind == FeatureKind.Window) &&
            f.width >= MinPortalWidth && f.height >= MinPortalHeight;

        public static bool IsValidGhostFeature(RoomFeature f) =>
            f != null && f.Sure && !f.partial &&
            (f.kind == FeatureKind.Window || f.kind == FeatureKind.Mirror) &&
            f.width >= 0.36f && f.height >= 0.44f;

        /// <summary>Returns 0 inside SafeRadius so players are never lured into a solid wall.</summary>
        public static float PortalAlphaForDistance(float distanceMeters)
        {
            if (distanceMeters <= SafeFadeInnerMeters || distanceMeters > MaxRangeMeters) return 0f;
            float fadeIn = Mathf.InverseLerp(SafeFadeInnerMeters, SafeFadeOuterMeters, distanceMeters);
            float fadeOut = 1f - Mathf.InverseLerp(MaxRangeMeters - 0.8f, MaxRangeMeters, distanceMeters);
            return Mathf.Clamp01(fadeIn * fadeOut);
        }

        /// <summary>Returns Pepper's Ghost alpha compensated for post-darkening, gently capped in KidMode.</summary>
        public static float PeppersGhostAlpha(float distanceMeters, float dwellSeconds, bool kidMode)
        {
            float distFade = PortalAlphaForDistance(distanceMeters);
            float dwellFade = Mathf.Clamp01((dwellSeconds - 0.4f) / 1.2f);
            float raw = distFade * dwellFade;
            return kidMode ? Mathf.Min(0.42f, raw * 0.6f) : Mathf.Clamp01(raw * 0.85f);
        }
    }

    /// <summary>
    /// Zero-extra-camera URP 14 illusions anchored to confirmed RoomFeatures:
    /// - Pepper's Ghost: premultiplied semi-transparent apparition plane over Window/Mirror openings.
    /// - Non-Euclidean Opening Portal: recessed corridor chamber behind Doorway/Window/Mirror openings
    ///   using HauntThing + WallMounts.Cut mode 2 (no stencil dependency, fades out inside SafeRadius).
    /// </summary>
    public sealed class OpticalIllusionsController : MonoBehaviour
    {
        private static readonly int ColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int FallbackColorId = Shader.PropertyToID("_Color");

        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomHauntEffects room;
        private AmbientLaneMixer mixer;

        private GameObject ghostQuad;
        private Material ghostMat;
        private Texture2D ghostTex;
        private GameObject portalRoot;
        private Material portalMat;
        private float dwellSeconds;
        private RoomFeature activeGhostFeature;
        private RoomFeature activePortalFeature;

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomHauntEffects effects, AmbientLaneMixer m)
        {
            client = c;
            tracker = t;
            room = effects;
            mixer = m;
        }

        private void OnDisable() { HideAll(); }

        private void OnDestroy()
        {
            if (ghostQuad != null) RoomHauntEffects.Release(ghostQuad);
            if (portalRoot != null) RoomHauntEffects.Release(portalRoot);
            if (ghostMat != null) RoomHauntEffects.Release(ghostMat);
            if (portalMat != null) RoomHauntEffects.Release(portalMat);
            Things.Kill(ghostTex);
        }

        private void LateUpdate()
        {
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            MinotaurView view = client != null ? client.View : null;
            bool paused = client != null && (client.Stopped || client.HostPaused || client.ActionsPaused);
            if (cam == null || room == null || room.Memory?.Scan?.features == null || !RoomHauntLogic.Allowed(view, paused))
            {
                HideAll();
                return;
            }

            bool kid = mixer != null && mixer.KidMode;
            Vector3 eye = cam.transform.position;
            Vector3 forward = cam.transform.forward;
            float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);

            RoomFeature ghostF = FindBestFeature(eye, forward, OpticalIllusionLogic.IsValidGhostFeature);
            if (ghostF != null)
            {
                if (ghostF != activeGhostFeature) { activeGhostFeature = ghostF; dwellSeconds = 0f; }
                dwellSeconds += dt;
                float dist = Vector3.Distance(eye, ghostF.centre);
                float alpha = OpticalIllusionLogic.PeppersGhostAlpha(dist, dwellSeconds, kid);
                if (alpha > 0.02f) UpdateGhost(ghostF, alpha, kid);
                else if (ghostQuad != null && ghostQuad.activeSelf) ghostQuad.SetActive(false);
            }
            else
            {
                activeGhostFeature = null;
                dwellSeconds = 0f;
                if (ghostQuad != null && ghostQuad.activeSelf) ghostQuad.SetActive(false);
            }

            // Non-Euclidean interior chamber is adults-only and strictly fades to 0 inside SafeRadius.
            RoomFeature portalF = kid ? null : FindBestFeature(eye, forward, OpticalIllusionLogic.IsValidPortalFeature);
            if (portalF != null)
            {
                float dist = Vector3.Distance(eye, portalF.centre);
                float alpha = OpticalIllusionLogic.PortalAlphaForDistance(dist);
                if (alpha > 0.04f)
                {
                    activePortalFeature = portalF;
                    UpdatePortal(portalF, alpha);
                }
                else if (portalRoot != null && portalRoot.activeSelf) portalRoot.SetActive(false);
            }
            else
            {
                activePortalFeature = null;
                if (portalRoot != null && portalRoot.activeSelf) portalRoot.SetActive(false);
            }
        }

        private RoomFeature FindBestFeature(Vector3 eye, Vector3 forward, System.Func<RoomFeature, bool> accept)
        {
            RoomFeature best = null;
            float bestDist = float.MaxValue;
            foreach (RoomFeature f in room.Memory.Scan.features)
            {
                if (!accept(f)) continue;
                float dist = Vector3.Distance(eye, f.centre);
                if (dist <= OpticalIllusionLogic.SafeFadeInnerMeters || dist > OpticalIllusionLogic.MaxRangeMeters) continue;
                if (Vector3.Dot(eye - f.centre, f.inward) < 0.25f) continue;
                if (Vector3.Angle(forward, f.centre - eye) > OpticalIllusionLogic.MaxAngleDegrees) continue;
                if (!RoomVisibility.Clear(tracker.Zones, room.Memory.Scan, eye, f.centre + f.inward * 0.05f)) continue;
                if (dist < bestDist) { bestDist = dist; best = f; }
            }
            return best;
        }

        private void UpdateGhost(RoomFeature f, float alpha, bool kid)
        {
            EnsureGhost();
            if (ghostQuad == null || ghostMat == null) return;
            Vector2 half = new Vector2(Mathf.Max(0.18f, f.width * 0.5f - 0.02f), Mathf.Max(0.22f, f.height * 0.5f - 0.02f));
            ghostQuad.transform.SetPositionAndRotation(
                f.centre + f.inward * 0.03f,
                Quaternion.LookRotation(-f.inward, Vector3.up));
            ghostQuad.transform.localScale = new Vector3(half.x * 1.45f, half.y * 1.65f, 1f);
            // Boost luminance in adult play so the apparition still reads after BodycamDarknessFeature.
            Color tint = kid ? new Color(0.75f, 0.88f, 1f, alpha) : new Color(1.35f, 1.50f, 1.65f, alpha);
            if (ghostMat.HasProperty(ColorId)) ghostMat.SetColor(ColorId, tint);
            if (ghostMat.HasProperty(FallbackColorId)) ghostMat.SetColor(FallbackColorId, tint);
            if (!ghostQuad.activeSelf) ghostQuad.SetActive(true);
        }

        private void UpdatePortal(RoomFeature f, float alpha)
        {
            EnsurePortal();
            if (portalRoot == null || portalMat == null) return;
            Vector2 half = new Vector2(Mathf.Max(0.22f, f.width * 0.5f - 0.02f), Mathf.Max(0.28f, f.height * 0.5f - 0.02f));
            Vector3 inward = f.inward.sqrMagnitude > 0.01f ? f.inward.normalized : Vector3.forward;
            portalRoot.transform.SetPositionAndRotation(f.centre - inward * 0.02f, Quaternion.LookRotation(-inward, Vector3.up));
            // Scale box chamber wider/deeper than the real opening behind the wall plane.
            portalRoot.transform.localScale = new Vector3(half.x * 2.1f, half.y * 2.1f, Mathf.Lerp(1.6f, 2.8f, alpha));
            WallMounts.Cut(portalMat, f.centre, inward, half);
            if (!portalRoot.activeSelf) portalRoot.SetActive(true);
        }

        private void EnsureGhost()
        {
            if (ghostQuad != null) return;
            Shader sh = Shader.Find("Universal Render Pipeline/Unlit") ?? Shader.Find("Sprites/Default");
            if (sh == null) return;
            ghostTex = BuildGhostSilhouetteTexture();
            ghostMat = new Material(sh) { name = "PeppersGhostMat", mainTexture = ghostTex };
            if (ghostMat.HasProperty("_BaseMap")) ghostMat.SetTexture("_BaseMap", ghostTex);
            if (ghostMat.HasProperty("_Surface")) ghostMat.SetFloat("_Surface", 1f);
            if (ghostMat.HasProperty("_Blend")) ghostMat.SetFloat("_Blend", 2f);
            if (ghostMat.HasProperty("_Cull")) ghostMat.SetInt("_Cull", (int)UnityEngine.Rendering.CullMode.Off);
            ghostMat.EnableKeyword("_SURFACE_TYPE_TRANSPARENT");
            ghostMat.SetOverrideTag("RenderType", "Transparent");
            ghostMat.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
            ghostMat.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.One);
            ghostMat.SetInt("_ZWrite", 0);
            ghostMat.renderQueue = (int)UnityEngine.Rendering.RenderQueue.Transparent + 15;
            ghostQuad = GameObject.CreatePrimitive(PrimitiveType.Quad);
            ghostQuad.name = "PeppersGhostPlane";
            ghostQuad.layer = 2;
            RoomHauntEffects.Release(ghostQuad.GetComponent<Collider>());
            RoomHauntEffects.Dress(ghostQuad.GetComponent<MeshRenderer>(), ghostMat);
            ghostQuad.transform.SetParent(transform, false);
            ghostQuad.SetActive(false);
        }

        private void EnsurePortal()
        {
            if (portalRoot != null) return;
            Shader sh = Shader.Find("Hidden/Haunt/Thing") ?? Shader.Find("Universal Render Pipeline/Unlit");
            if (sh == null) return;
            portalMat = new Material(sh) { name = "OpeningPortalChamberMat" };
            portalMat.SetColor("_Tone", new Color(0.08f, 0.09f, 0.12f, 1f));
            portalMat.SetColor("_ToneWas", Color.grey);
            portalRoot = new GameObject("NonEuclideanPortal");
            portalRoot.layer = 2;
            portalRoot.transform.SetParent(transform, false);

            // 5 inward-facing quads forming a recessed chamber extending behind the opening (+Z local away from player).
            AddPanel("Back", new Vector3(0f, 0f, 1f), Quaternion.Euler(0f, 180f, 0f), new Vector3(1f, 1f, 1f));
            AddPanel("Left", new Vector3(-0.5f, 0f, 0.5f), Quaternion.Euler(0f, 90f, 0f), new Vector3(1f, 1f, 1f));
            AddPanel("Right", new Vector3(0.5f, 0f, 0.5f), Quaternion.Euler(0f, -90f, 0f), new Vector3(1f, 1f, 1f));
            AddPanel("Floor", new Vector3(0f, -0.5f, 0.5f), Quaternion.Euler(-90f, 0f, 0f), new Vector3(1f, 1f, 1f));
            AddPanel("Ceiling", new Vector3(0f, 0.5f, 0.5f), Quaternion.Euler(90f, 0f, 0f), new Vector3(1f, 1f, 1f));
            portalRoot.SetActive(false);
        }

        private void AddPanel(string label, Vector3 localPos, Quaternion localRot, Vector3 localScale)
        {
            var q = GameObject.CreatePrimitive(PrimitiveType.Quad);
            q.name = "Portal_" + label;
            q.layer = 2;
            RoomHauntEffects.Release(q.GetComponent<Collider>());
            RoomHauntEffects.Dress(q.GetComponent<MeshRenderer>(), portalMat);
            q.transform.SetParent(portalRoot.transform, false);
            q.transform.localPosition = localPos;
            q.transform.localRotation = localRot;
            q.transform.localScale = localScale;
        }

        private static Texture2D BuildGhostSilhouetteTexture()
        {
            const int n = 96;
            var tex = new Texture2D(n, n, TextureFormat.RGBA32, false) { name = "PeppersGhostTex", wrapMode = TextureWrapMode.Clamp };
            var px = new Color32[n * n];
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float u = (x + 0.5f) / n - 0.5f;
                    float v = (y + 0.5f) / n - 0.5f;
                    float head = Mathf.Clamp01(1f - Mathf.Sqrt(u * u * 52f + (v - 0.22f) * (v - 0.22f) * 32f));
                    float torso = Mathf.Clamp01(1f - Mathf.Sqrt(u * u * 16f + (v + 0.16f) * (v + 0.16f) * 5.2f));
                    float veil = Mathf.Clamp01(1f - Mathf.Abs(u) * 2.4f) * Mathf.Clamp01(0.55f - Mathf.Abs(v + 0.05f));
                    float a = Mathf.Max(Mathf.Max(head, torso), veil * 0.35f) * 0.85f;
                    px[y * n + x] = new Color32(210, 232, 248, (byte)(Mathf.Clamp01(a) * 255f));
                }
            tex.SetPixels32(px);
            tex.Apply(false, false);
            return tex;
        }

        private void HideAll()
        {
            activeGhostFeature = null;
            activePortalFeature = null;
            dwellSeconds = 0f;
            if (ghostQuad != null && ghostQuad.activeSelf) ghostQuad.SetActive(false);
            if (portalRoot != null && portalRoot.activeSelf) portalRoot.SetActive(false);
        }
    }
}
