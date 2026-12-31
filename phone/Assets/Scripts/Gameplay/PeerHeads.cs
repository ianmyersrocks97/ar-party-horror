using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Pure-C# peer-pose coordinate math (EditMode testable).
    /// Canonical room space is -Z forward into the room (matching PlaySpace.cs &amp; RoomPackageV2).
    /// </summary>
    public static class PeerHeadMath
    {
        public static Vector3 CanonicalForwardFromRotation(Quaternion roomRot) => roomRot * Vector3.back;

        /// <summary>Exponentially smooths network world positions, snapping immediately across teleports/realignments &gt; 1 m.</summary>
        public static Vector3 SmoothPosition(Vector3 current, Vector3 target, bool hasCurrent, float dt)
        {
            if (!hasCurrent || Vector3.Distance(current, target) > 1.0f) return target;
            return Vector3.Lerp(current, target, 1f - Mathf.Exp(-10f * Mathf.Clamp(dt, 0.001f, 0.1f)));
        }
    }

    /// <summary>Forced-perspective Ames Room head scaling (heads only; never skews real room walls).</summary>
    public static class AmesHeadScale
    {
        public static float Compute(float distanceMeters, int stage, bool kidMode)
        {
            if (kidMode || stage < 2) return 1f;
            float t = Mathf.InverseLerp(1.2f, 4.5f, distanceMeters);
            return Mathf.Lerp(0.78f, 1.85f, t);
        }
    }

    /// <summary>
    /// Linked-phone peer tracker and 3D selfie-painted bobble-head renderer.
    /// Continuously ingests `peerHeads` (and `partyPoses`) in the shared room frame so every phone knows who is where
    /// and renders an extra-large (1.5x) bobbling 3D head painted with each player's aligned selfie when looking at them.
    /// Respects Wave 13+ raw-pose privacy by falling back cleanly to public `nodeId` positions when raw `position` is omitted.
    /// Also powers Selfie-Head Doppelgangers, Dead-Player Ghost peeks, and Asymmetric "Behind Your Friend" scares.
    /// </summary>
    public sealed class PeerHeads : MonoBehaviour
    {
        public const float StaleSeconds = 4f, HeadHeightOffset = 0.14f, NodeHeadHeight = 1.55f, DoppelgangerSeconds = 16f, GhostPeekSeconds = 5.5f, FaceRetrySeconds = 8f;

        private sealed class Peer
        {
            public string id, name, upperName, nodeId, faceId, fetchedFaceId;
            public CardLook look;
            public bool hasLook, hasPose, hasSmoothPos, downed;
            public Vector3 roomPos, smoothWorldPos;
            public Quaternion roomRot = Quaternion.identity;
            public float lastSeenAt, nextFaceRetryAt;
            public Texture2D faceTex;
            public BobbleHead head;
            public TextMesh label;
        }

        private readonly Dictionary<string, Peer> peers = new Dictionary<string, Peer>(StringComparer.Ordinal);
        private readonly HashSet<string> activeIds = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> toPrune = new List<string>();
        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomLocationPoseSource poseSource;

        // Active doppelganger / dead-player ghost head apparitions (reusing teammate's real 3D selfie head!).
        private BobbleHead doppelHead, ghostHead;
        private TextMesh doppelLabel;
        private Vector3 doppelAt, ghostAt;
        private string doppelName;
        private float doppelUntil, ghostUntil, doppelStared;
        private bool doppelSnapped;

        public bool DoppelgangerActive => Time.unscaledTime < doppelUntil && doppelHead != null && doppelHead.gameObject.activeSelf;
        public int TrackedPeerCount { get; private set; }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p)
        {
            if (client != null)
            {
                client.PeerHeadsReceived -= OnPeerHeads;
                client.PartyPosesReceived -= OnPartyPoses;
                client.SnapshotReceived -= OnSnapshot;
            }
            client = c;
            tracker = t;
            poseSource = p;
            if (client != null)
            {
                client.PeerHeadsReceived += OnPeerHeads;
                client.PartyPosesReceived += OnPartyPoses;
                client.SnapshotReceived += OnSnapshot;
            }
        }

        private void OnDisable() { HideAll(); }

        private void OnDestroy()
        {
            Bind(null, null, null);
            foreach (Peer p in peers.Values) DisposePeer(p);
            peers.Clear();
            if (doppelHead != null) RoomHauntEffects.Release(doppelHead.gameObject);
            if (ghostHead != null) RoomHauntEffects.Release(ghostHead.gameObject);
        }

        private static void DisposePeer(Peer p)
        {
            Things.Kill(p.faceTex);
            p.faceTex = null;
            if (p.head != null) RoomHauntEffects.Release(p.head.gameObject);
            p.head = null;
        }

        /// <summary>Returns a tracked teammate's current world-space head position and forward look vector (for Behind-Your-Friend scares).</summary>
        public bool TryGetPeerWorldPose(string playerId, out Vector3 worldPos, out Vector3 worldForward)
        {
            worldPos = worldForward = default;
            if (string.IsNullOrEmpty(playerId) || !peers.TryGetValue(playerId, out Peer p)) return false;
            if (p.hasPose && Time.unscaledTime - p.lastSeenAt <= StaleSeconds)
                return TryToWorld(p.roomPos, p.roomRot, out worldPos, out worldForward);
            if (!string.IsNullOrEmpty(p.nodeId) && TryNodeWorld(p.nodeId, out Vector3 nodeFloor))
            {
                worldPos = nodeFloor + Vector3.up * NodeHeadHeight;
                worldForward = Vector3.forward;
                return true;
            }
            return false;
        }

        /// <summary>Spawns a pale, uncanny Doppelganger wearing a teammate's exact 3D selfie head + floating name tag.</summary>
        public bool SpawnDoppelganger(string playerId, string displayName, Vector3 worldFloor, Vector3 eye)
        {
            Peer src = !string.IsNullOrEmpty(playerId) && peers.TryGetValue(playerId, out Peer found) ? found : FirstPeer();
            CardLook look = src != null && src.hasLook ? src.look : new CardLook(0, 0, 0);
            Texture2D face = src?.faceTex;
            if (doppelHead == null)
            {
                doppelHead = new GameObject("DoppelgangerHead").AddComponent<BobbleHead>();
                doppelHead.transform.SetParent(transform, false);
                var go = new GameObject("DoppelLabel");
                go.transform.SetParent(doppelHead.transform, false);
                doppelLabel = go.AddComponent<TextMesh>();
                doppelLabel.font = Resources.Load<Font>("Badge/Roboto-Bold");
                doppelLabel.fontSize = 48;
                doppelLabel.characterSize = 0.01f;
                RoomLabels.Take(doppelLabel, false, true);
            }
            doppelHead.Configure(look, face, BobbleHead.PeerScale * 1.12f, mirroredForSelf: false);
            doppelHead.SetHorror(0.85f, 0.72f, 0.45f);
            doppelHead.gameObject.SetActive(true);
            doppelAt = worldFloor + Vector3.up * 1.55f;
            doppelName = !string.IsNullOrEmpty(displayName) ? displayName.ToUpperInvariant() : (src?.upperName ?? "FRIEND");
            doppelLabel.color = new Color(0.92f, 0.95f, 0.98f); // reset from red after prior snaps
            doppelLabel.text = doppelName;
            doppelLabel.gameObject.SetActive(true);
            doppelStared = 0f;
            doppelSnapped = false;
            doppelUntil = Time.unscaledTime + DoppelgangerSeconds;
            doppelHead.Pose(doppelAt, eye - doppelAt, 0.02f, 20f);
            return true;
        }

        /// <summary>Briefly peeks a dead teammate's pale frost-tinted 3D selfie head from a dark corner/doorway.</summary>
        public void SpawnGhostPeek(string fromPlayerId, Vector3 worldPos, Vector3 eye)
        {
            Peer src = !string.IsNullOrEmpty(fromPlayerId) && peers.TryGetValue(fromPlayerId, out Peer found) ? found : FirstPeer();
            CardLook look = src != null && src.hasLook ? src.look : new CardLook(0, 0, 0);
            if (ghostHead == null)
            {
                ghostHead = new GameObject("GhostPeerHead").AddComponent<BobbleHead>();
                ghostHead.transform.SetParent(transform, false);
            }
            ghostHead.Configure(look, src?.faceTex, BobbleHead.PeerScale * 1.05f, mirroredForSelf: false);
            ghostHead.SetHorror(0.95f, 0.92f, 0.35f);
            ghostHead.gameObject.SetActive(true);
            ghostAt = worldPos;
            ghostUntil = Time.unscaledTime + GhostPeekSeconds;
            ghostHead.Pose(ghostAt, eye - ghostAt, 0.02f, 20f);
        }

        public void StopApparitions()
        {
            doppelUntil = ghostUntil = 0f;
            doppelHead?.SetHollowFace(false);
            ghostHead?.SetHollowFace(false);
            if (doppelHead != null) doppelHead.gameObject.SetActive(false);
            if (ghostHead != null) ghostHead.gameObject.SetActive(false);
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view?.raw?["players"] is not JArray players) return;
            string me = client != null ? client.PlayerId : null;
            activeIds.Clear();
            foreach (JToken t in players)
            {
                if (!(t is JObject o)) continue;
                string id = BreatherShopLogic.SafeString(o["id"]);
                if (string.IsNullOrEmpty(id) || id == me) continue;
                activeIds.Add(id);
                Peer p = GetOrCreate(id);
                string nextName = BreatherShopLogic.SafeString(o["name"]);
                if (!string.IsNullOrEmpty(nextName) && nextName != p.name) { p.name = nextName; p.upperName = nextName.ToUpperInvariant(); }
                p.nodeId = BreatherShopLogic.SafeString(o["nodeId"]) ?? p.nodeId;
                p.downed = BreatherShopLogic.SafeBool(o["downed"], false);
                if (CardLook.TryRead(o["look"], out CardLook look)) { p.look = look; p.hasLook = true; }
                string face = BagState.FacePhotoOf(o);
                if (face != p.faceId) { p.faceId = face; p.nextFaceRetryAt = 0f; RequestFace(p); }
            }
            // Prune departed peers so textures and GameObjects don't leak across party changes.
            toPrune.Clear();
            foreach (string id in peers.Keys) if (!activeIds.Contains(id)) toPrune.Add(id);
            foreach (string id in toPrune) { DisposePeer(peers[id]); peers.Remove(id); }
        }

        private void OnPeerHeads(MinotaurPeerHeads msg)
        {
            if (msg?.heads == null || client == null) return;
            string me = client.PlayerId;
            float now = Time.unscaledTime;
            foreach (MinotaurPeerHead h in msg.heads)
            {
                if (h == null || string.IsNullOrEmpty(h.playerId) || h.playerId == me) continue;
                Peer p = GetOrCreate(h.playerId);
                if (!string.IsNullOrEmpty(h.name) && h.name != p.name) { p.name = h.name; p.upperName = h.name.ToUpperInvariant(); }
                if (!string.IsNullOrEmpty(h.nodeId)) p.nodeId = h.nodeId;
                if (h.facePhoto != p.faceId && !string.IsNullOrEmpty(h.facePhoto)) { p.faceId = h.facePhoto; p.nextFaceRetryAt = 0f; RequestFace(p); }
                ApplyPose(p, h.position, h.rotation, h.trackingState, now);
            }
        }

        private void OnPartyPoses(MinotaurPartyPoses msg)
        {
            if (msg?.poses == null || client == null) return;
            string me = client.PlayerId;
            float now = Time.unscaledTime;
            foreach (MinotaurPeerPose h in msg.poses)
            {
                if (h == null || string.IsNullOrEmpty(h.playerId) || h.playerId == me) continue;
                Peer p = GetOrCreate(h.playerId);
                ApplyPose(p, h.position, h.rotation, h.trackingState, now);
            }
        }

        private static void ApplyPose(Peer p, float[] pos, float[] rot, string tracking, float now)
        {
            if (tracking != "tracking" || pos == null || pos.Length < 3) return;
            p.roomPos = new Vector3(pos[0], pos[1], pos[2]);
            p.roomRot = rot != null && rot.Length >= 4 ? new Quaternion(rot[0], rot[1], rot[2], rot[3]) : Quaternion.identity;
            p.hasPose = true;
            p.lastSeenAt = now;
        }

        private void RequestFace(Peer p)
        {
            if (string.IsNullOrEmpty(p.faceId))
            {
                p.fetchedFaceId = null;
                Things.Kill(p.faceTex);
                p.faceTex = null;
                if (p.head != null) p.head.SetFaceTexture(null);
                return;
            }
            if (p.fetchedFaceId == p.faceId || client == null || Time.unscaledTime < p.nextFaceRetryAt) return;
            string want = p.faceId;
            p.fetchedFaceId = want;
            client.FetchFacePhoto(want, tex =>
            {
                if (this == null || !peers.ContainsKey(p.id) || p.faceId != want) { Things.Kill(tex); return; }
                if (tex == null)
                {
                    p.fetchedFaceId = null;
                    p.nextFaceRetryAt = Time.unscaledTime + FaceRetrySeconds;
                    return;
                }
                Things.Kill(p.faceTex);
                p.faceTex = tex;
                if (p.head != null) p.head.SetFaceTexture(tex);
            });
        }

        private void LateUpdate()
        {
            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            bool paused = client == null || !client.IsJoined || client.Stopped || client.HostPaused || client.LocalTracking == HauntTracking.Lost;
            if (cam == null || paused || !Located())
            {
                HideAll();
                return;
            }

            float now = Time.unscaledTime, dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            Vector3 eye = cam.transform.position, forward = cam.transform.forward;
            int active = 0;
            foreach (Peer p in peers.Values)
            {
                if (!string.IsNullOrEmpty(p.faceId) && p.fetchedFaceId != p.faceId && now >= p.nextFaceRetryAt) RequestFace(p);
                Vector3 rawWorldPos = default, worldFwd = Vector3.forward;
                bool live = false;
                if (!p.downed)
                {
                    if (p.hasPose && now - p.lastSeenAt <= StaleSeconds && TryToWorld(p.roomPos, p.roomRot, out rawWorldPos, out worldFwd))
                    {
                        rawWorldPos += Vector3.up * HeadHeightOffset;
                        live = true;
                    }
                    else if (RoomHauntLogic.Allowed(client.View, client.ActionsPaused) &&
                             !string.IsNullOrEmpty(p.nodeId) && TryNodeWorld(p.nodeId, out Vector3 nodeFloor))
                    {
                        rawWorldPos = nodeFloor + Vector3.up * NodeHeadHeight;
                        worldFwd = (eye - rawWorldPos).sqrMagnitude > 0.01f ? (eye - rawWorldPos).normalized : Vector3.forward;
                        live = true;
                    }
                }
                if (!live || (eye - rawWorldPos).sqrMagnitude < .64f ||
                    !RoomVisibility.Clear(tracker.Zones, WallMounts.Room, eye, rawWorldPos))
                {
                    p.hasSmoothPos = false;
                    if (p.head != null && p.head.gameObject.activeSelf) p.head.gameObject.SetActive(false);
                    continue;
                }
                active++;
                if (p.head == null)
                {
                    p.head = new GameObject("PeerHead_" + p.id).AddComponent<BobbleHead>();
                    p.head.transform.SetParent(transform, false);
                    var go = new GameObject("PeerLabel");
                    go.transform.SetParent(p.head.transform, false);
                    p.label = go.AddComponent<TextMesh>();
                    p.label.font = Resources.Load<Font>("Badge/Roboto-Bold");
                    p.label.fontSize = 44;
                    p.label.characterSize = 0.009f;
                    p.label.color = new Color(0.84f, 0.94f, 0.88f, 0.88f);
                    RoomLabels.Take(p.label, false, true); // rank 2, in-view only (never steals goal edge slots)
                }
                CardLook look = p.hasLook ? p.look : new CardLook(0, 0, 0);
                p.head.Configure(look, p.faceTex, BobbleHead.PeerScale, mirroredForSelf: false);
                if (!p.head.gameObject.activeSelf) p.head.gameObject.SetActive(true);
                p.smoothWorldPos = PeerHeadMath.SmoothPosition(p.smoothWorldPos, rawWorldPos, p.hasSmoothPos, dt);
                p.hasSmoothPos = true;
                p.head.Pose(p.smoothWorldPos, worldFwd, dt, 8f);
                string wantLabel = p.upperName ?? "PLAYER";
                if (p.label.text != wantLabel) p.label.text = wantLabel;
                p.label.transform.position = p.smoothWorldPos + Vector3.up * 0.34f;
            }
            TrackedPeerCount = active;

            if (!RoomHauntLogic.Allowed(client.View, client.ActionsPaused))
            {
                doppelUntil = ghostUntil = 0f;
            }
            UpdateDoppelganger(eye, forward, now, dt);
            UpdateGhostPeek(eye, now, dt);
        }

        private void UpdateDoppelganger(Vector3 eye, Vector3 forward, float now, float dt)
        {
            if (doppelHead == null || !doppelHead.gameObject.activeSelf) return;
            bool kid = Bodycam.BodycamDarknessSettings.KidMode;
            if (kid || now >= doppelUntil || !RoomVisibility.Clear(tracker.Zones, WallMounts.Room, eye, doppelAt))
            {
                doppelUntil = 0f;
                doppelHead.SetHollowFace(false);
                doppelHead.gameObject.SetActive(false);
                return;
            }
            float dist = Vector3.Distance(eye, doppelAt);
            float angle = Vector3.Angle(forward, doppelAt - eye);
            if (angle < 16f || dist < 1.7f) doppelStared += dt;
            if (!doppelSnapped && (doppelStared > 0.85f || dist < 1.4f))
            {
                doppelSnapped = true;
                doppelLabel.text = "NOT " + doppelName;
                doppelLabel.color = new Color(1f, 0.28f, 0.24f);
                doppelHead.SetHorror(1f, 0.95f, 1f);
                doppelUntil = Mathf.Min(doppelUntil, now + 1.1f);
                Bodycam.BodycamDarknessSettings.PulseChroma(0.65f, 1.2f);
                Bodycam.BodycamDarknessSettings.PulseDropout(0.55f);
                HauntSounds.Play("sting", 0.85f, doppelAt);
                HauntSounds.Pulse(90);
            }
            Vector3 look = doppelSnapped ? Quaternion.Euler(0f, 32f, 22f) * (eye - doppelAt) : (eye - doppelAt);
            int stage = WallLife.Stage(client?.View?.phase);
            doppelHead.SetHollowFace(false); // Disabled until a dedicated 180-deg inverted mask without hair/hats is authored and tested in Unity Editor.
            doppelHead.SetDynamicScale(BobbleHead.PeerScale * 1.12f * AmesHeadScale.Compute(dist, stage, kid));
            doppelHead.Pose(doppelAt, look, dt, doppelSnapped ? 18f : 1.5f);
            doppelLabel.transform.position = doppelAt + Vector3.up * 0.38f;
        }

        private void UpdateGhostPeek(Vector3 eye, float now, float dt)
        {
            if (ghostHead == null || !ghostHead.gameObject.activeSelf) return;
            bool kid = Bodycam.BodycamDarknessSettings.KidMode;
            if (kid || now >= ghostUntil || !RoomVisibility.Clear(tracker.Zones, WallMounts.Room, eye, ghostAt))
            {
                ghostUntil = 0f;
                ghostHead.SetHollowFace(false);
                ghostHead.gameObject.SetActive(false);
                return;
            }
            int stage = WallLife.Stage(client?.View?.phase);
            float dist = Vector3.Distance(eye, ghostAt);
            ghostHead.SetHollowFace(false); // Disabled until a dedicated 180-deg inverted mask without hair/hats is authored and tested in Unity Editor.
            ghostHead.SetDynamicScale(BobbleHead.PeerScale * 1.05f * AmesHeadScale.Compute(dist, stage, kid));
            ghostHead.Pose(ghostAt, eye - ghostAt, dt, 2.2f);
        }

        private bool Located()
        {
            RoomGameLocation loc = tracker != null ? tracker.GameLocation : null;
            RoomPackageV2 pkg = poseSource != null ? poseSource.ActivePackage : null;
            return tracker != null && tracker.IsActive && tracker.HasAlignment && loc != null && loc.IsRoomLocationValid &&
                   pkg != null && string.Equals(pkg.frameId, loc.RoomFrameId, StringComparison.Ordinal);
        }

        private bool TryToWorld(Vector3 roomPos, Quaternion roomRot, out Vector3 worldPos, out Vector3 worldFwd)
        {
            worldPos = default;
            worldFwd = Vector3.forward;
            RoomPackageV2 pkg = poseSource?.ActivePackage;
            RoomGameLocation loc = tracker?.GameLocation;
            if (pkg == null || loc == null) return false;
            if (!pkg.TryCanonicalRoomPointToUnityRoom(roomPos, out Vector3 localPos, tracker.LastFrameConvention)) return false;
            if (!loc.TryRoomToWorldPosition(localPos, out worldPos)) return false;
            Vector3 canonicalFwd = PeerHeadMath.CanonicalForwardFromRotation(roomRot);
            if (pkg.TryCanonicalRoomDirectionToUnityRoom(canonicalFwd, out Vector3 localFwd, tracker.LastFrameConvention) &&
                loc.TryRoomToWorldPosition(localPos + localFwd, out Vector3 worldAhead))
            {
                Vector3 d = worldAhead - worldPos;
                if (d.sqrMagnitude > 0.0001f) worldFwd = d.normalized;
            }
            return true;
        }

        private bool TryNodeWorld(string nodeId, out Vector3 worldPos)
        {
            worldPos = default;
            RoomPackageV2 pkg = poseSource?.ActivePackage;
            RoomGameLocation loc = tracker?.GameLocation;
            if (pkg?.nodeBindings == null || loc == null) return false;
            foreach (RoomNodeBindingV2 n in pkg.nodeBindings)
                if (n != null && n.nodeId == nodeId)
                    return loc.TryRoomToWorldPosition(n.GetUnityRoomPosition(pkg, tracker.LastFrameConvention), out worldPos);
            return false;
        }

        private Peer GetOrCreate(string id)
        {
            if (!peers.TryGetValue(id, out Peer p)) peers[id] = p = new Peer { id = id, upperName = "PLAYER" };
            return p;
        }

        private Peer FirstPeer()
        {
            foreach (Peer p in peers.Values) return p;
            return null;
        }

        private void HideAll()
        {
            TrackedPeerCount = 0;
            foreach (Peer p in peers.Values)
            {
                p.hasSmoothPos = false;
                if (p.head != null && p.head.gameObject.activeSelf) p.head.gameObject.SetActive(false);
            }
            StopApparitions();
        }
    }
}
