#if UNITY_EDITOR
using System;
using System.Linq;
using System.Reflection;
using UnityEditor;
using UnityEngine;

namespace ARPartyHorror.Editor
{
    /// <summary>
    /// Noninteractive compiler/API smoke check for RoomLocationTracker.
    /// Verifies the public API surface exists via reflection (no private field access, no modal dialogs).
    /// </summary>
    public static class RoomLocationTrackerCheck
    {
        [MenuItem("Tools/Room Location Tracker Smoke Check")]
        public static void Validate()
        {
            int checks = 0;
            int fails = 0;
            var log = new System.Text.StringBuilder();

            void Check(string name, bool ok)
            {
                checks++;
                if (!ok) fails++;
                log.Append(ok ? "PASS " : "FAIL ").Append(name).Append('\n');
            }

            Type trackerType = typeof(RoomLocationTracker);

            // Public API surface
            Check("Configure(string,string,string,string)",
                trackerType.GetMethod("Configure", new[] { typeof(string), typeof(string), typeof(string), typeof(string) }) != null);
            Check("BeginTracking()", trackerType.GetMethod("BeginTracking", Type.EmptyTypes) != null);
            Check("EndTracking()", trackerType.GetMethod("EndTracking", Type.EmptyTypes) != null);
            Check("StatusChanged event", trackerType.GetEvent("StatusChanged") != null);
            Check("LocationCue event", trackerType.GetEvent("LocationCue") != null);
            Check("GameLocation property", trackerType.GetProperty("GameLocation") != null);
            Check("ActiveChanged event", trackerType.GetEvent("ActiveChanged") != null);
            Check("IsActive property", trackerType.GetProperty("IsActive") != null);
            Check("ShareSiteLocation field", trackerType.GetField("ShareSiteLocation") != null);
            var sample = Matrix4x4.TRS(new Vector3(3, 4, 5), Quaternion.Euler(0, 45, 0), Vector3.one);
            var rowMajor = RoomLocationTracker.RowMajor(sample);
            Check("Row-major translation and homogeneous row", rowMajor[3] == 3 && rowMajor[7] == 4 && rowMajor[11] == 5 && rowMajor[12] == 0 && rowMajor[15] == 1);

            // ShareSiteLocation default false
            bool defaultFalse = true;
            try
            {
                var go = new GameObject("__TrackerCheck");
                var tracker = go.AddComponent<RoomLocationTracker>();
                defaultFalse = tracker.ShareSiteLocation == false;
                UnityEngine.Object.DestroyImmediate(go);
            }
            catch (Exception ex)
            {
                defaultFalse = false;
                log.Append($"FAIL ShareSiteLocation default instantiation: {ex.Message}\n");
                checks++;
                fails++;
            }
            Check("ShareSiteLocation default false", defaultFalse);

            Check("typed cue API", typeof(RoomGameLocation).GetEvent("CueReceived") != null &&
                typeof(RoomGameLocation).GetMethod("DeliverCue") != null);
            Check("room coordinate API", typeof(RoomGameLocation).GetMethod("TryRoomToWorldPosition") != null &&
                typeof(RoomGameLocation).GetMethod("TryGetRoomPosition") != null);

            var roomFrame = "cpu-smoke-frame";
            var sharedAnchor = new Vector3(1.25f, 0.5f, -2f);
            var markerData = new[] { new RoomLocationMarker { id = "door-1", label = "Door", roomPosition = sharedAnchor } };
            var phoneA = new GameObject("__RoomLocationPhoneA");
            var phoneB = new GameObject("__RoomLocationPhoneB");
            try
            {
                var locationA = phoneA.AddComponent<RoomGameLocation>();
                var locationB = phoneB.AddComponent<RoomGameLocation>();
                locationA.SetRoomActive(true); locationB.SetRoomActive(true);
                locationA.SetSessionFrame(roomFrame); locationB.SetSessionFrame(roomFrame);
                var originA = Matrix4x4.TRS(new Vector3(12, 0, -4), Quaternion.Euler(0, 25, 0), Vector3.one);
                var originB = Matrix4x4.TRS(new Vector3(-8, 2, 16), Quaternion.Euler(0, -70, 0), Vector3.one);
                bool alignedA = locationA.SetRoomAlignment(roomFrame, originA, markerData);
                bool alignedB = locationB.SetRoomAlignment(roomFrame, originB, markerData);
                var worldAnchorA = originA.MultiplyPoint3x4(sharedAnchor);
                var worldAnchorB = originB.MultiplyPoint3x4(sharedAnchor);
                locationA.SetTrackingState(true, worldAnchorA, Time.unscaledTime);
                locationB.SetTrackingState(true, worldAnchorB, Time.unscaledTime);
                bool mappedA = locationA.TryGetRoomPosition(out var recoveredA);
                bool mappedB = locationB.TryGetRoomPosition(out var recoveredB);
                Check("two distinct phone origins recover the same room anchor", alignedA && alignedB &&
                    (worldAnchorA - worldAnchorB).sqrMagnitude > 1f && mappedA && mappedB &&
                    Vector3.Distance(recoveredA, sharedAnchor) < 0.001f && Vector3.Distance(recoveredB, sharedAnchor) < 0.001f);
                Check("marker IDs are exposed", locationA.MarkerIds.Contains("door-1"));

                var invalid = originA; invalid[0, 0] = float.NaN;
                Check("nonfinite alignment fails closed", !locationA.SetRoomAlignment(roomFrame, invalid, markerData) &&
                    !locationA.TryRoomToWorldPosition(sharedAnchor, out _));
                var invalidMarkers = new[] { new RoomLocationMarker { id = "bad", label = "Bad", roomPosition = new Vector3(float.NaN, 0, 0) } };
                Check("nonfinite marker data fails closed", !locationA.SetRoomAlignment(roomFrame, originA, invalidMarkers));

                locationA.SetSessionFrame(roomFrame);
                Check("stale phone pose is not exposed", locationA.SetRoomAlignment(roomFrame, originA, markerData));
                locationA.SetTrackingState(true, worldAnchorA, Time.unscaledTime - 4f);
                Check("stale pose suppresses room location", !locationA.TryGetRoomPosition(out _));

                locationA.InvalidateTracking(true);
                Check("room cues cannot bypass lost tracking", !locationA.DeliverCue(new RoomLocationCue {
                    id = "invalid-room-cue", frameId = roomFrame, kind = "room" }, false, false));
                int cueCount = 0;
                RoomLocationCue receivedCue = null;
                locationA.CueReceived += value => { cueCount++; receivedCue = value; };
                var cue = new RoomLocationCue { id = "cue-1", frameId = roomFrame, triggerId = "site-1", kind = "geo", label = "Site", timestamp = 1 };
                bool firstCue = locationA.DeliverCue(cue, false, false);
                bool duplicateCue = locationA.DeliverCue(cue, false, false);
                locationA.SetRoomActive(false);
                bool cueAfterStop = locationA.DeliverCue(new RoomLocationCue { id = "cue-2", frameId = roomFrame, kind = "geo" }, false, false);
                Check("GPS cue works without indoor alignment, is typed/deduplicated, and STOP blocks cues",
                    firstCue && !duplicateCue && cueCount == 1 && receivedCue != null && receivedCue.triggerId == "site-1" && !cueAfterStop);
            }
            finally
            {
                UnityEngine.Object.DestroyImmediate(phoneA);
                UnityEngine.Object.DestroyImmediate(phoneB);
            }

            // MonoBehaviour / Component
            Check("derives from MonoBehaviour", typeof(MonoBehaviour).IsAssignableFrom(trackerType));

            var result = fails == 0 ? "PASS" : "FAIL";
            Debug.Log($"[RoomLocationTrackerCheck] Smoke check {result} | checks={checks} fails={fails}\n{log}");
            if (fails > 0)
            {
                throw new InvalidOperationException($"RoomLocationTracker smoke check FAILED ({fails} of {checks})");
            }
        }
    }
}
#endif
