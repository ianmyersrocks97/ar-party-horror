using System;
using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror
{
    [Serializable]
    public sealed class RoomLocationCue
    {
        public string id;
        public string frameId;
        public string triggerId;
        public string kind;
        public string label;
        public long timestamp;
        public Vector3? roomPosition;
    }

    [Serializable]
    public sealed class RoomLocationMarker
    {
        public string id;
        public string label;
        public Vector3 roomPosition;
    }

    /// <summary>
    /// Shared room-frame API for gameplay. Positions and markers are exposed only
    /// while the paired PC and this phone both report fresh tracking.
    /// </summary>
    public sealed class RoomGameLocation : MonoBehaviour
    {
        const float PoseFreshSeconds = 3f;
        /// <summary>How long the phone's own tracking may carry a room lock. The PC allows longer in a room with a marker.</summary>
        public const float DefaultAlignmentHoldSeconds = 30f;
        const int MaxRememberedCues = 128;
        const float MarkerDiameterMeters = 0.08f;

        readonly Dictionary<string, GameObject> markers = new Dictionary<string, GameObject>();
        readonly Dictionary<string, Vector3> markerRoomPositions = new Dictionary<string, Vector3>();
        readonly HashSet<string> seenCues = new HashSet<string>();
        readonly Queue<string> cueOrder = new Queue<string>();
        Matrix4x4 roomToWorld = Matrix4x4.identity;
        Matrix4x4 worldToRoom = Matrix4x4.identity;
        AudioSource audioSource;
        AudioClip cueTone;
        bool active, hasAlignment, hasRoomPose, hostTracking;
        Vector3 roomPosition;
        float alignmentTimestamp, poseTimestamp, alignmentHoldSeconds = DefaultAlignmentHoldSeconds;

        public event Action<RoomLocationCue> CueReceived;
        public string RoomFrameId { get; private set; }
        public IReadOnlyCollection<string> MarkerIds => markerRoomPositions.Keys;
        public bool IsRoomLocationValid => IsRoomLocationValidAt(Time.unscaledTime);

        void Awake()
        {
            audioSource = GetComponent<AudioSource>();
            if (!audioSource) audioSource = gameObject.AddComponent<AudioSource>();
            audioSource.playOnAwake = false;
            audioSource.spatialBlend = 0;
            audioSource.volume = 0.35f;
        }

        void Update() { RefreshMarkers(); }

        public void SetRoomActive(bool value)
        {
            active = value;
            if (!active) { audioSource?.Stop(); ClearRoom(); seenCues.Clear(); cueOrder.Clear(); }
            else RefreshMarkers();
        }

        public bool SetSessionFrame(string frameId)
        {
            if (!active || string.IsNullOrWhiteSpace(frameId) || frameId.Length > 100) return false;
            if (!string.Equals(RoomFrameId, frameId, StringComparison.Ordinal))
            {
                ClearRoom();
                RoomFrameId = frameId;
                seenCues.Clear(); cueOrder.Clear();
            }
            return true;
        }

        public bool SetRoomAlignment(string frameId, Matrix4x4 roomToWorldMatrix, IReadOnlyList<RoomLocationMarker> roomMarkers,
            float holdSeconds = DefaultAlignmentHoldSeconds)
        {
            if (!active || string.IsNullOrWhiteSpace(frameId) || frameId.Length > 100 ||
                (!string.IsNullOrEmpty(RoomFrameId) && !string.Equals(RoomFrameId, frameId, StringComparison.Ordinal)) ||
                !TryInvertSimilarity(roomToWorldMatrix, out var inverse) || roomMarkers == null)
            {
                ClearAlignment();
                return false;
            }

            var next = new Dictionary<string, RoomLocationMarker>();
            foreach (var marker in roomMarkers)
            {
                if (marker == null || string.IsNullOrWhiteSpace(marker.id) || marker.id.Length > 100 ||
                    !IsFinite(marker.roomPosition) || next.ContainsKey(marker.id))
                {
                    ClearAlignment();
                    return false;
                }
                next.Add(marker.id, marker);
            }

            if (!string.Equals(RoomFrameId, frameId, StringComparison.Ordinal)) ClearMarkers();
            RoomFrameId = frameId;
            roomToWorld = roomToWorldMatrix;
            worldToRoom = inverse;
            hasAlignment = true;
            alignmentTimestamp = Time.unscaledTime;
            alignmentHoldSeconds = holdSeconds;

            var stale = new List<string>();
            foreach (var id in markerRoomPositions.Keys) if (!next.ContainsKey(id)) stale.Add(id);
            foreach (var id in stale) RemoveMarker(id);
            foreach (var pair in next)
            {
                markerRoomPositions[pair.Key] = pair.Value.roomPosition;
                if (!markers.TryGetValue(pair.Key, out var markerObject) || !markerObject)
                    markers[pair.Key] = markerObject = CreateMarker(pair.Key, pair.Value.label);
                markerObject.transform.position = roomToWorld.MultiplyPoint3x4(pair.Value.roomPosition);
            }
            RefreshMarkers();
            return true;
        }

        public void SetTrackingState(bool tracking, Vector3 phoneWorldPosition, float sampledAtUnscaledTime)
        {
            hostTracking = tracking;
            hasRoomPose = tracking && IsFinite(phoneWorldPosition) &&
                IsFinite(sampledAtUnscaledTime) && Time.unscaledTime - sampledAtUnscaledTime <= PoseFreshSeconds &&
                sampledAtUnscaledTime <= Time.unscaledTime + 0.1f;
            poseTimestamp = sampledAtUnscaledTime;
            if (hasRoomPose && hasAlignment) roomPosition = worldToRoom.MultiplyPoint3x4(phoneWorldPosition);
            RefreshMarkers();
        }

        public void InvalidateTracking(bool clearAlignment)
        {
            hostTracking = false;
            hasRoomPose = false;
            if (clearAlignment) ClearAlignment();
            else RefreshMarkers();
        }

        public bool TryRoomToWorldPosition(Vector3 roomPoint, out Vector3 worldPoint)
        {
            worldPoint = default(Vector3);
            if (!IsRoomLocationValid || !IsFinite(roomPoint)) return false;
            worldPoint = roomToWorld.MultiplyPoint3x4(roomPoint);
            return IsFinite(worldPoint);
        }

        public bool TryWorldToRoomPosition(Vector3 worldPoint, out Vector3 roomPoint)
        {
            roomPoint = default(Vector3);
            if (!IsRoomLocationValid || !IsFinite(worldPoint)) return false;
            roomPoint = worldToRoom.MultiplyPoint3x4(worldPoint);
            return IsFinite(roomPoint);
        }

        public bool TryGetWorldToRoomMatrix(out Matrix4x4 matrix)
        {
            matrix = Matrix4x4.identity;
            if (!IsRoomLocationValid) return false;
            matrix = worldToRoom;
            return true;
        }

        public bool TryGetRoomPosition(out Vector3 position)
        {
            position = roomPosition;
            return IsRoomLocationValid && IsFinite(position);
        }

        public bool DeliverCue(RoomLocationCue cue, bool requireRoomLocation, bool playTone = true)
        {
            if (!active || cue == null || string.IsNullOrWhiteSpace(cue.id) || string.IsNullOrWhiteSpace(cue.frameId) ||
                !string.Equals(cue.frameId, RoomFrameId, StringComparison.Ordinal) ||
                (cue.kind != "room" && cue.kind != "geo") ||
                ((cue.kind == "room" || requireRoomLocation) && !IsRoomLocationValid) ||
                (cue.roomPosition.HasValue && !IsFinite(cue.roomPosition.Value)) || seenCues.Contains(cue.id)) return false;

            seenCues.Add(cue.id);
            cueOrder.Enqueue(cue.id);
            if (cueOrder.Count > MaxRememberedCues) seenCues.Remove(cueOrder.Dequeue());
            if (playTone) PlayCueTone();
            CueReceived?.Invoke(cue);
            return true;
        }

        public void ClearRoom()
        {
            RoomFrameId = null;
            ClearAlignment();
        }

        void ClearAlignment()
        {
            hasAlignment = hasRoomPose = hostTracking = false;
            roomPosition = default(Vector3);
            roomToWorld = worldToRoom = Matrix4x4.identity;
            alignmentTimestamp = poseTimestamp = 0;
            ClearMarkers();
        }

        bool IsRoomLocationValidAt(float now)
        {
            return active && hasAlignment && hostTracking && hasRoomPose && IsFinite(now) &&
                now - alignmentTimestamp >= 0 && now - alignmentTimestamp <= alignmentHoldSeconds &&
                now - poseTimestamp >= 0 && now - poseTimestamp <= PoseFreshSeconds;
        }

        void RefreshMarkers()
        {
            bool visible = IsRoomLocationValid;
            foreach (var pair in markers)
            {
                var markerObject = pair.Value;
                if (!markerObject) continue;
                if (visible && markerRoomPositions.TryGetValue(pair.Key, out var roomPoint))
                    markerObject.transform.position = roomToWorld.MultiplyPoint3x4(roomPoint);
                if (markerObject.activeSelf != visible) markerObject.SetActive(visible);
            }
        }

        GameObject CreateMarker(string id, string label)
        {
            var markerObject = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            markerObject.name = "Room marker " + id + (string.IsNullOrEmpty(label) ? "" : " - " + label);
            markerObject.transform.localScale = Vector3.one * MarkerDiameterMeters;
            var collider = markerObject.GetComponent<Collider>();
            if (collider) { collider.enabled = false; ReleaseObject(collider); }
            markerObject.transform.SetParent(transform, true);
            markerObject.SetActive(false);
            return markerObject;
        }

        void RemoveMarker(string id)
        {
            if (markers.TryGetValue(id, out var markerObject) && markerObject) ReleaseObject(markerObject);
            markers.Remove(id);
            markerRoomPositions.Remove(id);
        }

        void ClearMarkers()
        {
            foreach (var markerObject in markers.Values) if (markerObject) ReleaseObject(markerObject);
            markers.Clear();
            markerRoomPositions.Clear();
        }

        void PlayCueTone()
        {
            if (!audioSource) return;
            if (!cueTone)
            {
                const int sampleRate = 44100;
                const int sampleCount = 5292;
                cueTone = AudioClip.Create("Room location cue", sampleCount, 1, sampleRate, false);
                var samples = new float[sampleCount];
                for (int i = 0; i < samples.Length; i++)
                {
                    float envelope = Mathf.Min(1f, i / 220f) * Mathf.Min(1f, (samples.Length - i) / 1100f);
                    samples[i] = Mathf.Sin(2f * Mathf.PI * 880f * i / sampleRate) * envelope * 0.5f;
                }
                cueTone.SetData(samples, 0);
            }
            audioSource.PlayOneShot(cueTone);
        }

        static bool TryInvertSimilarity(Matrix4x4 matrix, out Matrix4x4 inverse)
        {
            inverse = Matrix4x4.identity;
            for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) if (!IsFinite(matrix[r, c])) return false;
            if (Mathf.Abs(matrix[3, 0]) > 1e-5f || Mathf.Abs(matrix[3, 1]) > 1e-5f ||
                Mathf.Abs(matrix[3, 2]) > 1e-5f || Mathf.Abs(matrix[3, 3] - 1f) > 1e-5f) return false;

            var columns = new[] {
                new Vector3(matrix[0, 0], matrix[1, 0], matrix[2, 0]),
                new Vector3(matrix[0, 1], matrix[1, 1], matrix[2, 1]),
                new Vector3(matrix[0, 2], matrix[1, 2], matrix[2, 2]) };
            float scale = columns[0].magnitude;
            if (!IsFinite(scale) || scale < 0.001f || scale > 1000f) return false;
            for (int i = 0; i < columns.Length; i++)
            {
                if (Mathf.Abs(columns[i].magnitude / scale - 1f) > 1e-4f) return false;
                for (int j = 0; j < i; j++) if (Mathf.Abs(Vector3.Dot(columns[i], columns[j])) / (scale * scale) > 1e-4f) return false;
            }
            float determinant = Vector3.Dot(columns[0], Vector3.Cross(columns[1], columns[2]));
            if (!IsFinite(determinant) || Mathf.Abs(determinant) < 1e-9f) return false;
            inverse = matrix.inverse;
            for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) if (!IsFinite(inverse[r, c])) return false;
            var product = matrix * inverse;
            for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++)
                if (Mathf.Abs(product[r, c] - (r == c ? 1f : 0f)) > 1e-3f) return false;
            return true;
        }

        static bool IsFinite(Vector3 value) => IsFinite(value.x) && IsFinite(value.y) && IsFinite(value.z);
        static bool IsFinite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);

        static void ReleaseObject(UnityEngine.Object value)
        {
            if (Application.isPlaying) Destroy(value);
            else DestroyImmediate(value);
        }

        void OnDestroy()
        {
            ClearMarkers();
            if (cueTone) ReleaseObject(cueTone);
        }
    }
}
