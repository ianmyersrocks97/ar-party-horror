using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    [Serializable]
    public sealed class WallOpeningDto
    {
        public string kind = "doorway";
        public float offsetAlong;
        public float width = 0.9f;
        public float bottomY;
        public float topY = 2.1f;
    }

    [Serializable]
    public sealed class HouseWallDto
    {
        public int wallIndex;
        public int roomId;
        public Vector2 a;
        public Vector2 b;
        public Vector2 inward = new Vector2(0f, -1f);
        public float bottomY;
        public float topY = 2.6f;
        public float lengthMeters = 1f;
        public List<WallOpeningDto> openings = new List<WallOpeningDto>();
    }

    [Serializable]
    public sealed class HousePortalDto
    {
        public string portalId = "";
        public int fromRoomId;
        public int toRoomId;
        public Vector2 center;
        public Vector2 normal = new Vector2(0f, -1f);
        public float width = 0.9f;
        public float height = 2.1f;
        public bool sealedFalseDoorway;
    }

    [Serializable]
    public sealed class HouseRoomDto
    {
        public int id;
        public string name = "Room";
        public string tag = "living_room";
        public List<Vector2> polygon = new List<Vector2>();
        public float floorY;
        public float ceilingY = 2.6f;
        public float areaSqM;
    }

    [Serializable]
    public sealed class HouseFurnitureDto
    {
        public string id = "";
        public int roomId;
        public string kind = "table";
        public List<Vector2> polygon = new List<Vector2>();
        public float topY = 0.75f;
    }

    [Serializable]
    public sealed class HouseFloorPlanData
    {
        public int version = 1;
        public string sessionId = "";
        public string roomId = "";
        public string frameId = "";
        public float ceilingHeightMeters = 2.6f;
        public Vector3 boundsMin;
        public Vector3 boundsMax;
        public List<HouseRoomDto> rooms = new List<HouseRoomDto>();
        public List<HouseWallDto> walls = new List<HouseWallDto>();
        public List<HousePortalDto> portals = new List<HousePortalDto>();
        public List<HouseFurnitureDto> furniture = new List<HouseFurnitureDto>();
    }

    [Serializable]
    public sealed class HousePlacementDto
    {
        public string id = "";
        public string propRole = "painting";
        public string ruleType = "wall_mounted";
        public int roomId;
        public string roomTag = "living_room";
        public int? wallIndex;
        public string portalId;
        public Vector3 position;
        public Vector3 inward = new Vector3(0f, 0f, -1f);
        public Vector3 dimensions = new Vector3(0.5f, 0.5f, 0.1f);
        public float score;
        public List<string> ruleTrace = new List<string>();
    }

    [Serializable]
    public sealed class PermanentScarDto
    {
        public string scarId = "";
        public int wallIndex;
        public int? roomId;
        public Vector3 localPos;
        public string decalType = "black_mold_bloom";
        public float scale = 1f;
    }

    [Serializable]
    public sealed class CompactedTraitDto
    {
        public string traitId = "";
        public string label = "";
        public float sprintMultDelta;
        public float recoveryDelta;
        public float hauntIntensityDelta;
    }

    [Serializable]
    public sealed class MidRoundPreviewDto
    {
        public string id = "";
        public string name = "";
        public string filterTag = "";
        public string scarWritten = "";
        public string summary = "";
    }

    [Serializable]
    public sealed class PuzzleChainDto
    {
        public string puzzleId = "";
        public List<string> inputTags = new List<string>();
        public List<string> filterTags = new List<string>();
        public string outputTag = "";
        public string fallback2dPrompt = "";
        public bool uniqueSolutionVerified;
    }

    [Serializable]
    public sealed class WallMutationPatchDto
    {
        public int roundNumber = 1;
        public string activeStyleId = "FP_01_CLEAN_DRYWALL";
        public string stylePackUrl = "";
        public float hauntIntensity = 0.15f;
        public string ambId = "";
        public string triggeredRuleId;
        public float vertexBreatheMultiplier = 1f;
        public float wetnessBonus;
        public bool sealFalseDoorway;
        public string sealedPortalId;
        public List<PermanentScarDto> permanentScars = new List<PermanentScarDto>();
    }

    [Serializable]
    public sealed class MonsterPatchDto
    {
        public string monsterId = "";
        public List<string> behaviorFlagsEnable = new List<string>();
        public Dictionary<string, float> animationOverrides = new Dictionary<string, float>();
        public float aggressionCurve = 1f;
        public float recoveryWindowSec = 1.8f;
    }

    [Serializable]
    public sealed class AmbiancePatchDto
    {
        public string ambId = "";
        public float intensity = 0.5f;
        public string triggerAnchor = "darkest_corner";
    }

    [Serializable]
    public sealed class FairnessContractDto
    {
        public string discoverableTell = "";
        public string counterPlay = "";
    }

    [Serializable]
    public sealed class HiveMutationPatchDto
    {
        public int roundTarget = 1;
        public string mutationKey = "";
        public string source = "deterministic";
        public string adaptationBand = "learning";
        public string triggeredNodeId;
        public float triggeredMasteryScore;
        public string mutationSummary = "";
        public FairnessContractDto fairnessContract;
        public List<MonsterPatchDto> monsterPatches = new List<MonsterPatchDto>();
        public List<AmbiancePatchDto> houseAmbiancePatches = new List<AmbiancePatchDto>();
        public string grimoireHint = "";
        public WallMutationPatchDto wallMutation = new WallMutationPatchDto();
        public string dossierSummary = "";
        public string hardwareTier = "low";
        public string modelUsed;
        public int runEpoch = 1;
        public List<string> activeMechanics = new List<string>();
        public string activeHazard;
        public List<CompactedTraitDto> compactedTraits = new List<CompactedTraitDto>();
        public MidRoundPreviewDto nextRoundPreview;
        public PuzzleChainDto puzzleChain;
    }

    [Serializable]
    public sealed class HouseResponseDto
    {
        public HouseFloorPlanData plan;
        public List<HousePlacementDto> placements = new List<HousePlacementDto>();
        public string activeStyleId = "FP_01_CLEAN_DRYWALL";
        public string votedStyleId;
        public List<PermanentScarDto> scars = new List<PermanentScarDto>();
        public int runRound = 1;
        public HiveMutationPatchDto activePatch;
    }

    /// <summary>
    /// Coordinate conversion boundary (PC right-handed +X right, +Y up, -Z into room;
    /// Unity left-handed +X right, +Y up, +Z into room) and defensive DTO parsers.
    /// </summary>
    public static class HouseFloorPlan
    {
        public static Vector3 RoomRhToUnityLh(Vector3 rh) => new Vector3(rh.x, rh.y, -rh.z);
        public static Vector2 RoomRhToUnityLhXZ(Vector2 rh) => new Vector2(rh.x, -rh.y);
        public static Vector2 UnityLhToRoomRhXZ(Vector2 lh) => new Vector2(lh.x, -lh.y);

        public static HouseResponseDto ParseHouseResponse(string json)
        {
            if (string.IsNullOrWhiteSpace(json)) return null;
            try
            {
                var root = JObject.Parse(json);
                var planObj = root["plan"] as JObject;
                if (planObj == null) return null;

                var resp = new HouseResponseDto
                {
                    plan = ParsePlan(planObj),
                    activeStyleId = Str(root["activeStyleId"], "FP_01_CLEAN_DRYWALL"),
                    votedStyleId = Str(root["votedStyleId"], null),
                    runRound = Math.Max(1, Int(root["runRound"], 1)),
                };
                if (resp.plan == null || resp.plan.rooms.Count == 0) return null;

                if (root["placements"] is JArray plArr)
                {
                    foreach (var tok in plArr)
                    {
                        var pl = ParsePlacement(tok as JObject);
                        if (pl != null) resp.placements.Add(pl);
                    }
                }
                if (root["scars"] is JArray scArr)
                {
                    foreach (var tok in scArr)
                    {
                        var sc = ParseScar(tok as JObject);
                        if (sc != null) resp.scars.Add(sc);
                    }
                }
                if (root["activePatch"] is JObject apObj)
                {
                    resp.activePatch = ParseMutationPatch(apObj.ToString(Newtonsoft.Json.Formatting.None));
                }
                return resp;
            }
            catch (Exception)
            {
                return null;
            }
        }

        public static HiveMutationPatchDto ParseMutationPatch(string json)
        {
            if (string.IsNullOrWhiteSpace(json)) return null;
            try
            {
                var root = JObject.Parse(json);
                var wmObj = root["wall_mutation"] as JObject;
                if (wmObj == null) return null;

                var patch = new HiveMutationPatchDto
                {
                    roundTarget = Math.Max(1, Int(root["round_target"], 1)),
                    mutationKey = Str(root["mutation_key"], ""),
                    source = Str(root["source"], "deterministic"),
                    adaptationBand = Str(root["adaptation_band"], "learning"),
                    mutationSummary = Str(root["mutation_summary"], ""),
                    grimoireHint = Str(root["grimoire_hint"], ""),
                    dossierSummary = Str(root["dossier_summary"], ""),
                    hardwareTier = Str(root["hardware_tier"], "low"),
                    modelUsed = Str(root["model_used"], null),
                    wallMutation = new WallMutationPatchDto
                    {
                        roundNumber = Math.Max(1, Int(wmObj["round_number"], 1)),
                        activeStyleId = Str(wmObj["active_style_id"], "FP_01_CLEAN_DRYWALL"),
                        stylePackUrl = Str(wmObj["style_pack_url"], ""),
                        hauntIntensity = Mathf.Clamp01(Float(wmObj["haunt_intensity"], 0.15f)),
                        ambId = Str(wmObj["amb_id"], ""),
                        triggeredRuleId = Str(wmObj["triggered_rule_id"], null),
                        vertexBreatheMultiplier = Mathf.Clamp(Float(wmObj["vertex_breathe_multiplier"], 1f), 0.5f, 3f),
                        wetnessBonus = Mathf.Clamp(Float(wmObj["wetness_bonus"], 0f), 0f, 0.6f),
                        sealFalseDoorway = Bool(wmObj["seal_false_doorway"]),
                        sealedPortalId = Str(wmObj["sealed_portal_id"], null),
                    },
                };

                if (root["triggered_by_mastery"] is JObject trigObj)
                {
                    patch.triggeredNodeId = Str(trigObj["node_id"], null);
                    patch.triggeredMasteryScore = Mathf.Clamp01(Float(trigObj["mastery_score"], 0f));
                }

                if (root["fairness_contract"] is JObject fcObj)
                {
                    string tell = Str(fcObj["discoverable_tell"], "");
                    string counter = Str(fcObj["counter_play"], "");
                    if (!string.IsNullOrEmpty(tell) || !string.IsNullOrEmpty(counter))
                    {
                        patch.fairnessContract = new FairnessContractDto
                        {
                            discoverableTell = tell,
                            counterPlay = counter,
                        };
                    }
                }

                if (wmObj["permanent_scars"] is JArray scArr)
                {
                    foreach (var tok in scArr)
                    {
                        var sc = ParseScar(tok as JObject);
                        if (sc != null) patch.wallMutation.permanentScars.Add(sc);
                    }
                }

                if (root["monster_patches"] is JArray mpArr)
                {
                    foreach (var tok in mpArr)
                    {
                        if (!(tok is JObject mo)) continue;
                        var mp = new MonsterPatchDto
                        {
                            monsterId = Str(mo["monster_id"], ""),
                        };
                        if (mo["behavior_flags_enable"] is JArray flArr)
                        {
                            foreach (var f in flArr)
                            {
                                string s = Str(f, null);
                                if (!string.IsNullOrEmpty(s)) mp.behaviorFlagsEnable.Add(s);
                            }
                        }
                        if (mo["animation_overrides"] is JObject aoObj)
                        {
                            foreach (var prop in aoObj.Properties())
                            {
                                float val = Float(prop.Value, 0f);
                                mp.animationOverrides[prop.Name] = val;
                            }
                        }
                        if (mo["stat_modifiers"] is JObject smObj)
                        {
                            mp.aggressionCurve = Mathf.Clamp(Float(smObj["aggression_curve"], 1f), 0.7f, 1.6f);
                            mp.recoveryWindowSec = Mathf.Clamp(Float(smObj["recovery_window_sec"], 1.8f), 0.8f, 4.0f);
                        }
                        patch.monsterPatches.Add(mp);
                    }
                }

                if (root["house_ambiance_patches"] is JArray apArr)
                {
                    foreach (var tok in apArr)
                    {
                        if (!(tok is JObject ao)) continue;
                        patch.houseAmbiancePatches.Add(new AmbiancePatchDto
                        {
                            ambId = Str(ao["amb_id"], ""),
                            intensity = Mathf.Clamp01(Float(ao["intensity"], 0.5f)),
                            triggerAnchor = Str(ao["trigger_anchor"], "darkest_corner"),
                        });
                    }
                }

                patch.runEpoch = Math.Max(1, Int(root["run_epoch"], 1));
                patch.activeHazard = Str(root["active_hazard"], null);
                if (root["active_mechanics"] is JArray mechArr)
                {
                    foreach (var m in mechArr)
                    {
                        string s = Str(m, null);
                        if (!string.IsNullOrEmpty(s) && patch.activeMechanics.Count < 2) patch.activeMechanics.Add(s);
                    }
                }
                if (root["compacted_traits"] is JArray trArr)
                {
                    foreach (var tok in trArr)
                    {
                        if (!(tok is JObject to) || patch.compactedTraits.Count >= 6) continue;
                        string tid = Str(to["trait_id"], null);
                        if (string.IsNullOrEmpty(tid)) continue;
                        patch.compactedTraits.Add(new CompactedTraitDto
                        {
                            traitId = tid,
                            label = Str(to["label"], tid),
                            sprintMultDelta = Mathf.Clamp(Float(to["sprint_mult_delta"], 0f), 0f, 0.12f),
                            recoveryDelta = Mathf.Clamp(Float(to["recovery_delta"], 0f), -0.2f, 0f),
                            hauntIntensityDelta = Mathf.Clamp(Float(to["haunt_intensity_delta"], 0f), 0f, 0.06f),
                        });
                    }
                }
                if (root["next_round_preview"] is JObject prevObj)
                {
                    string pid = Str(prevObj["id"], null);
                    if (!string.IsNullOrEmpty(pid))
                    {
                        patch.nextRoundPreview = new MidRoundPreviewDto
                        {
                            id = pid,
                            name = Str(prevObj["name"], pid),
                            filterTag = Str(prevObj["filter_tag"], ""),
                            scarWritten = Str(prevObj["scar_written"], ""),
                            summary = Str(prevObj["summary"], ""),
                        };
                    }
                }
                if (root["puzzle_chain"] is JObject pzObj)
                {
                    string pzId = Str(pzObj["puzzle_id"], null);
                    if (!string.IsNullOrEmpty(pzId))
                    {
                        var pz = new PuzzleChainDto
                        {
                            puzzleId = pzId,
                            outputTag = Str(pzObj["output_tag"], ""),
                            fallback2dPrompt = Str(pzObj["fallback_2d_prompt"], ""),
                            uniqueSolutionVerified = Bool(pzObj["unique_solution_verified"]),
                        };
                        if (pzObj["input_tags"] is JArray inArr)
                            foreach (var t in inArr) { string s = Str(t, null); if (!string.IsNullOrEmpty(s)) pz.inputTags.Add(s); }
                        if (pzObj["filter_tags"] is JArray fiArr)
                            foreach (var t in fiArr) { string s = Str(t, null); if (!string.IsNullOrEmpty(s)) pz.filterTags.Add(s); }
                        patch.puzzleChain = pz;
                    }
                }

                return patch;
            }
            catch (Exception)
            {
                return null;
            }
        }

        private static HouseFloorPlanData ParsePlan(JObject o)
        {
            var boundsObj = o["bounds"] as JObject;
            var plan = new HouseFloorPlanData
            {
                version = Int(o["version"], 1),
                sessionId = Str(o["sessionId"], ""),
                roomId = Str(o["roomId"], ""),
                frameId = Str(o["frameId"], ""),
                ceilingHeightMeters = Mathf.Clamp(Float(o["ceilingHeightMeters"], 2.6f), 1.8f, 5f),
                boundsMin = Vec3(boundsObj?["min"], Vector3.zero),
                boundsMax = Vec3(boundsObj?["max"], new Vector3(4f, 2.6f, 4f)),
            };

            if (o["rooms"] is JArray rArr)
            {
                foreach (var tok in rArr)
                {
                    if (!(tok is JObject ro)) continue;
                    var room = new HouseRoomDto
                    {
                        id = Int(ro["id"], 0),
                        name = Str(ro["name"], "Room"),
                        tag = Str(ro["tag"], "living_room"),
                        floorY = Float(ro["floorY"], 0f),
                        ceilingY = Float(ro["ceilingY"], plan.ceilingHeightMeters),
                        areaSqM = Float(ro["areaSqM"], 0f),
                    };
                    if (ro["polygon"] is JArray polyArr)
                        foreach (var pt in polyArr)
                            room.polygon.Add(Vec2(pt, Vector2.zero));
                    if (room.polygon.Count >= 3) plan.rooms.Add(room);
                }
            }

            if (o["walls"] is JArray wArr)
            {
                foreach (var tok in wArr)
                {
                    if (!(tok is JObject wo)) continue;
                    var wall = new HouseWallDto
                    {
                        wallIndex = Int(wo["wallIndex"], plan.walls.Count),
                        roomId = Int(wo["roomId"], 0),
                        a = Vec2(wo["a"], Vector2.zero),
                        b = Vec2(wo["b"], Vector2.right),
                        inward = Vec2(wo["inward"], new Vector2(0f, -1f)),
                        bottomY = Float(wo["bottomY"], 0f),
                        topY = Float(wo["topY"], plan.ceilingHeightMeters),
                        lengthMeters = Mathf.Max(0.05f, Float(wo["lengthMeters"], 1f)),
                    };
                    if (wo["openings"] is JArray opArr)
                    {
                        foreach (var opTok in opArr)
                        {
                            if (!(opTok is JObject oo)) continue;
                            wall.openings.Add(new WallOpeningDto
                            {
                                kind = Str(oo["kind"], "doorway"),
                                offsetAlong = Float(oo["offsetAlong"], 0.5f),
                                width = Mathf.Max(0.1f, Float(oo["width"], 0.9f)),
                                bottomY = Float(oo["bottomY"], 0f),
                                topY = Float(oo["topY"], 2.1f),
                            });
                        }
                    }
                    plan.walls.Add(wall);
                }
            }

            if (o["portals"] is JArray pArr)
            {
                foreach (var tok in pArr)
                {
                    if (!(tok is JObject po)) continue;
                    plan.portals.Add(new HousePortalDto
                    {
                        portalId = Str(po["portalId"], ""),
                        fromRoomId = Int(po["fromRoomId"], 0),
                        toRoomId = Int(po["toRoomId"], 0),
                        center = Vec2(po["center"], Vector2.zero),
                        normal = Vec2(po["normal"], new Vector2(0f, -1f)),
                        width = Mathf.Clamp(Float(po["width"], 0.9f), 0.4f, 6f),
                        height = Mathf.Clamp(Float(po["height"], 2.1f), 1.5f, 4.5f),
                        sealedFalseDoorway = Bool(po["sealedFalseDoorway"]),
                    });
                }
            }

            if (o["furniture"] is JArray fArr)
            {
                foreach (var tok in fArr)
                {
                    if (!(tok is JObject fo)) continue;
                    var f = new HouseFurnitureDto
                    {
                        id = Str(fo["id"], ""),
                        roomId = Int(fo["roomId"], 0),
                        kind = Str(fo["kind"], "table"),
                        topY = Float(fo["topY"], 0.75f),
                    };
                    if (fo["polygon"] is JArray polyArr)
                        foreach (var pt in polyArr)
                            f.polygon.Add(Vec2(pt, Vector2.zero));
                    if (f.polygon.Count >= 3) plan.furniture.Add(f);
                }
            }

            return plan;
        }

        private static HousePlacementDto ParsePlacement(JObject o)
        {
            if (o == null) return null;
            var p = new HousePlacementDto
            {
                id = Str(o["id"], ""),
                propRole = Str(o["propRole"], "painting"),
                ruleType = Str(o["ruleType"], "wall_mounted"),
                roomId = Int(o["roomId"], 0),
                roomTag = Str(o["roomTag"], "living_room"),
                wallIndex = o["wallIndex"]?.Type == JTokenType.Integer ? (int?)o["wallIndex"].Value<int>() : null,
                portalId = Str(o["portalId"], null),
                position = Vec3(o["position"], Vector3.zero),
                inward = Vec3(o["inward"], new Vector3(0f, 0f, -1f)),
                dimensions = Vec3(o["dimensions"], new Vector3(0.5f, 0.5f, 0.1f)),
                score = Float(o["score"], 0f),
            };
            if (o["ruleTrace"] is JArray trArr)
                foreach (var t in trArr)
                    p.ruleTrace.Add(Str(t, ""));
            return p;
        }

        private static PermanentScarDto ParseScar(JObject o)
        {
            if (o == null) return null;
            string id = Str(o["scar_id"], null);
            if (string.IsNullOrEmpty(id)) return null;
            return new PermanentScarDto
            {
                scarId = id,
                wallIndex = Math.Max(0, Int(o["wall_index"], 0)),
                roomId = o["room_id"]?.Type == JTokenType.Integer ? (int?)o["room_id"].Value<int>() : null,
                localPos = Vec3(o["local_pos"], Vector3.zero),
                decalType = Str(o["decal_type"], "black_mold_bloom"),
                scale = Mathf.Clamp(Float(o["scale"], 1f), 0.4f, 2.5f),
            };
        }

        private static string Str(JToken tok, string fallback) =>
            tok != null && tok.Type == JTokenType.String ? tok.Value<string>() : fallback;

        private static int Int(JToken tok, int fallback) =>
            tok != null && (tok.Type == JTokenType.Integer || tok.Type == JTokenType.Float) ? tok.Value<int>() : fallback;

        private static float Float(JToken tok, float fallback)
        {
            if (tok == null || (tok.Type != JTokenType.Float && tok.Type != JTokenType.Integer)) return fallback;
            float v = tok.Value<float>();
            return float.IsNaN(v) || float.IsInfinity(v) ? fallback : v;
        }

        private static bool Bool(JToken tok) =>
            tok != null && tok.Type == JTokenType.Boolean && tok.Value<bool>();

        private static Vector2 Vec2(JToken tok, Vector2 fallback)
        {
            if (!(tok is JArray arr) || arr.Count < 2) return fallback;
            return new Vector2(Float(arr[0], fallback.x), Float(arr[1], fallback.y));
        }

        private static Vector3 Vec3(JToken tok, Vector3 fallback)
        {
            if (!(tok is JArray arr) || arr.Count < 3) return fallback;
            return new Vector3(Float(arr[0], fallback.x), Float(arr[1], fallback.y), Float(arr[2], fallback.z));
        }
    }
}
