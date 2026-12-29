using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Parsed snapshot state for a support creature from <c>haunt.creatures</c>.
    /// </summary>
    [Serializable]
    public readonly struct SupportCreatureState
    {
        public readonly string id;
        public readonly string nodeId;
        public readonly int health;
        public readonly bool alive;

        public SupportCreatureState(string id, string nodeId, int health, bool alive)
        {
            this.id = id;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
        }
    }

    /// <summary>
    /// Pure-C# parsing and nearest-target selection helpers for support creatures
    /// (EditMode testable without AR hardware or scene objects).
    /// </summary>
    public static class SupportCreatureLogic
    {
        private const float DistanceTieEpsilonSqr = 1e-6f;

        /// <summary>
        /// Safely parses <c>creatures</c> from either a <c>haunt</c> JObject or an outer snapshot JObject
        /// containing <c>haunt.creatures</c>. Never throws on null, missing, or malformed JSON tokens.
        /// </summary>
        public static List<SupportCreatureState> ParseCreatures(JObject rawHaunt)
        {
            var result = new List<SupportCreatureState>();
            JObject hauntObj = ResolveHauntObject(rawHaunt);
            if (hauntObj == null) return result;

            if (!(hauntObj["creatures"] is JArray arr) || arr.Count == 0)
            {
                return result;
            }

            var seenIds = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject item)) continue;
                string id = SafeString(item["id"]);
                string nodeId = SafeString(item["nodeId"]);
                if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(nodeId)) continue;
                if (!seenIds.Add(id)) continue;

                int health = SafeInt(item["health"], 0);
                bool alive = SafeBool(item["alive"], health > 0);
                result.Add(new SupportCreatureState(id, nodeId, health, alive));
            }

            return result;
        }

        /// <summary>
        /// Safely parses <c>strikeTargets</c> from either a <c>haunt</c> JObject or an outer snapshot JObject.
        /// Never throws on null, missing, or malformed JSON tokens.
        /// </summary>
        public static HashSet<string> ParseStrikeTargets(JObject rawHaunt)
        {
            var targets = new HashSet<string>(StringComparer.Ordinal);
            JObject hauntObj = ResolveHauntObject(rawHaunt);
            if (hauntObj == null) return targets;

            if (!(hauntObj["strikeTargets"] is JArray arr) || arr.Count == 0)
            {
                return targets;
            }

            for (int i = 0; i < arr.Count; i++)
            {
                string id = SafeString(arr[i]);
                if (!string.IsNullOrEmpty(id))
                {
                    targets.Add(id);
                }
            }

            return targets;
        }

        /// <summary>
        /// Selects the closest alive creature whose ID is present in <paramref name="strikeTargets"/>
        /// and whose bound room node resolves to a finite world position.
        /// Ties are broken deterministically by <see cref="StringComparer.Ordinal"/> on creature <c>id</c>.
        /// </summary>
        public static string SelectNearestStrikableTarget(
            IReadOnlyList<SupportCreatureState> creatures,
            HashSet<string> strikeTargets,
            Func<string, Vector3?> nodeWorldPos,
            Vector3 playerWorldPos)
        {
            if (creatures == null || creatures.Count == 0 ||
                strikeTargets == null || strikeTargets.Count == 0 ||
                nodeWorldPos == null || !CoordinateFrameMath.IsFinite(playerWorldPos))
            {
                return null;
            }

            string bestId = null;
            float bestSqrDist = float.PositiveInfinity;

            for (int i = 0; i < creatures.Count; i++)
            {
                SupportCreatureState c = creatures[i];
                if (!c.alive || string.IsNullOrEmpty(c.id) || string.IsNullOrEmpty(c.nodeId)) continue;
                if (!strikeTargets.Contains(c.id)) continue;

                Vector3? worldPos = nodeWorldPos(c.nodeId);
                if (!worldPos.HasValue || !CoordinateFrameMath.IsFinite(worldPos.Value)) continue;

                float sqrDist = (worldPos.Value - playerWorldPos).sqrMagnitude;
                if (!CoordinateFrameMath.IsFinite(sqrDist)) continue;

                if (bestId == null ||
                    sqrDist < bestSqrDist - DistanceTieEpsilonSqr ||
                    (Mathf.Abs(sqrDist - bestSqrDist) <= DistanceTieEpsilonSqr &&
                     string.CompareOrdinal(c.id, bestId) < 0))
                {
                    bestId = c.id;
                    bestSqrDist = sqrDist;
                }
            }

            return bestId;
        }

        private static JObject ResolveHauntObject(JObject raw)
        {
            if (raw == null) return null;
            if (raw["creatures"] != null || raw["strikeTargets"] != null) return raw;
            return raw["haunt"] as JObject;
        }

        private static string SafeString(JToken token)
        {
            if (!(token is JValue val) || val.Value == null) return null;
            if (val.Type == JTokenType.String) return (string)val.Value;
            return null;
        }

        private static int SafeInt(JToken token, int fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try { return Convert.ToInt32(val.Value); } catch { return fallback; }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        return CoordinateFrameMath.IsFinite(d) ? (int)Math.Round(d) : fallback;
                    }
                    catch { return fallback; }
                default:
                    return fallback;
            }
        }

        private static bool SafeBool(JToken token, bool fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            return val.Type == JTokenType.Boolean ? (bool)val.Value : fallback;
        }
    }

    /// <summary>
    /// Renders R1/R2/R3 support creatures from <c>MinotaurView.raw["haunt"]["creatures"]</c>
    /// at their bound RoomPackage v2 node positions in AR world space, highlighting strikable
    /// creatures from <c>haunt.strikeTargets</c> and providing nearest-target strike selection.
    ///
    /// Gating matches <see cref="MinotaurArWorldPresenter"/>: hidden unless joined, tracking != Lost,
    /// fresh room localization, active alignment, matching <c>frameId</c>, and frozen on ALL-STOP.
    /// All creature visuals use alpha &lt; 1 transparent unlit materials so nothing creates an opaque blocker.
    /// </summary>
    public sealed class SupportCreatureArPresenter : MonoBehaviour
    {
        private const int MaxCreatures = 16;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int ColorId = Shader.PropertyToID("_Color");

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;

        [Header("Look")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color idleColor = new Color(0.68f, 0.22f, 0.85f, 0.72f);
        [SerializeField] private Color strikableColor = new Color(1.0f, 0.22f, 0.42f, 0.85f);

        private sealed class CreatureSlot
        {
            public string id;
            public string nodeId;
            public int slotIndex;
            public bool active;
            public bool strikable;
            public bool shown;
            public float phase;
            public Transform root;
            public MonsterBody body;
            public Material mat;
        }

        private Transform _root;
        private readonly List<CreatureSlot> _slots = new List<CreatureSlot>();
        private readonly Dictionary<string, CreatureSlot> _slotById = new Dictionary<string, CreatureSlot>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _nodeSlotCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly List<Material> _materials = new List<Material>();

        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);
        private readonly List<SupportCreatureState> _creatures = new List<SupportCreatureState>();
        private HashSet<string> _strikeTargets = new HashSet<string>(StringComparer.Ordinal);
        private Func<string, Vector3?> _nodeWorldPosResolver;

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private string _phase;
        private bool _lastPlay;
        private bool _shown;
        private bool _wired;
        private float _animT;
        private int _activeCreatureCount;

        public bool IsShowing => _shown;
        public int ActiveCreatureCount => _activeCreatureCount;
        public IReadOnlyList<SupportCreatureState> Creatures => _creatures;

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p)
        {
            Unwire();
            client = c;
            tracker = t;
            poseSource = p;
            Wire();
        }

        /// <summary>
        /// Resolves the nearest alive strikable support creature ID in AR world space (or falls back
        /// to deterministic Ordinal ordering across alive strikable creatures if node world positions
        /// are not yet available).
        /// </summary>
        public bool TryGetNearestStrikableTarget(out string targetId)
        {
            targetId = null;
            if (_creatures.Count == 0 || _strikeTargets == null || _strikeTargets.Count == 0)
            {
                return false;
            }

            if (_nodeWorldPosResolver == null)
            {
                _nodeWorldPosResolver = ResolveNodeWorldPositionForLogic;
            }

            RefreshNodesIfNeeded();
            _location = tracker != null ? tracker.GameLocation : null;

            if (TryGetPlayerWorldPosition(out Vector3 playerWorldPos))
            {
                targetId = SupportCreatureLogic.SelectNearestStrikableTarget(
                    _creatures,
                    _strikeTargets,
                    _nodeWorldPosResolver,
                    playerWorldPos);
                if (!string.IsNullOrEmpty(targetId))
                {
                    return true;
                }
            }

            // Fallback when node world positions are unavailable: deterministic Ordinal pick among alive strikable creatures.
            string fallback = null;
            for (int i = 0; i < _creatures.Count; i++)
            {
                SupportCreatureState c = _creatures[i];
                if (!c.alive || string.IsNullOrEmpty(c.id) || !_strikeTargets.Contains(c.id)) continue;
                if (fallback == null || string.CompareOrdinal(c.id, fallback) < 0)
                {
                    fallback = c.id;
                }
            }

            targetId = fallback;
            return !string.IsNullOrEmpty(targetId);
        }

        /// <summary>
        /// Sends a strike command against the nearest alive strikable support creature if joined and not paused.
        /// </summary>
        public bool TryStrikeNearest()
        {
            if (client == null || !client.IsJoined || client.ActionsPaused) return false;
            if (!TryGetNearestStrikableTarget(out string targetId)) return false;
            return client.Strike(targetId);
        }

        private void Awake()
        {
            _nodeWorldPosResolver = ResolveNodeWorldPositionForLogic;
        }

        private void OnEnable()
        {
            if (_nodeWorldPosResolver == null) _nodeWorldPosResolver = ResolveNodeWorldPositionForLogic;
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            Wire();
        }

        private void OnDisable()
        {
            Unwire();
            HideAll();
        }

        private void OnDestroy()
        {
            Unwire();
            for (int i = 0; i < _materials.Count; i++)
            {
                if (_materials[i] != null) Destroy(_materials[i]);
            }
            _materials.Clear();
            if (_root != null) Destroy(_root.gameObject);
        }

        private void Wire()
        {
            if (_wired) return;
            if (client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.RoomPackageReady += OnRoomPackageReady;
            }
            _wired = client != null;
        }

        private void Unwire()
        {
            if (!_wired) return;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.RoomPackageReady -= OnRoomPackageReady;
            }
            _wired = false;
        }

        private void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache)
        {
            _builtFrom = null;
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null) return;
            _phase = view.phase;
            _lastPlay = _phase == "R1" || _phase == "R2" || _phase == "R3" || (_phase == "STOPPED" && _lastPlay);

            JObject rawHaunt = view.raw?["haunt"] as JObject;
            List<SupportCreatureState> parsed = SupportCreatureLogic.ParseCreatures(rawHaunt);
            _creatures.Clear();
            for (int i = 0; i < parsed.Count; i++)
            {
                _creatures.Add(parsed[i]);
            }
            _strikeTargets = SupportCreatureLogic.ParseStrikeTargets(rawHaunt);

            var aliveIds = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < _creatures.Count; i++)
            {
                SupportCreatureState c = _creatures[i];
                if (c.alive && !string.IsNullOrEmpty(c.id) && !string.IsNullOrEmpty(c.nodeId))
                {
                    aliveIds.Add(c.id);
                }
            }

            for (int i = 0; i < _slots.Count; i++)
            {
                _slots[i].active = false;
                _slots[i].strikable = false;
            }
            _nodeSlotCounts.Clear();

            for (int i = 0; i < _creatures.Count; i++)
            {
                SupportCreatureState c = _creatures[i];
                if (!c.alive || string.IsNullOrEmpty(c.id) || string.IsNullOrEmpty(c.nodeId)) continue;

                if (!_slotById.TryGetValue(c.id, out CreatureSlot slot))
                {
                    // Recycle any slot whose previous creature ID is no longer alive/present (e.g. R2 wave 2/3, R3).
                    CreatureSlot recyclable = null;
                    for (int s = 0; s < _slots.Count; s++)
                    {
                        CreatureSlot candidate = _slots[s];
                        if (!candidate.active && (string.IsNullOrEmpty(candidate.id) || !aliveIds.Contains(candidate.id)))
                        {
                            recyclable = candidate;
                            break;
                        }
                    }

                    if (recyclable != null)
                    {
                        if (!string.IsNullOrEmpty(recyclable.id)) _slotById.Remove(recyclable.id);
                        recyclable.id = c.id;
                        if (recyclable.root != null) recyclable.root.name = "SupportCreature_" + c.id;
                        slot = recyclable;
                        _slotById[c.id] = slot;
                    }
                    else
                    {
                        if (_slots.Count >= MaxCreatures) continue;
                        slot = CreateCreatureSlot(c.id, _slots.Count);
                        _slotById[c.id] = slot;
                        _slots.Add(slot);
                    }
                }

                _nodeSlotCounts.TryGetValue(c.nodeId, out int countOnNode);
                _nodeSlotCounts[c.nodeId] = countOnNode + 1;

                slot.nodeId = c.nodeId;
                slot.slotIndex = countOnNode;
                slot.strikable = _strikeTargets.Contains(c.id);
                if (slot.body)
                {
                    slot.body.StreamId = c.id;
                    slot.body.Alert = slot.strikable;
                }
                slot.active = true;
            }
        }

        private void LateUpdate()
        {
            if (client == null) return;
            RefreshNodesIfNeeded();

            if (!ComputeShow())
            {
                HideAll();
                return;
            }

            _shown = true;
            bool frozen = client.Stopped || client.HostPaused;
            bool hasEye = TryGetPlayerWorldPosition(out Vector3 eye);
            float dt = frozen ? 0f : Time.unscaledDeltaTime;
            _animT += dt;
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.0f); // <= 0.5 Hz breathing

            int visibleCount = 0;
            for (int i = 0; i < _slots.Count; i++)
            {
                CreatureSlot slot = _slots[i];
                if (!slot.active || !_lastPlay || string.IsNullOrEmpty(slot.nodeId) ||
                    !_nodeRoom.TryGetValue(slot.nodeId, out Vector3 roomPos) ||
                    !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
                {
                    SetShown(slot, false);
                    continue;
                }

                worldPos.y += groundYOffset;
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.28f + 0.06f * slot.slotIndex;
                float hover = slot.body ? 0 : 0.04f * Mathf.Sin(_animT * 1.8f + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, hover, Mathf.Sin(angle) * radius);
                if (slot.body && hasEye && !frozen)
                {
                    Vector3 facing = Vector3.ProjectOnPlane(eye - slot.root.position, Vector3.up);
                    if (facing.sqrMagnitude > .01f)
                        slot.root.rotation = Quaternion.Slerp(slot.root.rotation, Quaternion.LookRotation(facing), slot.shown ? dt * 4 : 1);
                }

                Color baseCol = slot.strikable ? strikableColor : idleColor;
                float targetAlpha = slot.strikable
                    ? Mathf.Clamp(0.55f + 0.35f * (frozen ? 0.5f : pulse), 0.2f, 0.92f)
                    : Mathf.Clamp(baseCol.a, 0.2f, 0.85f);
                SetColor(slot, baseCol, targetAlpha);
                SetShown(slot, true);
                visibleCount++;
            }

            _activeCreatureCount = visibleCount;
        }

        private bool ComputeShow()
        {
            _location = tracker != null ? tracker.GameLocation : null;
            if (!client.IsJoined || _location == null || tracker == null || !tracker.IsActive || !tracker.HasAlignment)
            {
                return false;
            }
            if (client.LocalTracking == HauntTracking.Lost)
            {
                return false;
            }
            if (!_location.IsRoomLocationValid)
            {
                return false;
            }
            RoomPackageV2 pkg = poseSource != null ? poseSource.ActivePackage : null;
            return pkg != null && string.Equals(pkg.frameId, _location.RoomFrameId, StringComparison.Ordinal);
        }

        private void RefreshNodesIfNeeded()
        {
            RoomPackageV2 pkg = poseSource != null ? poseSource.ActivePackage : null;
            RoomFrameConvention conv = tracker != null ? tracker.LastFrameConvention : RoomFrameConvention.OpenCvYDown;
            if (pkg == _builtFrom && conv == _builtConvention) return;

            _builtFrom = pkg;
            _builtConvention = conv;
            _nodeRoom.Clear();

            if (pkg == null || pkg.nodeBindings == null) return;
            for (int i = 0; i < pkg.nodeBindings.Count; i++)
            {
                RoomNodeBindingV2 binding = pkg.nodeBindings[i];
                if (binding == null || string.IsNullOrEmpty(binding.nodeId)) continue;
                _nodeRoom[binding.nodeId] = binding.GetUnityRoomPosition(pkg, conv);
            }
        }

        private Vector3? ResolveNodeWorldPositionForLogic(string nodeId)
        {
            if (string.IsNullOrEmpty(nodeId) || _location == null || !_location.IsRoomLocationValid) return null;
            if (!_nodeRoom.TryGetValue(nodeId, out Vector3 roomPos)) return null;
            if (!_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos)) return null;
            return CoordinateFrameMath.IsFinite(worldPos) ? (Vector3?)worldPos : null;
        }

        private bool TryGetPlayerWorldPosition(out Vector3 playerWorldPos)
        {
            playerWorldPos = Vector3.zero;
            Camera cam = tracker != null && tracker.TrackedCamera != null ? tracker.TrackedCamera : Camera.main;
            if (cam != null && CoordinateFrameMath.IsFinite(cam.transform.position))
            {
                playerWorldPos = cam.transform.position;
                return true;
            }
            if (_location != null && _location.TryGetRoomPosition(out Vector3 roomPos) &&
                _location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos) &&
                CoordinateFrameMath.IsFinite(worldPos))
            {
                playerWorldPos = worldPos;
                return true;
            }
            return false;
        }

        private CreatureSlot CreateCreatureSlot(string creatureId, int index)
        {
            EnsureRoot();
            var rootGo = new GameObject("SupportCreature_" + creatureId);
            rootGo.transform.SetParent(_root, false);

            GameObject mesh = GameObject.CreatePrimitive(PrimitiveType.Capsule);
            mesh.name = "Mesh";
            Collider col = mesh.GetComponent<Collider>();
            if (col != null) Destroy(col);
            mesh.layer = 2; // Ignore Raycast
            mesh.transform.SetParent(rootGo.transform, false);
            mesh.transform.localScale = new Vector3(0.36f, 0.55f, 0.36f);
            mesh.transform.localPosition = new Vector3(0f, 0.55f, 0f);

            // Alpha strictly < 1 so OcclusionMaterialGenerator.CreateUnlit uses transparent, non-depth-writing surface.
            Color initColor = idleColor;
            initColor.a = Mathf.Min(initColor.a, 0.72f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initColor);
            Renderer renderer = mesh.GetComponent<Renderer>();
            if (mat != null)
            {
                _materials.Add(mat);
                if (renderer != null)
                {
                    renderer.sharedMaterial = mat;
                    renderer.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                    renderer.receiveShadows = false;
                }
            }
            else if (renderer != null)
            {
                // Never leave Unity's default opaque white material visible in AR.
                renderer.enabled = false;
            }
            var monster = MonsterBody.Ensure(rootGo, "m-hound");
            if (monster) mesh.SetActive(false);

            rootGo.SetActive(false);
            return new CreatureSlot
            {
                id = creatureId,
                body = monster,
                root = rootGo.transform,
                mat = mat,
                phase = index * 0.85f
            };
        }

        private void EnsureRoot()
        {
            if (_root == null)
            {
                _root = new GameObject("HauntSupportCreatures").transform;
            }
        }

        private static void SetShown(CreatureSlot slot, bool shown)
        {
            if (slot == null || slot.shown == shown) return;
            slot.shown = shown;
            if (slot.root != null) slot.root.gameObject.SetActive(shown);
        }

        private static void SetColor(CreatureSlot slot, Color color, float alpha)
        {
            if (slot == null || slot.mat == null) return;
            color.a = Mathf.Clamp(alpha, 0.05f, 0.95f);
            slot.mat.SetColor(BaseColorId, color);
            slot.mat.SetColor(ColorId, color);
        }

        private void HideAll()
        {
            _shown = false;
            _activeCreatureCount = 0;
            for (int i = 0; i < _slots.Count; i++)
            {
                SetShown(_slots[i], false);
            }
        }
    }
}
