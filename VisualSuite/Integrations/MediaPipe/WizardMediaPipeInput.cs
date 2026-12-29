#if HAUNT_VISUAL_SUITE_MEDIAPIPE
using Mediapipe.Tasks.Vision.HandLandmarker;
using UnityEngine;

namespace Haunt.VisualSuite.MediaPipe
{
    [DisallowMultipleComponent]
    [AddComponentMenu("Haunt/Visual Suite/MediaPipe Hand Input")]
    public sealed class WizardMediaPipeInput : MonoBehaviour
    {
        public enum ImageRotation { None, Clockwise90, HalfTurn, CounterClockwise90 }

        [SerializeField] private WizardActions actions = null;
        [SerializeField, Min(0)] private int handIndex = 0;
        [SerializeField] private ImageRotation imageRotation = ImageRotation.None;
        [SerializeField] private bool mirrorDisplay = false;
        private readonly object frameLock = new object();
        private readonly Vector3[] latest = new Vector3[WizardHand.LandmarkCount];
        private readonly Vector3[] working = new Vector3[WizardHand.LandmarkCount];
        private bool accepting, pending, hasTimeOrigin;
        private long newestTimestamp = long.MinValue, originTimestamp;
        private float originTime;

        public WizardActions Actions { get => actions; set => actions = value; }

        private void OnEnable()
        {
            if (!actions)
                TryGetComponent(out actions);
            lock (frameLock)
                accepting = true;
        }

        private void OnDisable()
        {
            lock (frameLock)
            {
                accepting = false;
                ClearPendingFrame();
            }
            if (actions)
                actions.ResetHandTracking();
        }

        /// <summary>Restarts timestamp ordering when the camera or landmarker is restarted.</summary>
        public void ResetStream()
        {
            lock (frameLock)
                ClearPendingFrame();
        }

        private void ClearPendingFrame()
        {
            newestTimestamp = long.MinValue;
            pending = hasTimeOrigin = false;
        }

        /// <summary>Use this as the Homuler live-stream result callback.</summary>
        public void ReceiveLiveResult(HandLandmarkerResult result, Mediapipe.Image image, long timestampMilliseconds)
        {
            SubmitResult(result, timestampMilliseconds);
        }

        /// <summary>Copies the newest frame from a video or live-stream result. Safe on a MediaPipe worker thread.</summary>
        public void SubmitResult(HandLandmarkerResult result, long timestampMilliseconds)
        {
            lock (frameLock)
            {
                if (!accepting || timestampMilliseconds < 0 || timestampMilliseconds <= newestTimestamp)
                    return;

                newestTimestamp = timestampMilliseconds;
                var hands = result.handLandmarks;
                int hand = handIndex;
                if (hands == null || hand < 0 || hand >= hands.Count)
                {
                    pending = false;
                    return;
                }

                var points = hands[hand].landmarks;
                if (points == null || points.Count != latest.Length)
                {
                    pending = false;
                    return;
                }

                for (int i = 0; i < latest.Length; i++)
                {
                    var point = points[i];
                    latest[i] = new Vector3(point.x, point.y, point.z);
                }
                pending = true;
            }
        }

        private void Update()
        {
            if (!actions)
                return;
            float timestamp;
            bool startingStream;
            lock (frameLock)
            {
                if (!pending)
                    return;
                pending = false;
                startingStream = !hasTimeOrigin;
                if (startingStream)
                {
                    hasTimeOrigin = true;
                    originTimestamp = newestTimestamp;
                    originTime = Time.unscaledTime;
                }
                timestamp = originTime + (float)((newestTimestamp - originTimestamp) * .001);
                System.Array.Copy(latest, working, latest.Length);
            }

            if (startingStream)
                actions.ResetHandTracking();
            for (int i = 0; i < working.Length; i++)
                working[i] = Orient(working[i]);
            actions.InputLandmarks(working, timestamp);
        }

        private Vector3 Orient(Vector3 point)
        {
            float x = point.x;
            float y = point.y;
            switch (imageRotation)
            {
                case ImageRotation.Clockwise90:
                    x = 1f - point.y;
                    y = point.x;
                    break;
                case ImageRotation.HalfTurn:
                    x = 1f - point.x;
                    y = 1f - point.y;
                    break;
                case ImageRotation.CounterClockwise90:
                    x = point.y;
                    y = 1f - point.x;
                    break;
            }
            return new Vector3(mirrorDisplay ? 1f - x : x, y, point.z);
        }
    }
}
#endif
