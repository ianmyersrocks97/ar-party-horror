using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Parsed snapshot item entry from The Queen H3-01 <c>items</c>.</summary>
    [Serializable]
    public sealed class QueenItemState
    {
        public string id;
        public string typeId;
        public string label;
        public string state;
        public string nodeId;
        public string carriedBy;
        public int uses;
        public bool spent;
        public long readyAt;

        public QueenItemState() { }

        public QueenItemState(
            string id,
            string typeId,
            string label,
            string state,
            string nodeId,
            string carriedBy,
            int uses,
            bool spent,
            long readyAt = 0)
        {
            this.id = id;
            this.typeId = typeId;
            this.label = label;
            this.state = state;
            this.nodeId = nodeId;
            this.carriedBy = carriedBy;
            this.uses = uses;
            this.spent = spent;
            this.readyAt = readyAt;
        }
    }

    /// <summary>Parsed snapshot enemy entry (Spiderling or Broodling) from <c>haunt.enemies</c>.</summary>
    [Serializable]
    public sealed class QueenEnemyState
    {
        public string id;
        public string kind;
        public string nodeId;
        public int health;
        public bool alive;
        public long stumbledUntil;

        public QueenEnemyState() { }

        public QueenEnemyState(string id, string kind, string nodeId, int health, bool alive, long stumbledUntil = 0)
        {
            this.id = id;
            this.kind = kind;
            this.nodeId = nodeId;
            this.health = health;
            this.alive = alive;
            this.stumbledUntil = stumbledUntil;
        }
    }

    /// <summary>Parsed snapshot player entry from <c>players</c> (used for teammate Thaw-Touch rescue).</summary>
    [Serializable]
    public sealed class QueenPlayerState
    {
        public string id;
        public string name;
        public string nodeId;
        public int hp;
        public int sanity;
        public bool downed;
        public bool webbed;
        public bool connected;

        public QueenPlayerState() { }

        public QueenPlayerState(
            string id,
            string name,
            string nodeId,
            int hp,
            int sanity,
            bool downed,
            bool webbed,
            bool connected)
        {
            this.id = id;
            this.name = name;
            this.nodeId = nodeId;
            this.hp = hp;
            this.sanity = sanity;
            this.downed = downed;
            this.webbed = webbed;
            this.connected = connected;
        }
    }

    /// <summary>Parsed active player seal hold channel from <c>you.hold</c>.</summary>
    [Serializable]
    public sealed class QueenHoldState
    {
        public string id;
        public string kind;
        public string slot;
        public string itemId;
        public string nodeId;
        public long startedAt;
        public long completeAt;
        public long leaseExpiresAt;
        public int remainingMs;

        public QueenHoldState() { }

        public QueenHoldState(
            string id,
            string kind,
            string slot,
            string itemId,
            string nodeId,
            long startedAt,
            long completeAt,
            long leaseExpiresAt,
            int remainingMs)
        {
            this.id = id;
            this.kind = kind;
            this.slot = slot;
            this.itemId = itemId;
            this.nodeId = nodeId;
            this.startedAt = startedAt;
            this.completeAt = completeAt;
            this.leaseExpiresAt = leaseExpiresAt;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>Parsed active Thaw-Touch rescue entry from <c>haunt.thaws</c>.</summary>
    [Serializable]
    public sealed class QueenThawState
    {
        public string helperId;
        public string targetId;
        public string nodeId;
        public int remainingMs;

        public QueenThawState() { }

        public QueenThawState(string helperId, string targetId, string nodeId, int remainingMs)
        {
            this.helperId = helperId;
            this.targetId = targetId;
            this.nodeId = nodeId;
            this.remainingMs = remainingMs;
        }
    }

    /// <summary>Snapshot-derived pure-C# view of The Queen H3-01 Vent Seal state.</summary>
    [Serializable]
    public sealed class QueenVentSealView
    {
        public string scenarioId = "minotaur";
        public bool IsQueen => string.Equals(scenarioId, QueenVentSealLogic.QueenScenarioId, StringComparison.OrdinalIgnoreCase);
        public long serverAtMs;
        public string phase = "";
        public string myId = "";
        public string myNodeId = "";
        public bool downed;
        public bool webbed;
        public int hp = 100;
        public int sanity = 100;
        public string ventNodeId = QueenVentSealLogic.DefaultVentNodeId;
        public bool ventSealed;
        public string doorNodeId = QueenVentSealLogic.DefaultDoorNodeId;
        public bool doorSealed;
        public string sealOutcome = "";
        public QueenHoldState activeHold;
        public QueenThawState activeThaw;
        public List<QueenThawState> thaws = new List<QueenThawState>();
        public List<QueenPlayerState> players = new List<QueenPlayerState>();
        public List<QueenItemState> items = new List<QueenItemState>();
        public List<string> inventory = new List<string>();
        public List<QueenEnemyState> enemies = new List<QueenEnemyState>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>Context-driven primary action for The Queen HUD button.</summary>
    public enum QueenActionKind
    {
        None,
        ContinueSealHold,
        ContinueThaw,
        CutWeb,
        ThawTouch,
        PickupItem,
        BeginSeal,
        StrikeEnemy
    }

    /// <summary>Resolved context action recommendation for The Queen HUD.</summary>
    [Serializable]
    public sealed class QueenActionRecommendation
    {
        public QueenActionKind kind;
        public string label = "";
        public string itemId;
        public string nodeId;
        public string targetId;
        public string channelId;
        public string holdKind;
        public string slot;
        public int remainingMs;
        public bool requiresHold;

        public static QueenActionRecommendation None()
        {
            return new QueenActionRecommendation { kind = QueenActionKind.None, label = "" };
        }
    }

    /// <summary>Resolved hands-free IMU Slash/Poke command for The Queen H3-01.</summary>
    public enum QueenGestureKind
    {
        None,
        CutWeb,
        StrikeEnemy
    }

    [Serializable]
    public struct QueenGestureCommand
    {
        public QueenGestureKind kind;
        public string itemId;
        public string targetId;
    }

    /// <summary>Deterministic step action for The Queen hands-free proximity + stillness auto-seal, auto-thaw, and auto-pickup.</summary>
    public enum QueenHandsFreeAction
    {
        None,
        PickupItem,
        BeginSeal,
        SendHoldAck,
        FinishSeal,
        CancelSeal,
        BeginThaw,
        CancelThaw
    }

    /// <summary>Pure-C# step evaluation result for The Queen hands-free interactions.</summary>
    [Serializable]
    public struct QueenHandsFreeDecision
    {
        public QueenHandsFreeAction action;
        public string itemId;
        public string nodeId;
        public string slot;
        public string channelId;
        public string targetId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# parsing, context-action resolution, hands-free step evaluation, and status banner formatting for The Queen H3-01 Vent Seal
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class QueenVentSealLogic
    {
        public const string QueenScenarioId = "H3-01.the-queen";
        public const string SealOutcomeWon = "QUEEN_VENT_SEALED";
        public const string DefaultVentNodeId = "mouth";
        public const string DefaultDoorNodeId = "tribute-door";
        public const int WardSanityCost = 10;
        public const int SealDurationMs = 5000;
        public const float DefaultSealDurationSeconds = 5.0f;
        public const float DefaultHoldAckIntervalSeconds = 0.5f;
        public const float DefaultSteadyStillnessSeconds = 0.6f;
        public const float DefaultRetryBackoffSeconds = 1.0f;
        public const int HoldLeaseMs = 1500;
        public const int ThawTouchMs = 2000;

        /// <summary>
        /// Safely parses a server snapshot JObject into a <see cref="QueenVentSealView"/>.
        /// Never throws on null, missing keys, or malformed JSON tokens.
        /// </summary>
        public static QueenVentSealView Parse(JObject snap)
        {
            var view = new QueenVentSealView();
            if (snap == null) return view;

            view.serverAtMs = Math.Max(0L, SafeLong(snap["at"], 0L));

            var hauntObj = snap["haunt"] as JObject;
            var roundObj = snap["round"] as JObject;
            var youObj = snap["you"] as JObject;

            string sid = SafeString(snap["scenarioId"]);
            if (string.IsNullOrEmpty(sid) && hauntObj != null) sid = SafeString(hauntObj["scenarioId"]);
            if (string.IsNullOrEmpty(sid) && roundObj != null) sid = SafeString(roundObj["scenarioId"]);
            view.scenarioId = string.IsNullOrEmpty(sid) ? "minotaur" : sid;

            string phase = hauntObj != null ? SafeString(hauntObj["phase"]) : null;
            if (string.IsNullOrEmpty(phase) && roundObj != null) phase = SafeString(roundObj["state"]);
            view.phase = phase ?? "";

            if (youObj != null)
            {
                view.myId = SafeString(youObj["id"]) ?? "";
                view.myNodeId = SafeString(youObj["nodeId"]) ?? "";
                view.downed = SafeBool(youObj["downed"], false);
                view.webbed = SafeBool(youObj["webbed"], false);
                view.hp = Math.Max(0, SafeInt(youObj["hp"], 100));
                view.sanity = Math.Max(0, SafeInt(youObj["sanity"], 100));
                ParseStringList(youObj["inventory"] as JArray, view.inventory);

                var holdObj = youObj["hold"] as JObject;
                if (holdObj != null)
                {
                    string holdId = SafeString(holdObj["id"]);
                    string holdKind = SafeString(holdObj["kind"]);
                    if (!string.IsNullOrEmpty(holdId) || !string.IsNullOrEmpty(holdKind))
                    {
                        view.activeHold = new QueenHoldState(
                            holdId ?? "",
                            holdKind ?? "",
                            SafeString(holdObj["slot"]) ?? "",
                            SafeString(holdObj["itemId"]) ?? "",
                            SafeString(holdObj["nodeId"]) ?? "",
                            SafeLong(holdObj["startedAt"], 0),
                            SafeLong(holdObj["completeAt"], 0),
                            SafeLong(holdObj["leaseExpiresAt"], 0),
                            Math.Max(0, SafeInt(holdObj["remainingMs"], 0)));
                    }
                }
            }

            if (hauntObj != null)
            {
                var sealsObj = hauntObj["seals"] as JObject;
                if (sealsObj != null)
                {
                    var ventObj = sealsObj["vent"] as JObject;
                    if (ventObj != null)
                    {
                        string vNode = SafeString(ventObj["nodeId"]);
                        view.ventNodeId = string.IsNullOrEmpty(vNode) ? DefaultVentNodeId : vNode;
                        view.ventSealed = SafeBool(ventObj["sealed"], false);
                    }

                    var doorObj = sealsObj["door"] as JObject;
                    if (doorObj != null)
                    {
                        string dNode = SafeString(doorObj["nodeId"]);
                        view.doorNodeId = string.IsNullOrEmpty(dNode) ? DefaultDoorNodeId : dNode;
                        view.doorSealed = SafeBool(doorObj["sealed"], false);
                    }

                    view.sealOutcome = SafeString(sealsObj["outcome"]) ?? "";
                }

                ParseThaws(hauntObj["thaws"] as JArray, view.thaws);
                if (!string.IsNullOrEmpty(view.myId))
                {
                    for (int i = 0; i < view.thaws.Count; i++)
                    {
                        QueenThawState th = view.thaws[i];
                        if (th != null && string.Equals(th.helperId, view.myId, StringComparison.Ordinal))
                        {
                            view.activeThaw = th;
                            break;
                        }
                    }
                }

                ParseEnemies(hauntObj["enemies"] as JArray, view.enemies);
                ParseStringList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            ParsePlayers(snap["players"] as JArray, view.players);
            ParseItems(snap["items"] as JArray, view.items);

            return view;
        }

        /// <summary>
        /// Resolves the highest-priority valid Queen context action for the local player.
        /// Matches <c>queen-haunt.js</c> rules: 5s continuous hold for R3 Vent/Door seals,
        /// start-and-wait (2s auto-complete, tap to cancel) for <c>thawTouch</c>, instant <c>cutWeb</c>.
        /// </summary>
        public static QueenActionRecommendation ResolvePrimaryAction(QueenVentSealView view, bool actionsGated)
        {
            if (view == null || !view.IsQueen || view.downed || actionsGated)
            {
                return QueenActionRecommendation.None();
            }

            string phase = view.phase ?? "";
            if (string.IsNullOrEmpty(phase) ||
                string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return QueenActionRecommendation.None();
            }

            string ventNode = string.IsNullOrEmpty(view.ventNodeId) ? DefaultVentNodeId : view.ventNodeId;
            string doorNode = string.IsNullOrEmpty(view.doorNodeId) ? DefaultDoorNodeId : view.doorNodeId;

            // 1. Continue an active 5s seal hold channel
            if (view.activeHold != null)
            {
                bool isDoor = string.Equals(view.activeHold.slot, "door", StringComparison.OrdinalIgnoreCase) ||
                              (!string.Equals(view.activeHold.slot, "vent", StringComparison.OrdinalIgnoreCase) &&
                               string.Equals(view.activeHold.nodeId, doorNode, StringComparison.Ordinal));
                float remSec = Mathf.Max(0f, view.activeHold.remainingMs * 0.001f);
                string label = isDoor
                    ? string.Format("HOLD SEAL DOOR ({0:0.0}s)", remSec)
                    : string.Format("HOLD SEAL VENT ({0:0.0}s)", remSec);

                return new QueenActionRecommendation
                {
                    kind = QueenActionKind.ContinueSealHold,
                    label = label,
                    itemId = view.activeHold.itemId,
                    nodeId = view.activeHold.nodeId,
                    channelId = view.activeHold.id,
                    holdKind = string.IsNullOrEmpty(view.activeHold.kind) ? "seal" : view.activeHold.kind,
                    slot = isDoor ? "door" : "vent",
                    remainingMs = Math.Max(0, view.activeHold.remainingMs),
                    requiresHold = true
                };
            }

            // 2. Active Thaw-Touch rescue (start-and-wait 2s on server; tap cancels via cancelThaw)
            if (view.activeThaw != null)
            {
                float remSec = Mathf.Max(0f, view.activeThaw.remainingMs * 0.001f);
                return new QueenActionRecommendation
                {
                    kind = QueenActionKind.ContinueThaw,
                    label = string.Format("THAWING TEAMMATE ({0:0.0}s) - CANCEL", remSec),
                    targetId = view.activeThaw.targetId,
                    nodeId = view.activeThaw.nodeId,
                    remainingMs = Math.Max(0, view.activeThaw.remainingMs),
                    requiresHold = false
                };
            }

            // 3. Webbed self-rescue: instant CutWeb if carrying usable CUTTER during a play round, else None
            if (view.webbed)
            {
                if (IsRoundPhase(phase))
                {
                    QueenItemState cutter = FindCarriedCutter(view);
                    if (cutter != null)
                    {
                        return new QueenActionRecommendation
                        {
                            kind = QueenActionKind.CutWeb,
                            label = "CUT WEB",
                            itemId = cutter.id,
                            nodeId = view.myNodeId,
                            requiresHold = false
                        };
                    }
                }
                return QueenActionRecommendation.None();
            }

            // 4. Thaw-Touch a connected, alive, webbed teammate on our node (PLAY phases only in queen-haunt.js)
            if (IsRoundPhase(phase) && !string.IsNullOrEmpty(view.myNodeId))
            {
                QueenPlayerState webbedTeammate = FindThawableTeammateAtNode(view);
                if (webbedTeammate != null)
                {
                    return new QueenActionRecommendation
                    {
                        kind = QueenActionKind.ThawTouch,
                        label = "THAW TEAMMATE",
                        targetId = webbedTeammate.id,
                        nodeId = view.myNodeId,
                        remainingMs = ThawTouchMs,
                        requiresHold = false
                    };
                }
            }

            // 5. Pick up a STAGED item at our current node (D02 > D23 > CUTTER)
            if (IsMovingPhase(phase) && !string.IsNullOrEmpty(view.myNodeId))
            {
                QueenItemState staged = FindBestStagedItemAtNode(view.items, view.myNodeId);
                if (staged != null)
                {
                    string itemName = !string.IsNullOrEmpty(staged.label) ? staged.label.ToUpperInvariant() : staged.id.ToUpperInvariant();
                    return new QueenActionRecommendation
                    {
                        kind = QueenActionKind.PickupItem,
                        label = "PICK UP: " + itemName,
                        itemId = staged.id,
                        nodeId = view.myNodeId,
                        requiresHold = false
                    };
                }
            }

            // 6. R3: 5s Vent/Door seal hold at mouth or tribute-door with usable D02 or D23
            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrEmpty(view.myNodeId))
            {
                bool onUnsealedVent = string.Equals(view.myNodeId, ventNode, StringComparison.Ordinal) && !view.ventSealed;
                bool onUnsealedDoor = !onUnsealedVent && string.Equals(view.myNodeId, doorNode, StringComparison.Ordinal) && !view.doorSealed;

                if (onUnsealedVent || onUnsealedDoor)
                {
                    QueenItemState sealWard = FindCarriedSealWard(view);
                    if (sealWard != null)
                    {
                        return new QueenActionRecommendation
                        {
                            kind = QueenActionKind.BeginSeal,
                            label = onUnsealedVent ? "HOLD 5s: SEAL VENT" : "HOLD 5s: SEAL DOOR",
                            itemId = sealWard.id,
                            nodeId = onUnsealedVent ? ventNode : doorNode,
                            holdKind = "seal",
                            slot = onUnsealedVent ? "vent" : "door",
                            remainingMs = SealDurationMs,
                            requiresHold = true
                        };
                    }
                }
            }

            // 7. R1 / R2 / R3: Strike an in-range Spiderling or Broodling
            if (IsRoundPhase(phase) && view.strikeTargets != null && view.strikeTargets.Count > 0)
            {
                string targetId = FirstNonEmpty(view.strikeTargets);
                if (!string.IsNullOrEmpty(targetId))
                {
                    string enemyKind = ResolveEnemyLabel(view.enemies, targetId);
                    return new QueenActionRecommendation
                    {
                        kind = QueenActionKind.StrikeEnemy,
                        label = "STRIKE " + enemyKind,
                        targetId = targetId,
                        requiresHold = false
                    };
                }
            }

            return QueenActionRecommendation.None();
        }

        /// <summary>Formats a concise player/operator phase banner for The Queen HUD.</summary>
        public static string FormatStatusBanner(QueenVentSealView view)
        {
            if (view == null || !view.IsQueen) return "";

            string phase = view.phase ?? "";
            if (string.Equals(view.sealOutcome, SealOutcomeWon, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) ||
                (view.ventSealed && view.doorSealed))
            {
                return "QUEEN BANISHED — VENT & DOOR SEALED";
            }

            if (string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase))
            {
                return "HAUNT FAILED - PARTY DOWNED";
            }

            if (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase))
            {
                return "ALL-STOP - PAUSED";
            }

            if (view.downed)
            {
                return "YOU ARE DOWN - WAIT FOR REVIVE";
            }

            if (string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase))
            {
                return "THE QUEEN HAUNT - WAITING IN LOBBY";
            }

            string phaseText = FormatPhaseBannerBody(view, phase);

            if (view.webbed)
            {
                bool hasCutter = IsRoundPhase(phase) && FindCarriedCutter(view) != null;
                string prefix = hasCutter
                    ? "WEBBED — USE WEB CUTTER"
                    : "WEBBED — CALL TEAMMATE OR STRUGGLE";
                return string.IsNullOrEmpty(phaseText) ? prefix : prefix + " | " + phaseText;
            }

            return phaseText;
        }

        public static bool IsMovingPhase(string phase)
        {
            return string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsRoundPhase(string phase)
        {
            return string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Resolves hands-free IMU Slash/Poke action for The Queen H3-01:
        /// - When <c>webbed == true</c> and carrying usable cutter/knife, emits <c>CutWeb</c>
        /// - Otherwise selects nearest strikable target in <c>strikeTargets</c> (Spiderling / Broodling / Queen).
        /// </summary>
        public static bool ResolveHandsFreeGestureAction(QueenVentSealView view, bool actionsGated, out QueenGestureCommand command)
        {
            command = default(QueenGestureCommand);
            if (view == null || !view.IsQueen || view.downed || actionsGated) return false;
            if (!IsRoundPhase(view.phase)) return false;

            if (view.webbed)
            {
                QueenItemState cutter = FindCarriedCutter(view);
                if (cutter == null) return false;
                command = new QueenGestureCommand
                {
                    kind = QueenGestureKind.CutWeb,
                    itemId = cutter.id
                };
                return true;
            }

            string targetId = SelectNearestStrikeTarget(view);
            if (!string.IsNullOrEmpty(targetId))
            {
                command = new QueenGestureCommand
                {
                    kind = QueenGestureKind.StrikeEnemy,
                    targetId = targetId
                };
                return true;
            }

            return false;
        }

        /// <summary>
        /// Checks whether an active server-owned seal hold in <paramref name="view"/> should be adopted locally.
        /// </summary>
        public static bool CanAdoptServerHold(
            QueenVentSealView view,
            bool currentlyHolding,
            string lastCancelledChannelId,
            out QueenHoldState adoptedHold)
        {
            adoptedHold = null;
            if (currentlyHolding || view == null || !view.IsQueen || view.downed || view.webbed) return false;
            if (view.activeHold == null || string.IsNullOrEmpty(view.activeHold.id)) return false;
            if (!string.Equals(view.activeHold.kind, "seal", StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(lastCancelledChannelId) &&
                string.Equals(view.activeHold.id, lastCancelledChannelId, StringComparison.Ordinal))
            {
                return false;
            }
            adoptedHold = view.activeHold;
            return true;
        }

        /// <summary>Returns true if <paramref name="code"/> is a server rejection for a begin-seal hold attempt.</summary>
        public static bool IsBeginHoldErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "ANCHOR_ALREADY_SEALED", StringComparison.Ordinal) ||
                   string.Equals(code, "SEAL_IN_PROGRESS", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_NOT_CARRIED", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_SPENT", StringComparison.Ordinal) ||
                   string.Equals(code, "ITEM_ON_COOLDOWN", StringComparison.Ordinal) ||
                   string.Equals(code, "INSUFFICIENT_SANITY", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_THAWING", StringComparison.Ordinal) ||
                   string.Equals(code, "PLAYER_DOWNED", StringComparison.Ordinal) ||
                   string.Equals(code, "PLAYER_WEBBED", StringComparison.Ordinal) ||
                   string.Equals(code, "STALE_GENERATION", StringComparison.Ordinal) ||
                   string.Equals(code, "TRACKING_LOST", StringComparison.Ordinal) ||
                   string.Equals(code, "HOST_PAUSED", StringComparison.Ordinal) ||
                   string.Equals(code, "STOPPED", StringComparison.Ordinal);
        }

        /// <summary>
        /// Pure-C# deterministic step evaluation for The Queen hands-free proximity + stillness auto-seal, auto-thaw, and auto-pickup:
        /// - Auto-starts <c>ThawTouch</c> when standing steady (&gt;= 0.6s) on a webbed teammate's node while unwebbed,
        ///   and sends <c>CancelThaw</c> if they walk away or lose tracking (never on ALL-STOP)
        /// - Auto-picks up staged items on steady dwell (&gt;= 0.6s)
        /// - At an unsealed vent/door anchor in R3 with a usable ward, auto-starts <c>BeginSeal</c> -&gt; <c>HoldAck</c> -&gt; <c>FinishSeal</c> (5s),
        ///   auto-cancelling on walk-away / gating (never sending server cancel on ALL-STOP).
        /// </summary>
        public static QueenHandsFreeDecision EvaluateQueenHandsFreeStep(
            QueenVentSealView view,
            bool actionsGated,
            bool isStopped,
            bool isStill,
            float stillnessSeconds,
            bool currentlyHolding,
            string activeChannelId,
            string activeHoldSlot,
            string activeHoldNodeId,
            float holdElapsedSec,
            float nextAckAt,
            float nowSec,
            bool finishSent,
            bool autoThawActive,
            string activeThawTargetId,
            string activeThawNodeId,
            float finishRetryAfter = 0f,
            float sealDurationSec = DefaultSealDurationSeconds,
            float nextBeginRetryAt = 0f,
            float nextPickupRetryAt = 0f,
            float nextThawRetryAt = 0f,
            float requiredStillnessSec = DefaultSteadyStillnessSeconds)
        {
            var decision = new QueenHandsFreeDecision
            {
                action = QueenHandsFreeAction.None,
                channelId = activeChannelId,
                slot = activeHoldSlot
            };

            if (view == null || !view.IsQueen)
            {
                if (currentlyHolding)
                {
                    decision.action = QueenHandsFreeAction.CancelSeal;
                    decision.sendServerCancel = !finishSent && !isStopped && !string.IsNullOrEmpty(activeChannelId);
                }
                else if (autoThawActive)
                {
                    decision.action = QueenHandsFreeAction.CancelThaw;
                    decision.targetId = activeThawTargetId;
                    decision.sendServerCancel = !isStopped;
                }
                return decision;
            }

            string ventNode = string.IsNullOrEmpty(view.ventNodeId) ? DefaultVentNodeId : view.ventNodeId;
            string doorNode = string.IsNullOrEmpty(view.doorNodeId) ? DefaultDoorNodeId : view.doorNodeId;

            // 1. Active 5s seal hold lifecycle
            if (currentlyHolding)
            {
                bool isDoor = string.Equals(activeHoldSlot, "door", StringComparison.OrdinalIgnoreCase) ||
                              (!string.Equals(activeHoldSlot, "vent", StringComparison.OrdinalIgnoreCase) &&
                               string.Equals(activeHoldNodeId, doorNode, StringComparison.Ordinal));
                string expectedNode = !string.IsNullOrEmpty(activeHoldNodeId)
                    ? activeHoldNodeId
                    : (isDoor ? doorNode : ventNode);
                bool anchorAlreadySealed = isDoor ? view.doorSealed : view.ventSealed;
                bool atExpectedNode = !string.IsNullOrEmpty(view.myNodeId) &&
                                      string.Equals(view.myNodeId, expectedNode, StringComparison.Ordinal);
                bool validPhase = string.Equals(view.phase, "R3", StringComparison.OrdinalIgnoreCase);

                bool shouldCancel = actionsGated || view.downed || view.webbed || !isStill || !atExpectedNode || !validPhase || anchorAlreadySealed;
                if (shouldCancel)
                {
                    string chan = !string.IsNullOrEmpty(activeChannelId)
                        ? activeChannelId
                        : (view.activeHold != null ? view.activeHold.id : null);
                    decision.action = QueenHandsFreeAction.CancelSeal;
                    decision.channelId = chan;
                    decision.slot = isDoor ? "door" : "vent";
                    decision.sendServerCancel = !finishSent && !isStopped && !view.downed && !view.webbed && !anchorAlreadySealed && !string.IsNullOrEmpty(chan);
                    decision.progress01 = 0f;
                    return decision;
                }

                float duration = Mathf.Max(0.25f, sealDurationSec);
                float progress = view.activeHold != null
                    ? Mathf.Clamp01(1f - (view.activeHold.remainingMs / (duration * 1000f)))
                    : Mathf.Clamp01(Mathf.Max(0f, holdElapsedSec) / duration);
                decision.progress01 = progress;
                decision.slot = isDoor ? "door" : "vent";

                bool serverRemainingDone = view.activeHold != null && view.activeHold.remainingMs <= 0;
                bool elapsedDone = holdElapsedSec >= duration;

                if (!finishSent && nowSec >= finishRetryAfter && (serverRemainingDone || elapsedDone))
                {
                    decision.action = QueenHandsFreeAction.FinishSeal;
                    decision.channelId = activeChannelId;
                    return decision;
                }

                if (nowSec >= nextAckAt && !string.IsNullOrEmpty(activeChannelId))
                {
                    decision.action = QueenHandsFreeAction.SendHoldAck;
                    decision.channelId = activeChannelId;
                    return decision;
                }

                return decision;
            }

            // 2. Active Thaw-Touch rescue lifecycle
            if (autoThawActive || view.activeThaw != null)
            {
                string thawTarget = !string.IsNullOrEmpty(activeThawTargetId)
                    ? activeThawTargetId
                    : (view.activeThaw != null ? view.activeThaw.targetId : "");
                string thawNode = !string.IsNullOrEmpty(activeThawNodeId)
                    ? activeThawNodeId
                    : (view.activeThaw != null ? view.activeThaw.nodeId : "");
                bool targetStillWebbed = IsPlayerStillWebbed(view.players, thawTarget);
                bool atThawNode = string.IsNullOrEmpty(thawNode) ||
                                  (!string.IsNullOrEmpty(view.myNodeId) && string.Equals(view.myNodeId, thawNode, StringComparison.Ordinal));

                bool shouldCancelThaw = actionsGated || view.downed || view.webbed || !isStill || !atThawNode || !IsRoundPhase(view.phase);
                if (shouldCancelThaw)
                {
                    decision.action = QueenHandsFreeAction.CancelThaw;
                    decision.targetId = thawTarget;
                    decision.nodeId = thawNode;
                    bool serverStillActive = view.activeThaw != null || targetStillWebbed;
                    decision.sendServerCancel = serverStillActive && !isStopped && !view.downed && !view.webbed;
                    decision.progress01 = 0f;
                    return decision;
                }

                if (view.activeThaw != null)
                {
                    decision.progress01 = Mathf.Clamp01(1f - (view.activeThaw.remainingMs / (float)ThawTouchMs));
                }
                decision.targetId = thawTarget;
                decision.nodeId = thawNode;
                return decision;
            }

            // 3. Idle: require ungated, alive, unwebbed, no un-adopted hold, and steady stillness >= requiredStillnessSec
            if (actionsGated || view.downed || view.webbed) return decision;
            if (view.activeHold != null && !string.IsNullOrEmpty(view.activeHold.id)) return decision;

            bool steady = isStill && stillnessSeconds >= Mathf.Max(0.05f, requiredStillnessSec);
            if (!steady) return decision;

            string phase = view.phase ?? "";

            // Priority A: Auto-Thaw webbed teammate at current node
            if (IsRoundPhase(phase) && !string.IsNullOrEmpty(view.myNodeId) && nowSec >= nextThawRetryAt)
            {
                QueenPlayerState webbedMate = FindThawableTeammateAtNode(view);
                if (webbedMate != null)
                {
                    decision.action = QueenHandsFreeAction.BeginThaw;
                    decision.targetId = webbedMate.id;
                    decision.nodeId = view.myNodeId;
                    return decision;
                }
            }

            // Priority B: Auto-Pickup staged item at current node
            if (IsMovingPhase(phase) && !string.IsNullOrEmpty(view.myNodeId) && nowSec >= nextPickupRetryAt)
            {
                QueenItemState staged = FindBestStagedItemAtNode(view.items, view.myNodeId);
                if (staged != null)
                {
                    decision.action = QueenHandsFreeAction.PickupItem;
                    decision.itemId = staged.id;
                    decision.nodeId = view.myNodeId;
                    return decision;
                }
            }

            // Priority C: R3 5s Auto-Seal at unsealed vent or door anchor
            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(view.myNodeId) &&
                nowSec >= nextBeginRetryAt)
            {
                bool onUnsealedVent = string.Equals(view.myNodeId, ventNode, StringComparison.Ordinal) && !view.ventSealed;
                bool onUnsealedDoor = !onUnsealedVent && string.Equals(view.myNodeId, doorNode, StringComparison.Ordinal) && !view.doorSealed;
                if (onUnsealedVent || onUnsealedDoor)
                {
                    QueenItemState sealWard = FindCarriedSealWard(view);
                    if (sealWard != null)
                    {
                        decision.action = QueenHandsFreeAction.BeginSeal;
                        decision.itemId = sealWard.id;
                        decision.nodeId = onUnsealedVent ? ventNode : doorNode;
                        decision.slot = onUnsealedVent ? "vent" : "door";
                        return decision;
                    }
                }
            }

            return decision;
        }

        private static string SelectNearestStrikeTarget(QueenVentSealView view)
        {
            if (view == null || view.strikeTargets == null || view.strikeTargets.Count == 0) return null;

            if (!string.IsNullOrEmpty(view.myNodeId) && view.enemies != null)
            {
                for (int i = 0; i < view.strikeTargets.Count; i++)
                {
                    string id = view.strikeTargets[i];
                    if (string.IsNullOrEmpty(id)) continue;
                    for (int e = 0; e < view.enemies.Count; e++)
                    {
                        QueenEnemyState enemy = view.enemies[e];
                        if (enemy != null && enemy.alive &&
                            string.Equals(enemy.id, id, StringComparison.Ordinal) &&
                            string.Equals(enemy.nodeId, view.myNodeId, StringComparison.Ordinal))
                        {
                            return id;
                        }
                    }
                }
            }

            return FirstNonEmpty(view.strikeTargets);
        }

        private static bool IsPlayerStillWebbed(List<QueenPlayerState> players, string targetId)
        {
            if (players == null || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < players.Count; i++)
            {
                QueenPlayerState p = players[i];
                if (p != null && string.Equals(p.id, targetId, StringComparison.Ordinal))
                {
                    return p.connected && !p.downed && p.webbed;
                }
            }
            return false;
        }

        private static string FormatPhaseBannerBody(QueenVentSealView view, string phase)
        {
            if (string.Equals(phase, "PREP", StringComparison.OrdinalIgnoreCase))
            {
                return "PREP: GATHER WEB CUTTER, HOLY WATER & ZAMZAM WATER";
            }

            if (string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R1: CLEAR SPIDERLINGS (" + alive + " LEFT)"
                    : "R1: CLEAR SPIDERLINGS";
            }

            if (string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 1: REGROUP & COLLECT WARDS";
            }

            if (string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase))
            {
                int alive = CountAliveEnemies(view.enemies);
                return alive > 0
                    ? "R2: REPEL BROODLINGS (" + alive + " LEFT)"
                    : "R2: SURVIVE QUEEN PROWL";
            }

            if (string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase))
            {
                return "BREATHER 2: PREPARE FOR VENT & DOOR SEAL";
            }

            if (string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase))
            {
                if (!view.ventSealed && !view.doorSealed)
                {
                    return "R3: SEAL VENT & DOOR (0/2)";
                }
                if (view.ventSealed && !view.doorSealed)
                {
                    return "R3: VENT SEALED - SEAL DOOR (1/2)";
                }
                if (!view.ventSealed && view.doorSealed)
                {
                    return "R3: DOOR SEALED - SEAL VENT (1/2)";
                }
                return "QUEEN BANISHED — VENT & DOOR SEALED";
            }

            return string.IsNullOrEmpty(phase) ? "" : "THE QUEEN: " + phase.ToUpperInvariant();
        }

        private static QueenPlayerState FindThawableTeammateAtNode(QueenVentSealView view)
        {
            if (view == null || view.players == null || view.players.Count == 0 || string.IsNullOrEmpty(view.myNodeId))
            {
                return null;
            }

            QueenPlayerState best = null;
            bool bestBusy = false;
            for (int i = 0; i < view.players.Count; i++)
            {
                QueenPlayerState p = view.players[i];
                if (p == null || string.IsNullOrEmpty(p.id)) continue;
                if (!string.IsNullOrEmpty(view.myId) && string.Equals(p.id, view.myId, StringComparison.Ordinal)) continue;
                if (!p.connected || p.downed || !p.webbed) continue;
                if (!string.Equals(p.nodeId, view.myNodeId, StringComparison.Ordinal)) continue;

                // Helpers may share a target (first to finish wins), but a teammate nobody is helping comes first.
                bool busy = IsTargetAlreadyBeingThawed(view.thaws, p.id);
                if (best == null || (bestBusy && !busy) || (bestBusy == busy && string.CompareOrdinal(p.id, best.id) < 0))
                {
                    best = p;
                    bestBusy = busy;
                }
            }

            return best;
        }

        private static bool IsTargetAlreadyBeingThawed(List<QueenThawState> thaws, string targetId)
        {
            if (thaws == null || thaws.Count == 0 || string.IsNullOrEmpty(targetId)) return false;
            for (int i = 0; i < thaws.Count; i++)
            {
                QueenThawState th = thaws[i];
                if (th != null && string.Equals(th.targetId, targetId, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private static QueenItemState FindBestStagedItemAtNode(List<QueenItemState> items, string nodeId)
        {
            if (items == null || items.Count == 0 || string.IsNullOrEmpty(nodeId)) return null;

            QueenItemState best = null;
            int bestPriority = int.MaxValue;

            for (int i = 0; i < items.Count; i++)
            {
                QueenItemState item = items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                if (!string.Equals(item.state, "STAGED", StringComparison.OrdinalIgnoreCase)) continue;
                if (!string.Equals(item.nodeId, nodeId, StringComparison.Ordinal)) continue;

                int prio = PickupPriority(item.typeId);
                if (best == null || prio < bestPriority ||
                    (prio == bestPriority && string.CompareOrdinal(item.id, best.id) < 0))
                {
                    best = item;
                    bestPriority = prio;
                }
            }

            return best;
        }

        private static int PickupPriority(string typeId)
        {
            if (string.Equals(typeId, "D02", StringComparison.OrdinalIgnoreCase)) return 0;
            if (string.Equals(typeId, "D23", StringComparison.OrdinalIgnoreCase)) return 1;
            if (string.Equals(typeId, "CUTTER", StringComparison.OrdinalIgnoreCase)) return 2;
            return 3;
        }

        private static bool IsCarriedByMe(QueenVentSealView view, QueenItemState item)
        {
            if (view == null || item == null || string.IsNullOrEmpty(item.id)) return false;

            bool carriedByMe =
                string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase) &&
                !string.IsNullOrEmpty(view.myId) &&
                string.Equals(item.carriedBy, view.myId, StringComparison.Ordinal);

            bool inMyInventory =
                view.inventory != null &&
                ContainsOrdinal(view.inventory, item.id) &&
                (string.IsNullOrEmpty(item.state) || string.Equals(item.state, "CARRIED", StringComparison.OrdinalIgnoreCase));

            return carriedByMe || inMyInventory;
        }

        private static QueenItemState FindCarriedCutter(QueenVentSealView view)
        {
            if (view == null || view.items == null || view.items.Count == 0) return null;

            for (int i = 0; i < view.items.Count; i++)
            {
                QueenItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;
                bool isCutter = string.Equals(item.typeId, "CUTTER", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(item.typeId, "KNIFE", StringComparison.OrdinalIgnoreCase) ||
                                string.Equals(item.id, "knife", StringComparison.OrdinalIgnoreCase);
                if (!isCutter) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                return item;
            }

            return null;
        }

        private static QueenItemState FindCarriedSealWard(QueenVentSealView view)
        {
            if (view == null || view.items == null || view.items.Count == 0) return null;
            if (view.sanity < WardSanityCost) return null;

            QueenItemState best = null;
            int bestPrio = int.MaxValue;

            for (int i = 0; i < view.items.Count; i++)
            {
                QueenItemState item = view.items[i];
                if (item == null || string.IsNullOrEmpty(item.id)) continue;

                bool isD02 = string.Equals(item.typeId, "D02", StringComparison.OrdinalIgnoreCase);
                bool isD23 = !isD02 && string.Equals(item.typeId, "D23", StringComparison.OrdinalIgnoreCase);
                if (!isD02 && !isD23) continue;
                if (!IsCarriedByMe(view, item)) continue;
                if (item.spent || item.uses <= 0) continue;
                if (item.readyAt > 0L && view.serverAtMs > 0L && view.serverAtMs < item.readyAt) continue;

                int prio = isD02 ? 0 : 1;
                if (best == null || prio < bestPrio ||
                    (prio == bestPrio && string.CompareOrdinal(item.id, best.id) < 0))
                {
                    best = item;
                    bestPrio = prio;
                }
            }

            return best;
        }

        private static string ResolveEnemyLabel(List<QueenEnemyState> enemies, string targetId)
        {
            if (enemies != null)
            {
                for (int i = 0; i < enemies.Count; i++)
                {
                    QueenEnemyState e = enemies[i];
                    if (e != null && string.Equals(e.id, targetId, StringComparison.Ordinal))
                    {
                        if (string.Equals(e.kind, "spiderling", StringComparison.OrdinalIgnoreCase)) return "SPIDERLING";
                        if (string.Equals(e.kind, "broodling", StringComparison.OrdinalIgnoreCase)) return "BROODLING";
                        break;
                    }
                }
            }
            return "ENEMY";
        }

        private static int CountAliveEnemies(List<QueenEnemyState> enemies)
        {
            if (enemies == null || enemies.Count == 0) return 0;
            int count = 0;
            for (int i = 0; i < enemies.Count; i++)
            {
                if (enemies[i] != null && enemies[i].alive) count++;
            }
            return count;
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

        private static string FirstNonEmpty(List<string> list)
        {
            if (list == null) return null;
            for (int i = 0; i < list.Count; i++)
            {
                if (!string.IsNullOrEmpty(list[i])) return list[i];
            }
            return null;
        }

        private static void ParseStringList(JArray arr, List<string> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                string val = SafeString(arr[i]);
                if (!string.IsNullOrEmpty(val) && seen.Add(val))
                {
                    dest.Add(val);
                }
            }
        }

        private static void ParsePlayers(JArray arr, List<QueenPlayerState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string name = SafeString(obj["name"]);
                if (string.IsNullOrWhiteSpace(name)) name = id;
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int hp = Math.Max(0, SafeInt(obj["hp"], 100));
                int sanity = Math.Max(0, SafeInt(obj["sanity"], 100));
                bool downed = SafeBool(obj["downed"], false);
                bool webbed = SafeBool(obj["webbed"], false);
                bool connected = SafeBool(obj["connected"], true);

                dest.Add(new QueenPlayerState(id, name, nodeId, hp, sanity, downed, webbed, connected));
            }
        }

        private static void ParseThaws(JArray arr, List<QueenThawState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string helperId = SafeString(obj["helperId"]);
                string targetId = SafeString(obj["targetId"]);
                if (string.IsNullOrEmpty(helperId) || string.IsNullOrEmpty(targetId)) continue;

                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int remainingMs = Math.Max(0, SafeInt(obj["remainingMs"], 0));
                dest.Add(new QueenThawState(helperId, targetId, nodeId, remainingMs));
            }
        }

        private static void ParseItems(JArray arr, List<QueenItemState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string typeId = SafeString(obj["typeId"]) ?? "";
                string label = SafeString(obj["label"]);
                if (string.IsNullOrWhiteSpace(label)) label = id;
                string state = SafeString(obj["state"]) ?? "";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                string carriedBy = SafeString(obj["carriedBy"]) ?? "";
                int uses = Math.Max(0, SafeInt(obj["uses"], 0));
                bool spent = SafeBool(obj["spent"], false);
                long readyAt = Math.Max(0L, SafeLong(obj["readyAt"], 0L));

                dest.Add(new QueenItemState(id, typeId, label, state, nodeId, carriedBy, uses, spent, readyAt));
            }
        }

        private static void ParseEnemies(JArray arr, List<QueenEnemyState> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string kind = SafeString(obj["kind"]) ?? "enemy";
                string nodeId = SafeString(obj["nodeId"]) ?? "";
                int health = Math.Max(0, SafeInt(obj["health"], 0));
                bool alive = SafeBool(obj["alive"], health > 0);
                long stumbledUntil = Math.Max(0L, SafeLong(obj["stumbledUntil"], 0L));

                dest.Add(new QueenEnemyState(id, kind, nodeId, health, alive, stumbledUntil));
            }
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

        private static long SafeLong(JToken token, long fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try { return Convert.ToInt64(val.Value); } catch { return fallback; }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        return double.IsNaN(d) || double.IsInfinity(d) ? fallback : (long)Math.Round(d);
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
    /// Dedicated AR world presenter and context ritual HUD for The Queen H3-01 Vent Seal:
    /// - AR octagonal Vent seal ring at <c>mouth</c> and Door seal ring at <c>tribute-door</c>
    ///   (amber pulsing when open -&gt; emerald solid when sealed)
    /// - AR Spiderling / Broodling markers (<c>MaxEnemies = 16</c>) with full slot recycling across R1 -&gt; R2 waves
    /// - Context HUD (sortingOrder 456, anchored at y 0.33..0.42) with 5s continuous press-and-hold for Vent/Door seals
    ///   plus 500ms <c>HoldAck</c> heartbeat, safe cancel on early release/pause (never on ALL-STOP),
    ///   instant <c>CutWeb</c>, and start-and-wait <c>ThawTouch</c> with tap-to-cancel (<c>CancelThaw</c>).
    ///
    /// Completely hidden and inert whenever <c>!IsQueenHaunt</c> for zero impact on Minotaur or Dracula modes.
    /// </summary>
    public sealed class QueenVentSealArPresenter : MonoBehaviour
    {
        private const int MaxEnemies = 16;
        private const int SealRingSegments = 8;
        private static readonly int BaseColorId = Shader.PropertyToID("_BaseColor");
        private static readonly int ColorId = Shader.PropertyToID("_Color");

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;

        [Header("Hands-Free & HUD")]
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private int sortingOrder = 456;
        [SerializeField] private bool requireRoomLocalization = false;

        [Header("Hold Tuning")]
        [SerializeField] private float holdDurationSeconds = 5.0f;
        [SerializeField] private float holdAckIntervalSeconds = 0.5f;
        [SerializeField] private float holdStartTimeoutSeconds = 2.5f;
        [SerializeField] private float strikeCooldownSeconds = 1.0f;
        [SerializeField] private float handsFreeStillnessSeconds = QueenVentSealLogic.DefaultSteadyStillnessSeconds;
        [SerializeField] private float handsFreeRetryBackoffSeconds = QueenVentSealLogic.DefaultRetryBackoffSeconds;

        [Header("AR Look (all alpha < 1 transparent unlit)")]
        [SerializeField] private float groundYOffset = 0f;
        [SerializeField] private Color sealOpenAmberColor = new Color(0.98f, 0.72f, 0.16f, 0.66f);
        [SerializeField] private Color sealClosedEmeraldColor = new Color(0.14f, 0.90f, 0.46f, 0.82f);
        [SerializeField] private Color spiderlingColor = new Color(0.82f, 0.24f, 0.28f, 0.76f);
        [SerializeField] private Color broodlingColor = new Color(0.58f, 0.22f, 0.86f, 0.74f);
        [SerializeField] private Color strikableColor = new Color(1.00f, 0.22f, 0.42f, 0.86f);

        private static readonly Color BannerBgColor = new Color(0.05f, 0.06f, 0.10f, 0.82f);
        private static readonly Color BannerWebbedBgColor = new Color(0.32f, 0.10f, 0.18f, 0.90f);
        private static readonly Color PickupBtnColor = new Color(0.16f, 0.46f, 0.76f, 0.94f);
        private static readonly Color CutWebBtnColor = new Color(0.84f, 0.36f, 0.14f, 0.96f);
        private static readonly Color ThawBtnColor = new Color(0.14f, 0.64f, 0.66f, 0.95f);
        private static readonly Color CancelThawBtnColor = new Color(0.56f, 0.44f, 0.16f, 0.95f);
        private static readonly Color SealBtnColor = new Color(0.18f, 0.66f, 0.42f, 0.96f);
        private static readonly Color StrikeBtnColor = new Color(0.68f, 0.18f, 0.46f, 0.94f);
        private static readonly Color HoldActiveBtnColor = new Color(0.86f, 0.58f, 0.12f, 0.96f);
        private static readonly Color ProgressTrackColor = new Color(0.05f, 0.07f, 0.10f, 0.80f);
        private static readonly Color ProgressFillColor = new Color(0.18f, 0.78f, 0.52f, 0.92f);

        private sealed class SealRingVisual
        {
            public string slot;
            public Transform root;
            public Material mat;
            public bool shown;
        }

        private sealed class EnemySlot
        {
            public string id;
            public string kind;
            public string nodeId;
            public int slotIndex;
            public bool active;
            public bool strikable;
            public bool shown;
            public float phase;
            public Transform root;
            public Material mat;
        }

        // ---- AR world state ----
        private Transform _arRoot;
        private SealRingVisual _ventRing;
        private SealRingVisual _doorRing;
        private readonly List<EnemySlot> _enemySlots = new List<EnemySlot>();
        private readonly Dictionary<string, EnemySlot> _enemySlotById = new Dictionary<string, EnemySlot>(StringComparer.Ordinal);
        private readonly Dictionary<string, int> _nodeSlotCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        private readonly List<Material> _materials = new List<Material>();

        private readonly Dictionary<string, Vector3> _nodeRoom = new Dictionary<string, Vector3>(StringComparer.Ordinal);
        private readonly HashSet<string> _strikeTargetSet = new HashSet<string>(StringComparer.Ordinal);

        private RoomPackageV2 _builtFrom;
        private RoomFrameConvention _builtConvention;
        private RoomGameLocation _location;
        private bool _lastActivePlay;
        private bool _shown;
        private float _animT;
        private int _activeEnemyCount;

        // ---- snapshot & recommendation state ----
        private QueenVentSealView _queenView = new QueenVentSealView();
        private QueenActionRecommendation _currentRec = QueenActionRecommendation.None();
        private bool _wired;
        private bool _handsFreeWired;
        private bool _uiDirty = true;
        private bool _lastGated = true;
        private bool _lastStrikeCooldown;
        private bool _lastHandsFreeMode = true;

        // ---- 5s press-and-hold & hands-free state ----
        private bool _holding;
        private bool _holdViaTouch;
        private bool _touchPointerDown;
        private bool _pendingTouchCancel;
        private bool _pointerDownStartedHold;
        private string _holdSlot = "vent";
        private string _holdNodeId;
        private string _holdChannelId;
        private string _lastCancelledChannelId;
        private bool _holdServerSeen;
        private bool _finishSent;
        private int _holdReleaseFrame = -1;
        private float _holdStartedAt;
        private float _nextAckAt;
        private float _finishRetryAfter;
        private float _nextBeginRetryAt;
        private float _nextPickupRetryAt;
        private float _nextThawRetryAt;
        private float _strikeReadyAt;
        private bool _autoThawActive;
        private string _autoThawTargetId;
        private string _autoThawNodeId;
        private float _fallbackStillSeconds;
        private string _lastStillNodeId;
        private int _lastProgressTenths = -1;
        private bool _lastProgressFinishSent;
        private bool _lastProgressThaw;
        private float _lastHandsFreeFill = -1f;

        // ---- HUD ----
        private Canvas _canvas;
        private Font _font;
        private GameObject _hudRoot;
        private Image _bannerBg;
        private Text _bannerText;
        private GameObject _handsFreeProgressRoot;
        private RectTransform _handsFreeProgressFill;
        private Text _handsFreeProgressText;
        private Button _actionButton;
        private Image _actionButtonBg;
        private Text _actionButtonLabel;
        private RectTransform _holdBar;
        private bool _uiAllowed = true;

        public bool HandsFreeMode
        {
            get => handsFreeMode;
            set
            {
                if (handsFreeMode != value)
                {
                    handsFreeMode = value;
                    _uiDirty = true;
                }
            }
        }

        public bool IsShowing => _shown;
        public bool IsHolding => _holding;
        public int ActiveEnemyCount => _activeEnemyCount;
        public QueenVentSealView CurrentView => _queenView;
        public QueenActionRecommendation CurrentRecommendation => _currentRec;

        public void Bind(MinotaurClient c, RoomLocationTracker t)
        {
            Bind(c, t, poseSource, handsFreeController);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p)
        {
            Bind(c, t, p, handsFreeController);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p, SpatialArHandsFreeController handsFree)
        {
            Unwire();
            client = c;
            tracker = t;
            if (p != null) poseSource = p;
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFree != null) handsFreeController = handsFree;
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            if (client != null && client.View != null)
            {
                OnSnapshot(client.View);
            }
            _uiDirty = true;
        }

        public void SetUiVisible(bool visible)
        {
            _uiAllowed = visible;
            if (_canvas != null)
            {
                _canvas.enabled = _uiAllowed && IsQueenActive();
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
            if (client != null && client.View != null)
            {
                OnSnapshot(client.View);
            }
            _uiDirty = true;
        }

        private void OnDisable()
        {
            CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
            ClearAutoThawState();
            Unwire();
            HideAllAr();
            HideHud();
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
            if (!_wired && client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.RoomPackageReady += OnRoomPackageReady;
                client.ActionsPausedChanged += OnPausedChanged;
                client.AllStopped += OnAllStop;
                client.Resumed += OnResumed;
                client.LinkStateChanged += OnLinkChanged;
                client.ServerError += OnServerError;
                _wired = true;
            }

            if (!_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash += OnHandsFreeCombatOrCutWeb;
                handsFreeController.OnPhonePoke += OnHandsFreeCombatOrCutWeb;
                handsFreeController.OnVolumeUpBatterySwap += OnHandsFreeVolumeUp;
                _handsFreeWired = true;
            }
        }

        private void Unwire()
        {
            if (_wired && client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.RoomPackageReady -= OnRoomPackageReady;
                client.ActionsPausedChanged -= OnPausedChanged;
                client.AllStopped -= OnAllStop;
                client.Resumed -= OnResumed;
                client.LinkStateChanged -= OnLinkChanged;
                client.ServerError -= OnServerError;
            }
            _wired = false;

            if (_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash -= OnHandsFreeCombatOrCutWeb;
                handsFreeController.OnPhonePoke -= OnHandsFreeCombatOrCutWeb;
                handsFreeController.OnVolumeUpBatterySwap -= OnHandsFreeVolumeUp;
            }
            _handsFreeWired = false;
        }

        // =================================================================== hands-free gesture events

        private void OnHandsFreeCombatOrCutWeb(float magnitude)
        {
            if (!handsFreeMode || !IsQueenActive() || IsActionsGated() || _queenView.downed) return;
            if (!QueenVentSealLogic.ResolveHandsFreeGestureAction(_queenView, actionsGated: false, out QueenGestureCommand cmd))
            {
                return;
            }

            if (cmd.kind == QueenGestureKind.CutWeb)
            {
                if (client != null && client.CutWeb(cmd.itemId))
                {
                    _uiDirty = true;
                }
                return;
            }

            if (cmd.kind == QueenGestureKind.StrikeEnemy && !string.IsNullOrEmpty(cmd.targetId))
            {
                float now = Time.realtimeSinceStartup;
                if (now < _strikeReadyAt) return;
                if (client != null && client.Strike(cmd.targetId))
                {
                    _strikeReadyAt = now + Mathf.Max(0.2f, strikeCooldownSeconds);
                    _uiDirty = true;
                }
            }
        }

        private void OnHandsFreeVolumeUp()
        {
            // Reserved hands-free hook; The Queen uses IMU Slash/Poke for CutWeb & Strike and proximity stillness for Seal/Thaw.
        }

        // =================================================================== client events

        private void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache)
        {
            _builtFrom = null;
        }

        private void OnPausedChanged(bool paused, string reason)
        {
            if (paused)
            {
                _fallbackStillSeconds = 0f;
                if (_holding)
                {
                    CancelActiveHold(sendServerCancel: client != null && !client.Stopped);
                }
                if (_autoThawActive)
                {
                    if (client != null && client.IsJoined && !client.Stopped) client.CancelThaw();
                    ClearAutoThawState();
                }
            }
            _uiDirty = true;
        }

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            // Never send Cancel when client.Stopped (ALL-STOP clears holds & thaws server-side).
            _touchPointerDown = false;
            _pendingTouchCancel = false;
            _fallbackStillSeconds = 0f;
            CancelActiveHold(sendServerCancel: false);
            ClearAutoThawState();
            _uiDirty = true;
        }

        private void OnResumed(MinotaurResumedEvent evt)
        {
            _uiDirty = true;
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined)
            {
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _fallbackStillSeconds = 0f;
                CancelActiveHold(sendServerCancel: false);
                ClearAutoThawState();
            }
            _uiDirty = true;
        }

        private void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;
            float backoff = Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);

            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextBeginRetryAt = now + backoff;
                if ((handsFreeMode || _touchPointerDown) &&
                    QueenVentSealLogic.CanAdoptServerHold(_queenView, currentlyHolding: false, _lastCancelledChannelId, out QueenHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, now);
                }
                else if (_holding && !_holdServerSeen)
                {
                    ClearHoldState();
                }
                _uiDirty = true;
                return;
            }

            if (_autoThawActive &&
                (string.Equals(code, "ALREADY_THAWING", StringComparison.Ordinal) ||
                 string.Equals(code, "NOT_WEBBED", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal)))
            {
                ClearAutoThawState();
                _nextThawRetryAt = now + backoff;
                _uiDirty = true;
            }

            if (QueenVentSealLogic.IsBeginHoldErrorCode(code))
            {
                _pendingTouchCancel = false;
            }

            if (!_holding) return;

            if (_finishSent && string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }

            if (!_holdServerSeen && now - _holdStartedAt < 0.75f &&
                QueenVentSealLogic.IsBeginHoldErrorCode(code))
            {
                ClearHoldState();
                _nextBeginRetryAt = now + backoff;
                _uiDirty = true;
            }
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (view == null || !view.IsQueenHaunt)
            {
                _queenView = new QueenVentSealView();
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _touchPointerDown = false;
                _pendingTouchCancel = false;
                _fallbackStillSeconds = 0f;
                ClearHoldState();
                ClearAutoThawState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            _queenView = QueenVentSealLogic.Parse(view.raw);
            if (!_queenView.IsQueen)
            {
                _lastActivePlay = false;
                _nextBeginRetryAt = 0f;
                _fallbackStillSeconds = 0f;
                ClearHoldState();
                ClearAutoThawState();
                HideAllAr();
                HideHud();
                _uiDirty = true;
                return;
            }

            string phase = _queenView.phase;
            _lastActivePlay = QueenVentSealLogic.IsMovingPhase(phase) ||
                              (string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase) && _lastActivePlay);

            SyncEnemyState();
            SyncHoldFromSnapshot();
            _uiDirty = true;
        }

        private void SyncEnemyState()
        {
            _strikeTargetSet.Clear();
            if (_queenView.strikeTargets != null)
            {
                for (int i = 0; i < _queenView.strikeTargets.Count; i++)
                {
                    if (!string.IsNullOrEmpty(_queenView.strikeTargets[i]))
                    {
                        _strikeTargetSet.Add(_queenView.strikeTargets[i]);
                    }
                }
            }

            var aliveIds = new HashSet<string>(StringComparer.Ordinal);
            List<QueenEnemyState> enemies = _queenView.enemies;
            for (int i = 0; i < enemies.Count; i++)
            {
                QueenEnemyState e = enemies[i];
                if (e != null && e.alive && !string.IsNullOrEmpty(e.id) && !string.IsNullOrEmpty(e.nodeId))
                {
                    aliveIds.Add(e.id);
                }
            }

            for (int i = 0; i < _enemySlots.Count; i++)
            {
                _enemySlots[i].active = false;
                _enemySlots[i].strikable = false;
            }
            _nodeSlotCounts.Clear();

            for (int i = 0; i < enemies.Count; i++)
            {
                QueenEnemyState e = enemies[i];
                if (e == null || !e.alive || string.IsNullOrEmpty(e.id) || string.IsNullOrEmpty(e.nodeId)) continue;

                if (!_enemySlotById.TryGetValue(e.id, out EnemySlot slot))
                {
                    // Recycle any inactive slot whose previous enemy ID is no longer alive (R1 Spiderlings -> R2 Brood waves).
                    EnemySlot recyclable = null;
                    for (int s = 0; s < _enemySlots.Count; s++)
                    {
                        EnemySlot candidate = _enemySlots[s];
                        if (!candidate.active && (string.IsNullOrEmpty(candidate.id) || !aliveIds.Contains(candidate.id)))
                        {
                            recyclable = candidate;
                            break;
                        }
                    }

                    if (recyclable != null)
                    {
                        if (!string.IsNullOrEmpty(recyclable.id)) _enemySlotById.Remove(recyclable.id);
                        recyclable.id = e.id;
                        if (recyclable.root != null) recyclable.root.name = "QueenEnemy_" + e.id;
                        slot = recyclable;
                        _enemySlotById[e.id] = slot;
                    }
                    else
                    {
                        if (_enemySlots.Count >= MaxEnemies) continue;
                        slot = CreateEnemySlot(e.id, _enemySlots.Count);
                        _enemySlotById[e.id] = slot;
                        _enemySlots.Add(slot);
                    }
                }

                _nodeSlotCounts.TryGetValue(e.nodeId, out int countOnNode);
                _nodeSlotCounts[e.nodeId] = countOnNode + 1;

                slot.kind = e.kind;
                slot.nodeId = e.nodeId;
                slot.slotIndex = countOnNode;
                slot.strikable = _strikeTargetSet.Contains(e.id);
                slot.active = true;
            }
        }

        private void SyncHoldFromSnapshot()
        {
            if (_queenView.activeHold == null ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(_queenView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (_queenView.activeThaw != null)
            {
                _autoThawActive = true;
                _autoThawTargetId = _queenView.activeThaw.targetId;
                _autoThawNodeId = _queenView.activeThaw.nodeId;
            }
            else if (_autoThawActive && (_queenView.downed || _queenView.webbed))
            {
                ClearAutoThawState();
            }

            if (!_holding)
            {
                if (_pendingTouchCancel)
                {
                    if (_queenView.activeHold != null && !string.IsNullOrEmpty(_queenView.activeHold.id))
                    {
                        string cancelledId = _queenView.activeHold.id;
                        _lastCancelledChannelId = cancelledId;
                        _pendingTouchCancel = false;
                        if (client != null && client.IsJoined && !client.Stopped)
                        {
                            client.Cancel(cancelledId);
                        }
                        _uiDirty = true;
                    }
                    return;
                }

                if ((handsFreeMode || _touchPointerDown) &&
                    QueenVentSealLogic.CanAdoptServerHold(_queenView, currentlyHolding: false, _lastCancelledChannelId, out QueenHoldState adopted))
                {
                    AdoptServerHold(adopted, viaTouch: !handsFreeMode, Time.realtimeSinceStartup);
                    _uiDirty = true;
                }
                return;
            }

            if (_queenView.downed || _queenView.webbed)
            {
                // Server already cancelled holds on player downed/webbed.
                CancelActiveHold(sendServerCancel: false);
                return;
            }

            if (_queenView.activeHold != null)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(_queenView.activeHold.id, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }

                _holdServerSeen = true;
                if (!string.IsNullOrEmpty(_queenView.activeHold.id))
                {
                    _holdChannelId = _queenView.activeHold.id;
                }
                if (!string.IsNullOrEmpty(_queenView.activeHold.nodeId))
                {
                    _holdNodeId = _queenView.activeHold.nodeId;
                }
                if (!string.IsNullOrEmpty(_queenView.activeHold.slot))
                {
                    _holdSlot = _queenView.activeHold.slot;
                }
                else if (string.Equals(_queenView.activeHold.nodeId, _queenView.doorNodeId, StringComparison.Ordinal))
                {
                    _holdSlot = "door";
                }
                else
                {
                    _holdSlot = "vent";
                }
            }
            else if (_holdServerSeen || _finishSent)
            {
                ClearHoldState();
            }
        }

        // =================================================================== update & hold loop

        private void Update()
        {
            if (!IsQueenActive())
            {
                if (_holding) ClearHoldState();
                ClearAutoThawState();
                _fallbackStillSeconds = 0f;
                HideHud();
                return;
            }

            float now = Time.realtimeSinceStartup;
            float dt = Time.unscaledDeltaTime;
            bool gated = IsActionsGated();
            bool strikeOnCooldown = now < _strikeReadyAt;

            if (gated != _lastGated || strikeOnCooldown != _lastStrikeCooldown || handsFreeMode != _lastHandsFreeMode)
            {
                _lastGated = gated;
                _lastStrikeCooldown = strikeOnCooldown;
                _lastHandsFreeMode = handsFreeMode;
                _uiDirty = true;
            }

            if (handsFreeMode)
            {
                TickHandsFree(now, dt, gated);
            }
            else if (_holding)
            {
                TickActiveHold(now, gated);
            }

            if (_uiDirty)
            {
                RefreshHud(now, gated);
            }
        }

        private void TickHandsFree(float now, float dt, bool gated)
        {
            string curNode = _queenView != null ? _queenView.myNodeId : null;
            if (gated || _queenView.downed || _queenView.webbed || string.IsNullOrEmpty(curNode) ||
                !string.Equals(curNode, _lastStillNodeId, StringComparison.Ordinal))
            {
                _lastStillNodeId = curNode;
                _fallbackStillSeconds = 0f;
            }
            else
            {
                _fallbackStillSeconds += dt;
            }

            bool isStill;
            float stillnessSeconds;
            if (handsFreeController != null)
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                isStill = motion.IsStill;
                stillnessSeconds = motion.StillnessSeconds;
            }
            else
            {
                isStill = true;
                stillnessSeconds = _fallbackStillSeconds;
            }

            float elapsed = _holding ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            bool isStopped = client != null && client.Stopped;
            QueenHandsFreeDecision step = QueenVentSealLogic.EvaluateQueenHandsFreeStep(
                _queenView,
                gated,
                isStopped,
                isStill,
                stillnessSeconds,
                _holding,
                _holdChannelId,
                _holdSlot,
                _holdNodeId,
                elapsed,
                _nextAckAt,
                now,
                _finishSent,
                _autoThawActive,
                _autoThawTargetId,
                _autoThawNodeId,
                _finishRetryAfter,
                holdDurationSeconds,
                _nextBeginRetryAt,
                _nextPickupRetryAt,
                _nextThawRetryAt,
                handsFreeStillnessSeconds);

            float backoff = Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);
            switch (step.action)
            {
                case QueenHandsFreeAction.PickupItem:
                    _nextPickupRetryAt = now + backoff;
                    if (client != null && client.PickupItem(step.itemId))
                    {
                        _uiDirty = true;
                    }
                    break;

                case QueenHandsFreeAction.BeginSeal:
                    _nextBeginRetryAt = now + backoff;
                    if (client != null && client.BeginSeal(step.nodeId, step.itemId))
                    {
                        BeginLocalHold(step.slot, null, serverSeen: false, viaTouch: false, now, step.nodeId);
                        _uiDirty = true;
                    }
                    break;

                case QueenHandsFreeAction.SendHoldAck:
                    if (client != null && client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                    }
                    break;

                case QueenHandsFreeAction.FinishSeal:
                    _finishSent = true;
                    if (client != null) client.FinishSeal(step.channelId);
                    break;

                case QueenHandsFreeAction.CancelSeal:
                    CancelActiveHold(sendServerCancel: step.sendServerCancel);
                    _nextBeginRetryAt = now + backoff;
                    _uiDirty = true;
                    break;

                case QueenHandsFreeAction.BeginThaw:
                    _nextThawRetryAt = now + backoff;
                    if (client != null && client.ThawTouch(step.targetId))
                    {
                        _autoThawActive = true;
                        _autoThawTargetId = step.targetId;
                        _autoThawNodeId = step.nodeId;
                        _uiDirty = true;
                    }
                    break;

                case QueenHandsFreeAction.CancelThaw:
                    if (step.sendServerCancel && client != null && client.IsJoined && !client.Stopped)
                    {
                        client.CancelThaw();
                    }
                    ClearAutoThawState();
                    _nextThawRetryAt = now + backoff;
                    _uiDirty = true;
                    break;
            }

            if (_holding && !_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _nextBeginRetryAt = now + backoff;
                _uiDirty = true;
            }

            if (_autoThawActive && _queenView.activeThaw == null && now >= _nextThawRetryAt)
            {
                ClearAutoThawState();
                _uiDirty = true;
            }

            UpdateHandsFreeProgressBar(step.progress01);
        }

        private void TickActiveHold(float now, bool gated)
        {
            if (gated || _queenView.downed || _queenView.webbed)
            {
                bool shouldSendCancel = client != null && client.IsJoined && !client.Stopped &&
                                        !_queenView.downed && !_queenView.webbed;
                CancelActiveHold(sendServerCancel: shouldSendCancel);
                _uiDirty = true;
                return;
            }

            float elapsed = Mathf.Max(0f, now - _holdStartedAt);
            float duration = Mathf.Max(0.25f, holdDurationSeconds);

            // Heartbeat HoldAck every 500ms while held; only advance timer once an ack is actually sent.
            if (now >= _nextAckAt && client != null && !string.IsNullOrEmpty(_holdChannelId))
            {
                if (client.HoldAck(_holdChannelId))
                {
                    _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
                }
            }

            bool serverRemainingDone = _queenView.activeHold != null && _queenView.activeHold.remainingMs <= 0;
            bool elapsedDone = elapsed >= duration;

            if (!_finishSent && now >= _finishRetryAfter && (serverRemainingDone || elapsedDone))
            {
                _finishSent = true;
                if (client != null)
                {
                    client.FinishSeal(_holdChannelId);
                }
            }

            if (!_holdServerSeen && elapsed > holdStartTimeoutSeconds)
            {
                ClearHoldState();
                _uiDirty = true;
                return;
            }

            float progress = _queenView.activeHold != null
                ? Mathf.Clamp01(1f - (_queenView.activeHold.remainingMs / (duration * 1000f)))
                : Mathf.Clamp01(elapsed / duration);
            SetHoldBar(progress);

            if (_actionButtonLabel != null)
            {
                float rem = Mathf.Max(0f, duration * (1f - progress));
                string prefix = string.Equals(_holdSlot, "door", StringComparison.OrdinalIgnoreCase)
                    ? "HOLD SEAL DOOR"
                    : "HOLD SEAL VENT";
                _actionButtonLabel.text = _finishSent ? prefix + " (FINISHING...)" : string.Format("{0} ({1:0.0}s)", prefix, rem);
            }
        }

        private void LateUpdate()
        {
            if (client == null || !IsQueenActive())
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
            bool frozen = client.Stopped;
            float dt = frozen ? 0f : Time.unscaledDeltaTime;
            _animT += dt;
            float pulse = 0.5f + 0.5f * Mathf.Sin(_animT * Mathf.PI * 1.0f); // <= 0.5 Hz gentle pulse

            UpdateSealRings(frozen, pulse);
            UpdateEnemyMarkers(frozen, pulse);
        }

        // =================================================================== gating & input handlers

        private bool IsQueenActive()
        {
            return client != null && client.View != null && client.View.IsQueenHaunt &&
                   _queenView != null && _queenView.IsQueen;
        }

        private bool LocalizationLost()
        {
            if (!requireRoomLocalization || tracker == null || !tracker.IsActive) return false;
            RoomGameLocation loc = tracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        private bool IsActionsGated()
        {
            return client == null || !client.IsJoined || client.ActionsPaused || client.Stopped || client.HostPaused ||
                   client.LocalTracking != HauntTracking.Tracking || LocalizationLost();
        }

        private void OnActionPointerDown()
        {
            _touchPointerDown = true;
            _pendingTouchCancel = false;
            _pointerDownStartedHold = false;
            if (handsFreeMode || !IsQueenActive() || IsActionsGated() || _holding) return;

            QueenActionRecommendation rec = QueenVentSealLogic.ResolvePrimaryAction(_queenView, actionsGated: false);
            if (!rec.requiresHold) return;

            float now = Time.realtimeSinceStartup;
            if (rec.kind == QueenActionKind.BeginSeal)
            {
                if (now < _nextBeginRetryAt) return;
                if (!client.BeginSeal(rec.nodeId, rec.itemId)) return;
                _pointerDownStartedHold = true;
                BeginLocalHold(rec.slot, null, serverSeen: false, viaTouch: true, now, rec.nodeId);
            }
            else if (rec.kind == QueenActionKind.ContinueSealHold)
            {
                if (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                    string.Equals(rec.channelId, _lastCancelledChannelId, StringComparison.Ordinal))
                {
                    return;
                }
                _pointerDownStartedHold = true;
                BeginLocalHold(rec.slot, rec.channelId, serverSeen: true, viaTouch: true, now, rec.nodeId);
                if (!string.IsNullOrEmpty(rec.channelId))
                {
                    client.HoldAck(rec.channelId);
                }
            }
            _uiDirty = true;
        }

        private void OnActionPointerUp()
        {
            _touchPointerDown = false;
            if (_pointerDownStartedHold)
            {
                // Always suppress the same-release onClick even if the server already finished or errored the hold.
                _holdReleaseFrame = Time.frameCount;
                _pointerDownStartedHold = false;
            }
            if (!_holding || !_holdViaTouch) return;

            _holdReleaseFrame = Time.frameCount;
            if (!_finishSent)
            {
                if (!_holdServerSeen && string.IsNullOrEmpty(_holdChannelId))
                {
                    _pendingTouchCancel = true;
                }
                CancelActiveHold(sendServerCancel: client != null && client.IsJoined && !client.Stopped);
            }
            else
            {
                ClearHoldState();
            }
            _uiDirty = true;
        }

        private void OnActionClicked()
        {
            if (handsFreeMode || _holding || Time.frameCount == _holdReleaseFrame) return;
            if (!IsQueenActive() || IsActionsGated()) return;

            QueenActionRecommendation rec = QueenVentSealLogic.ResolvePrimaryAction(_queenView, actionsGated: false);
            if (rec.requiresHold || rec.kind == QueenActionKind.None) return;

            switch (rec.kind)
            {
                case QueenActionKind.ContinueThaw:
                    client.CancelThaw();
                    break;
                case QueenActionKind.CutWeb:
                    client.CutWeb(rec.itemId);
                    break;
                case QueenActionKind.ThawTouch:
                    client.ThawTouch(rec.targetId);
                    break;
                case QueenActionKind.PickupItem:
                    client.PickupItem(rec.itemId);
                    break;
                case QueenActionKind.StrikeEnemy:
                    if (Time.realtimeSinceStartup < _strikeReadyAt) return;
                    if (client.Strike(rec.targetId))
                    {
                        _strikeReadyAt = Time.realtimeSinceStartup + Mathf.Max(0.2f, strikeCooldownSeconds);
                        _uiDirty = true;
                    }
                    break;
            }
        }

        private void BeginLocalHold(string slot, string channelId, bool serverSeen, bool viaTouch, float now, string holdNodeId = null)
        {
            _holding = true;
            _holdViaTouch = viaTouch;
            _holdSlot = string.Equals(slot, "door", StringComparison.OrdinalIgnoreCase) ? "door" : "vent";
            _holdNodeId = holdNodeId;
            _holdChannelId = channelId;
            _holdServerSeen = serverSeen;
            _finishSent = false;
            _holdStartedAt = now;
            _nextAckAt = now + Mathf.Max(0.15f, holdAckIntervalSeconds);
            _finishRetryAfter = 0f;
            _lastProgressTenths = -1;
            _lastProgressFinishSent = false;
            _lastHandsFreeFill = -1f;
            SetHoldBar(0f);
        }

        private void AdoptServerHold(QueenHoldState adopted, bool viaTouch, float now)
        {
            if (adopted == null) return;
            string slot = !string.IsNullOrEmpty(adopted.slot)
                ? adopted.slot
                : (string.Equals(adopted.nodeId, _queenView.doorNodeId, StringComparison.Ordinal) ? "door" : "vent");
            float dur = Mathf.Max(0.25f, holdDurationSeconds);
            float adoptedElapsed = Mathf.Clamp(dur - adopted.remainingMs * 0.001f, 0f, dur);
            BeginLocalHold(slot, adopted.id, serverSeen: true, viaTouch: viaTouch, now, adopted.nodeId);
            _holdStartedAt = now - adoptedElapsed;
            _nextAckAt = now;
        }

        private void CancelActiveHold(bool sendServerCancel)
        {
            string channel = _holdChannelId;
            if (string.IsNullOrEmpty(channel) && _queenView != null && _queenView.activeHold != null)
            {
                channel = _queenView.activeHold.id;
            }

            ClearHoldState();

            if (sendServerCancel && client != null && client.IsJoined && !client.Stopped && !string.IsNullOrEmpty(channel))
            {
                _lastCancelledChannelId = channel;
                client.Cancel(channel);
            }
        }

        private void ClearHoldState()
        {
            _holding = false;
            _holdViaTouch = false;
            _holdSlot = "vent";
            _holdNodeId = null;
            _holdChannelId = null;
            _holdServerSeen = false;
            _finishSent = false;
            _holdStartedAt = 0f;
            _nextAckAt = 0f;
            _finishRetryAfter = 0f;
            _lastProgressTenths = -1;
            _lastProgressFinishSent = false;
            _lastHandsFreeFill = -1f;
            SetHoldBar(0f);
        }

        private void ClearAutoThawState()
        {
            _autoThawActive = false;
            _autoThawTargetId = null;
            _autoThawNodeId = null;
            _lastProgressThaw = false;
        }

        // =================================================================== HUD construction & refresh

        private void BuildHud()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("QueenVentSealHudCanvas", sortingOrder, transform);

            // Anchored strictly at y: 0.33..0.42 (clear of OfferingInteractionController rows at y 0.015..0.31,
            // BreatherShopController at y 0.44..0.86, Status at y 0.80..0.85, and REC HUD at y > 0.90).
            var rootGo = new GameObject("QueenHudRoot", typeof(RectTransform));
            rootGo.transform.SetParent(_canvas.transform, false);
            B4Ui.Anchor((RectTransform)rootGo.transform, 0.03f, 0.33f, 0.97f, 0.42f);
            _hudRoot = rootGo;

            // Top strip: status banner (non-raycast)
            var bannerBgGo = new GameObject("StatusBannerBg");
            bannerBgGo.transform.SetParent(rootGo.transform, false);
            _bannerBg = bannerBgGo.AddComponent<Image>();
            _bannerBg.color = BannerBgColor;
            _bannerBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)bannerBgGo.transform, 0f, 0.56f, 1f, 1f);

            _bannerText = B4Ui.MakeText(bannerBgGo.transform, "StatusBanner", "", 28, _font, TextAnchor.MiddleCenter, Color.white);
            _bannerText.resizeTextForBestFit = true;
            _bannerText.resizeTextMinSize = 18;
            _bannerText.resizeTextMaxSize = 28;
            B4Ui.Anchor(_bannerText.rectTransform, 0.02f, 0f, 0.98f, 1f);

            // Hands-free non-interactive auto-seal / auto-thaw progress strip (shown only when handsFreeMode == true)
            var progGo = new GameObject("HandsFreeQueenProgress", typeof(RectTransform));
            progGo.transform.SetParent(rootGo.transform, false);
            var progBg = progGo.AddComponent<Image>();
            progBg.color = ProgressTrackColor;
            progBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)progGo.transform, 0f, 0f, 1f, 0.50f);
            _handsFreeProgressRoot = progGo;

            var fillGo = new GameObject("Fill", typeof(RectTransform));
            fillGo.transform.SetParent(progGo.transform, false);
            var fillImg = fillGo.AddComponent<Image>();
            fillImg.color = ProgressFillColor;
            fillImg.raycastTarget = false;
            _handsFreeProgressFill = (RectTransform)fillGo.transform;
            B4Ui.Anchor(_handsFreeProgressFill, 0f, 0f, 0f, 1f);

            _handsFreeProgressText = B4Ui.MakeText(progGo.transform, "Label", "", 24, _font, TextAnchor.MiddleCenter, Color.white);
            _handsFreeProgressText.resizeTextForBestFit = true;
            _handsFreeProgressText.resizeTextMinSize = 15;
            _handsFreeProgressText.resizeTextMaxSize = 24;
            B4Ui.Anchor(_handsFreeProgressText.rectTransform, 0.02f, 0f, 0.98f, 1f);
            progGo.SetActive(false);

            // Bottom strip: single context action / 5s seal hold button (touch fallback when handsFreeMode == false)
            _actionButton = B4Ui.MakeButton(rootGo.transform, "QueenActionButton", "", _font, PickupBtnColor, 0f, 0f, 1f, 0.52f);
            _actionButtonBg = _actionButton.GetComponent<Image>();
            _actionButtonLabel = _actionButton.GetComponentInChildren<Text>(true);
            if (_actionButtonLabel != null)
            {
                _actionButtonLabel.fontSize = 30;
                _actionButtonLabel.resizeTextForBestFit = true;
                _actionButtonLabel.resizeTextMinSize = 18;
                _actionButtonLabel.resizeTextMaxSize = 30;
            }

            _holdBar = B4Ui.AddHoldBar(_actionButton);
            var holdDetector = _actionButton.gameObject.AddComponent<B4HoldButton>();
            holdDetector.Pressed += OnActionPointerDown;
            holdDetector.Released += OnActionPointerUp;
            _actionButton.onClick.AddListener(OnActionClicked);

            HideHud();
        }

        private void HideHud()
        {
            if (_hudRoot != null && _hudRoot.activeSelf) _hudRoot.SetActive(false);
            if (_canvas != null && _canvas.enabled) _canvas.enabled = false;
        }

        private void UpdateHandsFreeProgressBar(float progress01)
        {
            if (_handsFreeProgressRoot == null) return;
            bool thawing = !_holding && (_autoThawActive || _queenView.activeThaw != null);
            bool showBar = handsFreeMode && (_holding || thawing);
            if (_handsFreeProgressRoot.activeSelf != showBar)
            {
                _handsFreeProgressRoot.SetActive(showBar);
            }
            if (!showBar)
            {
                _lastProgressTenths = -1;
                _lastProgressFinishSent = false;
                _lastProgressThaw = false;
                _lastHandsFreeFill = -1f;
                return;
            }

            float fill = Mathf.Clamp01(progress01);
            if (_handsFreeProgressFill != null && Mathf.Abs(fill - _lastHandsFreeFill) > 0.005f)
            {
                _lastHandsFreeFill = fill;
                _handsFreeProgressFill.anchorMax = new Vector2(fill, 1f);
            }

            float dur = thawing ? (QueenVentSealLogic.ThawTouchMs * 0.001f) : Mathf.Max(0.25f, holdDurationSeconds);
            int tenths = (!thawing && _finishSent) ? -1 : Mathf.RoundToInt(Mathf.Max(0f, dur * (1f - fill)) * 10f);
            if (_handsFreeProgressText != null &&
                (tenths != _lastProgressTenths || _finishSent != _lastProgressFinishSent || thawing != _lastProgressThaw))
            {
                _lastProgressTenths = tenths;
                _lastProgressFinishSent = _finishSent;
                _lastProgressThaw = thawing;
                if (thawing)
                {
                    _handsFreeProgressText.text = string.Format("AUTO-THAWING TEAMMATE ({0:0.0}s) — HOLD STILL", tenths * 0.1f);
                }
                else
                {
                    string prefix = string.Equals(_holdSlot, "door", StringComparison.OrdinalIgnoreCase)
                        ? "AUTO-SEAL DOOR"
                        : "AUTO-SEAL VENT";
                    _handsFreeProgressText.text = _finishSent
                        ? prefix + " (FINISHING...)"
                        : string.Format("{0} ({1:0.0}s) — HOLD STILL", prefix, tenths * 0.1f);
                }
            }
        }

        private void RefreshHud(float now, bool gated)
        {
            _uiDirty = false;
            if (!IsQueenActive() || client == null || !client.IsJoined)
            {
                HideHud();
                return;
            }

            if (_canvas != null) _canvas.enabled = _uiAllowed;
            if (_hudRoot != null && !_hudRoot.activeSelf) _hudRoot.SetActive(true);

            if (_bannerBg != null)
            {
                _bannerBg.color = _queenView.webbed ? BannerWebbedBgColor : BannerBgColor;
            }

            if (_bannerText != null)
            {
                string banner = QueenVentSealLogic.FormatStatusBanner(_queenView);
                if (gated && !string.IsNullOrEmpty(client.PauseReason))
                {
                    banner = client.PauseReason + " | " + banner;
                }
                _bannerText.text = banner;
            }

            _currentRec = QueenVentSealLogic.ResolvePrimaryAction(_queenView, gated);
            bool showButton = !handsFreeMode && (_holding || _currentRec.kind != QueenActionKind.None);

            if (_actionButton != null)
            {
                if (_actionButton.gameObject.activeSelf != showButton)
                {
                    _actionButton.gameObject.SetActive(showButton);
                }

                if (showButton)
                {
                    bool strikeCoolingDown = !_holding && _currentRec.kind == QueenActionKind.StrikeEnemy && now < _strikeReadyAt;
                    _actionButton.interactable = !gated && !strikeCoolingDown;

                    if (_actionButtonBg != null)
                    {
                        _actionButtonBg.color = _holding ? HoldActiveBtnColor : ResolveActionColor(_currentRec.kind);
                    }

                    if (!_holding && _actionButtonLabel != null)
                    {
                        _actionButtonLabel.text = strikeCoolingDown ? "STRIKE (COOLING...)" : _currentRec.label;
                        if (_currentRec.kind == QueenActionKind.ContinueThaw && _queenView.activeThaw != null)
                        {
                            float thawProgress = Mathf.Clamp01(1f - (_queenView.activeThaw.remainingMs / (float)QueenVentSealLogic.ThawTouchMs));
                            SetHoldBar(thawProgress);
                        }
                        else
                        {
                            SetHoldBar(0f);
                        }
                    }
                }
            }

            if (!handsFreeMode && _handsFreeProgressRoot != null && _handsFreeProgressRoot.activeSelf)
            {
                _handsFreeProgressRoot.SetActive(false);
            }
        }

        private static Color ResolveActionColor(QueenActionKind kind)
        {
            switch (kind)
            {
                case QueenActionKind.ContinueSealHold: return HoldActiveBtnColor;
                case QueenActionKind.ContinueThaw: return CancelThawBtnColor;
                case QueenActionKind.CutWeb: return CutWebBtnColor;
                case QueenActionKind.ThawTouch: return ThawBtnColor;
                case QueenActionKind.PickupItem: return PickupBtnColor;
                case QueenActionKind.BeginSeal: return SealBtnColor;
                case QueenActionKind.StrikeEnemy: return StrikeBtnColor;
                default: return PickupBtnColor;
            }
        }

        private void SetHoldBar(float progress)
        {
            if (_holdBar == null) return;
            _holdBar.anchorMax = new Vector2(Mathf.Clamp01(progress), 1f);
        }

        // =================================================================== AR world rendering

        private bool ComputeShowAr()
        {
            _location = tracker != null ? tracker.GameLocation : null;
            if (client == null || !client.IsJoined || !IsQueenActive())
            {
                return false;
            }
            if (_location == null || tracker == null || !tracker.IsActive || !tracker.HasAlignment)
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

        private void UpdateSealRings(bool frozen, float pulse)
        {
            string ventNode = string.IsNullOrEmpty(_queenView.ventNodeId)
                ? QueenVentSealLogic.DefaultVentNodeId
                : _queenView.ventNodeId;
            string doorNode = string.IsNullOrEmpty(_queenView.doorNodeId)
                ? QueenVentSealLogic.DefaultDoorNodeId
                : _queenView.doorNodeId;

            UpdateSingleSealRing(ref _ventRing, "vent", ventNode, _queenView.ventSealed, frozen, pulse);
            UpdateSingleSealRing(ref _doorRing, "door", doorNode, _queenView.doorSealed, frozen, pulse);
        }

        private void UpdateSingleSealRing(ref SealRingVisual ring, string slot, string nodeId, bool sealedFlag, bool frozen, float pulse)
        {
            if (!_lastActivePlay || string.IsNullOrEmpty(nodeId) ||
                !_nodeRoom.TryGetValue(nodeId, out Vector3 roomPos) ||
                !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
            {
                SetSealRingShown(ring, false);
                return;
            }

            if (ring == null)
            {
                ring = CreateSealRing(slot);
            }

            worldPos.y += groundYOffset;
            ring.root.position = worldPos;

            Color col = sealedFlag ? sealClosedEmeraldColor : sealOpenAmberColor;
            float alpha = sealedFlag
                ? Mathf.Clamp(col.a, 0.35f, 0.88f)
                : Mathf.Clamp(0.38f + 0.32f * (frozen ? 0.5f : pulse), 0.25f, 0.80f);
            ApplyColor(ring.mat, col, alpha);
            SetSealRingShown(ring, true);
        }

        private void UpdateEnemyMarkers(bool frozen, float pulse)
        {
            int visibleCount = 0;
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                EnemySlot slot = _enemySlots[i];
                if (!slot.active || !_lastActivePlay || string.IsNullOrEmpty(slot.nodeId) ||
                    !_nodeRoom.TryGetValue(slot.nodeId, out Vector3 roomPos) ||
                    !_location.TryRoomToWorldPosition(roomPos, out Vector3 worldPos))
                {
                    SetEnemyShown(slot, false);
                    continue;
                }

                worldPos.y += groundYOffset;
                bool isBroodling = string.Equals(slot.kind, "broodling", StringComparison.OrdinalIgnoreCase);
                float angle = slot.slotIndex * 2.4f;
                float radius = slot.slotIndex == 0 ? 0f : 0.28f + 0.06f * slot.slotIndex;
                float baseHeight = isBroodling ? 0.14f : 0.06f;
                float skitter = (isBroodling ? 0.05f : 0.03f) * Mathf.Sin(_animT * (isBroodling ? 2.6f : 1.8f) + slot.phase);
                slot.root.position = worldPos + new Vector3(Mathf.Cos(angle) * radius, baseHeight + skitter, Mathf.Sin(angle) * radius);

                Color baseCol = slot.strikable ? strikableColor : (isBroodling ? broodlingColor : spiderlingColor);
                float targetAlpha = slot.strikable
                    ? Mathf.Clamp(0.55f + 0.35f * (frozen ? 0.5f : pulse), 0.25f, 0.92f)
                    : Mathf.Clamp(baseCol.a, 0.25f, 0.85f);
                ApplyColor(slot.mat, baseCol, targetAlpha);
                SetEnemyShown(slot, true);
                visibleCount++;
            }

            _activeEnemyCount = visibleCount;
        }

        // =================================================================== AR primitive builders

        private void EnsureArRoot()
        {
            if (_arRoot == null)
            {
                _arRoot = new GameObject("HauntQueenArRoot").transform;
            }
        }

        private SealRingVisual CreateSealRing(string slot)
        {
            EnsureArRoot();
            var rootGo = new GameObject("QueenSealRing_" + slot);
            rootGo.transform.SetParent(_arRoot, false);

            Color initCol = sealOpenAmberColor;
            initCol.a = Mathf.Min(initCol.a, 0.66f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);

            // Hollow octagonal ring made of thin transparent edge segments (never an opaque floor slab).
            float radius = string.Equals(slot, "door", StringComparison.OrdinalIgnoreCase) ? 0.48f : 0.44f;
            float segLen = 2f * radius * Mathf.Tan(Mathf.PI / SealRingSegments) * 0.86f;
            for (int s = 0; s < SealRingSegments; s++)
            {
                float angle = (s * Mathf.PI * 2f) / SealRingSegments;
                GameObject seg = CreateNoColliderPrimitive(PrimitiveType.Cube, "Seg_" + s, rootGo.transform);
                seg.transform.localPosition = new Vector3(Mathf.Cos(angle) * radius, 0.06f, Mathf.Sin(angle) * radius);
                seg.transform.localRotation = Quaternion.Euler(0f, -angle * Mathf.Rad2Deg, 0f);
                seg.transform.localScale = new Vector3(0.038f, 0.034f, segLen);
                ConfigureRenderer(seg, mat);
            }

            rootGo.SetActive(false);
            return new SealRingVisual
            {
                slot = slot,
                root = rootGo.transform,
                mat = mat,
                shown = false
            };
        }

        private EnemySlot CreateEnemySlot(string enemyId, int index)
        {
            EnsureArRoot();
            var rootGo = new GameObject("QueenEnemy_" + enemyId);
            rootGo.transform.SetParent(_arRoot, false);

            GameObject mesh = CreateNoColliderPrimitive(PrimitiveType.Sphere, "Mesh", rootGo.transform);
            mesh.transform.localScale = new Vector3(0.36f, 0.24f, 0.36f);
            mesh.transform.localPosition = new Vector3(0f, 0.16f, 0f);

            Color initCol = spiderlingColor;
            initCol.a = Mathf.Min(initCol.a, 0.76f);
            Material mat = OcclusionMaterialGenerator.CreateUnlit(initCol);
            if (mat != null) _materials.Add(mat);
            ConfigureRenderer(mesh, mat);
            mesh.SetActive(false); // HauntMonsters draws the enemy

            rootGo.SetActive(false);
            return new EnemySlot
            {
                id = enemyId,
                root = rootGo.transform,
                mat = mat,
                phase = index * 0.85f
            };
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
            color.a = Mathf.Clamp(alpha, 0.05f, 0.95f);
            mat.SetColor(BaseColorId, color);
            mat.SetColor(ColorId, color);
        }

        private static void SetSealRingShown(SealRingVisual ring, bool shown)
        {
            if (ring == null || ring.shown == shown) return;
            ring.shown = shown;
            if (ring.root != null) ring.root.gameObject.SetActive(shown);
        }

        private static void SetEnemyShown(EnemySlot slot, bool shown)
        {
            if (slot == null || slot.shown == shown) return;
            slot.shown = shown;
            if (slot.root != null) slot.root.gameObject.SetActive(shown);
        }

        private void HideAllAr()
        {
            _shown = false;
            _activeEnemyCount = 0;
            SetSealRingShown(_ventRing, false);
            SetSealRingShown(_doorRing, false);
            for (int i = 0; i < _enemySlots.Count; i++)
            {
                SetEnemyShown(_enemySlots[i], false);
            }
        }
    }
}
