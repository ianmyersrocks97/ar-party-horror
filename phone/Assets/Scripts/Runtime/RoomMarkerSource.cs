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

        public const string Tv = "tv-mark-v1";
        public const float TvMeters = 0.22f;
        private ARTrackedImageManager images;
        private float tvUpdatedAt = float.NegativeInfinity;
        public int TvFrame { get; private set; }
        private readonly Texture2D[] pictures = new Texture2D[3];
        private readonly AddReferenceImageJobState[] adding = new AddReferenceImageJobState[3];
        private readonly bool[] pending = new bool[3];

        private void Start()
        {
            try
            {
                images = gameObject.AddComponent<ARTrackedImageManager>();   // switches itself off until it has a picture
                if (!(images.CreateRuntimeLibrary() is MutableRuntimeReferenceImageLibrary library)) return;
                Add(0, library, "room-marker", Printed, MarkerMeters);
                Add(1, library, "screen-mark", OnScreen, ScreenMeters);
                Add(2, library, Tv, Tv, TvMeters);
                images.trackedImagesChanged += Changed;
                images.requestedMaxNumberOfMovingImages = 1;
                images.referenceLibrary = library;
            }
            catch (Exception e)
            {
                Debug.LogWarning("[RoomMarkerSource] No room marker on this phone: " + e.Message);
            }
        }

        // A failed or missing third target must leave paper and peer marks usable.
        private void Add(int index, MutableRuntimeReferenceImageLibrary library, string resource, string name, float width)
        {
            try
            {
                pictures[index] = Picture(resource);
                adding[index] = library.ScheduleAddImageWithValidationJob(pictures[index], name, width);
                pending[index] = true;
            }
            catch (Exception e) { Debug.LogWarning("[RoomMarkerSource] " + name + ": " + e.Message); }
        }

        private void Changed(ARTrackedImagesChangedEventArgs args)
        {
            foreach (var image in args.added) Observe(image);
            foreach (var image in args.updated) Observe(image);
            foreach (var image in args.removed)
                if (image.referenceImage.name == Tv) tvUpdatedAt = float.NegativeInfinity;
        }

        private void Observe(ARTrackedImage image)
        {
            if (image.referenceImage.name != Tv) return;
            TvFrame = Time.frameCount;
            tvUpdatedAt = image.trackingState == TrackingState.Tracking ? Time.unscaledTime : float.NegativeInfinity;
        }

        public static Texture2D Picture(string resource)
        {
            var bytes = Resources.Load<TextAsset>(resource).bytes;
            var picture = new Texture2D(2, 2, TextureFormat.RGBA32, false);
            picture.LoadImage(bytes);
            return picture;
        }

        private void Update()
        {
            for (int i = 0; i < adding.Length; ++i)
            {
                if (!pending[i] || !adding[i].jobHandle.IsCompleted) continue;
                pending[i] = false;
                adding[i].jobHandle.Complete();
                if (adding[i].status == AddReferenceImageJobStatus.Success) images.enabled = true;
                else Debug.LogWarning("[RoomMarkerSource] Marker picture refused: " + adding[i].status);
            }
        }

        private void OnDestroy()
        {
            if (images != null) images.trackedImagesChanged -= Changed;
            for (int i = 0; i < adding.Length; ++i) if (pending[i]) adding[i].jobHandle.Complete();
            foreach (Texture2D picture in pictures) if (picture != null) Destroy(picture);
        }

        /// <summary>Only a marker the camera sees right now counts; a remembered one may have been carried away.</summary>
        public bool TryGetMarker(string name, out Matrix4x4 arFromMarker)
        {
            arFromMarker = Matrix4x4.identity;
            if (images == null || !images.enabled || name == Tv && Time.unscaledTime - tvUpdatedAt > 0.25f) return false;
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
