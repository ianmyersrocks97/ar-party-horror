using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using Unity.XR.CoreUtils;
using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Lane B4 AR presenter: draws the Minotaur proxy, the charge-telegraph lane, offering markers, the tribute-door beacon and
    /// downed-teammate revive beacons on their server nodes, in Unity WORLD space.
    ///
    /// Frames: node positions come from RoomPackage v2 nodeBindings (canonical room -> Unity room via the package) and are carried
    /// into AR world space every frame with RoomGameLocation.TryRoomToWorldPosition (the live room->ARWorld alignment). ARWorld
    /// coordinates are never sent back to the server.
    /// Safety: nothing renders unless the phone is joined, AR tracking is not Lost, the room location is fresh
    /// (IsRoomLocationValid), the tracker has an alignment and the package frameId equals the location's frame. ALL-STOP freezes all
    /// animation and Minotaur motion (props stay world-anchored).
    /// Ground: if an ARPlaneManager exists (auto-added to the tracker rig when autoAddPlaneManager), each anchor's Y snaps to the
    /// horizontal-up plane beneath it (OfferingGroundSnap, 2 Hz per anchor); otherwise the node's own Y (+ groundYOffset) is used.
    /// LateUpdate does no GC allocation: all props are pooled, lookups are Dictionary.TryGetValue on cached strings.
    /// </summary>
    public sealed class MinotaurArWorldPresenter : MonoBehaviour
    {
        const int MaxOfferingMarkers = 32;
        const int MaxReviveBeacons = 8; // haunt.js MAX_PLAYERS
        const int MaxPlaneSearchAttempts = 5;
        // Lazy: Shader.PropertyToID is a Unity native call; a static initialiser would make the pure static helpers of this class
        // (ShouldHideMinotaurOnlyVisuals) throw outside the editor / player, e.g. under a standalone NUnit run.
        static int _baseColorId, _colorId;
        static bool _colorIdsReady;
        static void EnsureColorIds() { if (_colorIdsReady) return; _baseColorId = Shader.PropertyToID("_BaseColor"); _colorId = Shader.PropertyToID("_Color"); _colorIdsReady = true; }
        static int BaseColorId { get { EnsureColorIds(); return _baseColorId; } }
        static int ColorId { get { EnsureColorIds(); return _colorId; } }

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] MinotaurClient client;
        [SerializeField] RoomLocationTracker tracker;
        [SerializeField] RoomLocationPoseSource poseSource;
        [SerializeField] ARPlaneManager planeManager;

        [Header("Ground snap")]
        [SerializeField] bool autoAddPlaneManager = true;
        [SerializeField] float planeSnapIntervalSeconds = 0.5f;
        [SerializeField] float planeSnapMaxDeltaMeters = 0.75f;
        [SerializeField, Tooltip("Added to the node Y when no plane is available (negative if nodes were bound at hand height).")] float groundYOffset = 0f;

        [Header("Look")]
        [SerializeField] float minotaurSpeedMetersPerSecond = 2.5f;
        [SerializeField] float laneWidthMeters = 0.9f;
        [SerializeField] float laneOvershootMeters = 0.4f;
        [SerializeField] Color minotaurColor = new Color(0.55f, 0.04f, 0.04f, 1f);
        [SerializeField] Color laneColor = new Color(1f, 0.1f, 0.05f, 0.5f);
        [SerializeField] Color doorColor = new Color(1f, 0.8f, 0.2f, 0.65f);
        [SerializeField] Color reviveColor = new Color(0.2f, 1f, 0.4f, 0.65f);
        [SerializeField] Color offeringColor = new Color(1f, 0.7f, 0.2f, 1f);

        sealed class Anchor
        {
            public Transform root;
            public Material mat;
            public bool shown;
            public float snapY;
            public bool hasSnap;
            public float nextSnapAt;
        }

        sealed class OfferingSlot { public Anchor anchor; public string nodeId; public int slot; public bool active; public float phase; }
        sealed class Beacon { public Anchor anchor; public string nodeId; public bool active; }

        // ---- scene objects ----
        Transform _root;
        Anchor _minotaur, _lane, _door;
        readonly List<Beacon> _revive = new List<Beacon>();
        readonly List<OfferingSlot> _offerList = new List<OfferingSlot>();
        readonly Dictionary<string, OfferingSlot> _offerById = new Dictionary<string, OfferingSlot>();
        readonly Dictionary<string, int> _slotCounts = new Dictionary<string, int>();
        readonly List<Material> _materials = new List<Material>();

        // ---- cached package geometry (Unity room space) ----
        readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>();
        RoomPackageV2 _builtFrom;
        RoomFrameConvention _builtConvention;
        string _roleDoorNode;

        // ---- snapshot state ----
        MinotaurView _view;
        string _phase, _minoNode, _laneFrom, _laneTo, _doorNode;
        bool _minoHas, _laneActive, _laneAtMe, _carrying, _lastPlay;
        float _laneStartedAt, _laneHitAt;

        // ---- runtime state ----
        RoomGameLocation _location;
        bool _shown, _minoInit, _wired, _planeSearchExhausted;
        Vector3 _minoRoom;
        float _animT, _nextPlaneSearchAt;
        int _planeSearchAttempts;

        public bool IsShowing => _shown;

        /// <summary>
        /// Pure-C# check for Wave 10 P2-5 polish: returns true on all 11 non-Minotaur haunts so Minotaur-only
        /// visuals (bull proxy, charge lane, offering markers, tribute-door beacon) stay hidden while shared
        /// downed-teammate revive beacons remain active across all 12 haunts.
        /// </summary>
        public static bool ShouldHideMinotaurOnlyVisuals(MinotaurView view)
        {
            return view != null && view.IsNonMinotaurHaunt;
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p, ARPlaneManager planes = null)
        {
            Unwire();
            client = c; tracker = t; poseSource = p;
            if (planes != null) planeManager = planes;
            ResetPlaneSearch();
            Wire();
        }

        public void SetPlaneManager(ARPlaneManager planes) { planeManager = planes; ResetPlaneSearch(); InvalidateSnaps(); }

        /// <summary>Current AR-world position of a server node (false while unlocalized or the node has no binding).</summary>
        public bool TryGetNodeWorldPosition(string nodeId, out Vector3 world)
        {
            world = default(Vector3);
            return _shown && !string.IsNullOrEmpty(nodeId) && _location != null && _nodeRoom.TryGetValue(nodeId, out var room) && _location.TryRoomToWorldPosition(room, out world);
        }

        // =================================================================== lifecycle

        void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            ResetPlaneSearch();
            Wire();
        }

        void OnDisable()
        {
            Unwire();
            HideAll();
        }

        void OnDestroy()
        {
            Unwire();
            for (int i = 0; i < _materials.Count; i++) if (_materials[i] != null) Destroy(_materials[i]);
            _materials.Clear();
            if (_root != null) Destroy(_root.gameObject);
        }

        void Wire()
        {
            if (_wired) return;
            if (client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.RoomPackageReady += OnRoomPackageReady;
            }
            if (tracker != null)
            {
                tracker.AlignmentUpdated += OnAlignmentUpdated;
                tracker.RigBuilt += OnTrackerRigBuilt;
            }
            _wired = client != null || tracker != null;
        }

        void Unwire()
        {
            if (!_wired) return;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.RoomPackageReady -= OnRoomPackageReady;
            }
            if (tracker != null)
            {
                tracker.AlignmentUpdated -= OnAlignmentUpdated;
                tracker.RigBuilt -= OnTrackerRigBuilt;
            }
            _wired = false;
        }

        void OnTrackerRigBuilt(Camera cam) { ResetPlaneSearch(); }
        void ResetPlaneSearch() { _planeSearchAttempts = 0; _planeSearchExhausted = false; _nextPlaneSearchAt = 0f; }

        void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache) { _builtFrom = null; } // poseSource parses it; rebuild lazily
        void OnAlignmentUpdated(Matrix4x4 roomToWorld, float confidence) { InvalidateSnaps(); } // alignment moved: re-measure plane heights

        void InvalidateSnaps()
        {
            if (_minotaur != null) _minotaur.nextSnapAt = 0f;
            if (_lane != null) _lane.nextSnapAt = 0f;
            if (_door != null) _door.nextSnapAt = 0f;
            for (int i = 0; i < _revive.Count; i++) _revive[i].anchor.nextSnapAt = 0f;
            for (int i = 0; i < _offerList.Count; i++) _offerList[i].anchor.nextSnapAt = 0f;
        }

        // =================================================================== snapshot -> state (event time; may allocate)

        static string Str(JToken t) { return t is JValue ? (string)t : null; }

        void OnSnapshot(MinotaurView v)
        {
            if (v == null) return;
            _view = v;
            EnsureObjects();
            var raw = v.raw;
            _phase = v.phase;
            bool nonMinotaur = ShouldHideMinotaurOnlyVisuals(v);
            _lastPlay = !nonMinotaur && (_phase == "R1" || _phase == "R2" || _phase == "R3" || (_phase == "STOPPED" && _lastPlay));
            _carrying = !nonMinotaur && !string.IsNullOrEmpty(v.carryingOfferingId);
            string myId = Str((raw?["you"] as JObject)?["id"]) ?? (client != null ? client.PlayerId : null);

            if (nonMinotaur)
            {
                _minoNode = null;
                _minoHas = false;
                _laneActive = false;
                for (int i = 0; i < _offerList.Count; i++) _offerList[i].active = false;
                HideMinotaurOnlyVisuals();

                // Shared downed-teammate revive beacons stay active across all 12 haunts.
                int reviveIdx = 0;
                for (int i = 0; i < _revive.Count; i++) _revive[i].active = false;
                if (raw?["players"] is JArray nonMinoPlayers)
                {
                    for (int i = 0; i < nonMinoPlayers.Count; i++)
                    {
                        if (!(nonMinoPlayers[i] is JObject p)) continue;
                        string id = Str(p["id"]);
                        string node = Str(p["nodeId"]);
                        bool downed = (bool?)p["downed"] ?? false;
                        if (!downed || id == myId || string.IsNullOrEmpty(node) || reviveIdx >= _revive.Count) continue;
                        _revive[reviveIdx].nodeId = node;
                        _revive[reviveIdx].active = true;
                        reviveIdx++;
                    }
                }
                return;
            }

            // minotaur
            _minoNode = Str((raw?["creature"] as JObject)?["nodeId"]);
            _minoHas = !string.IsNullOrEmpty(_minoNode);

            // offerings (STAGED only; several on one node fan out in a small circle)
            for (int i = 0; i < _offerList.Count; i++) _offerList[i].active = false;
            _slotCounts.Clear();
            for (int i = 0; i < v.offerings.Count; i++)
            {
                var o = v.offerings[i];
                if (o.state != "STAGED" || string.IsNullOrEmpty(o.nodeId) || string.IsNullOrEmpty(o.id)) continue;
                if (!_offerById.TryGetValue(o.id, out var slot))
                {
                    if (_offerList.Count >= MaxOfferingMarkers) continue;
                    slot = new OfferingSlot { anchor = MakeProp("Offering " + o.id, PrimitiveType.Sphere, offeringColor, new Vector3(0.16f, 0.16f, 0.16f), 0.12f), phase = _offerList.Count * 0.7f };
                    slot.anchor.root.GetComponentInChildren<Renderer>(true).enabled = false; // HauntMonsters shows the real object
                    _offerById[o.id] = slot;
                    _offerList.Add(slot);
                }
                _slotCounts.TryGetValue(o.nodeId, out int n);
                _slotCounts[o.nodeId] = n + 1;
                slot.nodeId = o.nodeId; slot.slot = n; slot.active = true;
            }

            // tribute door
            _doorNode = client != null ? client.TributeDoorNodeId : MinotaurClient.DefaultTributeDoorNodeId;

            // players: downed teammates -> revive beacons; charge target node for the lane
            int beacons = 0;
            string targetNode = null, targetId = null;
            _laneActive = false;
            float hitIn = 0f;
            if ((raw?["haunt"] as JObject)?["attacks"] is JArray attacks)
            {
                for (int i = 0; i < attacks.Count; i++)
                {
                    if (!(attacks[i] is JObject atk)) continue;
                    if (Str(atk["kind"]) != "minotaur") continue;
                    targetId = Str(atk["targetId"]);
                    hitIn = (float?)atk["hitInMs"] ?? 0f;
                    _laneActive = !string.IsNullOrEmpty(targetId);
                    break;
                }
            }
            for (int i = 0; i < _revive.Count; i++) _revive[i].active = false;
            if (raw?["players"] is JArray players)
            {
                for (int i = 0; i < players.Count; i++)
                {
                    if (!(players[i] is JObject p)) continue;
                    string id = Str(p["id"]);
                    string node = Str(p["nodeId"]);
                    if (_laneActive && id == targetId) targetNode = node;
                    bool downed = (bool?)p["downed"] ?? false;
                    if (!downed || id == myId || string.IsNullOrEmpty(node) || beacons >= _revive.Count) continue;
                    _revive[beacons].nodeId = node; _revive[beacons].active = true; beacons++;
                }
            }
            if (_laneActive && (!_minoHas || string.IsNullOrEmpty(targetNode))) _laneActive = false;
            if (_laneActive)
            {
                if (_laneTo != targetNode || _laneFrom != _minoNode) _laneStartedAt = Time.realtimeSinceStartup;
                _laneFrom = _minoNode; _laneTo = targetNode;
                _laneHitAt = Time.realtimeSinceStartup + hitIn * 0.001f;
                _laneAtMe = targetId == myId;
            }
        }

        // =================================================================== per-frame

        void LateUpdate()
        {
            if (client == null) return;
            float now = Time.realtimeSinceStartup;
            RefreshNodesIfNeeded();
            if (!ComputeShow()) { HideAll(); return; }
            _shown = true;

            bool frozen = client.Stopped;
            float dt = frozen ? 0f : Time.unscaledDeltaTime;
            _animT += dt;
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.0f); // <= 0.5 Hz breathing, never a strobe

            MinotaurView activeView = _view != null ? _view : client.View;
            if (ShouldHideMinotaurOnlyVisuals(activeView))
            {
                HideMinotaurOnlyVisuals();
                PlaceRevive(pulse);
                return;
            }

            PlaceMinotaur(dt, now);
            PlaceLane(now, frozen, pulse);
            PlaceDoor(pulse);
            PlaceRevive(pulse);
            PlaceOfferings(now);
        }

        bool ComputeShow()
        {
            _location = tracker != null ? tracker.GameLocation : null;
            if (!client.IsJoined || _location == null || tracker == null || !tracker.IsActive || !tracker.HasAlignment) return false;
            if (client.LocalTracking == HauntTracking.Lost) return false;
            if (!_location.IsRoomLocationValid) return false;
            var pkg = poseSource != null ? poseSource.ActivePackage : null;
            return pkg != null && string.Equals(pkg.frameId, _location.RoomFrameId, System.StringComparison.Ordinal);
        }

        void RefreshNodesIfNeeded()
        {
            var pkg = poseSource != null ? poseSource.ActivePackage : null;
            var conv = tracker != null ? tracker.LastFrameConvention : RoomFrameConvention.OpenCvYDown;
            if (pkg == _builtFrom && conv == _builtConvention) return;
            _builtFrom = pkg; _builtConvention = conv;
            _nodeRoom.Clear();
            _roleDoorNode = null;
            if (pkg == null || pkg.nodeBindings == null) return;
            for (int i = 0; i < pkg.nodeBindings.Count; i++)
            {
                var b = pkg.nodeBindings[i];
                if (b == null || string.IsNullOrEmpty(b.nodeId)) continue;
                _nodeRoom[b.nodeId] = b.GetUnityRoomPosition(pkg, conv);
                if (b.role == "tribute_door" && _roleDoorNode == null) _roleDoorNode = b.nodeId;
            }
        }

        void PlaceMinotaur(float dt, float now)
        {
            bool visible = _minoHas && _lastPlay && _nodeRoom.TryGetValue(_minoNode, out _);
            if (!visible) { SetShown(_minotaur, false); _minoInit = false; return; }
            _nodeRoom.TryGetValue(_minoNode, out var target);
            if (!_minoInit) { _minoRoom = target; _minoInit = true; }
            else if (dt > 0f)
            {
                float speed = minotaurSpeedMetersPerSecond;
                if (_minotaur.root != null && _minotaur.root.TryGetComponent(out MonsterBody moveBody) &&
                    tracker != null && tracker.TrackedCamera != null &&
                    _location.TryRoomToWorldPosition(_minoRoom, out var curWorld))
                {
                    var c = tracker.TrackedCamera.transform;
                    speed *= moveBody.HiveMoveMultiplier(c.position, c.forward, curWorld);
                }
                _minoRoom = Vector3.MoveTowards(_minoRoom, target, speed * dt);
            }
            if (!Place(_minotaur, _minoRoom, now, out var world)) { SetShown(_minotaur, false); return; }
            if (_location.TryRoomToWorldPosition(target, out var targetWorld))
            {
                var d = targetWorld - world; d.y = 0f;
                if (d.sqrMagnitude > 0.0025f) _minotaur.root.rotation = Quaternion.LookRotation(d, Vector3.up);
            }
            SetShown(_minotaur, true);
            if (_minotaur.root.TryGetComponent(out MonsterBody body)) body.Alert = _laneActive;
        }

        void PlaceLane(float now, bool frozen, float pulse)
        {
            if (!_laneActive || !_nodeRoom.TryGetValue(_laneFrom, out var a) || !_nodeRoom.TryGetValue(_laneTo, out var b) ||
                !_location.TryRoomToWorldPosition(a, out var wa) || !_location.TryRoomToWorldPosition(b, out var wb) ||
                now > _laneHitAt + 0.3f)
            { SetShown(_lane, false); return; }

            if (!Place(_lane, (a + b) * 0.5f, now, out var mid)) { SetShown(_lane, false); return; }
            var dir = wb - wa; dir.y = 0f;
            float len = dir.magnitude + laneOvershootMeters;
            if (len < 1f) len = 1f;
            if (dir.sqrMagnitude > 0.0001f) _lane.root.rotation = Quaternion.LookRotation(dir, Vector3.up);
            _lane.root.localScale = new Vector3(_laneAtMe ? laneWidthMeters * 1.25f : laneWidthMeters, 1f, len);

            // alpha rises as the hit approaches; steady (no pulse) while frozen
            float total = Mathf.Max(0.1f, _laneHitAt - _laneStartedAt);
            float t = Mathf.Clamp01(1f - (_laneHitAt - now) / total);
            float a0 = Mathf.Lerp(0.22f, _laneAtMe ? 0.75f : 0.5f, t);
            SetColor(_lane, laneColor, a0 * (frozen ? 0.8f : 0.8f + 0.2f * pulse));
            SetShown(_lane, true);
        }

        void PlaceDoor(float pulse)
        {
            string node = !string.IsNullOrEmpty(_roleDoorNode) && !_nodeRoom.ContainsKey(_doorNode ?? "") ? _roleDoorNode : _doorNode;
            if (string.IsNullOrEmpty(node) || string.IsNullOrEmpty(_phase) || _phase == "LOBBY" || !_nodeRoom.TryGetValue(node, out var room) ||
                !Place(_door, room, Time.realtimeSinceStartup, out _))
            { SetShown(_door, false); return; }
            SetColor(_door, doorColor, _carrying ? 0.55f + 0.35f * pulse : 0.3f);
            SetShown(_door, true);
        }

        void PlaceRevive(float pulse)
        {
            float now = Time.realtimeSinceStartup;
            for (int i = 0; i < _revive.Count; i++)
            {
                var bcn = _revive[i];
                if (!bcn.active || string.IsNullOrEmpty(bcn.nodeId) || !_nodeRoom.TryGetValue(bcn.nodeId, out var room) || !Place(bcn.anchor, room, now, out _))
                { SetShown(bcn.anchor, false); continue; }
                SetColor(bcn.anchor, reviveColor, 0.45f + 0.4f * pulse);
                SetShown(bcn.anchor, true);
            }
        }

        void PlaceOfferings(float now)
        {
            for (int i = 0; i < _offerList.Count; i++)
            {
                var o = _offerList[i];
                if (!o.active || !_nodeRoom.TryGetValue(o.nodeId, out var room) || !Place(o.anchor, room, now, out var world))
                { SetShown(o.anchor, false); continue; }
                float ang = o.slot * 2.4f; // golden-angle fan-out for several offerings on one node
                float r = o.slot == 0 ? 0f : 0.22f + 0.04f * o.slot;
                float bob = 0.03f * Mathf.Sin(_animT * 2f + o.phase);
                o.anchor.root.position = world + new Vector3(Mathf.Cos(ang) * r, bob, Mathf.Sin(ang) * r);
                SetShown(o.anchor, true);
            }
        }

        // =================================================================== placement + ground snap

        /// <summary>room (Unity room space) -> AR world, with Y from the nearest horizontal plane or the node Y. Positions the anchor root.</summary>
        bool Place(Anchor a, Vector3 roomPos, float now, out Vector3 world)
        {
            world = default(Vector3);
            if (a == null || !_location.TryRoomToWorldPosition(roomPos, out world)) return false;
            world.y += groundYOffset;
            EnsurePlaneManager(now);
            if (planeManager != null && planeManager.enabled)
            {
                if (now >= a.nextSnapAt)
                {
                    a.nextSnapAt = now + planeSnapIntervalSeconds;
                    a.hasSnap = OfferingGroundSnap.TrySnapToHorizontalPlane(planeManager, world, out var snapped, planeSnapMaxDeltaMeters);
                    a.snapY = snapped.y;
                }
                if (a.hasSnap && Mathf.Abs(a.snapY - world.y) <= planeSnapMaxDeltaMeters + 0.25f) world.y = a.snapY;
            }
            a.root.position = world;
            return true;
        }

        void EnsurePlaneManager(float now)
        {
            if (planeManager != null || _planeSearchExhausted || now < _nextPlaneSearchAt) return;
            _nextPlaneSearchAt = now + 2f;
            _planeSearchAttempts++;
            planeManager = FindObjectOfType<ARPlaneManager>();
            if (planeManager != null) return;
            if (autoAddPlaneManager && tracker != null && tracker.TrackedCamera != null)
            {
                var origin = tracker.TrackedCamera.GetComponentInParent<XROrigin>();
                if (origin != null && origin.GetComponent<ARSession>() != null)
                {
                    planeManager = origin.gameObject.AddComponent<ARPlaneManager>();
                    planeManager.requestedDetectionMode = PlaneDetectionMode.Horizontal; // no prefab: tracked for heights only, nothing rendered
                    return;
                }
                _planeSearchExhausted = true;
                return;
            }
            if (!autoAddPlaneManager || _planeSearchAttempts >= MaxPlaneSearchAttempts)
            {
                _planeSearchExhausted = true;
            }
        }

        // =================================================================== objects

        void EnsureObjects()
        {
            if (_root != null) return;
            _root = new GameObject("HauntArWorld").transform; // world-space, deliberately NOT parented to the AR rig
            // Ensure translucent props start with alpha < 1 so CreateUnlit configures transparent (non-depth-writing) materials.
            Color laneInit = laneColor; laneInit.a = Mathf.Min(laneInit.a, 0.5f);
            Color doorInit = doorColor; doorInit.a = Mathf.Min(doorInit.a, 0.65f);
            Color reviveInit = reviveColor; reviveInit.a = Mathf.Min(reviveInit.a, 0.65f);
            _minotaur = MakeProp("Minotaur", PrimitiveType.Capsule, minotaurColor, new Vector3(0.6f, 0.95f, 0.6f), 0.95f);
            MonsterBody minoBody = MonsterBody.Ensure(_minotaur.root.gameObject, "minotaur");
            if (minoBody != null) { minoBody.StreamId = "boss"; _minotaur.root.Find("Mesh").gameObject.SetActive(false); }
            _lane = MakeProp("ChargeLane", PrimitiveType.Cube, laneInit, new Vector3(1f, 0.02f, 1f), 0.02f);
            _door = MakeProp("TributeDoorBeacon", PrimitiveType.Cylinder, doorInit, new Vector3(0.14f, 0.7f, 0.14f), 0.7f);
            for (int i = 0; i < MaxReviveBeacons; i++)
                _revive.Add(new Beacon { anchor = MakeProp("ReviveBeacon " + i, PrimitiveType.Cylinder, reviveInit, new Vector3(0.12f, 0.6f, 0.12f), 0.6f) });
        }

        Anchor MakeProp(string name, PrimitiveType type, Color color, Vector3 scale, float lift)
        {
            EnsureRootOnly();
            var rootGo = new GameObject(name);
            rootGo.transform.SetParent(_root, false);
            var mesh = GameObject.CreatePrimitive(type);
            mesh.name = "Mesh";
            var col = mesh.GetComponent<Collider>();
            if (col != null) Destroy(col);
            mesh.layer = 2; // Ignore Raycast
            mesh.transform.SetParent(rootGo.transform, false);
            mesh.transform.localScale = scale;
            mesh.transform.localPosition = new Vector3(0f, lift, 0f);
            var mat = OcclusionMaterialGenerator.CreateUnlit(color);
            if (mat != null)
            {
                _materials.Add(mat);
                var r = mesh.GetComponent<Renderer>();
                r.sharedMaterial = mat;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
            }
            rootGo.SetActive(false);
            return new Anchor { root = rootGo.transform, mat = mat };
        }

        void EnsureRootOnly()
        {
            if (_root == null) _root = new GameObject("HauntArWorld").transform;
        }

        static void SetShown(Anchor a, bool shown)
        {
            if (a == null || a.shown == shown) return;
            a.shown = shown;
            a.root.gameObject.SetActive(shown);
        }

        static void SetColor(Anchor a, Color c, float alpha)
        {
            if (a == null || a.mat == null) return;
            c.a = alpha;
            a.mat.SetColor(BaseColorId, c);
            a.mat.SetColor(ColorId, c);
        }

        void HideMinotaurOnlyVisuals()
        {
            _minoInit = false;
            SetShown(_minotaur, false);
            SetShown(_lane, false);
            SetShown(_door, false);
            for (int i = 0; i < _offerList.Count; i++) SetShown(_offerList[i].anchor, false);
        }

        void HideAll()
        {
            _shown = false;
            HideMinotaurOnlyVisuals();
            for (int i = 0; i < _revive.Count; i++) SetShown(_revive[i].anchor, false);
        }
    }
}
