using UnityEngine;

namespace Haunt.VisualSuite
{
    /// <summary>MediaPipe hand coordinates are supplied in camera-image order, with Y pointing down.</summary>
    public sealed class WizardHand
    {
        public const int LandmarkCount = 21;
        public const float TrackingTimeout = .2f;

        private readonly Vector3[] points = new Vector3[LandmarkCount];
        private Vector3 priorPalm;
        private float priorGap;
        private float lastSample = float.NegativeInfinity;
        private float nextLevitation;
        private float nextFlick;
        private int raisedFrames;
        private bool raised;

        public Vector3 this[int index] => points[index];
        public Vector3 Palm { get; private set; }
        public float Scale { get; private set; }
        public float PinchGap { get; private set; }
        public int PinchFinger { get; private set; }
        public bool Pinching { get; private set; }
        public bool PinchStarted { get; private set; }
        public bool PinchEnded { get; private set; }
        public bool LevitationStarted { get; private set; }
        public bool Flicked { get; private set; }

        public bool Push(Vector3[] landmarks, float sampleTime)
        {
            if (landmarks == null || landmarks.Length != LandmarkCount || !IsFinite(sampleTime) ||
                sampleTime <= lastSample)
                return false;

            for (int i = 0; i < LandmarkCount; i++)
            {
                Vector3 point = landmarks[i];
                if (!IsFinite(point) || point.x < -.5f || point.x > 1.5f ||
                    point.y < -.5f || point.y > 1.5f || Mathf.Abs(point.z) > 2f)
                    return false;
            }

            float length = Vector3.Distance(landmarks[0], landmarks[9]);
            float width = Vector3.Distance(landmarks[5], landmarks[17]);
            if (length < .008f || width < .005f)
                return false;

            float elapsed = sampleTime - lastSample;
            bool continuous = elapsed <= TrackingTimeout;
            if (!continuous)
            {
                raisedFrames = 0;
                raised = false;
                Pinching = false;
            }

            System.Array.Copy(landmarks, points, LandmarkCount);
            lastSample = sampleTime;
            Palm = (points[0] + points[5] + points[9] + points[13] + points[17]) / 5f;
            Scale = (length + width) * .5f;

            float indexGap = Vector3.Distance(points[4], points[8]) / Scale;
            float middleGap = Vector3.Distance(points[4], points[12]) / Scale;
            int closest = indexGap <= middleGap ? 8 : 12;
            // Latch the captured joint until release so a nearby second finger cannot break the charge.
            PinchFinger = Pinching ? PinchFinger : closest;
            PinchGap = PinchFinger == 8 ? indexGap : middleGap;
            bool pinchingNow = PinchGap <= (Pinching ? .40f : .28f);
            PinchStarted = pinchingNow && !Pinching;
            PinchEnded = Pinching && !pinchingNow;
            Pinching = pinchingNow;

            bool threeFingers = Extended(5) && Extended(9) && Extended(13) && !Extended(17) &&
                Vector3.Distance(points[4], Palm) < Scale * .88f;
            raisedFrames = threeFingers ? Mathf.Min(raisedFrames + 1, 3) : Mathf.Max(raisedFrames - 1, 0);
            LevitationStarted = raisedFrames >= 2 && !raised && sampleTime >= nextLevitation;
            if (LevitationStarted)
            {
                raised = true;
                nextLevitation = sampleTime + .55f;
            }
            if (raisedFrames == 0)
                raised = false;

            float motion = 0f;
            float extension = 0f;
            if (continuous)
            {
                // Ignore a brief change in landmark depth for the velocity impulse. It is less stable than XY.
                motion = Vector2.Distance(Palm, priorPalm) / Scale / Mathf.Max(.01f, elapsed);
                extension = (PinchGap - priorGap) / Mathf.Max(.01f, elapsed);
            }
            Flicked = continuous && sampleTime >= nextFlick &&
                (motion >= 13f || (PinchEnded && extension >= 8f));
            if (Flicked)
                nextFlick = sampleTime + .32f;

            priorPalm = Palm;
            priorGap = PinchGap;
            return true;
        }

        public void Reset()
        {
            lastSample = float.NegativeInfinity;
            nextLevitation = float.NegativeInfinity;
            nextFlick = float.NegativeInfinity;
            raisedFrames = 0;
            raised = false;
            Pinching = false;
            PinchStarted = false;
            PinchEnded = false;
            LevitationStarted = false;
            Flicked = false;
        }

        private bool Extended(int root)
        {
            Vector3 first = points[root + 1] - points[root];
            Vector3 last = points[root + 3] - points[root + 1];
            Vector3 baseDirection = points[root] - points[0];
            return first.sqrMagnitude > .000001f && last.sqrMagnitude > .000001f &&
                Vector3.Dot(first.normalized, last.normalized) > .45f &&
                Vector3.Dot(baseDirection.normalized, last.normalized) > .15f &&
                Vector3.Distance(points[root + 3], points[0]) > Vector3.Distance(points[root + 1], points[0]) + Scale * .15f;
        }

        internal static bool IsFinite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);
        internal static bool IsFinite(Vector3 value) => IsFinite(value.x) && IsFinite(value.y) && IsFinite(value.z);
    }
}
