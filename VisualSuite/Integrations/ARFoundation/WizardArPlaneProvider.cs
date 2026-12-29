#if HAUNT_VISUAL_SUITE_AR_FOUNDATION
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace Haunt.VisualSuite.ARFoundation
{
    [DisallowMultipleComponent]
    [AddComponentMenu("Haunt/Visual Suite/AR Plane Provider")]
    public sealed class WizardArPlaneProvider : MonoBehaviour, IWizardSurfaceProvider
    {
        [SerializeField] private ARRaycastManager raycastManager = null;
        private readonly List<ARRaycastHit> results = new List<ARRaycastHit>();

        public ARRaycastManager RaycastManager { get => raycastManager; set => raycastManager = value; }

        private void Awake()
        {
            if (!raycastManager)
                TryGetComponent(out raycastManager);
        }

        public bool TryRaycast(Ray ray, float maxDistance, out WizardSurfaceHit hit)
        {
            hit = default;
            if (!this || !isActiveAndEnabled || !raycastManager || !raycastManager.isActiveAndEnabled)
                return false;

            results.Clear();
            if (!raycastManager.Raycast(ray, results, TrackableType.PlaneWithinPolygon))
                return false;

            float nearest = maxDistance * maxDistance;
            bool found = false;
            foreach (ARRaycastHit result in results)
            {
                Pose pose = result.pose;
                float squaredDistance = (pose.position - ray.origin).sqrMagnitude;
                if (squaredDistance > nearest)
                    continue;
                nearest = squaredDistance;
                Vector3 normal = pose.rotation * Vector3.up;
                hit = new WizardSurfaceHit(pose.position, normal, result.trackable ? result.trackable.transform : null);
                found = true;
            }
            return found;
        }
    }
}
#endif
