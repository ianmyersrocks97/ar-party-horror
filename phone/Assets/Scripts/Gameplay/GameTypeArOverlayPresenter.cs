using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Visual category for a world-space AR floor ring rendered by <see cref="GameTypeArOverlayPresenter"/>.</summary>
    public enum GameTypeRingKind
    {
        None,
        Lava,
        Gas,
        Trap,
        Relic,
        Safe
    }

    /// <summary>Classified floor ring entry assigned to a room node anchor.</summary>
    [Serializable]
    public struct FloorRingAssignment
    {
        public string nodeId;
        public GameTypeRingKind kind;

        public FloorRingAssignment(string nodeId, GameTypeRingKind kind)
        {
            this.nodeId = nodeId;
            this.kind = kind;
        }
    }

    /// <summary>Snapshot-derived pure-C# view of active game-type rules and spatial floor cues.</summary>
    [Serializable]
    public sealed class GameTypeOverlayView
    {
        public string gameTypeId = "";
        public string gameName = "";
        public bool hasGameType;
        public bool active;
        public bool paused;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;

        public string lightState = "";
        public int lightRemainingMs;

        public List<string> hazardNodes = new List<string>();
        public List<string> lavaNodes = new List<string>();
        public List<string> gasNodes = new List<string>();
        public List<string> trapNodes = new List<string>();
        public List<string> relicNodes = new List<string>();
        public List<string> safeNodes = new List<string>();

        public bool concealed;
        public bool frozen;
        public bool isIt;
        public bool isZombie;
        public bool isGoose;
        public bool inHazard;
        public bool meetingActive;
        public bool anyTeammateFrozen;

        /// <summary>Strictly parsed from <c>you.gameType</c> only; never populated from other players or shared haunt fields.</summary>
        public bool isTraitor;
    }

    /// <summary>
    /// Pure-C# parser, directive builder, and floor-ring classifier for all 11 locked AR game types
    /// (EditMode testable without Unity scene objects or AR hardware).
    /// </summary>
    public static class GameTypeOverlayLogic
    {
        public const string HideAndSeek = "hide_and_seek";
        public const string Sardines = "sardines";
        public const string DuckDuckGoose = "duck_duck_goose";
        public const string FreezeTag = "freeze_tag";
        public const string ZombieLava = "zombie_lava";
        public const string ScavengerHunt = "scavenger_hunt";
        public const string ObstacleTrap = "obstacle_trap";
        public const string SpreadingGas = "spreading_gas";
        public const string Tag = "tag";
        public const string Mafia = "mafia";
        public const string RedLightGreenLight = "red_light_green_light";

        public const int MaxFloorRingSlots = 12;

        public static readonly string[] AllLockedGameTypes =
        {
            HideAndSeek,
            Sardines,
            DuckDuckGoose,
            FreezeTag,
            ZombieLava,
            ScavengerHunt,
            ObstacleTrap,
            SpreadingGas,
            Tag,
            Mafia,
            RedLightGreenLight
        };

        /// <summary>Normalizes a game type identifier to one of the 11 canonical locked IDs, or empty string if unknown.</summary>
        public static string NormalizeGameTypeId(string rawId)
        {
            if (string.IsNullOrWhiteSpace(rawId)) return "";
            string key = rawId.Trim().ToLowerInvariant().Replace('-', '_').Replace(' ', '_');
            switch (key)
            {
                case HideAndSeek:
                case "hideandseek":
                    return HideAndSeek;
                case Sardines:
                    return Sardines;
                case DuckDuckGoose:
                case "duckduckgoose":
                    return DuckDuckGoose;
                case FreezeTag:
                case "freezetag":
                    return FreezeTag;
                case ZombieLava:
                case "zombielava":
                case "floor_is_lava":
                case "lava":
                    return ZombieLava;
                case ScavengerHunt:
                case "scavengerhunt":
                    return ScavengerHunt;
                case ObstacleTrap:
                case "obstacletrap":
                case "trap_course":
                    return ObstacleTrap;
                case SpreadingGas:
                case "spreadinggas":
                case "rising_flood":
                case "flood":
                    return SpreadingGas;
                case Tag:
                    return Tag;
                case Mafia:
                case "traitor":
                case "hidden_traitor":
                    return Mafia;
                case RedLightGreenLight:
                case "redlightgreenlight":
                case "rlgl":
                    return RedLightGreenLight;
                default:
                    return "";
            }
        }

        public static bool IsKnownGameType(string rawId)
        {
            return !string.IsNullOrEmpty(NormalizeGameTypeId(rawId));
        }

        public static string DefaultGameName(string canonicalId)
        {
            switch (canonicalId)
            {
                case HideAndSeek: return "HIDE & SEEK";
                case Sardines: return "SARDINES";
                case DuckDuckGoose: return "DUCK DUCK GOOSE";
                case FreezeTag: return "FREEZE TAG";
                case ZombieLava: return "FLOOR IS LAVA";
                case ScavengerHunt: return "SCAVENGER HUNT";
                case ObstacleTrap: return "TRAP COURSE";
                case SpreadingGas: return "RISING FLOOD";
                case Tag: return "TAG";
                case Mafia: return "MAFIA";
                case RedLightGreenLight: return "RED LIGHT";
                default: return "";
            }
        }

        /// <summary>
        /// Safely parses <c>haunt.gameType</c> / <c>gameTypeState</c> and <c>you.gameType</c> from a snapshot JObject.
        /// Strictly enforces Mafia privacy: <c>isTraitor</c> is read ONLY from <c>you.gameType</c> and never from
        /// shared haunt/player fields. Never throws on null or malformed JSON.
        /// </summary>
        public static GameTypeOverlayView Parse(JObject snap)
        {
            var view = new GameTypeOverlayView();
            if (snap == null) return view;

            var hauntObj = snap["haunt"] as JObject;
            var roundObj = snap["round"] as JObject;
            var youObj = snap["you"] as JObject;
            var youGtObj = youObj != null ? (youObj["gameType"] as JObject ?? youObj["gameTypeState"] as JObject) : null;

            string phase = hauntObj != null ? SafeString(hauntObj["phase"]) : null;
            if (string.IsNullOrEmpty(phase) && roundObj != null) phase = SafeString(roundObj["state"]);
            view.phase = phase ?? "";

            if (youObj != null)
            {
                view.myId = SafeString(youObj["id"]) ?? "";
                view.myNodeId = SafeString(youObj["nodeId"]) ?? "";
                view.downed = SafeBool(youObj["downed"], false);
            }

            // Locate gameType / gameTypeState object (supports string gameType + companion gameTypeState object)
            JObject gtStateObj = null;
            string rawGameTypeId = null;

            if (hauntObj != null)
            {
                JToken gtToken = hauntObj["gameType"];
                if (gtToken is JObject gtObj)
                {
                    gtStateObj = gtObj;
                    rawGameTypeId = FirstNonEmpty(
                        SafeString(gtObj["gameType"]),
                        SafeString(gtObj["id"]),
                        SafeString(gtObj["gameTypeId"]),
                        SafeString(gtObj["type"]),
                        SafeString(gtObj["mode"]));
                }
                else
                {
                    rawGameTypeId = SafeString(gtToken);
                }

                if (hauntObj["gameTypeState"] is JObject hState)
                {
                    if (gtStateObj == null) gtStateObj = hState;
                    if (string.IsNullOrEmpty(rawGameTypeId))
                    {
                        rawGameTypeId = FirstNonEmpty(
                            SafeString(hState["gameType"]),
                            SafeString(hState["id"]),
                            SafeString(hState["gameTypeId"]),
                            SafeString(hState["type"]),
                            SafeString(hState["mode"]));
                    }
                }
            }

            if (gtStateObj == null)
            {
                gtStateObj = snap["gameTypeState"] as JObject ?? snap["gameType"] as JObject;
            }
            if (string.IsNullOrEmpty(rawGameTypeId))
            {
                rawGameTypeId = FirstNonEmpty(
                    SafeString(snap["gameType"]),
                    SafeString(snap["gameTypeId"]),
                    gtStateObj != null ? SafeString(gtStateObj["gameType"]) : null,
                    gtStateObj != null ? SafeString(gtStateObj["id"]) : null,
                    gtStateObj != null ? SafeString(gtStateObj["gameTypeId"]) : null,
                    gtStateObj != null ? SafeString(gtStateObj["type"]) : null,
                    gtStateObj != null ? SafeString(gtStateObj["mode"]) : null,
                    youGtObj != null ? SafeString(youGtObj["gameType"]) : null,
                    youGtObj != null ? SafeString(youGtObj["gameTypeId"]) : null,
                    youGtObj != null ? SafeString(youGtObj["id"]) : null);
            }

            string canonicalId = NormalizeGameTypeId(rawGameTypeId);
            view.gameTypeId = canonicalId;
            view.hasGameType = !string.IsNullOrEmpty(canonicalId);

            string parsedName = null;
            if (hauntObj != null && hauntObj["gameType"] is JObject hGt)
            {
                parsedName = FirstNonEmpty(SafeString(hGt["gameName"]), SafeString(hGt["name"]), SafeString(hGt["label"]));
            }
            if (string.IsNullOrEmpty(parsedName) && gtStateObj != null)
            {
                parsedName = FirstNonEmpty(SafeString(gtStateObj["gameName"]), SafeString(gtStateObj["name"]), SafeString(gtStateObj["label"]));
            }
            view.gameName = !string.IsNullOrEmpty(parsedName) ? parsedName : DefaultGameName(canonicalId);

            // Merge shared state from both haunt.gameType (if object) and haunt.gameTypeState / snap.gameTypeState
            JObject secondaryObj = hauntObj != null ? hauntObj["gameTypeState"] as JObject : null;
            if (secondaryObj == gtStateObj) secondaryObj = null;

            string rawLight = FirstNonEmpty(
                ReadString(gtStateObj, "lightState"),
                ReadString(gtStateObj, "light"),
                ReadString(secondaryObj, "lightState"),
                ReadString(secondaryObj, "light"));
            view.lightState = NormalizeLightState(rawLight);
            view.lightRemainingMs = Math.Max(0, ReadInt(gtStateObj, "lightRemainingMs", ReadInt(secondaryObj, "lightRemainingMs", 0)));

            view.active = ReadBool(gtStateObj, "active", ReadBool(secondaryObj, "active", false));
            view.paused = ReadBool(gtStateObj, "paused", ReadBool(secondaryObj, "paused", false));
            view.meetingActive = ReadBool(gtStateObj, "meetingActive", ReadBool(secondaryObj, "meetingActive", false));

            // Parse node lists (deduplicated)
            ParseNodeList(gtStateObj, "hazardNodes", view.hazardNodes);
            ParseNodeList(secondaryObj, "hazardNodes", view.hazardNodes);

            ParseNodeList(gtStateObj, "lavaNodes", view.lavaNodes);
            ParseNodeList(secondaryObj, "lavaNodes", view.lavaNodes);

            ParseNodeList(gtStateObj, "gasNodes", view.gasNodes);
            ParseNodeList(secondaryObj, "gasNodes", view.gasNodes);
            ParseNodeList(gtStateObj, "floodNodes", view.gasNodes);
            ParseNodeList(secondaryObj, "floodNodes", view.gasNodes);

            ParseNodeList(gtStateObj, "trapNodes", view.trapNodes);
            ParseNodeList(secondaryObj, "trapNodes", view.trapNodes);

            ParseNodeList(gtStateObj, "relicNodes", view.relicNodes);
            ParseNodeList(secondaryObj, "relicNodes", view.relicNodes);
            ParseNodeList(gtStateObj, "clueNodes", view.relicNodes);
            ParseNodeList(secondaryObj, "clueNodes", view.relicNodes);

            ParseNodeList(gtStateObj, "safeNodes", view.safeNodes);
            ParseNodeList(secondaryObj, "safeNodes", view.safeNodes);
            ParseNodeList(gtStateObj, "dryNodes", view.safeNodes);
            ParseNodeList(secondaryObj, "dryNodes", view.safeNodes);

            // Self-scoped status from you.gameType (with safe public fallbacks for non-secret roles)
            view.concealed = ReadBool(youGtObj, "concealed", ReadBool(youObj, "concealed", false));
            view.frozen = ReadBool(youGtObj, "frozen", ReadBool(youObj, "frozen", false));
            view.isIt = ReadBool(youGtObj, "isIt", ReadBool(youObj, "isIt", false));
            view.isZombie = ReadBool(youGtObj, "isZombie", ReadBool(youObj, "isZombie", false));
            view.isGoose = ReadBool(youGtObj, "isGoose", ReadBool(youObj, "isGoose", false));
            view.inHazard = ReadBool(youGtObj, "inHazard", ReadBool(youObj, "inHazard", false));

            if (!string.IsNullOrEmpty(view.myId))
            {
                if (!view.isIt)
                {
                    string itId = FirstNonEmpty(
                        ReadString(gtStateObj, "itPlayerId"),
                        ReadString(gtStateObj, "seekerId"),
                        ReadString(secondaryObj, "itPlayerId"),
                        ReadString(secondaryObj, "seekerId"));
                    if (string.Equals(itId, view.myId, StringComparison.Ordinal)) view.isIt = true;
                }

                if (!view.isGoose)
                {
                    string gooseId = FirstNonEmpty(
                        ReadString(gtStateObj, "gooseTargetId"),
                        ReadString(gtStateObj, "goosePlayerId"),
                        ReadString(secondaryObj, "gooseTargetId"),
                        ReadString(secondaryObj, "goosePlayerId"));
                    if (string.Equals(gooseId, view.myId, StringComparison.Ordinal)) view.isGoose = true;
                }

                if (!view.frozen && (ArrayContainsId(gtStateObj, "frozenPlayerIds", view.myId) ||
                                     ArrayContainsId(gtStateObj, "frozenPlayers", view.myId) ||
                                     ArrayContainsId(secondaryObj, "frozenPlayerIds", view.myId) ||
                                     ArrayContainsId(secondaryObj, "frozenPlayers", view.myId)))
                {
                    view.frozen = true;
                }

                if (!view.isZombie && (ArrayContainsId(gtStateObj, "zombiePlayerIds", view.myId) ||
                                       ArrayContainsId(gtStateObj, "zombiePlayers", view.myId) ||
                                       ArrayContainsId(secondaryObj, "zombiePlayerIds", view.myId) ||
                                       ArrayContainsId(secondaryObj, "zombiePlayers", view.myId)))
                {
                    view.isZombie = true;
                }
            }

            if (!view.inHazard && !string.IsNullOrEmpty(view.myNodeId))
            {
                view.inHazard =
                    ContainsOrdinal(view.lavaNodes, view.myNodeId) ||
                    ContainsOrdinal(view.gasNodes, view.myNodeId) ||
                    ContainsOrdinal(view.trapNodes, view.myNodeId) ||
                    ContainsOrdinal(view.hazardNodes, view.myNodeId);
            }

            // Detect any frozen teammate (public Freeze Tag state only)
            view.anyTeammateFrozen = HasOtherFrozenPlayer(snap["players"] as JArray, gtStateObj, secondaryObj, view.myId);

            // STRICT MAFIA PRIVACY: isTraitor is parsed EXCLUSIVELY from you.gameType.
            // Never inspect haunt.gameType, gameTypeState, or players[] for traitor status.
            if (youGtObj != null)
            {
                bool explicitTraitor = ReadBool(youGtObj, "isTraitor", false);
                string selfRole = SafeString(youGtObj["role"]);
                bool roleTraitor = string.Equals(selfRole, "traitor", StringComparison.OrdinalIgnoreCase) ||
                                   string.Equals(selfRole, "mafia", StringComparison.OrdinalIgnoreCase);
                view.isTraitor = explicitTraitor || roleTraitor;
            }
            else
            {
                view.isTraitor = false;
            }

            return view;
        }

        /// <summary>
        /// Returns a concise, zero-clutter 1-line AR spatial physical cue for the active game type.
        /// Never reveals or broadcasts any other player's traitor status.
        /// </summary>
        public static string BuildHandsFreeDirective(GameTypeOverlayView view)
        {
            if (view == null || !view.hasGameType) return "";
            if (view.downed) return "DOWNED — WAIT FOR TEAMMATE REVIVE";

            switch (view.gameTypeId)
            {
                case RedLightGreenLight:
                    if (string.Equals(view.lightState, "RED", StringComparison.Ordinal))
                    {
                        return "RED LIGHT — HOLD PHONE STILL!";
                    }
                    if (string.Equals(view.lightState, "YELLOW", StringComparison.Ordinal))
                    {
                        return "YELLOW LIGHT — SLOW DOWN NOW";
                    }
                    return "GREEN — MOVE TO OBJECTIVE";

                case SpreadingGas:
                    if (view.inHazard || view.gasNodes.Count > 0 || view.hazardNodes.Count > 0)
                    {
                        return "RISING FLOOD — WALK TO DRY NODE";
                    }
                    return "STAY ON DRY SAFE GROUND";

                case ZombieLava:
                    if (view.isZombie)
                    {
                        return "ZOMBIE — CLOSE IN TO INFECT";
                    }
                    if (view.inHazard || view.lavaNodes.Count > 0 || view.hazardNodes.Count > 0)
                    {
                        return "FLOOR IS LAVA — STEP OFF HAZARD";
                    }
                    return "FLOOR IS LAVA — WATCH YOUR STEP";

                case HideAndSeek:
                    if (view.isIt)
                    {
                        return "SEEKER — SWEEP ROOM TO SPOT HIDERS";
                    }
                    if (view.concealed)
                    {
                        return "CONCEALED — KEEP PHONE STILL";
                    }
                    return "HOLD STILL TO HIDE";

                case Sardines:
                    if (view.isIt)
                    {
                        return "HIDER — HOLD STILL IN COVER";
                    }
                    if (view.concealed)
                    {
                        return "PACKED IN — HOLD STILL TOGETHER";
                    }
                    return "FIND THE HIDER — WALK QUIETLY";

                case FreezeTag:
                    if (view.frozen)
                    {
                        return "FROZEN — HOLD STILL FOR THAW";
                    }
                    if (view.isIt)
                    {
                        return "FREEZER — CLOSE IN TO FREEZE";
                    }
                    return "WALK TO FROZEN TEAMMATE TO THAW";

                case ObstacleTrap:
                    if (view.inHazard)
                    {
                        return "TRAP HAZARD — SIDESTEP CLEAR NOW";
                    }
                    return "SIDESTEP OR CROUCH PAST TRAP";

                case DuckDuckGoose:
                    if (view.isGoose)
                    {
                        return "GOOSE — MOVE FAST TO SAFE NODE";
                    }
                    if (view.isIt)
                    {
                        return "WALK CIRCLE — TAG YOUR GOOSE";
                    }
                    return "HOLD POSITION — READY TO MOVE";

                case ScavengerHunt:
                    if (view.relicNodes.Count > 0)
                    {
                        return "WALK TO GOLD RING — AIM TO COLLECT";
                    }
                    return "SCAN ROOM FOR HIDDEN RELICS";

                case Tag:
                    if (view.isIt)
                    {
                        return "YOU ARE IT — CLOSE IN TO TAG";
                    }
                    return "EVADE IT — KEEP MOVING";

                case Mafia:
                    if (view.meetingActive)
                    {
                        return "MEETING — DISCUSS & VOTE BY VOICE";
                    }
                    if (view.isTraitor)
                    {
                        return "STAY UNSEEN · SABOTAGE ALONE";
                    }
                    return "COMPLETE TASKS — WATCH YOUR BACK";

                default:
                    return "";
            }
        }

        /// <summary>Compact uppercase badge label for the top-subbar HUD strip.</summary>
        public static string FormatBadge(GameTypeOverlayView view)
        {
            if (view == null || !view.hasGameType) return "";
            if (string.Equals(view.gameTypeId, RedLightGreenLight, StringComparison.Ordinal))
            {
                if (!string.IsNullOrEmpty(view.lightState))
                {
                    return view.lightState + " LIGHT";
                }
                return "RED LIGHT";
            }
            return string.IsNullOrEmpty(view.gameName) ? DefaultGameName(view.gameTypeId) : view.gameName.ToUpperInvariant();
        }

        /// <summary>
        /// Classifies floor ring nodes in priority order (<c>Lava &gt; Gas &gt; Trap &gt; Relic &gt; Safe</c>),
        /// deduplicating per node and capping to <paramref name="maxSlots"/> (default 12).
        /// </summary>
        public static List<FloorRingAssignment> ClassifyFloorRings(GameTypeOverlayView view, int maxSlots = MaxFloorRingSlots)
        {
            var result = new List<FloorRingAssignment>();
            ClassifyFloorRings(view, result, maxSlots);
            return result;
        }

        /// <summary>Zero-allocation-friendly overload writing into a caller-owned list.</summary>
        public static void ClassifyFloorRings(GameTypeOverlayView view, List<FloorRingAssignment> output, int maxSlots = MaxFloorRingSlots)
        {
            if (output == null) return;
            output.Clear();
            if (view == null || !view.hasGameType || maxSlots <= 0) return;

            AppendRingNodes(view.lavaNodes, GameTypeRingKind.Lava, output, maxSlots);
            AppendRingNodes(view.gasNodes, GameTypeRingKind.Gas, output, maxSlots);
            AppendRingNodes(view.trapNodes, GameTypeRingKind.Trap, output, maxSlots);

            // Generic hazardNodes fall back to the game type's primary hazard color.
            GameTypeRingKind genericHazardKind = ResolveGenericHazardKind(view.gameTypeId);
            AppendRingNodes(view.hazardNodes, genericHazardKind, output, maxSlots);

            AppendRingNodes(view.relicNodes, GameTypeRingKind.Relic, output, maxSlots);
            AppendRingNodes(view.safeNodes, GameTypeRingKind.Safe, output, maxSlots);
        }

        public static bool IsActivePlayPhase(string phase)
        {
            if (string.IsNullOrEmpty(phase)) return false;
            return string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase);
        }

        private static GameTypeRingKind ResolveGenericHazardKind(string gameTypeId)
        {
            switch (gameTypeId)
            {
                case SpreadingGas: return GameTypeRingKind.Gas;
                case ObstacleTrap: return GameTypeRingKind.Trap;
                default: return GameTypeRingKind.Lava;
            }
        }

        private static void AppendRingNodes(List<string> nodes, GameTypeRingKind kind, List<FloorRingAssignment> output, int maxSlots)
        {
            if (nodes == null || kind == GameTypeRingKind.None) return;
            for (int i = 0; i < nodes.Count && output.Count < maxSlots; i++)
            {
                string nodeId = nodes[i];
                if (string.IsNullOrEmpty(nodeId)) continue;
                if (ContainsAssignment(output, nodeId)) continue;
                output.Add(new FloorRingAssignment(nodeId, kind));
            }
        }

        private static bool ContainsAssignment(List<FloorRingAssignment> list, string nodeId)
        {
            for (int i = 0; i < list.Count; i++)
            {
                if (string.Equals(list[i].nodeId, nodeId, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        private static bool ContainsOrdinal(List<string> list, string value)
        {
            if (list == null || string.IsNullOrEmpty(value)) return false;
            for (int i = 0; i < list.Count; i++)
            {
                if (string.Equals(list[i], value, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        private static bool HasOtherFrozenPlayer(JArray players, JObject gt1, JObject gt2, string myId)
        {
            if (players != null)
            {
                for (int i = 0; i < players.Count; i++)
                {
                    var p = players[i] as JObject;
                    if (p == null) continue;
                    string id = SafeString(p["id"]);
                    if (!string.IsNullOrEmpty(myId) && string.Equals(id, myId, StringComparison.Ordinal)) continue;
                    if (SafeBool(p["frozen"], false)) return true;
                }
            }
            if (HasOtherIdInArray(gt1, "frozenPlayerIds", myId)) return true;
            if (HasOtherIdInArray(gt1, "frozenPlayers", myId)) return true;
            if (HasOtherIdInArray(gt2, "frozenPlayerIds", myId)) return true;
            if (HasOtherIdInArray(gt2, "frozenPlayers", myId)) return true;
            return false;
        }

        private static bool HasOtherIdInArray(JObject obj, string key, string myId)
        {
            if (obj == null) return false;
            var arr = obj[key] as JArray;
            if (arr == null) return false;
            for (int i = 0; i < arr.Count; i++)
            {
                string id = SafeString(arr[i]);
                if (string.IsNullOrEmpty(id)) continue;
                if (string.IsNullOrEmpty(myId) || !string.Equals(id, myId, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        private static bool ArrayContainsId(JObject obj, string key, string targetId)
        {
            if (obj == null || string.IsNullOrEmpty(targetId)) return false;
            var arr = obj[key] as JArray;
            if (arr == null) return false;
            for (int i = 0; i < arr.Count; i++)
            {
                if (string.Equals(SafeString(arr[i]), targetId, StringComparison.Ordinal)) return true;
            }
            return false;
        }

        private static void ParseNodeList(JObject obj, string key, List<string> target)
        {
            if (obj == null || target == null) return;
            var arr = obj[key] as JArray;
            if (arr == null) return;

            for (int i = 0; i < arr.Count; i++)
            {
                JToken item = arr[i];
                string nodeId = SafeString(item);
                if (string.IsNullOrEmpty(nodeId) && item is JObject itemObj)
                {
                    nodeId = FirstNonEmpty(SafeString(itemObj["nodeId"]), SafeString(itemObj["id"]));
                }
                if (!string.IsNullOrEmpty(nodeId) && !ContainsOrdinal(target, nodeId))
                {
                    target.Add(nodeId);
                }
            }
        }

        private static string NormalizeLightState(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return "";
            string up = raw.Trim().ToUpperInvariant();
            if (up == "GREEN" || up == "YELLOW" || up == "RED") return up;
            if (up == "AMBER") return "YELLOW";
            return "";
        }

        private static string FirstNonEmpty(params string[] candidates)
        {
            if (candidates == null) return null;
            for (int i = 0; i < candidates.Length; i++)
            {
                if (!string.IsNullOrEmpty(candidates[i])) return candidates[i];
            }
            return null;
        }

        private static string ReadString(JObject obj, string key)
        {
            return obj != null ? SafeString(obj[key]) : null;
        }

        private static int ReadInt(JObject obj, string key, int fallback)
        {
            return obj != null ? SafeInt(obj[key], fallback) : fallback;
        }

        private static bool ReadBool(JObject obj, string key, bool fallback)
        {
            return obj != null ? SafeBool(obj[key], fallback) : fallback;
        }

        private static string SafeString(JToken token)
        {
            if (!(token is JValue val) || val.Value == null) return null;
            return val.Type == JTokenType.String ? (string)val.Value : null;
        }

        private static int SafeInt(JToken token, int fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try
                    {
                        long v = Convert.ToInt64(val.Value);
                        if (v < int.MinValue) return int.MinValue;
                        if (v > int.MaxValue) return int.MaxValue;
                        return (int)v;
                    }
                    catch { return fallback; }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        if (double.IsNaN(d) || double.IsInfinity(d)) return fallback;
                        if (d < int.MinValue) return int.MinValue;
                        if (d > int.MaxValue) return int.MaxValue;
                        return (int)Math.Round(d);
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
    /// Hands-free AR game-type HUD and floor-ring presenter:
    /// - Non-overlapping top-subbar HUD strip (sortingOrder 458, anchored at y: 0.87..0.93,
    ///   below RecHudOverlay top bar and well above y: 0.33..0.86 haunt/shop region) showing ONLY
    ///   the active game-type badge, 1-line physical directive, and Red/Yellow/Green stillness meter bar
    ///   (ZERO touchscreen gameplay buttons; all raycastTarget = false).
    /// - Recycled pool of 12 URP Unlit transparent octagonal AR floor rings highlighting lava, gas/flood,
    ///   trap, relic, and safe nodes directly on RoomPackage v2 floor anchors (zero per-frame allocations).
    /// </summary>
    public sealed class GameTypeArOverlayPresenter : MonoBehaviour
    {
        private const int MaxRingSlots = GameTypeOverlayLogic.MaxFloorRingSlots;
        private const int RingSegments = 8;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int ColorId = Shader.PropertyToID("_Color");

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;

        [Header("HUD (non-interactive top subbar)")]
        [SerializeField] private int sortingOrder = 458;

        [Header("AR Floor Rings (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private float ringRadiusMeters = 0.44f;
        [SerializeField] private Color lavaRingColor = new Color(1.00f, 0.28f, 0.08f, 0.72f);
        [SerializeField] private Color gasRingColor = new Color(0.10f, 0.88f, 0.74f, 0.68f);
        [SerializeField] private Color trapRingColor = new Color(0.98f, 0.72f, 0.12f, 0.72f);
        [SerializeField] private Color relicRingColor = new Color(1.00f, 0.86f, 0.22f, 0.78f);
        [SerializeField] private Color safeRingColor = new Color(0.18f, 0.88f, 0.48f, 0.64f);

        private static readonly Color StripBgColor = new Color(0.04f, 0.05f, 0.08f, 0.78f);
        private static readonly Color BadgeDefaultBgColor = new Color(0.16f, 0.22f, 0.30f, 0.92f);
        private static readonly Color LightGreenColor = new Color(0.16f, 0.86f, 0.42f, 0.96f);
        private static readonly Color LightYellowColor = new Color(0.98f, 0.76f, 0.14f, 0.96f);
        private static readonly Color LightRedColor = new Color(0.96f, 0.20f, 0.20f, 0.96f);
        private static readonly Color MeterTrackColor = new Color(1f, 1f, 1f, 0.16f);

        private sealed class FloorRingSlot
        {
            public Transform root;
            public Material mat;
            public bool shown;
            public float phase;
        }

        // ---- AR world state (pre-allocated pool, zero LateUpdate allocations) ----
        private Transform _arRoot;
        private readonly FloorRingSlot[] _ringPool = new FloorRingSlot[MaxRingSlots];
        private readonly List<Material> _materials = new List<Material>();
        private readonly List<FloorRingAssignment> _ringAssignments = new List<FloorRingAssignment>(MaxRingSlots);
        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private bool _shown;
        private int _visibleRingCount;
        private float _animT;

        // ---- snapshot state ----
        private MinotaurView _sessionView;
        private GameTypeOverlayView _view = new GameTypeOverlayView();
        private bool _wired;
        private bool _uiDirty = true;
        private bool _uiAllowed = true;

        // ---- HUD (strictly non-interactive; ZERO buttons) ----
        private Canvas _canvas;
        private Font _font;
        private RectTransform _safeAreaRoot;
        private Rect _lastSafeArea;
        private int _lastScreenWidth;
        private int _lastScreenHeight;
        private GameObject _hudRoot;
        private Image _badgeBg;
        private Text _badgeText;
        private Text _directiveText;
        private RectTransform _meterFillRect;
        private Image _meterFillImg;
        private float _lastMeterFill = -1f;

        public bool IsShowing => _shown;
        public int VisibleRingCount => _visibleRingCount;
        public GameTypeOverlayView CurrentView => _view;

        public void Bind(
            MinotaurClient c,
            RoomLocationTracker t,
            RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            Unwire();
            client = c;
            tracker = t;
            if (p != null) poseSource = p;
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFree != null) handsFreeController = handsFree;
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            OnSnapshot(client?.View);
        }

        public void SetUiVisible(bool visible)
        {
            _uiAllowed = visible;
            if (_canvas != null)
            {
                _canvas.enabled = _uiAllowed && IsOverlayActive();
            }
        }

        private void Awake()
        {
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            BuildHud();
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            OnSnapshot(client?.View);
        }

        private void OnDisable()
        {
            Unwire();
            ClearView();
        }

        private void OnDestroy()
        {
            Unwire();
            for (int i = 0; i < _materials.Count; i++)
            {
                if (_materials[i] != null) Destroy(_materials[i]);
            }
            _materials.Clear();
            if (_arRoot != null) Destroy(_arRoot.gameObject);
        }

        private void Wire()
        {
            if (_wired || client == null) return;
            client.SnapshotReceived += OnSnapshot;
            client.RoomPackageReady += OnRoomPackageReady;
            client.LinkStateChanged += OnLinkChanged;
            client.Joined += OnJoined;
            client.AllStopped += OnAllStop;
            client.Resumed += OnResumed;
            _wired = true;
        }

        private void Unwire()
        {
            if (!_wired || client == null)
            {
                _wired = false;
                return;
            }
            client.SnapshotReceived -= OnSnapshot;
            client.RoomPackageReady -= OnRoomPackageReady;
            client.LinkStateChanged -= OnLinkChanged;
            client.Joined -= OnJoined;
            client.AllStopped -= OnAllStop;
            client.Resumed -= OnResumed;
            _wired = false;
        }

        // =================================================================== client events

        private void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache)
        {
            _builtFrom = null;
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (!SharedSessionControls.IsCurrent(client, _sessionView)) ClearView();
        }

        private void OnJoined(string playerId, bool rejoined) => OnLinkChanged(HauntLinkState.Joined);

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            _uiDirty = true;
        }

        private void OnResumed(MinotaurResumedEvent evt)
        {
            _uiDirty = true;
        }

        private void ClearView()
        {
            _sessionView = null;
            _view = new GameTypeOverlayView();
            _ringAssignments.Clear();
            HideAllAr();
            HideHud();
            _lastMeterFill = -1f;
            _uiDirty = true;
        }

        private void OnSnapshot(MinotaurView snapView)
        {
            if (!SharedSessionControls.IsCurrent(client, snapView))
            {
                ClearView();
                return;
            }

            if (_sessionView != null && !SharedSessionControls.IsCurrent(client, _sessionView)) ClearView();

            _sessionView = snapView;
            _view = GameTypeOverlayLogic.Parse(snapView.raw);
            GameTypeOverlayLogic.ClassifyFloorRings(_view, _ringAssignments, MaxRingSlots);
            _uiDirty = true;
        }

        // =================================================================== update & AR loop

        private void Update()
        {
            if (!IsOverlayActive())
            {
                HideHud();
                return;
            }

            ApplySafeArea();

            if (_uiDirty)
            {
                RefreshHud();
            }

            UpdateStillnessMeterBar();
        }

        private void LateUpdate()
        {
            if (!IsOverlayActive() || _ringAssignments.Count == 0)
            {
                HideAllAr();
                return;
            }

            RefreshNodesIfNeeded();
            if (!ComputeShowAr())
            {
                HideAllAr();
                return;
            }

            _shown = true;
            bool frozen = client != null && client.Stopped;
            float dt = frozen ? 0f : Time.unscaledDeltaTime;
            _animT += dt;
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.0f); // <= 0.5 Hz gentle pulse

            int visible = 0;
            int count = _ringAssignments.Count;
            if (count > MaxRingSlots) count = MaxRingSlots;

            for (int i = 0; i < MaxRingSlots; i++)
            {
                if (i >= count)
                {
                    SetRingShown(_ringPool[i], false);
                    continue;
                }

                FloorRingAssignment assignment = _ringAssignments[i];
                if (string.IsNullOrEmpty(assignment.nodeId) ||
                    !_nodeRoom.TryGetValue(assignment.nodeId, out Vector3 roomPos) ||
                    !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
                {
                    SetRingShown(_ringPool[i], false);
                    continue;
                }

                FloorRingSlot slot = EnsureRingSlot(i);
                worldPos.y += groundYOffset;
                slot.root.position = worldPos;

                Color col = ResolveRingColor(assignment.kind);
                float wave = frozen ? 0.5f : (0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 0.9f + slot.phase));
                float alpha = (assignment.kind == GameTypeRingKind.Safe)
                    ? Mathf.Clamp(col.a, 0.35f, 0.72f)
                    : Mathf.Clamp(0.42f + 0.34f * (assignment.kind == GameTypeRingKind.Relic ? pulse : wave), 0.30f, 0.84f);

                ApplyColor(slot.mat, col, alpha);
                SetRingShown(slot, true);
                visible++;
            }

            _visibleRingCount = visible;
        }

        // =================================================================== HUD construction & refresh

        private bool IsOverlayActive()
        {
            return SharedSessionControls.IsCurrent(client, _sessionView) &&
                   _view != null &&
                   _view.hasGameType &&
                   _view.active &&
                   !_view.paused &&
                   GameTypeOverlayLogic.IsActivePlayPhase(_view.phase);
        }

        private void BuildHud()
        {
            if (_canvas != null) return;

            var canvasGo = new GameObject("GameTypeOverlayCanvas");
            canvasGo.transform.SetParent(transform, false);
            _canvas = canvasGo.AddComponent<Canvas>();
            _canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            _canvas.sortingOrder = sortingOrder;

            var scaler = canvasGo.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1080f, 1920f);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
            scaler.matchWidthOrHeight = 0.5f;

            // Safe-area container matching RecHudOverlay so notched screens never overlap the top REC/NIGHT/BAT row.
            var safeGo = new GameObject("SafeArea", typeof(RectTransform));
            safeGo.transform.SetParent(_canvas.transform, false);
            _safeAreaRoot = (RectTransform)safeGo.transform;
            _safeAreaRoot.offsetMin = Vector2.zero;
            _safeAreaRoot.offsetMax = Vector2.zero;
            ApplySafeArea();

            // Intentionally NO GraphicRaycaster and ZERO touchscreen buttons: pure visual AR HUD strip.
            // Anchored strictly at y: 0.87..0.93 inside safe area (below RecHudOverlay top bar, above y: 0.33..0.86 haunt/shop region).
            var rootGo = new GameObject("GameTypeTopSubbar", typeof(RectTransform));
            rootGo.transform.SetParent(_safeAreaRoot, false);
            var rootBg = rootGo.AddComponent<Image>();
            rootBg.color = StripBgColor;
            rootBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.87f, 0.97f, 0.93f);
            _hudRoot = rootGo;

            // Left pill: active game-type badge
            var badgeGo = new GameObject("GameTypeBadgeBg", typeof(RectTransform));
            badgeGo.transform.SetParent(rootGo.transform, false);
            _badgeBg = badgeGo.AddComponent<Image>();
            _badgeBg.color = BadgeDefaultBgColor;
            _badgeBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)badgeGo.transform, 0.01f, 0.22f, 0.30f, 0.92f);

            _badgeText = B4Ui.MakeText(badgeGo.transform, "GameTypeBadgeText", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _badgeText.resizeTextForBestFit = true;
            _badgeText.resizeTextMinSize = 14;
            _badgeText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_badgeText.rectTransform, 0.04f, 0f, 0.96f, 1f);

            // Right area: concise 1-line location-based physical directive
            _directiveText = B4Ui.MakeText(rootGo.transform, "DirectiveText", "", 26, _font, TextAnchor.MiddleLeft, Color.white);
            _directiveText.resizeTextForBestFit = true;
            _directiveText.resizeTextMinSize = 15;
            _directiveText.resizeTextMaxSize = 26;
            B4Ui.Anchor(_directiveText.rectTransform, 0.32f, 0.22f, 0.98f, 0.92f);

            // Bottom edge: Red / Yellow / Green stillness meter bar
            var trackGo = new GameObject("StillnessMeterTrack", typeof(RectTransform));
            trackGo.transform.SetParent(rootGo.transform, false);
            var trackImg = trackGo.AddComponent<Image>();
            trackImg.color = MeterTrackColor;
            trackImg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)trackGo.transform, 0.01f, 0.04f, 0.99f, 0.16f);

            var fillGo = new GameObject("StillnessMeterFill", typeof(RectTransform));
            fillGo.transform.SetParent(trackGo.transform, false);
            _meterFillImg = fillGo.AddComponent<Image>();
            _meterFillImg.color = LightGreenColor;
            _meterFillImg.raycastTarget = false;
            _meterFillRect = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_meterFillRect, 0f, 0f, 0f, 1f);

            HideHud();
        }

        private void ApplySafeArea()
        {
            if (_safeAreaRoot == null) return;
            int w = Screen.width;
            int h = Screen.height;
            if (w <= 0 || h <= 0)
            {
                _safeAreaRoot.anchorMin = Vector2.zero;
                _safeAreaRoot.anchorMax = Vector2.one;
                _safeAreaRoot.offsetMin = Vector2.zero;
                _safeAreaRoot.offsetMax = Vector2.zero;
                return;
            }

            Rect sa = Screen.safeArea;
            if (sa == _lastSafeArea && w == _lastScreenWidth && h == _lastScreenHeight) return;

            _lastSafeArea = sa;
            _lastScreenWidth = w;
            _lastScreenHeight = h;
            _safeAreaRoot.anchorMin = new Vector2(Mathf.Clamp01(sa.xMin / w), Mathf.Clamp01(sa.yMin / h));
            _safeAreaRoot.anchorMax = new Vector2(Mathf.Clamp01(sa.xMax / w), Mathf.Clamp01(sa.yMax / h));
            _safeAreaRoot.offsetMin = Vector2.zero;
            _safeAreaRoot.offsetMax = Vector2.zero;
        }

        private void HideHud()
        {
            if (_hudRoot != null && _hudRoot.activeSelf) _hudRoot.SetActive(false);
            if (_canvas != null && _canvas.enabled) _canvas.enabled = false;
        }

        private void RefreshHud()
        {
            _uiDirty = false;
            if (!IsOverlayActive())
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_badgeText != null)
            {
                _badgeText.text = GameTypeOverlayLogic.FormatBadge(_view);
            }

            if (_badgeBg != null)
            {
                _badgeBg.color = ResolveBadgeColor(_view);
            }

            if (_directiveText != null)
            {
                _directiveText.text = GameTypeOverlayLogic.BuildHandsFreeDirective(_view);
            }
        }

        private void UpdateStillnessMeterBar()
        {
            if (_meterFillRect == null || _meterFillImg == null) return;

            bool isStill = true;
            float stillnessSec = 0f;
            float speedMps = 0f;
            if (handsFreeController != null)
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                isStill = motion.IsStill;
                stillnessSec = motion.StillnessSeconds;
                speedMps = motion.SpeedMps;
            }

            float fill;
            Color barColor;

            if (string.Equals(_view.gameTypeId, GameTypeOverlayLogic.RedLightGreenLight, StringComparison.Ordinal))
            {
                if (string.Equals(_view.lightState, "RED", StringComparison.Ordinal))
                {
                    // On RED LIGHT: solid red bar if moving (danger), calm green/amber hold meter when still.
                    if (!isStill && speedMps > SpatialMotionDetector.DefaultStillSpeedThresholdMps)
                    {
                        fill = 1f;
                        barColor = LightRedColor;
                    }
                    else
                    {
                        fill = Mathf.Clamp01(0.35f + stillnessSec * 0.35f);
                        barColor = LightGreenColor;
                    }
                }
                else if (string.Equals(_view.lightState, "YELLOW", StringComparison.Ordinal))
                {
                    fill = Mathf.Clamp01(1f - Mathf.Clamp01(speedMps / 1.0f));
                    barColor = LightYellowColor;
                }
                else
                {
                    fill = 1f;
                    barColor = LightGreenColor;
                }
            }
            else if (string.Equals(_view.gameTypeId, GameTypeOverlayLogic.HideAndSeek, StringComparison.Ordinal) ||
                     string.Equals(_view.gameTypeId, GameTypeOverlayLogic.Sardines, StringComparison.Ordinal))
            {
                fill = _view.concealed ? 1f : Mathf.Clamp01(stillnessSec / 2.0f);
                barColor = _view.concealed || isStill ? LightGreenColor : LightYellowColor;
            }
            else
            {
                // General stillness / safety bar
                fill = isStill ? Mathf.Clamp01(0.25f + stillnessSec * 0.25f) : Mathf.Clamp01(1f - speedMps * 0.5f);
                barColor = _view.inHazard ? LightRedColor : (isStill ? LightGreenColor : LightYellowColor);
            }

            if (Mathf.Abs(fill - _lastMeterFill) > 0.005f)
            {
                _lastMeterFill = fill;
                _meterFillRect.anchorMax = new Vector2(fill, 1f);
            }
            _meterFillImg.color = barColor;
        }

        private static Color ResolveBadgeColor(GameTypeOverlayView view)
        {
            if (view == null) return BadgeDefaultBgColor;
            if (string.Equals(view.gameTypeId, GameTypeOverlayLogic.RedLightGreenLight, StringComparison.Ordinal))
            {
                if (string.Equals(view.lightState, "RED", StringComparison.Ordinal)) return LightRedColor;
                if (string.Equals(view.lightState, "YELLOW", StringComparison.Ordinal)) return LightYellowColor;
                return LightGreenColor;
            }
            if (view.inHazard) return LightRedColor;
            return BadgeDefaultBgColor;
        }

        // =================================================================== AR world rendering

        private bool ComputeShowAr()
        {
            _location = tracker != null ? tracker.GameLocation : null;
            if (client == null || !client.IsJoined) return false;
            if (_location == null || tracker == null || !tracker.IsActive || !tracker.HasAlignment) return false;
            if (client.LocalTracking == HauntTracking.Lost) return false;
            if (!_location.IsRoomLocationValid) return false;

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

        private Color ResolveRingColor(GameTypeRingKind kind)
        {
            switch (kind)
            {
                case GameTypeRingKind.Lava: return lavaRingColor;
                case GameTypeRingKind.Gas: return gasRingColor;
                case GameTypeRingKind.Trap: return trapRingColor;
                case GameTypeRingKind.Relic: return relicRingColor;
                case GameTypeRingKind.Safe: return safeRingColor;
                default: return safeRingColor;
            }
        }

        private void EnsureArRoot()
        {
            if (_arRoot == null)
            {
                _arRoot = new GameObject("HauntGameTypeFloorRingsRoot").transform;
            }
        }

        private FloorRingSlot EnsureRingSlot(int index)
        {
            FloorRingSlot existing = _ringPool[index];
            if (existing != null) return existing;

            EnsureArRoot();
            var rootGo = new GameObject("GameTypeFloorRing_" + index);
            rootGo.transform.SetParent(_arRoot, false);

            Color initCol = safeRingColor;
            initCol.a = Mathf.Min(initCol.a, 0.72f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);

            float radius = Mathf.Max(0.15f, ringRadiusMeters);
            float segLen = 2f * radius * Mathf.Tan(Mathf.PI / RingSegments) * 0.86f;
            for (int s = 0; s < RingSegments; s++)
            {
                float angle = (s * Mathf.PI * 2f) / RingSegments;
                GameObject seg = CreateNoColliderPrimitive(PrimitiveType.Cube, "Seg_" + s, rootGo.transform);
                seg.transform.localPosition = new Vector3(Mathf.Cos(angle) * radius, 0.045f, Mathf.Sin(angle) * radius);
                seg.transform.localRotation = Quaternion.Euler(0f, -angle * Mathf.Rad2Deg, 0f);
                seg.transform.localScale = new Vector3(0.036f, 0.030f, segLen);
                ConfigureRenderer(seg, mat);
            }

            rootGo.SetActive(false);
            var slot = new FloorRingSlot
            {
                root = rootGo.transform,
                mat = mat,
                shown = false,
                phase = index * 0.55f
            };
            _ringPool[index] = slot;
            return slot;
        }

        private static GameObject CreateNoColliderPrimitive(PrimitiveType type, string name, Transform parent)
        {
            GameObject go = GameObject.CreatePrimitive(type);
            go.name = name;
            Collider col = go.GetComponent<Collider>();
            if (col != null) Destroy(col);
            go.layer = 2; // Ignore Raycast
            go.transform.SetParent(parent, false);
            return go;
        }

        private static void ConfigureRenderer(GameObject go, Material mat)
        {
            if (go == null) return;
            Renderer r = go.GetComponent<Renderer>();
            if (r == null) return;

            if (mat != null)
            {
                r.sharedMaterial = mat;
                r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                r.receiveShadows = false;
            }
            else
            {
                // Never leave Unity's default opaque white material visible in AR.
                r.enabled = false;
            }
        }

        private static void ApplyColor(Material mat, Color color, float alpha)
        {
            if (mat == null) return;
            color.a = Mathf.Clamp(alpha, 0.05f, 0.90f);
            mat.SetColor(BaseColorId, color);
            mat.SetColor(ColorId, color);
        }

        private static void SetRingShown(FloorRingSlot slot, bool shown)
        {
            if (slot == null || slot.shown == shown) return;
            slot.shown = shown;
            if (slot.root != null) slot.root.gameObject.SetActive(shown);
        }

        private void HideAllAr()
        {
            _shown = false;
            _visibleRingCount = 0;
            for (int i = 0; i < MaxRingSlots; i++)
            {
                SetRingShown(_ringPool[i], false);
            }
        }
    }
}
