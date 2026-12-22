using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H4-02 The Hanged (scenario H4-02.noose-cut) phone verbs. The host derives the light's steadiness from the pose stream, so
    /// there is no motion verb and no stillness flag. begin, start, skipBreather, resume, ALL-STOP, move and trackingState belong
    /// to the shared controls and the client.
    /// </summary>
    public enum HangedAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, TapNoose, Cure, BeginLight, BeginCut, FinishCut, HoldAck, Cancel,
    }

    /// <summary>
    /// One phone verb. <c>id</c> is the target or channel, <c>attempt</c> the noose attempt. <c>cutting</c> is the solo cut finger
    /// on the light hold's heartbeat.
    /// </summary>
    public readonly struct HangedCommand
    {
        public readonly HangedAction action;
        public readonly string id;
        public readonly string attempt;
        public readonly bool? cutting;

        public HangedCommand(HangedAction action, string id = null, string attempt = null, bool? cutting = null)
        {
            this.action = action;
            this.id = id;
            this.attempt = attempt;
            this.cutting = cutting;
        }

        public bool Matches(HangedCommand other) =>
            action != HangedAction.None && action == other.action && id == other.id && attempt == other.attempt;

        public JObject ToWire()
        {
            if (action == HangedAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = action == HangedAction.Strike || action == HangedAction.Revive || action == HangedAction.Cure ? "targetId" :
                action == HangedAction.FinishCut || action == HangedAction.HoldAck || action == HangedAction.Cancel ? "channelId" : null;
            if (key != null)
            {
                if (string.IsNullOrWhiteSpace(id)) return null;
                wire[key] = id;
            }
            bool needsAttempt = action == HangedAction.TapNoose || action == HangedAction.BeginLight ||
                action == HangedAction.BeginCut || action == HangedAction.FinishCut;
            if (needsAttempt && string.IsNullOrWhiteSpace(attempt)) return null;
            if ((needsAttempt || action == HangedAction.Cure) && attempt != null) wire["attemptId"] = attempt;
            if (action == HangedAction.HoldAck && cutting.HasValue) wire["cutting"] = cutting.Value;
            return wire;
        }
    }

    public sealed class HangedArView
    {
        public bool IsHanged { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public int hp = -1;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs = -1;
        public int lightCooldownMs;

        public bool soloHard;
        public int roundRemainingMs = -1;
        public string outcome;

        public string attemptId;
        public int tier;
        public int tierMax = 2;
        public string tierName;
        public int lightMs = 5000;
        public int cutMs = 3000;
        public int lightCreditMs;
        public int cutCreditMs;
        public string lightBy;
        public string armedBy;
        public string cutBy;
        public bool cutLive;
        public int cutReadyMs = -1;
        public string possessedId;
        public int cureWindowMs = 1500;
        public int cureTappedAgoMs = -1;
        public bool doorBlocked;
        public string nooseNode = "hall-fork";
        public bool lowered;
        public int descentMs;
        public bool suppressed;
        public int suppressedMs;
        public int recoveries;
        public int seats;

        public string strikeTarget;
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool incomingLash;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;
        public readonly List<string> whispers = new List<string>();

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly Dictionary<string, string> nodes = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Possessed => possessedId != null && possessedId == playerId;
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
        public string NodeOf(string id) => id != null && nodes.TryGetValue(id, out string node) ? node : null;
    }

    public static class HangedArLogic
    {
        public const string ScenarioId = "H4-02.noose-cut";
        public const float AckSeconds = 0.5f;
        public const string LightKind = "hanged-light";
        public const string CutKind = "hanged-cut";
        public const string GhostId = "hanged";
        public const int SidestepWindowMs = 500;

        public static HangedArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new HangedArView();
            return Parse(snapshot);
        }

        public static HangedArView Parse(JObject snapshot)
        {
            var view = new HangedArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsHanged = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var rite = haunt?["ritual"] as JObject;
            var noose = rite?["noose"] as JObject;
            var ghost = snapshot["hanged"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            view.hp = Int(self, "hp", -1);
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            view.lightCooldownMs = Int(self, "lightCooldownRemainingMs");

            view.soloHard = Bool(haunt, "soloHard");
            view.roundRemainingMs = Int(haunt?["round"] as JObject, "remainingMs", -1);
            view.outcome = Str(ghost, "outcome");
            view.suppressed = Bool(ghost, "suppressed");
            view.suppressedMs = Int(ghost, "suppressedRemainingMs");
            view.recoveries = Int(ghost, "recoveries");

            view.attemptId = Str(rite, "attemptId");
            view.tier = Int(rite, "tier");
            view.tierMax = Int(rite, "tierMax", 2);
            view.tierName = Str(rite, "tierName");
            view.lightMs = Math.Max(1, Int(rite, "lightMs", 5000));
            view.cutMs = Math.Max(1, Int(rite, "cutMs", 3000));
            view.lightCreditMs = Int(rite, "lightCreditMs");
            view.cutCreditMs = Int(rite, "cutCreditMs");
            view.lightBy = Str(rite, "lightBy");
            view.armedBy = Str(rite, "armedBy");
            view.cutBy = Str(rite, "cutBy");
            view.cutLive = Bool(rite, "cutLive");
            view.cutReadyMs = Int(rite, "cutReadyRemainingMs", -1);
            view.possessedId = Str(rite, "possessedId");
            view.cureWindowMs = Int(rite, "cureWindowMs", 1500);
            view.cureTappedAgoMs = Int(rite, "cureTappedAgoMs", -1);
            view.doorBlocked = Bool(rite?["door"] as JObject, "blocked");
            view.nooseNode = Str(noose, "nodeId") ?? view.nooseNode;
            view.lowered = Bool(noose, "lowered");
            view.descentMs = Int(noose, "descentRemainingMs");

            // The engine's own reach list (it knows about the blocked door). Shadows come before the ghost.
            if (haunt?["strikeTargets"] is JArray targets)
                foreach (var target in targets)
                {
                    string id = Str(target);
                    if (id == null) continue;
                    if (view.strikeTarget == null) view.strikeTarget = id;
                    if (id == GhostId) continue;
                    view.strikeTarget = id;
                    break;
                }

            if (haunt?["attacks"] is JArray attacks && !string.IsNullOrEmpty(view.playerId))
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    int remaining = Int(attack, "hitInMs", -1);
                    if (Str(attack, "targetId") != view.playerId || remaining < 0) continue;
                    string attackId = Str(attack, "id");
                    if (!string.IsNullOrEmpty(attackId)) view.incomingIds.Add(attackId);
                    if (view.incomingMs < 0 || remaining < view.incomingMs)
                    {
                        view.incomingMs = remaining;
                        view.incomingLash = Str(attack, "creatureId") == GhostId;
                    }
                    if (remaining > 0 && remaining <= SidestepWindowMs) view.canSidestep = true;
                }

            var near = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) near.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId && node["connections"] is JArray links)
                        foreach (var link in links) near.Add(Str(link));

            var rescuing = new HashSet<string>(StringComparer.Ordinal);
            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                {
                    rescuing.Add(Str(revive, "targetId"));
                    if (Str(revive, "reviverId") != view.playerId) continue;
                    view.reviving = true;
                    view.activeReviveTarget = Str(revive, "targetId");
                    view.reviveRemainingMs = Int(revive, "remainingMs");
                }

            if (snapshot["players"] is JArray roster)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.seats++;
                    view.names[id] = Str(player, "name");
                    view.nodes[id] = Str(player, "nodeId");
                    if (Bool(player, "downed")) view.downedIds.Add(id);
                    if (id != view.playerId && view.reviveTarget == null && Bool(player, "connected") &&
                        Bool(player, "downed") && near.Contains(Str(player, "nodeId")) && !rescuing.Contains(id))
                        view.reviveTarget = id;
                }

            // Self only: the host puts whispers on the possessed seat's own view.
            if (self?["whispers"] is JArray whispers)
                foreach (JObject whisper in whispers.Children<JObject>())
                {
                    string kind = Str(whisper, "kind");
                    string claim = NodeLabel(Str(whisper, "claimNodeId"));
                    if (kind == "false-noose") view.whispers.Add("The noose is at " + claim);
                    else if (kind == "fake-voice")
                        view.whispers.Add(view.NameOf(Str(whisper, "claimPlayerId")) + " is calling from " + claim);
                    else if (kind == "false-name") view.whispers.Add("Her name is " + Str(whisper, "label"));
                }
            return view;
        }

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(HangedArView view, bool gated) =>
            view.IsHanged && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(HangedArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        private static bool AtRope(HangedArView view) =>
            view.phase == "R3" && view.lowered && view.nodeId == view.nooseNode && view.attemptId != null;

        public static HangedCommand Light(HangedArView view, bool gated) =>
            Idle(view, gated) && AtRope(view) && view.lightCooldownMs <= 0 && view.lightBy == null
                ? new HangedCommand(HangedAction.BeginLight, attempt: view.attemptId) : default;

        public static HangedCommand Cut(HangedArView view, bool gated)
        {
            if (!CanAct(view, gated) || view.reviving || !AtRope(view) || view.cutLive || view.armedBy != view.playerId ||
                view.lightBy == null) return default;
            // Solo cuts with a second finger while the light is held. In a party the cutter and the light holder are different seats.
            bool hands = view.soloHard ? view.holdKind == LightKind && view.lightBy == view.playerId
                : string.IsNullOrEmpty(view.holdId) && view.lightBy != view.playerId && !view.Possessed;
            return hands ? new HangedCommand(HangedAction.BeginCut, attempt: view.attemptId) : default;
        }

        /// <summary>A retried begin must still be what the view offers.</summary>
        public static HangedCommand Begin(HangedArView view, bool gated, HangedAction action) =>
            action == HangedAction.BeginLight ? Light(view, gated) : action == HangedAction.BeginCut ? Cut(view, gated) : default;

        public static HangedCommand Tap(HangedArView view, bool gated)
        {
            if (!CanAct(view, gated) || view.reviving || !AtRope(view) || view.Possessed || view.armedBy != null || view.cutLive)
                return default;
            bool hands = string.IsNullOrEmpty(view.holdId) || (view.soloHard && view.holdKind == LightKind);
            return hands ? new HangedCommand(HangedAction.TapNoose, attempt: view.attemptId) : default;
        }

        /// <summary>The touch is free-hand: it may be made while holding. With three or more seats it needs a third seat.</summary>
        public static HangedCommand Cure(HangedArView view, bool gated)
        {
            if (!CanAct(view, gated) || view.reviving || view.soloHard || view.phase == "R1" || view.possessedId == null ||
                view.Possessed || view.NodeOf(view.possessedId) != view.nodeId) return default;
            if (view.phase == "R3" && view.seats >= 3 && (view.cutBy == view.playerId || view.lightBy == view.playerId))
                return default;
            return new HangedCommand(HangedAction.Cure, view.possessedId, view.phase == "R3" ? view.attemptId : null);
        }

        public static HangedCommand Strike(HangedArView view, bool gated) =>
            Idle(view, gated) && view.strikeTarget != null ? new HangedCommand(HangedAction.Strike, view.strikeTarget) : default;

        public static HangedCommand Dodge(HangedArView view, bool gated) =>
            Idle(view, gated) && view.canSidestep ? new HangedCommand(HangedAction.Sidestep) : default;

        public static HangedCommand Rescue(HangedArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new HangedCommand(HangedAction.CancelRevive);
            return Idle(view, gated) && view.reviveTarget != null
                ? new HangedCommand(HangedAction.Revive, view.reviveTarget) : default;
        }

        internal static string HoldKind(HangedAction begin) =>
            begin == HangedAction.BeginLight ? LightKind : begin == HangedAction.BeginCut ? CutKind : null;

        /// <summary>Only on the host's own clock: the cut and the light are both fully credited.</summary>
        public static HangedCommand Finish(HangedArView view, bool cutFinger)
        {
            if (!CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || !view.cutLive || view.cutBy != view.playerId ||
                view.cutCreditMs < view.cutMs || view.lightCreditMs < view.lightMs) return default;
            bool mine = view.holdKind == CutKind || (view.soloHard && view.holdKind == LightKind && cutFinger);
            return mine ? new HangedCommand(HangedAction.FinishCut, view.holdId, view.attemptId) : default;
        }

        /// <summary>
        /// The finish a lifted finger may still send. In a party the hold must not outlive the finger unless the cure is already
        /// in the window, because a finish that only pends would leave the hold to lapse and break the attempt.
        /// </summary>
        public static HangedCommand ReleaseFinish(HangedArView view, bool cutFinger) =>
            view.soloHard || (view.cureTappedAgoMs >= 0 && view.cureTappedAgoMs < view.cureWindowMs)
                ? Finish(view, cutFinger) : default;

        /// <summary>The solo cut finger lifting: finish if it is done, else tell the host the cut stopped.</summary>
        public static HangedCommand CutLift(HangedArView view)
        {
            var done = Finish(view, true);
            if (done.action != HangedAction.None) return done;
            return view.holdKind == LightKind && !string.IsNullOrEmpty(view.holdId)
                ? new HangedCommand(HangedAction.HoldAck, view.holdId, cutting: false) : default;
        }

        public static HudBand StatusBand(HangedArView view, float safeTop, bool safety)
        {
            bool breather = view.phase == "BREATHER_1" || view.phase == "BREATHER_2";
            safety |= view.hostPaused || view.phase == "STOPPED";
            if (view.phase == "LOBBY" || view.phase == "PREP")
                return HauntArHudBands.ResolveWave13Banner(safeTop, breather, safety);
            var band = HauntArHudBands.ResolveBanner(safeTop, breather, safetyOverlay: safety);
            if (view.Play && !safety)
            {
                band = HauntArHudBands.MidBannerBand;
                band.yMin = 0.64f;
                band.yMax = Math.Min(0.79f, safeTop - HauntArHudBands.RecRowHeight);
                band.visible = band.yMax >= HauntArHudBands.MidBannerBand.yMax;
            }
            return band;
        }

        internal static int Seconds(int ms) => Mathf.CeilToInt(Math.Max(0, ms) / 1000f);
        internal static string NodeLabel(string id) => (id ?? "").Replace('-', ' ');

        private static string ShortLabel(string value)
        {
            if (string.IsNullOrEmpty(value)) return "—";
            if (value.Length > 18) value = value.Substring(0, 17) + "…";
            return value.Replace('\r', ' ').Replace('\n', ' ');
        }

        public static string FailureText(string outcome)
        {
            switch (outcome)
            {
                case "HANGED_RECOVERED_X3": return "she recovered three times";
                case "HANGED_RETURNED": return "the rope broke too many times";
                case "PARTY_WIPED": return "everyone is down";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                case "ROUND_TIME_UP": return "the round ran out of time";
                default: return "the haunt failed";
            }
        }

        public static string Status(HangedArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "SHE IS CUT DOWN";
            if (view.phase == "FAILED") return "THE ROPE HOLDS · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: kill the shadows" + (view.soloHard ? "" : " and touch whoever she takes");
                if (view.phase == "BREATHER_2") return $"Next: hold a steady light on the noose at {NodeLabel(view.nooseNode)} and cut it";
                return "THE HANGED\n" + (view.soloHard
                    ? "Solo: hard. Touch the noose, hold the light with one finger, cut with a second. No one can revive you."
                    : "One holds the light, another cuts, and someone touches the possessed player at the same moment");
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the shadows" :
                view.phase == "R2" ? "STAGE 2 · Kill the shadows" + (view.soloHard ? "" : " · touch the possessed player") :
                $"STAGE 3 · {view.tierName} {view.tier}/{view.tierMax} · Recoveries {view.recoveries}/3";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.possessedId != null)
                status += view.Possessed ? "\nYOU ARE POSSESSED · you cannot touch the rope · stand with a friend"
                    : $"\n{ShortLabel(view.NameOf(view.possessedId))} is possessed at {NodeLabel(view.NodeOf(view.possessedId))}";
            if (view.phase == "R3")
            {
                if (view.suppressed) status += $"\nShe is stunned {Seconds(view.suppressedMs)}s";
                if (!view.lowered) status += $"\nThe rope drops in {Seconds(view.descentMs)}s";
                else if (view.lightBy == null) status += $"\nHold a steady light on the noose at {NodeLabel(view.nooseNode)}";
                else
                {
                    status += $"\nLight {Math.Min(100, view.lightCreditMs * 100 / view.lightMs)}%";
                    if (view.cutLive) status += $" · Cut {Math.Min(100, view.cutCreditMs * 100 / view.cutMs)}%";
                    else if (view.armedBy != null) status += " · noose touched: cut now";
                    else status += " · touch the noose";
                }
                if (view.cutReadyMs >= 0)
                    status += $"\nTHE CUT IS READY · " + (view.soloHard ? "" : "touch the possessed player ") + $"within {Seconds(view.cutReadyMs)}s";
                if (view.doorBlocked) status += "\nThe Hall door is blocked";
            }
            if (view.incomingMs >= 0)
            {
                string what = view.incomingLash ? "NOOSE LASH" : "SHADOW ATTACK";
                status += "\n" + what + (string.IsNullOrEmpty(view.holdId) ? (view.canSidestep ? " · Sidestep now" : " · Incoming") :
                    view.incomingLash ? " · keep holding, it will not break the light" : " · Incoming while you hold");
            }
            if (view.holdKind == LightKind) status += "\nKeep the phone still and your finger down";
            if (view.holdKind == CutKind) status += "\nCutting · letting go raises the rope";
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            foreach (string whisper in view.whispers) status += "\nWhisper: " + whisper;
            return status;
        }

        /// <summary>The line shown for a host rejection.</summary>
        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "STALE_ATTEMPT": return "That attempt ended. Try again.";
                case "NOOSE_OUT_OF_REACH": return "The rope is out of reach. Wait for it to drop.";
                case "RITUAL_BLOCKED": return "The rope has not given. Touch it, keep the light on, then cut.";
                case "LIGHT_COOLDOWN": return "The light needs a moment before it can be lit again.";
                case "POSSESSED": return "The possessed cannot do that.";
                case "NOT_POSSESSED": return "That player is not possessed.";
                case "NOT_REQUIRED": return "Nobody is possessed when you play alone.";
                case "DOOR_BLOCKED": return "She blocks the Hall door. Go the long way.";
                case "HANGED_SUPPRESSED": return "She is stunned already. Work the rope.";
                case "ALREADY_COMPLETED": return "She is already cut down.";
                case "ITEM_UNAVAILABLE": return "There is nothing to take here.";
                case "INVALID_PARTY": return "This haunt takes one to eight players.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "NOT_FOUND": return "That target is gone.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Strike is cooling down.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "SEATS_NOT_CONNECTED": return "Wait for every player to reconnect.";
                case "NOT_HOST": return "Only the host can do that.";
                case "NOT_STARTED": return "The host has not begun yet.";
                case "HAUNT_OVER": return "The haunt is over.";
                case "WRONG_PHASE": return "Not available right now.";
                case "PLAYER_DOWNED": return "You are down.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "ALREADY_REVIVING": return "A teammate is already doing that.";
                case "NO_ACTIVE_REVIVE": return "You are not reviving anyone.";
                case "NOT_DOWNED": return "They are not down.";
                case "NOT_CONNECTED": return "That player is not connected.";
                case "WRONG_NODE": return "You are in the wrong room for that.";
                case "UNKNOWN_NODE":
                case "NOT_ADJACENT": return "That room is not next to you.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "HOST_PAUSED": return "The host is paused.";
                case "STOPPED": return "All-stop is active.";
                case "STALE_GENERATION": return "That command is out of date. Try again.";
                case "TRACKING_LOST": return "Tracking lost. Look around to recover.";
                case "UNKNOWN_COMMAND":
                case "BAD_COMMAND":
                case "INVALID_COMMAND": return "The host rejected that command.";
                default: return null;
            }
        }

        /// <summary>A host answer that says the hold is gone: the phone drops its hold UI and sends nothing more for it.</summary>
        public static bool DropsHold(string code) =>
            code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD" || code == "HOLD_INTERRUPTED";

        /// <summary>
        /// Host cues derived from consecutive own-seat snapshots. A cue needs the same seat and stop generation; only the terminal
        /// verdict may cross a phase. A replayed frame never repeats one.
        /// </summary>
        public static void Cues(HangedArView previous, HangedArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsHanged || !next.IsHanged ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("SHE IS CUT DOWN");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE ROPE HOLDS · " + FailureText(next.outcome));
                return;
            }

            if (previous.possessedId != next.possessedId && next.possessedId != null)
                cues.Add(next.Possessed ? "She takes you" : "She takes " + ShortLabel(next.NameOf(next.possessedId)));
            else if (previous.possessedId != null && next.possessedId == null && next.phase == "R2") cues.Add("The possession breaks");
            if (!previous.lowered && next.lowered) cues.Add("The rope drops within reach");
            if (next.tier > previous.tier) cues.Add("The attempt breaks · the rope rises");
            else if (previous.holdKind == LightKind && next.holdId == null) cues.Add("Your light went out · hold still");
            if (!previous.cutLive && next.cutLive) cues.Add("The cut has begun");
            if (!previous.suppressed && next.suppressed) cues.Add("She is stunned");

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, HangedArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
            return fresh;
        }

        private static string Str(JToken token) => token?.Type == JTokenType.String ? token.Value<string>() : null;
        private static string Str(JObject obj, string key) => Str(obj?[key]);
        private static bool Bool(JObject obj, string key) =>
            obj?[key]?.Type == JTokenType.Boolean && obj[key].Value<bool>();
        private static int Int(JObject obj, string key, int fallback = 0)
        {
            var token = obj?[key];
            return token?.Type == JTokenType.Integer && int.TryParse(token.ToString(), out int value) ? value : fallback;
        }
    }

    /// <summary>Owns a single pressed tap and matches the authoritative view it was shown against.</summary>
    public sealed class HangedTapPress
    {
        private HangedCommand command;
        private HangedArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, HangedArView view, HangedCommand shown, HangedCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, HangedArView view, HangedCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public HangedCommand Release(int pointer, int join, HangedArView view, HangedCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            HangedCommand result = command;
            Reset();
            return result;
        }

        public void Reset()
        {
            command = default;
            pressedView = null;
        }
    }

    /// <summary>
    /// The pressed hold (light or burn). The lease (1500 ms) renews with holdAck every 500 ms while pressed. The finish goes out only
    /// once the host's own clock allows it; any other release or interruption cancels. A host-dropped hold simply ends.
    /// </summary>
    public sealed class HangedHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private HangedCommand retryBegin;
        private HangedCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;
        public string Kind => kind;
        /// <summary>The solo cut finger is down.</summary>
        public bool Cutting { get; set; }

        public void Begin(HangedCommand command, HangedArView view, float now)
        {
            kind = HangedArLogic.HoldKind(command.action);
            begin = command;
            retryBegin = default;
            node = view.nodeId;
            phase = view.phase;
            generation = view.generation;
            channel = null;
            Cutting = false;
            released = frozen = interrupted = false;
            deadline = now + 2.5f;
            nextAck = now;
            nextFinish = now;
        }

        public void Reset()
        {
            kind = null;
            channel = null;
            retryBegin = default;
        }

        public void Release() { released = true; }

        public void RejectBegin(string code)
        {
            if (code == "HOST_PAUSED" && Active)
            {
                frozen = true;
                retryBegin = begin;
            }
            else Reset();
        }

        public HangedCommand Step(HangedArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsHanged || generation != view.generation || phase != view.phase)
            {
                Reset();
                return default;
            }

            // A host freeze stops the lease clock, even when it arrives before the begin response.
            bool paused = view.hostPaused || hostPaused;
            if (released && (paused || frozen)) interrupted = true;
            if (frozen && !paused)
            {
                deadline = now + 2.5f;
                nextAck = now;
            }
            frozen = paused;
            if ((!frozen && gated) || !view.able || view.nodeId != node) interrupted = true;
            bool matching = !string.IsNullOrEmpty(view.holdId) && view.holdKind == kind && view.holdNode == node;
            if (channel == null)
            {
                if (!matching)
                {
                    if ((!frozen && now >= deadline) || !string.IsNullOrEmpty(view.holdId))
                    {
                        Reset();
                        return default;
                    }
                    if (!frozen && visible && retryBegin.action != HangedAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(HangedArLogic.Begin(view, gated, retry.action)))
                            return retry;
                        Reset();
                    }
                    return default;
                }
                channel = view.holdId;
                retryBegin = default;
            }

            if (!matching || view.holdId != channel)
            {
                Reset();
                return default;
            }

            if (frozen) return default;
            if (released || interrupted)
            {
                // Letting go after the host says it is done still finishes; any earlier release or interruption cancels.
                HangedCommand done = !interrupted ? HangedArLogic.ReleaseFinish(view, Cutting) : default;
                var end = done.action != HangedAction.None ? done : new HangedCommand(HangedAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + HangedArLogic.AckSeconds;
                return new HangedCommand(HangedAction.HoldAck, channel,
                    cutting: view.soloHard && kind == HangedArLogic.LightKind ? Cutting : (bool?)null);
            }

            HangedCommand finish = HangedArLogic.Finish(view, Cutting);
            if (finish.action == HangedAction.None || now < nextFinish) return default;
            nextFinish = now + HangedArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class HangedArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly HangedTapPress press = new HangedTapPress();
            public HangedCommand shown;
            public Func<HangedCommand> current;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 471;

        private readonly HangedHoldPress hold = new HangedHoldPress();
        private Canvas canvas;
        private Text banner;
        private Button lightButton, cutButton;
        private Tap rescue, strike, dodge, noose, cure;
        private Tap[] taps = new Tap[0];
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private int displayedGeneration;
        private readonly HashSet<string> announcedAttacks = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private readonly TextMesh[] markers = new TextMesh[2]; // the noose and the possessed player

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public HangedArView CurrentView { get; private set; } = new HangedArView();

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            ResetPresenter();
            Unwire();
            client = c;
            tracker = t;
            poseSource = p != null ? p : FindObjectOfType<RoomLocationPoseSource>();
            handsFreeController = handsFree != null ? handsFree : FindObjectOfType<SpatialArHandsFreeController>();
            if (isActiveAndEnabled) Wire();
        }

        public void SetUiVisible(bool visible)
        {
            uiAllowed = visible;
            if (visible) return;
            Disarm();
            // Keep the pressed surface alive while frozen so pointer-up still reaches the original hold.
            if (canvas != null && !PausedPress) canvas.enabled = false;
            HideMarkers();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("HangedHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Hanged Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            lightButton = Button("Light", font, HauntArHudBands.HangedLightBand);
            var lightTouch = lightButton.gameObject.AddComponent<B4HoldButton>();
            lightTouch.PointerPressed += _ => PressHold(HangedAction.BeginLight);
            lightTouch.Released += () => ReleaseKind(HangedArLogic.LightKind);
            cutButton = Button("Cut", font, HauntArHudBands.HangedCutBand);
            var cutTouch = cutButton.gameObject.AddComponent<B4HoldButton>();
            cutTouch.PointerPressed += _ => PressHold(HangedAction.BeginCut);
            cutTouch.Released += ReleaseCut;

            rescue = BindTap("Revive", font, HauntArHudBands.HangedRescueBand, 0f,
                () => HangedArLogic.Rescue(CurrentView, TapGated));
            strike = BindTap("Strike", font, HauntArHudBands.HangedStrikeBand, 1f,
                () => HangedArLogic.Strike(CurrentView, TapGated));
            dodge = BindTap("Sidestep", font, HauntArHudBands.HangedDodgeBand, 0.5f,
                () => HangedArLogic.Dodge(CurrentView, TapGated));
            // The noose touch and the cure are free-hand: they stay live while this phone holds.
            noose = BindTap("Touch noose", font, HauntArHudBands.HangedTapBand, 0.5f,
                () => HangedArLogic.Tap(CurrentView, InputGated));
            cure = BindTap("Touch", font, HauntArHudBands.HangedCureBand, 0.5f,
                () => HangedArLogic.Cure(CurrentView, InputGated));
            taps = new[] { rescue, strike, dodge, noose, cure };
        }

        private Tap BindTap(string label, Font font, HudBand band, float cooldown, Func<HangedCommand> current)
        {
            var tap = new Tap { button = Button(label, font, band), cooldown = cooldown };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : current();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, CurrentView, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, CurrentView, tap.current()));
            touch.Submitted += () =>
            {
                HangedCommand command = tap.current();
                if (tap.shown.Matches(command)) SendTap(tap, command);
            };
            return tap;
        }

        private void SendTap(Tap tap, HangedCommand command)
        {
            if (Send(command)) tap.readyAt = Time.unscaledTime + tap.cooldown;
        }

        private Button Button(string label, Font font, HudBand band)
        {
            Button button = B4Ui.MakeButton(canvas.transform, label, label, font,
                new Color(0.2f, 0.12f, 0.06f, 0.96f), band.xMin, band.yMin, band.xMax, band.yMax);
            var text = button.GetComponentInChildren<Text>(true);
            text.supportRichText = false;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = 14;
            text.resizeTextMaxSize = 24;
            return button;
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
        }

        private void OnDisable()
        {
            ResetPresenter();
            Unwire();
        }

        private void Wire()
        {
            if (wired) return;
            wired = true;
            if (client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.LinkStateChanged += OnLink;
                client.ActionsPausedChanged += OnPause;
                client.ServerErrorWithCommand += OnError;
                if (client.IsCurrentSession(client.View)) OnSnapshot(client.View);
            }
            if (handsFreeController != null) handsFreeController.OnPhoneSlash += OnSlash;
        }

        private void Unwire()
        {
            if (!wired) return;
            wired = false;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.LinkStateChanged -= OnLink;
                client.ActionsPausedChanged -= OnPause;
                client.ServerErrorWithCommand -= OnError;
            }
            if (handsFreeController != null) handsFreeController.OnPhoneSlash -= OnSlash;
        }

        private bool CurrentSeat => client != null && client.IsCurrentSession(client.View) &&
            joinGeneration == client.JoinGeneration && CurrentView.playerId == client.PlayerId &&
            CurrentView.generation == client.StopGeneration;
        private bool LocalizationLost => !RoomLocationPoseSource.MatchesFrame(tracker, client) ||
            HangedArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = HangedArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsHanged || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                foreach (var tap in taps) tap.readyAt = 0;
            }

            cueScratch.Clear();
            HangedArLogic.Cues(CurrentView, next, cueScratch);
            if (HangedArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.incomingLash ? "The noose swings at you" : "A shadow winds up at you");
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            displayedGeneration = next.generation;
            CurrentView = next;
            awaitingBeginSnapshot = false;
            foreach (var tap in taps) tap.press.Revalidate(joinGeneration, next, tap.current());
            StepHold();
        }

        private void ShowCue(string text)
        {
            cue = text;
            cueUntil = Time.unscaledTime + 3.5f;
        }

        private void OnLink(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined || joinGeneration != client.JoinGeneration) ResetPresenter();
        }

        private void OnPause(bool paused, string reason)
        {
            if (!paused) return;
            Disarm();
            if (client.ActionsPausedForTracking) hold.Release();
            StepHold();
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!CurrentView.IsHanged) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (HangedArLogic.DropsHold(code)) hold.Reset();
            string text = HangedArLogic.ErrorText(code);
            if (text == null) return;
            feedback = text;
            feedbackUntil = Time.unscaledTime + 2f;
        }

        private void Disarm()
        {
            foreach (var tap in taps) tap.press.Reset();
        }

        private void ResetPresenter()
        {
            Disarm();
            ReleaseHold();
            hold.Reset();
            beginCommandId = null;
            awaitingBeginSnapshot = false;
            joinGeneration = -1;
            CurrentView = new HangedArView();
            feedback = null;
            cue = null;
            announcedAttacks.Clear();
            foreach (var tap in taps) tap.readyAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void PressHold(HangedAction action)
        {
            HangedCommand command = HangedArLogic.Begin(CurrentView, InputGated, action);
            // The solo cut rides on the light hold already pressed.
            if (action == HangedAction.BeginCut && CurrentView.soloHard)
            {
                if (hold.Active && Send(command)) hold.Cutting = true;
                return;
            }
            if (hold.Active) return;
            if (Send(command, id => beginCommandId = id))
                hold.Begin(command, CurrentView, Time.unscaledTime);
        }

        private void ReleaseKind(string kind)
        {
            if (hold.Kind == kind) ReleaseHold();
        }

        private void ReleaseCut()
        {
            if (!hold.Cutting)
            {
                ReleaseKind(HangedArLogic.CutKind);
                return;
            }
            hold.Cutting = false;
            Send(HangedArLogic.CutLift(CurrentView));
        }

        private void ReleaseHold()
        {
            hold.Release();
            StepHold();
        }

        private void StepHold()
        {
            if (!hold.Active || awaitingBeginSnapshot) return;
            if (!CurrentSeat || client.Stopped) { hold.Reset(); return; }
            HangedCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (HangedArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(HangedCommand command, Action<string> captureCommandId = null)
        {
            JObject wire = command.ToWire();
            if (wire == null || !CurrentSeat) return false;
            string type = (string)wire["type"];
            wire.Remove("type");
            return client.TrySend(type, out _, frame =>
            {
                foreach (JProperty field in wire.Properties()) frame[field.Name] = field.Value.DeepClone();
                captureCommandId?.Invoke((string)frame["commandId"]);
            });
        }

        private void OnSlash(float magnitude)
        {
            if (!handsFreeMode || strike == null) return;
            SendTap(strike, strike.current());
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsHanged && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = HangedArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : HangedArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            bool lighting = busy && hold.Kind == HangedArLogic.LightKind;
            bool cutting = busy && (hold.Kind == HangedArLogic.CutKind || hold.Cutting);
            var light = HangedArLogic.Light(view, gated || busy);
            SetButton(lightButton, lighting ? (view.holdId == null ? "Starting…" : "Holding the light") :
                light.action != HangedAction.None ? "Hold the light" : null, true);
            // A held button stays up whatever the view says, so lifting the finger always reaches it.
            var cut = HangedArLogic.Cut(view, gated);
            SetButton(cutButton, cutting ? "Cutting…" : cut.action != HangedAction.None ? "Hold to cut" : null, true);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                string label = tap.shown.action == HangedAction.None ? null :
                    tap == rescue ? (tap.shown.action == HangedAction.CancelRevive ? "Cancel revive" : "Revive " + view.NameOf(tap.shown.id)) :
                    tap == strike ? (tap.shown.id == HangedArLogic.GhostId ? "Strike her" : "Strike") :
                    tap == dodge ? "Sidestep now" : tap == noose ? "Touch noose" : "Touch " + view.NameOf(tap.shown.id);
                SetButton(tap.button, label, true);
            }
        }

        private static void SetButton(Button button, string label, bool enabled)
        {
            button.gameObject.SetActive(label != null);
            button.interactable = enabled;
            if (label == null) return;
            var text = button.GetComponentInChildren<Text>(true);
            if (text.text != label) text.text = label;
        }

        private void LateUpdate()
        {
            var view = CurrentView;
            var room = tracker != null ? tracker.GameLocation : null;
            var package = poseSource != null ? poseSource.ActivePackage : null;
            Camera camera = tracker != null && tracker.TrackedCamera != null ? tracker.TrackedCamera : Camera.main;
            if (!IsShowing || InputGated || !view.Play || room == null || !room.IsRoomLocationValid ||
                tracker == null || !tracker.HasAlignment || package?.nodeBindings == null ||
                package.frameId != room.RoomFrameId || camera == null)
            {
                HideMarkers();
                return;
            }

            SetMarker(0, view.phase == "R3" ? view.nooseNode : null, view.lowered ? "NOOSE" : "Noose (high)", camera,
                view.lowered ? 1.4f : 2.1f);
            SetMarker(1, view.Possessed ? null : view.NodeOf(view.possessedId),
                view.possessedId == null ? null : view.NameOf(view.possessedId) + " (possessed)", camera, 1.8f);
        }

        private void SetMarker(int index, string nodeId, string label, Camera camera, float height)
        {
            if (nodeId == null || label == null || !TryLocate(nodeId, out Vector3 position))
            {
                if (markers[index] != null) markers[index].gameObject.SetActive(false);
                return;
            }

            if (markers[index] == null)
            {
                var marker = new GameObject("Hanged Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 0 ? new Color(1f, 0.9f, 0.7f) : new Color(0.75f, 0.55f, 1f);
                markers[index] = marker;
            }
            var text = markers[index];
            text.gameObject.SetActive(true);
            if (text.text != label) text.text = label;
            text.transform.SetPositionAndRotation(position + Vector3.up * height, camera.transform.rotation);
        }

        private bool TryLocate(string id, out Vector3 position)
        {
            var package = poseSource.ActivePackage;
            var room = tracker.GameLocation;
            foreach (var node in package.nodeBindings)
            {
                if (node == null || node.nodeId != id) continue;
                return room.TryRoomToWorldPosition(node.GetUnityRoomPosition(package, tracker.LastFrameConvention), out position);
            }
            position = default;
            return false;
        }

        private void HideMarkers()
        {
            foreach (var marker in markers)
                if (marker != null) marker.gameObject.SetActive(false);
        }
    }
}
