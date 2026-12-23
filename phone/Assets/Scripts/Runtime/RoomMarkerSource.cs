using System;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror
{
    /// <summary>
    /// Watches for the printed room marker (http://PC:3100/room-marker). It only reports where the phone's own tracking sees it;
    /// the PC knows where the marker hangs and turns the sighting into a room lock (RoomLocationTracker).
    /// Lives on the XROrigin object, added once AR runs. A phone without image tracking simply never sees a marker.
    /// </summary>
    public sealed class RoomMarkerSource : MonoBehaviour
    {
        /// <summary>Printed edge length. The PC's print page uses the same number (host/src/room-marker.ts MARKER_METERS).</summary>
        public const float MarkerMeters = 0.18f;

        private ARTrackedImageManager images;
        private Texture2D picture;
        private AddReferenceImageJobState adding;
        private bool scheduled, settled;

        private void Start()
        {
            try
            {
                images = gameObject.AddComponent<ARTrackedImageManager>();   // switches itself off until it has a picture
                if (!(images.CreateRuntimeLibrary() is MutableRuntimeReferenceImageLibrary library)) return;
                picture = new Texture2D(2, 2, TextureFormat.RGBA32, false);
                picture.LoadImage(Resources.Load<TextAsset>("room-marker").bytes);
                adding = library.ScheduleAddImageWithValidationJob(picture, "room", MarkerMeters);
                images.referenceLibrary = library;
                scheduled = true;
            }
            catch (Exception e)
            {
                Debug.LogWarning("[RoomMarkerSource] No room marker on this phone: " + e.Message);
            }
        }

        private void Update()
        {
            if (!scheduled || settled || !adding.jobHandle.IsCompleted) return;
            settled = true;
            adding.jobHandle.Complete();
            if (adding.status == AddReferenceImageJobStatus.Success) images.enabled = true;
            else Debug.LogWarning("[RoomMarkerSource] Marker picture refused: " + adding.status);
        }

        private void OnDestroy()
        {
            if (scheduled && !settled) adding.jobHandle.Complete();
            if (picture != null) Destroy(picture);
        }

        /// <summary>Only a marker the camera sees right now counts; a remembered one may have been carried away.</summary>
        public bool TryGetMarker(out Matrix4x4 arFromMarker)
        {
            arFromMarker = Matrix4x4.identity;
            if (!settled || !images.enabled) return false;
            foreach (var image in images.trackables)
            {
                if (image.trackingState != TrackingState.Tracking) continue;
                arFromMarker = Matrix4x4.TRS(image.transform.position, image.transform.rotation, Vector3.one);
                return true;
            }
            return false;
        }
    }
}
