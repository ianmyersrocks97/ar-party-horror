using System.Collections.Generic;
using ARPartyHorror.Haunt.Bodycam;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Renders the whole-house AR architecture (depth-occluding walls with aperture cutouts,
    /// floors, ceilings, double-sided sealed false doorways, and rule-validated props) aligned
    /// to RoomLayers.Shown or paired RoomGameLocation, and executes HIVE v4 mutation patches.
    /// </summary>
    public sealed class HouseWorldRenderer : MonoBehaviour
    {
        private static readonly int AlbedoId = Shader.PropertyToID("_AlbedoMap");
        private static readonly int NormalId = Shader.PropertyToID("_NormalMap");
        private static readonly int RmaId = Shader.PropertyToID("_RmaMap");
        private static readonly int DecayId = Shader.PropertyToID("_DecayMask");
        private static readonly int TrimId = Shader.PropertyToID("_TrimMap");
        private static readonly int TilingId = Shader.PropertyToID("_TilingMeters");
        private static readonly int IntensityId = Shader.PropertyToID("_HauntIntensity");
        private static readonly int WetnessId = Shader.PropertyToID("_Wetness");
        private static readonly int BreatheAmpId = Shader.PropertyToID("_VertexBreatheAmp");
        private static readonly int BreatheMultId = Shader.PropertyToID("_BreatheMultiplier");
        private static readonly int TintId = Shader.PropertyToID("_AmbientTint");
        private static readonly int CeilId = Shader.PropertyToID("_CeilingHeight");

        private MinotaurClient client;
        private RoomLocationTracker tracker;
        private RoomScars roomScars;
        private AmbientLaneMixer ambientMixer;

        private GameObject houseRoot;
        private Material wallMaterial;
        private Material depthOcclusionMaterial;
        private Material propMaterial;
        private Material headHazardMaterial;
        private GameObject headHazardOrb;
        private Vector3 headHazardPos;
        private bool headHazardActive;
        private float headHazardTimer = 9f;
        private float headHazardBlindedSec;
        private float ambianceTimer = 6f;
        private float mutationCueTimer = 7f;
        private float frostTimer = 5f;

        private StyleTexturePack activePack;
        private StyleLoadSession activeLoad;
        private bool activePackIsProcedural = true;

        private readonly List<GameObject> wallObjects = new List<GameObject>();
        private readonly List<GameObject> slabObjects = new List<GameObject>();
        private readonly List<GameObject> falseDoorObjects = new List<GameObject>();
        private readonly List<Mesh> falseDoorMeshes = new List<Mesh>();
        private readonly List<GameObject> propPool = new List<GameObject>();
        private readonly List<Mesh> ownedMeshes = new List<Mesh>();

        private HouseFloorPlanData currentPlan;
        private readonly List<HousePlacementDto> currentPlacements = new List<HousePlacementDto>();
        private HiveMutationPatchDto currentPatch;
        private bool pendingSeveredHeadThrow;
        private Vector3 pendingHeadSpawnPos;
        private string activeRequestStyleId;
        private string activeRequestUrl;
        private int styleLoadSeq;
        private string currentStyleId = "FP_01_CLEAN_DRYWALL";
        private float currentIntensity = 0.15f;
        private float targetIntensity = 0.15f;
        private float targetWetnessBonus;
        private float targetBreatheMult = 1f;
        private bool falseDoorSealed;
        private string sealedPortalId;
        private bool lastKidMode;
        private int fetchSeq;
        private string fetchedFrameId;
        private float nextMaterialTick;
        private bool zonesNeedImport;
        private Matrix4x4 lastImportedPose = Matrix4x4.identity;

        public HouseFloorPlanData CurrentPlan => currentPlan;
        public HiveMutationPatchDto CurrentPatch => currentPatch;
        public string CurrentStyleId => currentStyleId;
        public float CurrentIntensity => currentIntensity;

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomScars scars, AmbientLaneMixer mixer)
        {
            if (client != null)
            {
                client.HiveMutationReceived -= OnHiveMutationReceived;
                client.GoreReceived -= OnGoreReceived;
            }
            if (tracker != null) tracker.AlignmentUpdated -= OnAlignmentUpdated;
            client = c;
            tracker = t;
            roomScars = scars;
            ambientMixer = mixer;
            if (client != null)
            {
                client.HiveMutationReceived += OnHiveMutationReceived;
                client.GoreReceived += OnGoreReceived;
            }
            if (tracker != null) tracker.AlignmentUpdated += OnAlignmentUpdated;
            MonsterBody.OnApplyActiveHiveMutation = ApplyActivePatchToMonster;
        }

        private void OnDestroy()
        {
            if (client != null)
            {
                client.HiveMutationReceived -= OnHiveMutationReceived;
                client.GoreReceived -= OnGoreReceived;
            }
            if (tracker != null) tracker.AlignmentUpdated -= OnAlignmentUpdated;
            if (MonsterBody.OnApplyActiveHiveMutation == ApplyActivePatchToMonster)
                MonsterBody.OnApplyActiveHiveMutation = null;
            ClearHouse();
            CancelStyleLoad();
            if (activePack != null) { activePack.Dispose(); activePack = null; }
            if (wallMaterial != null) DestroyObj(wallMaterial);
            if (depthOcclusionMaterial != null) DestroyObj(depthOcclusionMaterial);
            if (propMaterial != null) DestroyObj(propMaterial);
            if (headHazardMaterial != null) DestroyObj(headHazardMaterial);
            if (headHazardOrb != null) DestroyObj(headHazardOrb);
        }

        private void OnGoreReceived(HiveGorePacket packet)
        {
            if (packet?.trigger == null || packet.trigger.type != "slice") return;
            if (client == null || !client.IsJoined || client.View == null) return;
            bool inRound = client.View.phase == "R1" || client.View.phase == "R2" || client.View.phase == "R3";
            if (!inRound || (ambientMixer != null && ambientMixer.KidMode)) return;

            bool hasHeadThrow = false;
            if (currentPatch?.monsterPatches != null)
            {
                for (int i = 0; i < currentPatch.monsterPatches.Count; i++)
                {
                    var mp = currentPatch.monsterPatches[i];
                    if (mp != null && mp.behaviorFlagsEnable.Contains("throw_severed_head"))
                        hasHeadThrow = true;
                }
            }

            Camera cam = tracker != null ? tracker.TrackedCamera : null;
            Vector3 spawn = cam != null ? cam.transform.position + cam.transform.forward * 3.2f + Vector3.up * 0.1f : Vector3.up;
            float bestDist = float.MaxValue;
            for (int i = 0; i < MonsterBody.Active.Count; i++)
            {
                var m = MonsterBody.Active[i];
                if (m == null) continue;
                if (m.PersistHeadless) m.TriggerHeadlessSurge();
                if (hasHeadThrow && cam != null)
                {
                    float d = Vector3.Distance(m.SculptPosition, cam.transform.position);
                    if (d < bestDist)
                    {
                        bestDist = d;
                        spawn = m.SculptPosition + Vector3.up * Mathf.Max(0.8f, m.Height * 0.85f);
                    }
                }
            }
            if (hasHeadThrow)
            {
                pendingSeveredHeadThrow = true;
                pendingHeadSpawnPos = spawn;
            }
        }

        private void OnAlignmentUpdated(Matrix4x4 _unusedPose, float _confidence)
        {
            if (currentPlan == null || tracker == null) return;
            if (TryGetAlignment(out Matrix4x4 arFromRoom))
            {
                bool zonesDropped = currentPlan.portals != null && currentPlan.portals.Count > 0 && tracker.Zones.Count <= 1;
                if (!zonesNeedImport && !zonesDropped && !MatrixMovedSignificantly(arFromRoom, lastImportedPose)) return;
                tracker.Zones.ImportFromHouse(currentPlan, arFromRoom, resetCurrentRoom: false);
                lastImportedPose = arFromRoom;
                zonesNeedImport = false;
            }
        }

        public void OnRoomPackageReady(string frameId, bool forceRefetch = false)
        {
            if (string.IsNullOrEmpty(frameId) || client == null) return;
            if (!forceRefetch && frameId == fetchedFrameId) return;
            int seq = ++fetchSeq;
            client.FetchHousePlan((code, json) =>
            {
                if (this == null || seq != fetchSeq) return;
                if (code != 200 || string.IsNullOrWhiteSpace(json)) return;
                if (ApplyHouseJson(json, expectedFrameId: frameId))
                    fetchedFrameId = frameId;
            });
        }

        public void ClearHouse()
        {
            fetchSeq += 1;
            fetchedFrameId = null;
            currentPlan = null;
            currentPlacements.Clear();
            currentPatch = null;
            falseDoorSealed = false;
            sealedPortalId = null;
            headHazardActive = false;
            pendingSeveredHeadThrow = false;
            zonesNeedImport = false;
            if (headHazardOrb != null) headHazardOrb.SetActive(false);
            CancelStyleLoad();
            if (activePack != null) { activePack.Dispose(); activePack = null; }
            activePackIsProcedural = true;
            currentStyleId = "FP_01_CLEAN_DRYWALL";
            activeRequestStyleId = null;
            activeRequestUrl = null;
            ClearAllMonsterMutations();
            if (roomScars != null) roomScars.ClearAll();
            ReleaseGeometry();
            if (houseRoot != null) houseRoot.SetActive(false);
        }

        public bool ApplyHouseJson(string json, string expectedFrameId = null)
        {
            var resp = HouseFloorPlan.ParseHouseResponse(json);
            if (resp == null || resp.plan == null) return false;
            if (!string.IsNullOrEmpty(expectedFrameId) && !string.IsNullOrEmpty(resp.plan.frameId) && resp.plan.frameId != expectedFrameId)
                return false;

            bool sameGeometry = currentPlan != null && resp.plan.frameId == currentPlan.frameId && wallObjects.Count > 0;
            string prevStyleId = currentStyleId;
            currentPlan = resp.plan;
            currentPlacements.Clear();
            if (resp.placements != null) currentPlacements.AddRange(resp.placements);
            currentStyleId = string.IsNullOrEmpty(resp.activeStyleId) ? "FP_01_CLEAN_DRYWALL" : resp.activeStyleId;

            if (TryGetAlignment(out Matrix4x4 arFromRoom))
            {
                tracker?.Zones.ImportFromHouse(currentPlan, arFromRoom, resetCurrentRoom: !sameGeometry);
                lastImportedPose = arFromRoom;
                zonesNeedImport = false;
            }
            else
            {
                zonesNeedImport = true;
            }

            if (resp.activePatch != null)
            {
                ApplyMutationPatch(resp.activePatch, refreshPlacements: false);
            }

            if (sameGeometry)
            {
                RebuildFalseDoorways();
                RebuildProps();
                UpdateShaderParams();
            }
            else
            {
                RebuildGeometry();
            }
            if (resp.activePatch == null)
            {
                RequestStylePack(currentStyleId, null);
            }
            ApplyScars(resp.scars);
            return true;
        }

        private void OnHiveMutationReceived(string json)
        {
            ApplyMutationJson(json);
        }

        public bool ApplyMutationJson(string json)
        {
            var patch = HouseFloorPlan.ParseMutationPatch(json);
            if (patch == null) return false;
            ApplyMutationPatch(patch, refreshPlacements: true);
            return true;
        }

        private void ApplyMutationPatch(HiveMutationPatchDto patch, bool refreshPlacements)
        {
            currentPatch = patch;
            bool kid = ambientMixer != null && ambientMixer.KidMode;
            var wm = patch.wallMutation;
            targetIntensity = Mathf.Clamp(wm.hauntIntensity, 0f, kid ? 0.35f : 1f);
            if (kid && currentIntensity > 0.35f) currentIntensity = 0.35f;
            targetWetnessBonus = kid ? 0f : wm.wetnessBonus;
            targetBreatheMult = kid ? 0f : wm.vertexBreatheMultiplier;

            if (!string.IsNullOrEmpty(wm.activeStyleId)) currentStyleId = wm.activeStyleId;
            RequestStylePack(currentStyleId, wm.stylePackUrl);

            if (wm.sealFalseDoorway != falseDoorSealed || wm.sealedPortalId != sealedPortalId)
            {
                falseDoorSealed = wm.sealFalseDoorway;
                sealedPortalId = wm.sealedPortalId;
                RebuildFalseDoorways();
                RebuildProps();
            }

            ApplyScars(wm.permanentScars);
            ReapplyAllActiveMonsters();
            UpdateShaderParams();

            if (refreshPlacements && !string.IsNullOrEmpty(currentPlan?.frameId))
            {
                OnRoomPackageReady(currentPlan.frameId, forceRefetch: true);
            }
        }

        private bool TryGetAlignment(out Matrix4x4 arFromRoom)
        {
            arFromRoom = Matrix4x4.identity;
            if (tracker == null) return false;
            if (tracker.LocalFrame != null && tracker.HasAlignment)
            {
                arFromRoom = tracker.Layers.Shown;
                return true;
            }
            var loc = tracker.GameLocation;
            if (loc != null && loc.IsRoomLocationValid && loc.TryGetWorldToRoomMatrix(out Matrix4x4 worldToRoom))
            {
                arFromRoom = worldToRoom.inverse;
                return true;
            }
            return false;
        }

        private void LateUpdate()
        {
            if (houseRoot == null || currentPlan == null) return;

            bool aligned = TryGetAlignment(out Matrix4x4 shown);
            bool trackingLost = client != null && client.View != null && client.View.trackingState == "lost";
            bool paused = client != null && (client.Stopped || client.HostPaused);
            bool visible = aligned && !paused && !trackingLost;
            float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            bool kid = ambientMixer != null && ambientMixer.KidMode;
            if (kid != lastKidMode)
            {
                lastKidMode = kid;
                if (kid)
                {
                    targetIntensity = Mathf.Min(targetIntensity, 0.35f);
                    currentIntensity = Mathf.Min(currentIntensity, 0.35f);
                    targetBreatheMult = 0f;
                    targetWetnessBonus = 0f;
                    headHazardActive = false;
                    pendingSeveredHeadThrow = false;
                    if (headHazardOrb != null) headHazardOrb.SetActive(false);
                }
                if (roomScars != null)
                {
                    roomScars.ClearHiveScars();
                    ApplyScars(currentPatch?.wallMutation?.permanentScars);
                }
                ReapplyAllActiveMonsters();
                UpdateShaderParams();
            }

            if (houseRoot.activeSelf != visible) houseRoot.SetActive(visible);
            if (!visible)
            {
                headHazardActive = false;
                pendingSeveredHeadThrow = false;
                if (headHazardOrb != null && headHazardOrb.activeSelf) headHazardOrb.SetActive(false);
                return;
            }

            houseRoot.transform.SetPositionAndRotation(shown.GetColumn(3), shown.rotation);
            bool zonesDropped = currentPlan.portals != null && currentPlan.portals.Count > 0 && tracker != null && tracker.Zones.Count <= 1;
            if (zonesNeedImport || zonesDropped || MatrixMovedSignificantly(shown, lastImportedPose))
            {
                tracker?.Zones.ImportFromHouse(currentPlan, shown, resetCurrentRoom: false);
                lastImportedPose = shown;
                zonesNeedImport = false;
            }

            float clampedTarget = kid ? Mathf.Min(targetIntensity, 0.35f) : targetIntensity;
            if (!Mathf.Approximately(currentIntensity, clampedTarget))
            {
                currentIntensity = Mathf.MoveTowards(currentIntensity, clampedTarget, dt * 0.65f);
            }

            // TvThermalBudget.DirectorTier: 0 = severe throttle, 3 = coolest/healthiest.
            int tier = tracker != null ? tracker.DirectorTier : 3;
            float minInterval = tier <= 1 ? 0.25f : 0.05f;
            if (Time.unscaledTime >= nextMaterialTick)
            {
                nextMaterialTick = Time.unscaledTime + minInterval;
                UpdateShaderParams();
            }

            TickActiveEffects(dt, kid, shown);
        }

        private void TickActiveEffects(float dt, bool kid, Matrix4x4 arFromRoom)
        {
            if (currentPatch == null || client == null || !client.IsJoined || client.View == null) return;
            bool inRound = client.View.phase == "R1" || client.View.phase == "R2" || client.View.phase == "R3";
            if (!inRound) return;

            bool quiet = HauntSoundLogic.Quiet(client.View);
            Camera cam = tracker != null ? tracker.TrackedCamera : null;

            // Spatial ambiance patches & acoustic mutation flags
            if (!quiet && !kid && currentPatch.houseAmbiancePatches != null && currentPatch.houseAmbiancePatches.Count > 0)
            {
                ambianceTimer -= dt;
                if (ambianceTimer <= 0f)
                {
                    ambianceTimer = 9f;
                    var ap = currentPatch.houseAmbiancePatches[0];
                    Vector3 anchor = ResolveAmbianceAnchor(ap.triggerAnchor, arFromRoom, cam);
                    string clip = ResolveAmbianceClip(ap.ambId);
                    HauntSounds.Play(clip, Mathf.Clamp01(ap.intensity * 0.65f), anchor);
                }
            }

            // silent_approach visual tell: subtle frost pulse at corners
            bool hasSilent = false;
            bool hasHeadThrow = false;
            bool hasMimicDoor = false;
            bool hasWhisperBait = false;
            bool hasFalseFootstep = false;
            if (currentPatch.monsterPatches != null)
            {
                for (int i = 0; i < currentPatch.monsterPatches.Count; i++)
                {
                    var mp = currentPatch.monsterPatches[i];
                    if (mp == null) continue;
                    if (mp.behaviorFlagsEnable.Contains("silent_approach")) hasSilent = true;
                    if (!kid && mp.behaviorFlagsEnable.Contains("throw_severed_head")) hasHeadThrow = true;
                    if (mp.behaviorFlagsEnable.Contains("mimic_door_close")) hasMimicDoor = true;
                    if (mp.behaviorFlagsEnable.Contains("whisper_bait")) hasWhisperBait = true;
                    if (mp.behaviorFlagsEnable.Contains("false_footstep_echo")) hasFalseFootstep = true;
                }
            }

            if (!quiet && !kid && (hasMimicDoor || hasWhisperBait || hasFalseFootstep))
            {
                mutationCueTimer -= dt;
                if (mutationCueTimer <= 0f)
                {
                    mutationCueTimer = 7.5f;
                    if (hasMimicDoor)
                    {
                        HauntSounds.Play("door-slam", 0.55f, ResolveAmbianceAnchor("nearest_doorway", arFromRoom, cam));
                        BodycamDarknessSettings.PulseChroma(0.25f, 1.5f);
                    }
                    if (hasWhisperBait)
                        HauntSounds.Play("whisper", 0.5f, ResolveAmbianceAnchor("behind_player", arFromRoom, cam));
                    if (hasFalseFootstep)
                        HauntSounds.Play("step-heavy", 0.5f, ResolveAmbianceAnchor("behind_player", arFromRoom, cam));
                }
            }

            if (hasSilent)
            {
                frostTimer -= dt;
                if (frostTimer <= 0f)
                {
                    frostTimer = 4.5f;
                    BodycamDarknessSettings.PulseFrost(0.35f);
                }
            }

            // Severed-head throw hazard triggered strictly by a confirmed decapitation ("slice") event.
            if (hasHeadThrow && cam != null)
            {
                if (!headHazardActive)
                {
                    if (pendingSeveredHeadThrow)
                    {
                        pendingSeveredHeadThrow = false;
                        headHazardBlindedSec = 0f;
                        headHazardActive = true;
                        headHazardPos = pendingHeadSpawnPos;
                        EnsureHeadHazardOrb();
                        headHazardOrb.transform.position = pendingHeadSpawnPos;
                        headHazardOrb.SetActive(true);
                    }
                }
                else
                {
                    Vector3 toOrb = headHazardPos - cam.transform.position;
                    float d = toOrb.magnitude;
                    bool beamed = d > 0.2f && Vector3.Angle(cam.transform.forward, toOrb) < 16f && BodycamDarknessSettings.FlashlightIntensity > 0.2f;
                    if (beamed)
                    {
                        headHazardBlindedSec += dt;
                        if (headHazardBlindedSec >= 0.65f)
                        {
                            headHazardActive = false;
                            if (headHazardOrb != null) headHazardOrb.SetActive(false);
                        }
                    }
                    else
                    {
                        headHazardPos = Vector3.MoveTowards(headHazardPos, cam.transform.position, dt * 1.15f);
                        if (headHazardOrb != null) headHazardOrb.transform.position = headHazardPos;
                        if (d < 0.6f)
                        {
                            BodycamDarknessSettings.PulseChroma(0.6f, 2f);
                            headHazardActive = false;
                            if (headHazardOrb != null) headHazardOrb.SetActive(false);
                        }
                    }
                }
            }
            else if (headHazardActive)
            {
                headHazardActive = false;
                if (headHazardOrb != null) headHazardOrb.SetActive(false);
            }
        }

        private Vector3 ResolveAmbianceAnchor(string anchor, Matrix4x4 arFromRoom, Camera cam)
        {
            if (cam != null && anchor == "behind_player")
                return cam.transform.position - cam.transform.forward * 1.6f;
            if (currentPlan != null && anchor == "nearest_doorway" && currentPlan.portals.Count > 0)
            {
                Vector2 cLh = HouseFloorPlan.RoomRhToUnityLhXZ(currentPlan.portals[0].center);
                return arFromRoom.MultiplyPoint3x4(new Vector3(cLh.x, 1.3f, cLh.y));
            }
            if (currentPlan != null && anchor == "wet_room")
            {
                var wet = currentPlan.rooms.Find(r => r.tag == "wet_room");
                if (wet != null && wet.polygon.Count > 0)
                {
                    Vector2 cLh = HouseFloorPlan.RoomRhToUnityLhXZ(wet.polygon[0]);
                    return arFromRoom.MultiplyPoint3x4(new Vector3(cLh.x, 1.2f, cLh.y));
                }
            }
            return arFromRoom.MultiplyPoint3x4(new Vector3(0f, 1.2f, 1.5f));
        }

        private void EnsureHeadHazardOrb()
        {
            if (headHazardOrb != null) return;
            headHazardOrb = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            headHazardOrb.name = "HiveSeveredHeadHazard";
            headHazardOrb.layer = 2;
            headHazardOrb.transform.localScale = Vector3.one * 0.24f;
            var col = headHazardOrb.GetComponent<Collider>();
            if (col != null) DestroyObj(col);
            Shader sh = Shader.Find("Universal Render Pipeline/Unlit") ?? Shader.Find("Sprites/Default");
            headHazardMaterial = new Material(sh) { color = new Color(1f, 0.45f, 0.12f, 1f) };
            headHazardOrb.GetComponent<MeshRenderer>().sharedMaterial = headHazardMaterial;
        }

        private void EnsureMaterialsAndRoot()
        {
            if (houseRoot == null)
            {
                houseRoot = new GameObject("HouseRoot");
                houseRoot.transform.SetParent(transform, false);
                houseRoot.SetActive(false);
            }
            if (wallMaterial == null)
            {
                Shader sh = Shader.Find("Hidden/Haunt/MasterTriplanarWall") ?? Resources.Load<Shader>("HauntMasterTriplanarWall");
                if (sh == null) sh = Shader.Find("Sprites/Default");
                wallMaterial = new Material(sh) { name = "HouseMasterWallMat" };
            }
            if (depthOcclusionMaterial == null)
            {
                Shader depthSh = Shader.Find("Hidden/Haunt/MasterWallDepth") ??
                                 Resources.Load<Shader>("HauntMasterWallDepth") ??
                                 Shader.Find("Hidden/Haunt/OcclusionDepthOnly");
                if (depthSh != null)
                    depthOcclusionMaterial = new Material(depthSh) { name = "HouseWallDepthOcclusionMat" };
            }
            if (propMaterial == null)
            {
                Shader sh = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Sprites/Default");
                propMaterial = new Material(sh) { name = "HousePropProxyMat" };
                propMaterial.color = new Color(0.28f, 0.24f, 0.22f, 0.72f);
            }
        }

        private void ReleaseGeometry()
        {
            for (int i = 0; i < wallObjects.Count; i++) if (wallObjects[i] != null) DestroyObj(wallObjects[i]);
            for (int i = 0; i < slabObjects.Count; i++) if (slabObjects[i] != null) DestroyObj(slabObjects[i]);
            for (int i = 0; i < propPool.Count; i++) if (propPool[i] != null) propPool[i].SetActive(false);
            for (int i = 0; i < ownedMeshes.Count; i++) if (ownedMeshes[i] != null) DestroyObj(ownedMeshes[i]);
            wallObjects.Clear();
            slabObjects.Clear();
            ownedMeshes.Clear();
            ClearFalseDoorways();
        }

        private void ClearFalseDoorways()
        {
            for (int i = 0; i < falseDoorObjects.Count; i++) if (falseDoorObjects[i] != null) DestroyObj(falseDoorObjects[i]);
            for (int i = 0; i < falseDoorMeshes.Count; i++) if (falseDoorMeshes[i] != null) DestroyObj(falseDoorMeshes[i]);
            falseDoorObjects.Clear();
            falseDoorMeshes.Clear();
        }

        private void RebuildGeometry()
        {
            EnsureMaterialsAndRoot();
            ReleaseGeometry();
            if (currentPlan == null) return;

            // TvThermalBudget.DirectorTier: 0 = severe throttle (coarser mesh), 3 = coolest (finest mesh).
            int tier = tracker != null ? tracker.DirectorTier : 3;
            float subdiv = tier <= 1 ? 0.85f : HouseMeshBuilder.DefaultSubdivMeters;

            for (int i = 0; i < currentPlan.walls.Count; i++)
            {
                var w = currentPlan.walls[i];
                Mesh m = HouseMeshBuilder.BuildWallMesh(w, subdiv);
                if (m.vertexCount == 0) { DestroyObj(m); continue; }
                ownedMeshes.Add(m);
                wallObjects.Add(CreateMeshChild("Wall_" + w.wallIndex, m, wallMaterial, addDepthOcclusion: true));
            }

            for (int i = 0; i < currentPlan.rooms.Count; i++)
            {
                var r = currentPlan.rooms[i];
                Mesh floor = HouseMeshBuilder.BuildFloorMesh(r);
                if (floor.vertexCount >= 3)
                {
                    ownedMeshes.Add(floor);
                    slabObjects.Add(CreateMeshChild("Floor_" + r.id, floor, wallMaterial));
                }
                else DestroyObj(floor);

                Mesh ceil = HouseMeshBuilder.BuildCeilingMesh(r);
                if (ceil.vertexCount >= 3)
                {
                    ownedMeshes.Add(ceil);
                    slabObjects.Add(CreateMeshChild("Ceiling_" + r.id, ceil, wallMaterial));
                }
                else DestroyObj(ceil);
            }

            RebuildFalseDoorways();
            RebuildProps();
            UpdateShaderParams();
        }

        private void RebuildFalseDoorways()
        {
            ClearFalseDoorways();
            if (currentPlan == null) return;
            EnsureMaterialsAndRoot();

            for (int i = 0; i < currentPlan.portals.Count; i++)
            {
                var p = currentPlan.portals[i];
                bool shouldSeal = p.sealedFalseDoorway || (falseDoorSealed && !string.IsNullOrEmpty(sealedPortalId) && p.portalId == sealedPortalId);
                if (!shouldSeal) continue;
                Mesh m = HouseMeshBuilder.BuildFalseDoorwayMesh(p, 0f);
                falseDoorMeshes.Add(m);
                falseDoorObjects.Add(CreateMeshChild("FalseDoor_" + p.portalId, m, wallMaterial, addDepthOcclusion: true));
            }
        }

        private void RebuildProps()
        {
            for (int i = 0; i < propPool.Count; i++) if (propPool[i] != null) propPool[i].SetActive(false);
            if (currentPlan == null || currentPlacements.Count == 0) return;

            int activeIdx = 0;
            for (int i = 0; i < currentPlacements.Count; i++)
            {
                var pl = currentPlacements[i];
                if (pl == null) continue;
                if (pl.propRole == "false_doorway" && !string.IsNullOrEmpty(pl.portalId) && falseDoorObjects.Count > 0) continue;
                if (!HousePlacementRules.ValidatePlacement(currentPlan, pl, currentPlacements, out _)) continue;

                if (activeIdx >= propPool.Count)
                {
                    var cube = GameObject.CreatePrimitive(PrimitiveType.Cube);
                    cube.layer = 2;
                    var col = cube.GetComponent<Collider>();
                    if (col != null) DestroyObj(col);
                    var mr = cube.GetComponent<MeshRenderer>();
                    if (mr != null)
                    {
                        mr.sharedMaterial = propMaterial;
                        mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                        mr.receiveShadows = false;
                    }
                    cube.transform.SetParent(houseRoot.transform, false);
                    propPool.Add(cube);
                }

                var go = propPool[activeIdx++];
                go.name = "Prop_" + pl.propRole + "_" + i;
                HousePlacementRules.ResolvePlacementWorldPose(pl, Matrix4x4.identity, out Vector3 localPos, out Quaternion localRot);
                float h = Mathf.Max(0.08f, pl.dimensions.y);
                if (pl.ruleType == "floor_against_wall" || (pl.propRole == "false_doorway" && pl.ruleType == "doorway_threshold"))
                    localPos.y += h * 0.5f;
                go.transform.localPosition = localPos;
                go.transform.localRotation = localRot;
                go.transform.localScale = new Vector3(
                    Mathf.Max(0.08f, pl.dimensions.x),
                    h,
                    Mathf.Max(0.03f, pl.dimensions.z));
                go.SetActive(true);
            }
        }

        private GameObject CreateMeshChild(string name, Mesh mesh, Material mat, bool addDepthOcclusion = false)
        {
            var go = new GameObject(name);
            go.layer = 2;
            go.transform.SetParent(houseRoot.transform, false);
            var mf = go.AddComponent<MeshFilter>();
            mf.sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            mr.receiveShadows = false;
            if (addDepthOcclusion && depthOcclusionMaterial != null)
            {
                var depthGo = new GameObject(name + "_Depth");
                depthGo.layer = 2;
                depthGo.transform.SetParent(go.transform, false);
                var dmf = depthGo.AddComponent<MeshFilter>();
                dmf.sharedMesh = mesh;
                var dmr = depthGo.AddComponent<MeshRenderer>();
                dmr.sharedMaterial = depthOcclusionMaterial;
                dmr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                dmr.receiveShadows = false;
            }
            return go;
        }

        private void CancelStyleLoad()
        {
            styleLoadSeq += 1;
            if (activeLoad != null)
            {
                activeLoad.Cancel(this);
                activeLoad = null;
            }
            activeRequestStyleId = null;
            activeRequestUrl = null;
        }

        private void RequestStylePack(string styleId, string stylePackUrl)
        {
            var meta = HouseStyleLoader.GetMeta(styleId);
            string resolved = HouseStyleLoader.ResolvePackUrl(meta, stylePackUrl, client?.ServerBaseUrl);
            if (IsNetworkPackLoaded(meta.styleId))
            {
                // Cancel any conflicting in-flight download (e.g. B) when reverting back to loaded pack A.
                if (activeLoad != null) CancelStyleLoad();
                return;
            }
            if (activeLoad != null && activeRequestStyleId == meta.styleId && activeRequestUrl == resolved) return;

            CancelStyleLoad();
            int mySeq = ++styleLoadSeq;
            activeRequestStyleId = meta.styleId;
            activeRequestUrl = resolved;
            activeLoad = HouseStyleLoader.LoadStylePack(this, meta.styleId, stylePackUrl, client?.ServerBaseUrl, pack =>
            {
                if (this == null || mySeq != styleLoadSeq || meta.styleId != currentStyleId)
                {
                    pack?.Dispose();
                    return;
                }
                activeLoad = null;
                activeRequestStyleId = null;
                activeRequestUrl = null;
                if (activePack != null) activePack.Dispose();
                activePack = pack;
                activePackIsProcedural = !pack.fromNetwork;
                EnsureMaterialsAndRoot();
                wallMaterial.SetTexture(AlbedoId, pack.albedo);
                wallMaterial.SetTexture(NormalId, pack.normal);
                wallMaterial.SetTexture(RmaId, pack.rma);
                wallMaterial.SetTexture(DecayId, pack.decay);
                wallMaterial.SetTexture(TrimId, pack.trim);
                UpdateShaderParams();
            });
        }

        private bool IsNetworkPackLoaded(string styleId) =>
            activePack != null && !activePackIsProcedural && activePack.meta != null && activePack.meta.styleId == styleId;

        public static string ResolveAmbianceClip(string ambId)
        {
            if (string.IsNullOrEmpty(ambId)) return "step-wood";
            if (ambId.Contains("whisper") || ambId == "amb_042" || ambId == "R038") return "whisper";
            if (ambId.Contains("knock") || ambId == "R027") return "knock";
            if (ambId == "amb_077") return "step-heavy";
            if (ambId.Contains("door")) return "door-slam";
            if (ambId.Contains("creak") || ambId == "amb_104") return "creak";
            if (ambId.Contains("scrape") || ambId == "amb_019" || ambId == "R106") return "scrape";
            if (ambId.Contains("frost") || ambId.Contains("breath") || ambId == "amb_133" || ambId == "R133") return "breath-scared";
            if (ambId == "amb_152" || ambId == "R040" || ambId == "R046") return "glass-tick";
            if (ambId.Contains("static") || ambId == "R042") return "mon-click";
            if (ambId.Contains("drip") || ambId.Contains("pipe") || ambId.Contains("water")) return "drip";
            return "step-wood";
        }

        private void UpdateShaderParams()
        {
            if (wallMaterial == null) return;
            var meta = activePack?.meta ?? HouseStyleLoader.GetMeta(currentStyleId);
            // TvThermalBudget.DirectorTier: 0 = severe throttle (skip breathing/sagging), 3 = coolest.
            int tier = tracker != null ? tracker.DirectorTier : 3;
            bool skipBreathe = tier <= 0 || (ambientMixer != null && ambientMixer.KidMode);
            float breatheAmp = skipBreathe ? 0f : meta.vertexBreatheAmp;
            float breatheMult = skipBreathe ? 0f : targetBreatheMult;
            float ceilH = currentPlan != null ? currentPlan.ceilingHeightMeters : 2.6f;
            wallMaterial.SetFloat(TilingId, meta.tilingMeters);
            wallMaterial.SetFloat(IntensityId, currentIntensity);
            wallMaterial.SetFloat(WetnessId, Mathf.Clamp01(meta.wetnessSmoothness + targetWetnessBonus));
            wallMaterial.SetFloat(BreatheAmpId, breatheAmp);
            wallMaterial.SetFloat(BreatheMultId, breatheMult);
            wallMaterial.SetColor(TintId, meta.ambientTint);
            wallMaterial.SetFloat(CeilId, ceilH);
            if (depthOcclusionMaterial != null)
            {
                depthOcclusionMaterial.SetFloat(IntensityId, currentIntensity);
                depthOcclusionMaterial.SetFloat(BreatheAmpId, breatheAmp);
                depthOcclusionMaterial.SetFloat(BreatheMultId, breatheMult);
                depthOcclusionMaterial.SetFloat(CeilId, ceilH);
            }
        }

        private void ApplyScars(List<PermanentScarDto> scars)
        {
            if (roomScars == null || currentPlan == null || scars == null || scars.Count == 0) return;
            EnsureMaterialsAndRoot();
            bool kid = ambientMixer != null && ambientMixer.KidMode;
            for (int i = 0; i < scars.Count; i++)
            {
                var sc = scars[i];
                if (sc == null || sc.wallIndex < 0 || sc.wallIndex >= currentPlan.walls.Count) continue;
                var kind = RoomScars.MapHiveScarKind(sc.decalType);
                if (kid && (kind == RoomScarKind.ClawMarksBehindPlayer || kind == RoomScarKind.BurnedSilhouetteShadow)) continue;
                var wall = currentPlan.walls[sc.wallIndex];
                if (!HouseMeshBuilder.TryWallLocalToUnityRoom(wall, sc.localPos, out Vector3 roomPos, out Vector3 roomInward)) continue;
                // Parent permanent scars to HouseRoot in room-local space so they move seamlessly with drift corrections.
                roomScars.PlaceScarById(sc.scarId, roomPos, roomInward, kind, sc.scale, houseRoot.transform);
            }
        }

        private void ReapplyAllActiveMonsters()
        {
            if (currentPatch?.monsterPatches == null || currentPatch.monsterPatches.Count == 0)
            {
                ClearAllMonsterMutations();
                return;
            }
            for (int i = 0; i < MonsterBody.Active.Count; i++)
            {
                var m = MonsterBody.Active[i];
                if (m != null) ApplyActivePatchToMonster(m);
            }
        }

        private static void ClearAllMonsterMutations()
        {
            for (int i = 0; i < MonsterBody.Active.Count; i++)
            {
                var m = MonsterBody.Active[i];
                if (m != null) m.ClearHiveMutation();
            }
        }

        private void ApplyActivePatchToMonster(MonsterBody body)
        {
            if (body == null || string.IsNullOrEmpty(body.Key) || body.Key.StartsWith("s-", System.StringComparison.Ordinal)) return;
            if (currentPatch?.monsterPatches == null || currentPatch.monsterPatches.Count == 0)
            {
                body.ClearHiveMutation();
                return;
            }

            MonsterPatchDto match = null;
            for (int i = 0; i < currentPatch.monsterPatches.Count; i++)
            {
                var candidate = currentPatch.monsterPatches[i];
                if (candidate == null) continue;
                if (candidate.monsterId.IndexOf(body.Key, System.StringComparison.OrdinalIgnoreCase) >= 0 || body.StreamId == "boss")
                {
                    match = candidate;
                    break;
                }
            }
            if (match == null)
            {
                body.ClearHiveMutation();
                return;
            }

            bool kid = ambientMixer != null && ambientMixer.KidMode;
            float traitSprint = 0f;
            float traitRecovery = 0f;
            if (!kid && currentPatch.compactedTraits != null)
            {
                for (int i = 0; i < currentPatch.compactedTraits.Count; i++)
                {
                    var tr = currentPatch.compactedTraits[i];
                    if (tr == null) continue;
                    traitSprint += tr.sprintMultDelta;
                    traitRecovery += tr.recoveryDelta;
                }
            }
            traitSprint = Mathf.Clamp(traitSprint, 0f, 0.30f);
            traitRecovery = Mathf.Clamp(traitRecovery, -0.50f, 0f);
            body.ApplyHiveMutation(
                GetAnim(match, "anim_var_posture_hunch", 0f),
                Mathf.Clamp(GetAnim(match, "anim_var_locomotion_sprint", 1f) + traitSprint, 0.7f, 1.6f),
                GetAnim(match, "anim_var_neck_twitch_rate", 0f),
                !kid && match.behaviorFlagsEnable.Contains("persist_headless"),
                !kid && match.behaviorFlagsEnable.Contains("throw_severed_head"),
                match.aggressionCurve,
                Mathf.Clamp(match.recoveryWindowSec + traitRecovery, 0.8f, 4.0f),
                GetAnim(match, "anim_var_head_tilt", 0f),
                GetAnim(match, "anim_var_limb_reach", 0f),
                match.behaviorFlagsEnable.Contains("silent_approach"),
                match.behaviorFlagsEnable.Contains("hunt_flashlight_beam"),
                match.behaviorFlagsEnable.Contains("stalk_behind_gaze"));
        }

        private static bool MatrixMovedSignificantly(Matrix4x4 a, Matrix4x4 b) =>
            Vector3.Distance(a.GetColumn(3), b.GetColumn(3)) > 0.08f ||
            Quaternion.Angle(a.rotation, b.rotation) > 2f;

        private static float GetAnim(MonsterPatchDto p, string key, float fallback)
        {
            if (p.animationOverrides != null && p.animationOverrides.TryGetValue(key, out float v)) return v;
            return fallback;
        }

        private static void DestroyObj(Object obj)
        {
            if (obj == null) return;
            if (Application.isPlaying) Destroy(obj);
            else DestroyImmediate(obj);
        }
    }
}
