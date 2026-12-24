using System;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror
{
    /// <summary>
    /// Watches for the printed room marker (http://PC:3100/room-marker) and for the mark other phones show on their screens
    /// (RoomSetup). It only reports where the phone's own tracking sees them;
    /// the PC knows where the marker hangs and turns the sighting into a room lock (RoomLocationTracker).
    /// Lives on the XROrigin object, added once AR runs. A phone without image tracking simply never sees a marker.
    /// </summary>
    public sealed class RoomMarkerSource : MonoBehaviour
    {
        /// <summary>Printed edge length. The PC's print page uses the same number (host/src/room-marker.ts MARKER_METERS).</summary>
        public const float MarkerMeters = 0.18f;
        /// <summary>On a phone's screen, drawn at its true size on every phone.</summary>
        public const float ScreenMeters = 0.055f;
        public const string Printed = "room", OnScreen = "screen";

        private ARTrackedImageManager images;
        private readonly Texture2D[] pictures = new Texture2D[2];
        private readonly AddReferenceImageJobState[] adding = new AddReferenceImageJobState[2];
        private bool scheduled, settled;

        private void Start()
        {
            try
            {
                images = gameObject.AddComponent<ARTrackedImageManager>();   // switches itself off until it has a picture
                if (!(images.CreateRuntimeLibrary() is MutableRuntimeReferenceImageLibrary library)) return;
                adding[0] = library.ScheduleAddImageWithValidationJob(pictures[0] = Picture("room-marker"), Printed, MarkerMeters);
                adding[1] = library.ScheduleAddImageWithValidationJob(pictures[1] = Picture("screen-mark"), OnScreen, ScreenMeters);
                images.requestedMaxNumberOfMovingImages = 1;
                images.referenceLibrary = library;
                scheduled = true;
            }
            catch (Exception e)
            {
                Debug.LogWarning("[RoomMarkerSource] No room marker on this phone: " + e.Message);
            }
        }

        public static Texture2D Picture(string resource)
        {
            var picture = new Texture2D(2, 2, TextureFormat.RGBA32, false);
            picture.LoadImage(Resources.Load<TextAsset>(resource).bytes);
            return picture;
        }

        private void Update()
        {
            if (!scheduled || settled || !adding[0].jobHandle.IsCompleted || !adding[1].jobHandle.IsCompleted) return;
            settled = true;
            foreach (AddReferenceImageJobState one in adding)
            {
                one.jobHandle.Complete();
                if (one.status == AddReferenceImageJobStatus.Success) images.enabled = true;
                else Debug.LogWarning("[RoomMarkerSource] Marker picture refused: " + one.status);
            }
        }

        private void OnDestroy()
        {
            if (scheduled && !settled) foreach (AddReferenceImageJobState one in adding) one.jobHandle.Complete();
            foreach (Texture2D picture in pictures) if (picture != null) Destroy(picture);
        }

        /// <summary>Only a marker the camera sees right now counts; a remembered one may have been carried away.</summary>
        public bool TryGetMarker(string name, out Matrix4x4 arFromMarker)
        {
            arFromMarker = Matrix4x4.identity;
            if (!settled || !images.enabled) return false;
            foreach (var image in images.trackables)
            {
                if (image.trackingState != TrackingState.Tracking || image.referenceImage.name != name) continue;
                arFromMarker = Matrix4x4.TRS(image.transform.position, image.transform.rotation, Vector3.one);
                return true;
            }
            return false;
        }
    }
}
