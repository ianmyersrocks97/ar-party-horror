using System.Collections.Generic;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// Renders the whole-house AR architecture (walls with opening cutouts, floors, ceilings,
    /// sealed false doorways, and rule-validated architectural props) aligned to RoomLayers.Shown,
    /// and smoothly applies HIVE v4 mutation patches across rounds.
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
        private Material propMaterial;
        private StyleTexturePack activePack;
        private Coroutine loadRoutine;

        private readonly List<GameObject> wallObjects = new List<GameObject>();
        private readonly List<GameObject> slabObjects = new List<GameObject>();
        private readonly List<GameObject> falseDoorObjects = new List<GameObject>();
        private readonly List<GameObject> propPool = new List<GameObject>();
        private readonly List<Mesh> ownedMeshes = new List<Mesh>();

        private HouseFloorPlanData currentPlan;
        private readonly List<HousePlacementDto> currentPlacements = new List<HousePlacementDto>();
        private HiveMutationPatchDto currentPatch;
        private string currentStyleId = "FP_01_CLEAN_DRYWALL";
        private float currentIntensity = 0.15f;
        private float targetIntensity = 0.15f;
        private float targetWetnessBonus;
        private float targetBreatheMult = 1f;
        private bool falseDoorSealed;
        private bool fetchingHouse;
        private string fetchedFrameId;
        private float nextMaterialTick;

        public HouseFloorPlanData CurrentPlan => currentPlan;
        public HiveMutationPatchDto CurrentPatch => currentPatch;
        public string CurrentStyleId => currentStyleId;
        public float CurrentIntensity => currentIntensity;

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomScars scars, AmbientLaneMixer mixer)
        {
            if (client != null) client.HiveMutationReceived -= OnHiveMutationReceived;
            client = c;
            tracker = t;
            roomScars = scars;
            ambientMixer = mixer;
            if (client != null) client.HiveMutationReceived += OnHiveMutationReceived;
        }

        private void OnDestroy()
        {
            if (client != null) client.HiveMutationReceived -= OnHiveMutationReceived;
            ClearHouse();
            if (activePack != null) { activePack.Dispose(); activePack = null; }
            if (wallMaterial != null) DestroyObj(wallMaterial);
            if (propMaterial != null) DestroyObj(propMaterial);
        }

        public void OnRoomPackageReady(string frameId)
        {
            if (string.IsNullOrEmpty(frameId) || fetchingHouse || frameId == fetchedFrameId) return;
            if (client == null) return;
            fetchingHouse = true;
            client.FetchHousePlan((code, json) =>
            {
                fetchingHouse = false;
                if (code != 200 || string.IsNullOrWhiteSpace(json)) return;
                fetchedFrameId = frameId;
                ApplyHouseJson(json);
            });
        }

        public void ClearHouse()
        {
            fetchedFrameId = null;
            fetchingHouse = false;
            currentPlan = null;
            currentPlacements.Clear();
            currentPatch = null;
            falseDoorSealed = false;
            ReleaseGeometry();
            if (houseRoot != null) houseRoot.SetActive(false);
        }

        public bool ApplyHouseJson(string json)
        {
            var resp = HouseFloorPlan.ParseHouseResponse(json);
            if (resp == null || resp.plan == null) return false;
            currentPlan = resp.plan;
            currentPlacements.Clear();
            if (resp.placements != null) currentPlacements.AddRange(resp.placements);
            currentStyleId = string.IsNullOrEmpty(resp.activeStyleId) ? "FP_01_CLEAN_DRYWALL" : resp.activeStyleId;

            if (tracker != null) tracker.Zones.ImportFromHouse(currentPlan);
            RebuildGeometry();
            RequestStylePack(currentStyleId, null);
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
            currentPatch = patch;

            bool kid = ambientMixer != null && ambientMixer.KidMode;
            var wm = patch.wallMutation;
            targetIntensity = Mathf.Clamp(wm.hauntIntensity, 0f, kid ? 0.35f : 1f);
            targetWetnessBonus = kid ? 0f : wm.wetnessBonus;
            targetBreatheMult = kid ? 1f : wm.vertexBreatheMultiplier;

            if (!string.IsNullOrEmpty(wm.activeStyleId) && wm.activeStyleId != currentStyleId)
            {
                currentStyleId = wm.activeStyleId;
                RequestStylePack(currentStyleId, wm.stylePackUrl);
            }
            else if (activePack == null)
            {
                RequestStylePack(currentStyleId, wm.stylePackUrl);
            }

            if (wm.sealFalseDoorway != falseDoorSealed)
            {
                falseDoorSealed = wm.sealFalseDoorway;
                RebuildFalseDoorways();
            }

            ApplyScars(wm.permanentScars);
            ApplyMonsterPatches(patch.monsterPatches, kid);
            UpdateShaderParams();
            return true;
        }

        private void LateUpdate()
        {
            if (houseRoot == null || currentPlan == null) return;

            bool aligned = tracker != null && tracker.LocalFrame != null && tracker.HasAlignment;
            bool paused = client != null && (client.Stopped || client.HostPaused);
            bool visible = aligned && !paused;
            if (houseRoot.activeSelf != visible) houseRoot.SetActive(visible);
            if (!visible) return;

            Matrix4x4 shown = tracker.Layers.Shown;
            houseRoot.transform.SetPositionAndRotation(shown.GetColumn(3), shown.rotation);

            float dt = Mathf.Min(Time.unscaledDeltaTime, 0.1f);
            bool kid = ambientMixer != null && ambientMixer.KidMode;
            float clampedTarget = kid ? Mathf.Min(targetIntensity, 0.35f) : targetIntensity;
            if (!Mathf.Approximately(currentIntensity, clampedTarget))
            {
                currentIntensity = Mathf.MoveTowards(currentIntensity, clampedTarget, dt * 0.65f);
            }

            int tier = tracker != null ? tracker.DirectorTier : 0;
            float minInterval = tier >= 2 ? 0.25f : 0.05f;
            if (Time.unscaledTime >= nextMaterialTick)
            {
                nextMaterialTick = Time.unscaledTime + minInterval;
                UpdateShaderParams();
            }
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
            for (int i = 0; i < falseDoorObjects.Count; i++) if (falseDoorObjects[i] != null) DestroyObj(falseDoorObjects[i]);
            for (int i = 0; i < propPool.Count; i++) if (propPool[i] != null) propPool[i].SetActive(false);
            for (int i = 0; i < ownedMeshes.Count; i++) if (ownedMeshes[i] != null) DestroyObj(ownedMeshes[i]);
            wallObjects.Clear();
            slabObjects.Clear();
            falseDoorObjects.Clear();
            ownedMeshes.Clear();
        }

        private void RebuildGeometry()
        {
            EnsureMaterialsAndRoot();
            ReleaseGeometry();
            if (currentPlan == null) return;

            int tier = tracker != null ? tracker.DirectorTier : 0;
            float subdiv = tier >= 2 ? 0.85f : HouseMeshBuilder.DefaultSubdivMeters;

            for (int i = 0; i < currentPlan.walls.Count; i++)
            {
                var w = currentPlan.walls[i];
                Mesh m = HouseMeshBuilder.BuildWallMesh(w, subdiv);
                if (m.vertexCount == 0) { DestroyObj(m); continue; }
                ownedMeshes.Add(m);
                var go = CreateMeshChild("Wall_" + w.wallIndex, m, wallMaterial);
                wallObjects.Add(go);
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
            for (int i = 0; i < falseDoorObjects.Count; i++) if (falseDoorObjects[i] != null) DestroyObj(falseDoorObjects[i]);
            falseDoorObjects.Clear();
            if (currentPlan == null) return;
            EnsureMaterialsAndRoot();

            for (int i = 0; i < currentPlan.portals.Count; i++)
            {
                var p = currentPlan.portals[i];
                if (!p.sealedFalseDoorway && !falseDoorSealed) continue;
                Mesh m = HouseMeshBuilder.BuildFalseDoorwayMesh(p, 0f);
                ownedMeshes.Add(m);
                falseDoorObjects.Add(CreateMeshChild("FalseDoor_" + p.portalId, m, wallMaterial));
                if (!p.sealedFalseDoorway) break;
            }
        }

        private void RebuildProps()
        {
            for (int i = 0; i < propPool.Count; i++) if (propPool[i] != null) propPool[i].SetActive(false);
            if (currentPlacements.Count == 0) return;

            for (int i = 0; i < currentPlacements.Count; i++)
            {
                var pl = currentPlacements[i];
                if (pl == null) continue;
                if (i >= propPool.Count)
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

                var go = propPool[i];
                go.name = "Prop_" + pl.propRole + "_" + i;
                HousePlacementRules.ResolvePlacementWorldPose(pl, Matrix4x4.identity, out Vector3 localPos, out Quaternion localRot);
                go.transform.localPosition = localPos;
                go.transform.localRotation = localRot;
                go.transform.localScale = new Vector3(
                    Mathf.Max(0.08f, pl.dimensions.x),
                    Mathf.Max(0.08f, pl.dimensions.y),
                    Mathf.Max(0.03f, pl.dimensions.z));
                go.SetActive(true);
            }
        }

        private GameObject CreateMeshChild(string name, Mesh mesh, Material mat)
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
            return go;
        }

        private void RequestStylePack(string styleId, string stylePackUrl)
        {
            if (loadRoutine != null) { StopCoroutine(loadRoutine); loadRoutine = null; }
            loadRoutine = HouseStyleLoader.LoadStylePack(this, styleId, stylePackUrl, pack =>
            {
                loadRoutine = null;
                if (this == null) { pack?.Dispose(); return; }
                if (activePack != null) activePack.Dispose();
                activePack = pack;
                EnsureMaterialsAndRoot();
                wallMaterial.SetTexture(AlbedoId, pack.albedo);
                wallMaterial.SetTexture(NormalId, pack.normal);
                wallMaterial.SetTexture(RmaId, pack.rma);
                wallMaterial.SetTexture(DecayId, pack.decay);
                wallMaterial.SetTexture(TrimId, pack.trim);
                UpdateShaderParams();
            });
        }

        private void UpdateShaderParams()
        {
            if (wallMaterial == null) return;
            var meta = activePack?.meta ?? HouseStyleLoader.GetMeta(currentStyleId);
            int tier = tracker != null ? tracker.DirectorTier : 0;
            bool skipBreathe = tier >= 3 || (ambientMixer != null && ambientMixer.KidMode);
            wallMaterial.SetFloat(TilingId, meta.tilingMeters);
            wallMaterial.SetFloat(IntensityId, currentIntensity);
            wallMaterial.SetFloat(WetnessId, Mathf.Clamp01(meta.wetnessSmoothness + targetWetnessBonus));
            wallMaterial.SetFloat(BreatheAmpId, skipBreathe ? 0f : meta.vertexBreatheAmp);
            wallMaterial.SetFloat(BreatheMultId, skipBreathe ? 1f : targetBreatheMult);
            wallMaterial.SetColor(TintId, meta.ambientTint);
            wallMaterial.SetFloat(CeilId, currentPlan != null ? currentPlan.ceilingHeightMeters : 2.6f);
        }

        private void ApplyScars(List<PermanentScarDto> scars)
        {
            if (roomScars == null || currentPlan == null || scars == null || scars.Count == 0) return;
            Matrix4x4 arFromRoom = tracker != null && tracker.HasAlignment ? tracker.Layers.Shown : Matrix4x4.identity;
            for (int i = 0; i < scars.Count; i++)
            {
                var sc = scars[i];
                if (sc == null || sc.wallIndex < 0 || sc.wallIndex >= currentPlan.walls.Count) continue;
                var wall = currentPlan.walls[sc.wallIndex];
                if (!HouseMeshBuilder.TryWallLocalToUnityRoom(wall, sc.localPos, out Vector3 roomPos, out Vector3 roomInward)) continue;
                Vector3 worldAt = arFromRoom.MultiplyPoint3x4(roomPos);
                Vector3 worldIn = arFromRoom.MultiplyVector(roomInward).normalized;
                roomScars.PlaceScarById(sc.scarId, worldAt, worldIn, RoomScars.MapHiveScarKind(sc.decalType), sc.scale);
            }
        }

        private static void ApplyMonsterPatches(List<MonsterPatchDto> patches, bool kidMode)
        {
            if (patches == null || patches.Count == 0) return;
            var patch = patches[0];
            if (patch == null) return;
            float hunch = GetAnim(patch, "anim_var_posture_hunch", 0f);
            float sprint = GetAnim(patch, "anim_var_locomotion_sprint", 1f);
            float twitch = GetAnim(patch, "anim_var_neck_twitch_rate", 0f);
            bool headless = !kidMode && patch.behaviorFlagsEnable.Contains("persist_headless");
            bool throwHead = !kidMode && patch.behaviorFlagsEnable.Contains("throw_severed_head");

            for (int i = 0; i < MonsterBody.Active.Count; i++)
            {
                var m = MonsterBody.Active[i];
                if (m != null) m.ApplyHiveMutation(hunch, sprint, twitch, headless, throwHead);
            }
        }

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
