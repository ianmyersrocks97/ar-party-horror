using System;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace Haunt.VisualSuite
{
    public enum WizardQuality { Mobile, High }
    public enum WizardTool { Palm, Wand, Hammer }
    public enum WizardPlacement { CurvedStairs, Chair, Wall, Table }
    public enum WizardStructure { KingPostTruss, Timber, Plaster, Stone }

    public readonly struct WizardSurfaceHit
    {
        public readonly Vector3 Point;
        public readonly Vector3 Normal;
        public readonly Transform Target;

        public WizardSurfaceHit(Vector3 point, Vector3 normal, Transform target = null)
        {
            Point = point;
            Normal = normal;
            Target = target;
        }
    }

    /// <summary>Implement with an existing AR plane raycaster or supply world-space game surfaces.</summary>
    public interface IWizardSurfaceProvider
    {
        bool TryRaycast(Ray ray, float maxDistance, out WizardSurfaceHit hit);
    }

    [DisallowMultipleComponent]
    public sealed partial class WizardActions : MonoBehaviour
    {
        [SerializeField] private bool buildEnabled = true;
        [SerializeField] private bool spellsEnabled = true;
        [SerializeField] private bool flashStepEnabled = true;
        [SerializeField] private WizardQuality quality = WizardQuality.Mobile;
        [SerializeField] private Camera viewCamera;
        [SerializeField] private Transform avatar;
        [Tooltip("Keep enabled for AR, VR, or any other tracking-driven view.")]
        [SerializeField] private bool trackedView = true;
        [SerializeField] private bool allowUntrackedCameraPunch;
        [SerializeField] private LayerMask surfaceLayers = ~0;
        [SerializeField] private LayerMask projectileLayers = ~0;
        [SerializeField, Min(.25f)] private float aimDistance = 12f;
        [SerializeField, Min(.1f)] private float handDistance = .72f;
        [SerializeField, Range(0f, .15f)] private float impactHitStop = .055f;
        [SerializeField] private MonoBehaviour surfaceProviderComponent = null;

        private readonly WizardHand hand = new WizardHand();
        private WizardVisuals visuals;
        private Transform root, handRoot, buildRoot, spellRoot, blinkRoot;
        private IWizardSurfaceProvider surfaceProvider;
        private float clock, freezeUntil, nextFlash;
        private float lastTracking = float.NegativeInfinity;
        private bool hadTracking;
        private bool hasManualAim, hasVirtualPosition;
        private Ray manualAim;
        private Vector3 virtualPosition;
        private Camera punchCamera;
        private Quaternion baseRotation, appliedRotation;
        private float baseFov, appliedFov, punchStart, whip;

        public event Action<Vector3> Impact;

        public bool BuildEnabled { get => buildEnabled; set { buildEnabled = value; SyncModules(); } }
        public bool SpellsEnabled { get => spellsEnabled; set { spellsEnabled = value; SyncModules(); } }
        public bool FlashStepEnabled { get => flashStepEnabled; set { flashStepEnabled = value; SyncModules(); } }
        public WizardQuality Quality { get => quality; set => quality = value; }
        public Camera ViewCamera
        {
            get => viewCamera;
            set { RestoreCamera(); viewCamera = value; }
        }
        public Transform Avatar { get => avatar; set => avatar = value; }
        public bool TrackedView
        {
            get => trackedView;
            set { if (value) RestoreCamera(); trackedView = value; }
        }
        public bool AllowUntrackedCameraPunch
        {
            get => allowUntrackedCameraPunch;
            set { if (!value) RestoreCamera(); allowUntrackedCameraPunch = value; }
        }
        public LayerMask SurfaceLayers { get => surfaceLayers; set => surfaceLayers = value; }
        public LayerMask ProjectileLayers { get => projectileLayers; set => projectileLayers = value; }
        public float ImpactHitStopSeconds
        {
            get => impactHitStop;
            set { if (WizardHand.IsFinite(value)) impactHitStop = Mathf.Clamp(value, 0f, .15f); }
        }
        public IWizardSurfaceProvider SurfaceProvider
        {
            get => surfaceProvider ?? surfaceProviderComponent as IWizardSurfaceProvider;
            set => surfaceProvider = value;
        }
        public bool Frozen => isActiveAndEnabled && Time.unscaledTime < freezeUntil;
        public WizardSurfaceHit? SelectedSurface { get; private set; }

        private Camera View => viewCamera ? viewCamera : Camera.main;
        private bool High => quality == WizardQuality.High;
        private bool Tracking => hadTracking && Time.unscaledTime - lastTracking <= WizardHand.TrackingTimeout;

        /// <summary>Accept on Unity's main thread with a monotonic timestamp in seconds.</summary>
        public void InputLandmarks(Vector3[] points, float timeSeconds)
        {
            if (!isActiveAndEnabled || (!buildEnabled && !spellsEnabled) || !hand.Push(points, timeSeconds))
                return;
            lastTracking = Time.unscaledTime;
            hadTracking = true;
            if (!spellsEnabled || Frozen)
                return;
            bool readyToLaunch = charge || orbit.Count > 0;
            if (hand.LevitationStarted)
                Levitate();
            if (hand.PinchStarted)
                StartCharge(true);
            if (hand.Flicked && readyToLaunch)
            {
                if (chargeFromHand && orbit.Count > 0) ClearCharge();
                Launch();
            }
            if (hand.PinchEnded && chargeFromHand)
                ClearCharge();
        }

        public void SetAimRay(Ray ray)
        {
            if (!ValidRay(ray))
                return;
            hasManualAim = true;
            manualAim = new Ray(ray.origin, ray.direction.normalized);
        }

        public void ClearAimRay() => hasManualAim = false;

        public void ResetHandTracking()
        {
            hadTracking = false;
            hand.Reset();
            if (chargeFromHand)
                ClearCharge();
        }

        /// <summary>Freezes this component's hand, construction effects, and spell simulation.</summary>
        public void HitStop(float seconds)
        {
            if (isActiveAndEnabled && WizardHand.IsFinite(seconds) && seconds > 0f)
                freezeUntil = Mathf.Max(freezeUntil, Time.unscaledTime + Mathf.Min(seconds, .3f));
        }

        public bool FlashStep(Vector3 destination)
        {
            if (!flashStepEnabled || !CanAct() || clock < nextFlash || !WizardHand.IsFinite(destination))
                return false;
            Camera view = View;
            bool moveAvatar = CanMoveAvatar(view);
            Vector3 origin = moveAvatar ? avatar.position : hasVirtualPosition ? virtualPosition :
                view ? view.transform.position - Vector3.up * 1.4f : transform.position;
            Vector3 direction = destination - origin;
            if (!WizardHand.IsFinite(direction) || direction.sqrMagnitude < .0025f)
                return false;

            if (moveAvatar)
                avatar.position = destination;
            virtualPosition = destination;
            hasVirtualPosition = true;
            nextFlash = clock + .24f;
            visuals.Silhouette(blinkRoot, origin, direction, clock);
            visuals.Streak(blinkRoot, origin + Vector3.up * .9f, destination + Vector3.up * .9f,
                view ? view.transform.forward : Vector3.forward, WizardVisuals.Cyan, clock);
            visuals.Pulse(blinkRoot, origin, Vector3.up, 2.1f, .42f, WizardVisuals.Violet, clock, true);
            visuals.Pulse(blinkRoot, destination, Vector3.up, 2.3f, .27f, WizardVisuals.Cyan, clock);
            visuals.Burst(blinkRoot, destination, Vector3.up, High, .95f, WizardVisuals.Cyan, clock);
            StartCameraPunch(view, direction);
            SignalImpact(destination);
            return true;
        }

        private void Update()
        {
            if (!buildEnabled && !spellsEnabled && !flashStepEnabled && !handRoot && !buildRoot && !spellRoot && !blinkRoot)
                return;
            EnsureVisuals();
            SyncModules();
            if (!Tracking && hadTracking)
                ResetHandTracking();
            UpdateCameraPunch();
            if (Frozen)
                return;
            float delta = Mathf.Min(Time.unscaledDeltaTime, .05f);
            clock += delta;
            if (handRoot)
                StepHand(delta);
            if (buildRoot)
                StepPlacement();
            if (spellRoot)
                StepSpells(delta);
            visuals?.UpdateTransients(clock);
        }

        private void OnDisable()
        {
            RestoreCamera();
            ReleaseVisuals();
            root = handRoot = buildRoot = spellRoot = blinkRoot = null;
            ResetConstruction();
            ResetSpells();
            ClearHandModel();
            hand.Reset();
            hadTracking = hasVirtualPosition = false;
            SelectedSurface = null;
            clock = freezeUntil = nextFlash = 0f;
        }

        private bool CanAct()
        {
            if (!isActiveAndEnabled || Frozen)
                return false;
            EnsureVisuals();
            SyncModules();
            return true;
        }

        private void EnsureVisuals()
        {
            if (root)
                return;
            visuals = new WizardVisuals();
            root = visuals.Group("Haunt Wizard Actions", null);
            Scene scene = gameObject.scene;
            if (scene.IsValid() && scene.isLoaded && root.gameObject.scene != scene)
                SceneManager.MoveGameObjectToScene(root.gameObject, scene);
        }

        private void SyncModules()
        {
            if (!root || !isActiveAndEnabled)
                return;
            SyncGroup(ref handRoot, buildEnabled || spellsEnabled, "Hand tools and targeting", ClearHandModel);
            SyncGroup(ref buildRoot, buildEnabled, "Wizard construction", ResetPreview);
            // Completed work is independent of the preview, sparks and tool rig.
            if (placedRoot && placedRoot.gameObject.activeSelf != buildEnabled)
                placedRoot.gameObject.SetActive(buildEnabled);
            SyncGroup(ref spellRoot, spellsEnabled, "Wizard spells", ResetSpells);
            SyncGroup(ref blinkRoot, flashStepEnabled, "Wizard blink effects", ResetBlink);
            if (!buildEnabled && !spellsEnabled && !flashStepEnabled)
            {
                freezeUntil = 0f;
                if (!placedRoot)
                    ReleaseVisuals();
            }
        }

        private void ReleaseVisuals()
        {
            if (root)
            {
                root.gameObject.SetActive(false);
                WizardVisuals.Destroy(root.gameObject);
                root = null;
            }
            visuals?.Dispose();
            visuals = null;
        }

        private void SyncGroup(ref Transform group, bool enabled, string name, Action reset)
        {
            if (enabled && !group)
                group = visuals.Group(name, root);
            if (!enabled && group)
            {
                group.gameObject.SetActive(false);
                WizardVisuals.Destroy(group.gameObject);
                group = null;
                reset();
            }
        }

        private void SignalImpact(Vector3 position)
        {
            HitStop(impactHitStop);
            Impact?.Invoke(position);
        }

        private void ResetBlink()
        {
            RestoreCamera();
            hasVirtualPosition = false;
            nextFlash = 0f;
        }

        private bool CanMoveAvatar(Camera view)
        {
            if (!avatar)
                return false;
            if (trackedView)
                return !avatar.GetComponentInChildren<Camera>(true);
            if (view && view.stereoEnabled && view.transform.IsChildOf(avatar))
                return false;
            return true;
        }

        private void StartCameraPunch(Camera view, Vector3 direction)
        {
            RestoreCamera();
            if (!view || trackedView || !allowUntrackedCameraPunch || view.stereoEnabled || view.orthographic)
                return;
            punchCamera = view;
            punchStart = Time.unscaledTime;
            baseFov = appliedFov = view.fieldOfView;
            baseRotation = appliedRotation = view.transform.localRotation;
            whip = Mathf.Clamp(Vector3.Dot(direction.normalized, view.transform.right) * 8f, -8f, 8f);
            UpdateCameraPunch();
        }

        private void UpdateCameraPunch()
        {
            if (!punchCamera)
                return;
            float t = (Time.unscaledTime - punchStart) / .15f;
            if (t >= 1f || trackedView || !allowUntrackedCameraPunch || punchCamera.stereoEnabled)
            {
                RestoreCamera();
                return;
            }
            if (Mathf.Abs(punchCamera.fieldOfView - appliedFov) > .02f)
                baseFov = punchCamera.fieldOfView;
            if (Quaternion.Angle(punchCamera.transform.localRotation, appliedRotation) > .05f)
                baseRotation = punchCamera.transform.localRotation;
            float damping = (1f - t) * (1f - t);
            appliedFov = Mathf.Min(179f, baseFov + 12f * damping);
            appliedRotation = baseRotation * Quaternion.Euler(-2.5f * damping, whip * Mathf.Cos(t * 8f) * damping, 0f);
            punchCamera.fieldOfView = appliedFov;
            punchCamera.transform.localRotation = appliedRotation;
        }

        private void RestoreCamera()
        {
            if (punchCamera)
            {
                if (Mathf.Abs(punchCamera.fieldOfView - appliedFov) <= .02f)
                    punchCamera.fieldOfView = baseFov;
                if (Quaternion.Angle(punchCamera.transform.localRotation, appliedRotation) <= .05f)
                    punchCamera.transform.localRotation = baseRotation;
            }
            punchCamera = null;
        }

        private Ray Aim()
        {
            Camera view = View;
            if (Tracking && view)
            {
                Vector3 finger = hand[8];
                return view.ViewportPointToRay(new Vector3(finger.x, 1f - finger.y, 0f));
            }
            if (hasManualAim)
                return manualAim;
            if (view)
                return view.ViewportPointToRay(new Vector3(.5f, .5f));
            return new Ray(transform.position, transform.forward);
        }

        private bool FindSurface(Ray ray, out WizardSurfaceHit surface)
        {
            surface = default;
            if (!ValidRay(ray))
                return false;
            var provider = SurfaceProvider;
            if (provider != null && provider.TryRaycast(ray, aimDistance, out WizardSurfaceHit supplied) &&
                WizardHand.IsFinite(supplied.Point) && WizardHand.IsFinite(supplied.Normal) &&
                supplied.Normal.sqrMagnitude > .00001f && Vector3.Distance(ray.origin, supplied.Point) <= aimDistance)
            {
                surface = new WizardSurfaceHit(supplied.Point, supplied.Normal.normalized, supplied.Target);
                return true;
            }
            if (!Physics.Raycast(ray, out RaycastHit hit, aimDistance, surfaceLayers, QueryTriggerInteraction.Ignore))
                return false;
            surface = new WizardSurfaceHit(hit.point, hit.normal, hit.collider.transform);
            return true;
        }

        private static bool ValidRay(Ray ray) => WizardHand.IsFinite(ray.origin) &&
            WizardHand.IsFinite(ray.direction) && ray.direction.sqrMagnitude > .00001f;
    }
}
