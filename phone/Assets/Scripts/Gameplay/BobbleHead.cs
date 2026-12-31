using System;
using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Pure-C# spring-damper bobblehead physics (EditMode testable). Turns head motion and look changes into
    /// oversized, eerie bobbling inertia with optional reflection lag for psychological horror.
    /// </summary>
    public sealed class BobbleSpring
    {
        public const float DefaultStiffness = 38f, DefaultDamping = 4.2f, MaxTiltDegrees = 24f, MaxBobMeters = 0.045f;

        private Vector3 lastPos, posVel;
        private Vector3 tiltDeg, tiltVel;
        private float bobOffset, bobVel;
        private bool seeded;

        public Vector3 TiltDegrees => tiltDeg;
        public float BobMeters => bobOffset;

        public void Reset()
        {
            seeded = false;
            posVel = tiltDeg = tiltVel = Vector3.zero;
            bobOffset = bobVel = 0f;
        }

        /// <summary>Advances spring wobble given current anchor position and target look direction.</summary>
        public void Step(float dt, Vector3 anchorPos, float idleClock, float stiffness = DefaultStiffness, float damping = DefaultDamping)
        {
            dt = Mathf.Clamp(dt, 0.001f, 0.08f);
            if (!seeded) { lastPos = anchorPos; seeded = true; }

            Vector3 vel = (anchorPos - lastPos) / dt;
            Vector3 accel = Vector3.ClampMagnitude((vel - posVel) / dt, 18f);
            posVel = vel;
            lastPos = anchorPos;

            // Gentle idle micro-bobble so the oversized head never looks completely frozen like plastic.
            Vector3 targetTilt = new Vector3(
                Mathf.Sin(idleClock * 1.9f) * 3.5f - accel.z * 2.2f,
                Mathf.Sin(idleClock * 1.3f + 0.8f) * 2.8f,
                Mathf.Cos(idleClock * 1.6f) * 4.2f + accel.x * 2.4f);

            Vector3 accTilt = (targetTilt - tiltDeg) * stiffness - tiltVel * damping;
            tiltVel += accTilt * dt;
            tiltDeg = Vector3.ClampMagnitude(tiltDeg + tiltVel * dt, MaxTiltDegrees);

            float targetBob = Mathf.Sin(idleClock * 2.2f) * 0.012f - Mathf.Clamp(accel.y * 0.004f, -0.025f, 0.025f);
            float accBob = (targetBob - bobOffset) * stiffness - bobVel * damping;
            bobVel += accBob * dt;
            bobOffset = Mathf.Clamp(bobOffset + bobVel * dt, -MaxBobMeters, MaxBobMeters);
        }
    }

    /// <summary>Lightweight universal face-slot contract mapped onto existing HauntThing properties (no 52-blendshape rig).</summary>
    public struct FaceSlotProfile
    {
        public Texture2D faceTex;
        public float eyeDarken;
        public float desat;
        public float warp;
        public float mouthOpen;
        public bool hollowFace;
        public float scaleMultiplier;
    }

    /// <summary>
    /// Extra-large 3D player head painted with their aligned selfie face (via HauntThing HAUNT_FACE),
    /// bobbling smoothly on a spring-damper and looking in a tracked direction.
    /// Used for Mirror reflections, linked-phone teammate heads, Doppelgangers, and dead-player Ghost peeks.
    /// </summary>
    public sealed class BobbleHead : MonoBehaviour
    {
        public const float BaseHeadMeters = 0.22f; // real human temple width ~16-18 cm; base 0.22 m * extra-large scale
        public const float MirrorScale = 1.65f, PeerScale = 1.50f;
        private static readonly int FaceHorrorId = Shader.PropertyToID("_FaceHorror"), FaceUvId = Shader.PropertyToID("_FaceUv"),
            FaceTexId = Shader.PropertyToID("_FaceTex"), FaceMouthId = Shader.PropertyToID("_FaceMouth"), CutId = Shader.PropertyToID("_Cut");

        private readonly BobbleSpring spring = new BobbleSpring();
        private readonly List<Material> ownedMaterials = new List<Material>();
        private readonly List<Material> cutMaterials = new List<Material>();
        private GameObject rig;
        private Material faceMaterial;
        private float cutLocalY = float.PositiveInfinity;
        private CardLook builtLook;
        private Texture2D builtFace;
        private float builtMirrorFlip = 1f;
        private bool built;
        private float clock;
        private Quaternion smoothedLook = Quaternion.identity;

        public bool Built => built;
        public Material FaceMaterial => faceMaterial;

        public void Configure(CardLook look, Texture2D faceTex, float scaleMultiplier, bool mirroredForSelf = false)
        {
            float flip = mirroredForSelf ? 1f : -1f;
            if (built && builtLook.Equals(look) && ReferenceEquals(builtFace, faceTex) && Mathf.Approximately(builtMirrorFlip, flip))
            {
                transform.localScale = Vector3.one * (BaseHeadMeters * scaleMultiplier);
                return;
            }
            Rebuild(look, faceTex, scaleMultiplier, flip);
        }

        /// <summary>Swaps only the selfie texture without rebuilding the mesh.</summary>
        public void SetFaceTexture(Texture2D faceTex)
        {
            builtFace = faceTex;
            if (faceMaterial == null) return;
            Vector4 uv = faceMaterial.GetVector(FaceUvId);
            uv.w = faceTex != null ? 1f : 0f;
            faceMaterial.SetVector(FaceUvId, uv);
            if (faceTex != null)
            {
                faceMaterial.SetTexture(FaceTexId, faceTex);
                faceMaterial.EnableKeyword("HAUNT_FACE");
            }
            else faceMaterial.DisableKeyword("HAUNT_FACE");
        }

        /// <summary>Sets uncanny horror corruption on the painted selfie face (darkened eye sockets, corpse pallor, subtle mouth warp).</summary>
        public void SetHorror(float eyeDarken, float desat, float warp)
        {
            if (faceMaterial != null)
                faceMaterial.SetVector(FaceHorrorId, new Vector4(Mathf.Clamp01(eyeDarken), Mathf.Clamp01(desat), Mathf.Clamp01(warp), clock));
        }

        /// <summary>Drives amplitude lip-sync jaw shift (0..1) on the painted selfie face.</summary>
        public void SetMouthOpen(float open01)
        {
            if (faceMaterial != null)
                faceMaterial.SetFloat(FaceMouthId, Mathf.Clamp01(open01));
        }

        /// <summary>Toggles the single-pass concave Hollow-Face optical illusion (adults only).</summary>
        public void SetHollowFace(bool enabled)
        {
            if (faceMaterial == null) return;
            if (enabled) faceMaterial.EnableKeyword("HAUNT_HOLLOW");
            else faceMaterial.DisableKeyword("HAUNT_HOLLOW");
        }

        /// <summary>Updates head scale without rebuilding meshes (used for forced-perspective Ames head scaling).</summary>
        public void SetDynamicScale(float scaleMultiplier)
        {
            transform.localScale = Vector3.one * (BaseHeadMeters * Mathf.Clamp(scaleMultiplier, 0.5f, 3.2f));
        }

        /// <summary>Applies all face slots in one call while enforcing KidMode safety.</summary>
        public void ApplyFaceSlots(FaceSlotProfile profile, bool kidMode)
        {
            SetFaceTexture(profile.faceTex);
            if (kidMode)
            {
                SetHorror(0f, 0f, 0f);
                SetMouthOpen(0f);
                SetHollowFace(false);
            }
            else
            {
                SetHorror(profile.eyeDarken, profile.desat, profile.warp);
                SetMouthOpen(profile.mouthOpen);
                SetHollowFace(profile.hollowFace);
            }
            if (profile.scaleMultiplier > 0f) SetDynamicScale(profile.scaleMultiplier);
        }

        /// <summary>Clips the head cleanly behind a real mirror/window opening so it lives inside the glass (only affects this rig's cloned materials).</summary>
        public void EmbedInOpening(Vector3 centre, Vector3 inward, Vector2 halfSize)
        {
            foreach (Material m in ownedMaterials) if (m != null) WallMounts.Cut(m, centre, inward, halfSize);
        }

        public void ClearOpening()
        {
            foreach (Material m in ownedMaterials) if (m != null) WallMounts.Uncut(m);
        }

        /// <summary>Updates position, look direction (with optional uncanny lag), and spring bobble.</summary>
        public void Pose(Vector3 worldPos, Vector3 lookDir, float dt, float turnSpeed = 5.5f)
        {
            clock += dt;
            spring.Step(dt, worldPos, clock);
            transform.position = worldPos + Vector3.up * spring.BobMeters;
            if (lookDir.sqrMagnitude > 0.0001f)
            {
                Quaternion want = Quaternion.LookRotation(lookDir.normalized, Vector3.up);
                smoothedLook = clock <= dt * 1.5f ? want : Quaternion.Slerp(smoothedLook, want, 1f - Mathf.Exp(-turnSpeed * dt));
            }
            transform.rotation = smoothedLook * Quaternion.Euler(spring.TiltDegrees);
            UpdateCutHeight();
        }

        private void UpdateCutHeight()
        {
            if (cutMaterials.Count == 0 || float.IsInfinity(cutLocalY)) return;
            float worldCut = transform.position.y + cutLocalY * transform.lossyScale.y;
            for (int i = 0; i < cutMaterials.Count; i++)
                if (cutMaterials[i] != null) cutMaterials[i].SetFloat(CutId, worldCut);
        }

        private void Rebuild(CardLook look, Texture2D faceTex, float scaleMultiplier, float mirrorFlip)
        {
            Clear();
            builtLook = look;
            builtFace = faceTex;
            builtMirrorFlip = mirrorFlip;
            transform.localScale = Vector3.one * (BaseHeadMeters * scaleMultiplier);
            rig = new GameObject("HeadRig");
            rig.transform.SetParent(transform, false);
            faceMaterial = CardRig.BuildHeadOnly(rig.transform, look, faceTex, mirrorFlip, ownedMaterials, out cutLocalY, cutMaterials);
            foreach (var mr in rig.GetComponentsInChildren<MeshRenderer>()) mr.gameObject.layer = 2; // Ignore Raycast
            UpdateCutHeight();
            spring.Reset();
            built = true;
        }

        private void Clear()
        {
            built = false;
            if (rig != null) RoomHauntEffects.Release(rig);
            foreach (Material m in ownedMaterials) RoomHauntEffects.Release(m);
            ownedMaterials.Clear();
            cutMaterials.Clear();
            cutLocalY = float.PositiveInfinity;
            rig = null;
            faceMaterial = null;
        }

        private void OnDestroy() { Clear(); }
    }
}
