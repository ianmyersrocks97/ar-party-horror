using System;
using System.Collections.Generic;
using ARPartyHorror.Rendering;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    public sealed class FloodArView
    {
        public string phase, playerId, nodeId, highRoom, sealNode, watchman, outcome;
        public bool isFlood, stopped, hostPaused, connected, tracking, downed, soloHard, sealOpen, reviving;
        public int hp, sealHp, sealMaxHp, risesResolved, risesTotal, inside, living, required;
        public int wave, waves, enemiesAlive, generation;
        public int? remainingMs;
        public string repairHolder;
        public int repairRemainingMs, repairDurationMs;
        public string holdId, holdKind, holdNode;
        public int? holdRemainingMs, leaseExpiresAt, at;
        public FloodRiseWarning warning;
        public string strikeTarget, reviveTarget;
        public int? incomingMs;
        internal readonly SortedSet<string> inventory = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> nearbyItems = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly Dictionary<string, JObject> nodes = new Dictionary<string, JObject>(StringComparer.Ordinal);
        internal readonly HashSet<string> flooded = new HashSet<string>(StringComparer.Ordinal);
    }

    public sealed class FloodRiseWarning
    {
        public int sequence, remainingMs;
        public string target, phase;
        public bool shared, haptic;
    }

    public enum FloodHoldAction { None, Cancel, Acknowledge, Finish, Begin }

    public static class FloodArLogic
    {
        public const string ScenarioId = "H8-03.high-water";
        public const string SealKind = "flood-seal";
        public const float AckIntervalSeconds = 0.45f;
        public const int SidestepWindowMs = 500;
        public static readonly HudBand ReviveBand = new HudBand(0.03f, 0.442f, 0.49f, 0.482f);

        public static FloodArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            var view = new FloodArView();
            if (!currentSession || string.IsNullOrEmpty(playerId) || snapshot == null) return view;
            var haunt = snapshot["haunt"] as JObject;
            var you = snapshot["you"] as JObject;
            if (!Equal(Text(haunt, "scenarioId") ?? Text(snapshot, "scenarioId"), ScenarioId) ||
                !Equal(Text(you, "id"), playerId)) return view;

            view.isFlood = true;
            view.playerId = playerId;
            view.nodeId = Text(you, "nodeId");
            view.connected = Flag(you, "connected");
            view.tracking = Equal(Text(you, "trackingState"), "tracking");
            view.downed = Flag(you, "downed");
            view.hp = Number(you, "hp") ?? 0;
            view.phase = Text(haunt, "phase");
            view.stopped = Flag(snapshot["stop"] as JObject, "stopped") || view.phase == "STOPPED";
            view.generation = Number(snapshot, "stopGeneration") ?? 0;
            view.hostPaused = Flag(haunt, "hostPaused");
            view.soloHard = Flag(haunt, "soloHard");
            view.outcome = Text(haunt, "outcome");
            var flood = haunt?["flood"] as JObject;
            view.highRoom = Text(flood, "highRoom");
            view.sealNode = Text(flood, "sealNode");
            view.watchman = Text(flood, "watchman");
            view.sealOpen = Flag(flood, "sealOpen");
            view.sealHp = Number(flood, "sealHp") ?? 0;
            view.sealMaxHp = Number(flood, "sealMaxHp") ?? 0;
            view.risesResolved = Number(flood, "risesResolved") ?? 0;
            view.risesTotal = Number(flood, "risesTotal") ?? 0;
            var arrivals = flood?["arrivals"] as JObject;
            view.inside = Number(arrivals, "inside") ?? 0;
            view.living = Number(arrivals, "living") ?? 0;
            view.required = Number(arrivals, "required") ?? 0;
            var repair = flood?["repair"] as JObject;
            view.repairHolder = Text(repair, "holderId");
            view.repairRemainingMs = Number(repair, "remainingMs") ?? 0;
            view.repairDurationMs = Number(repair, "durationMs") ?? 0;
            var wave = haunt?["wave"] as JObject;
            view.wave = Number(wave, "index") ?? 0;
            view.waves = Number(wave, "total") ?? 0;
            view.remainingMs = Number(flood, "deadlineRemainingMs") ?? Number(haunt, "roundRemainingMs") ??
                Number(haunt?["breather"] as JObject, "remainingMs");
            var hold = you["hold"] as JObject;
            view.holdId = Text(hold, "id");
            view.holdKind = Text(hold, "kind");
            view.holdNode = Text(hold, "nodeId");
            view.holdRemainingMs = Number(hold, "remainingMs");
            view.leaseExpiresAt = Number(hold, "leaseExpiresAt");
            view.at = Number(snapshot, "at");
            view.warning = ParseWarning(you, view.phase);
            // Only the authenticated self projection owns item IDs. Sandbags do not gate the seal.
            if (you["inventory"] is JArray inventory)
            {
                foreach (var id in Strings(inventory))
                    if (!string.IsNullOrWhiteSpace(id) && id == id.Trim()) view.inventory.Add(id);
                foreach (var id in Strings(you["nearbyItems"]))
                    if (!string.IsNullOrWhiteSpace(id) && id == id.Trim() && !view.inventory.Contains(id)) view.nearbyItems.Add(id);
            }

            foreach (JObject node in Objects(snapshot["nodes"]))
            {
                string id = Text(node, "id");
                if (!string.IsNullOrEmpty(id) && !Flag(node, "forbidden")) view.nodes[id] = node;
            }
            foreach (JObject node in Objects(flood?["floodedNodes"]))
            {
                string id = Text(node, "nodeId");
                if (!string.IsNullOrEmpty(id)) view.flooded.Add(id);
            }
            var legalTargets = new HashSet<string>(Strings(haunt?["strikeTargets"]), StringComparer.Ordinal);
            bool strikeHere = false;
            foreach (JObject enemy in Objects(haunt?["enemies"]))
            {
                if (!Flag(enemy, "alive")) continue;
                view.enemiesAlive++;
                string id = Text(enemy, "id");
                if (!legalTargets.Contains(id)) continue;
                bool here = Equal(Text(enemy, "nodeId"), view.nodeId);
                if (view.strikeTarget == null || (here && !strikeHere) ||
                    (here == strikeHere && string.CompareOrdinal(id, view.strikeTarget) < 0))
                {
                    view.strikeTarget = id;
                    strikeHere = here;
                }
            }
            foreach (JObject attack in Objects(haunt?["attacks"]))
            {
                int? hit = Number(attack, "hitInMs");
                if (!Equal(Text(attack, "targetId"), playerId) || !Equal(Text(attack, "nodeId"), view.nodeId) ||
                    !hit.HasValue || hit.Value <= 0) continue;
                if (!view.incomingMs.HasValue || hit.Value < view.incomingMs.Value) view.incomingMs = hit;
            }
            var reviveTargets = new HashSet<string>(StringComparer.Ordinal);
            foreach (JObject revive in Objects(haunt?["revives"]))
            {
                view.reviving |= Equal(Text(revive, "reviverId"), playerId);
                reviveTargets.Add(Text(revive, "targetId"));
            }
            foreach (JObject player in Objects(snapshot["players"]))
            {
                string id = Text(player, "id");
                string node = Text(player, "nodeId");
                if (string.IsNullOrEmpty(id) || Equal(id, playerId) || !Flag(player, "connected") ||
                    !Flag(player, "downed") || reviveTargets.Contains(id) || !IsSameOrAdjacent(view, node)) continue;
                if (view.reviveTarget == null || string.CompareOrdinal(id, view.reviveTarget) < 0) view.reviveTarget = id;
            }
            return view;
        }

        private static FloodRiseWarning ParseWarning(JObject you, string phase)
        {
            var warning = you["warning"] as JObject;
            var rise = warning?["rise"] as JObject;
            string target = Text(rise, "target");
            string risePhase = Text(rise, "phase");
            int seq = Number(warning, "seq") ?? 0;
            int remaining = Number(rise, "remainingMs") ?? 0;
            if (seq <= 0 || remaining <= 0 || remaining > 5000 || string.IsNullOrEmpty(target) ||
                (risePhase != "R2" && risePhase != "R3") || (phase != "STOPPED" && phase != risePhase)) return null;
            return new FloodRiseWarning { sequence = seq, remainingMs = remaining, target = target, phase = risePhase,
                shared = Flag(rise, "shared"), haptic = Flag(rise, "haptic") };
        }

        public static bool LocalizationLost(bool required, bool trackerActive, bool locationValid, bool frameMatches = true) =>
            trackerActive && (!frameMatches || (required && !locationValid));

        public static bool CanAct(FloodArView view, bool gated)
        {
            return view != null && view.isFlood && !gated && !view.stopped && !view.hostPaused &&
                view.connected && view.tracking && !view.downed;
        }

        public static bool IsPlay(FloodArView view) => view.phase == "R1" || view.phase == "R2" || view.phase == "R3";
        public static bool IsBusy(FloodArView view) => view.reviving || !string.IsNullOrEmpty(view.holdId);

        public static string ReviveVerb(FloodArView view, bool gated, bool holdingSeal)
        {
            if (!CanAct(view, gated) || !IsPlay(view) || holdingSeal || !string.IsNullOrEmpty(view.holdId)) return null;
            if (view.reviving) return "cancelRevive";
            return string.IsNullOrWhiteSpace(view.reviveTarget) ? null : "revive";
        }

        public static bool TryReviveWire(FloodArView view, bool gated, bool holdingSeal,
            out string type, out Action<JObject> payload)
        {
            type = ReviveVerb(view, gated, holdingSeal);
            payload = null;
            if (type == null) return false;
            if (type == "revive")
            {
                string target = view.reviveTarget;
                payload = frame => frame["targetId"] = target;
            }
            return true;
        }

        internal static string ItemId(FloodArView view, bool gated, bool pickup)
        {
            if (!CanAct(view, gated) || IsBusy(view) || string.IsNullOrWhiteSpace(view.nodeId) ||
                !(IsPlay(view) || view.phase == "PREP" || view.phase == "BREATHER_1" || view.phase == "BREATHER_2"))
                return null;
            if (pickup && view.inventory.Count >= 2) return null;
            return (pickup ? view.nearbyItems : view.inventory).Min;
        }

        public static bool TryItemWire(FloodArView view, bool gated, bool pickup, out string type, out Action<JObject> payload)
        {
            type = null;
            payload = null;
            string id = ItemId(view, gated, pickup);
            if (id == null) return false;
            type = pickup ? "pickupItem" : "dropItem";
            payload = frame => frame["itemId"] = id;
            return true;
        }

        public static HudBand ItemBand(bool playing, bool pickup)
        {
            // Keep the action and warning strips intact. During prep and breathers the action row is free.
            var band = playing ? new HudBand(0.51f, 0.442f, 0.97f, 0.482f) : HauntArHudBands.ActionBand;
            float mid = (band.xMin + band.xMax) * 0.5f;
            if (pickup) band.xMax = mid - 0.005f;
            else band.xMin = mid + 0.005f;
            return band;
        }

        public static bool CanStrike(FloodArView view, bool gated) => CanAct(view, gated) && !IsBusy(view) &&
            (view.phase == "R1" || view.phase == "R2") && !string.IsNullOrEmpty(view.strikeTarget);
        public static bool CanSidestep(FloodArView view, bool gated, int elapsedMs = 0)
        {
            if (!CanAct(view, gated) || IsBusy(view) || !IsPlay(view)) return false;
            int remaining = IncomingRemainingMs(view, elapsedMs);
            return remaining > 0 && remaining <= SidestepWindowMs;
        }

        private static int IncomingRemainingMs(FloodArView view, int elapsedMs) =>
            (view.incomingMs ?? 0) - Mathf.Max(0, elapsedMs);
        public static bool AtSeal(FloodArView view) => !string.IsNullOrEmpty(view.sealNode) && Equal(view.nodeId, view.sealNode);
        public static bool CanBeginSeal(FloodArView view, bool gated) => CanAct(view, gated) && !IsBusy(view) &&
            view.phase == "R3" && view.sealOpen && AtSeal(view) && view.sealHp < view.sealMaxHp &&
            string.IsNullOrEmpty(view.repairHolder);

        public static bool MatchesSeal(FloodArView view, string channelId)
        {
            return !string.IsNullOrEmpty(channelId) && Equal(view.holdId, channelId) &&
                Equal(view.holdKind, SealKind) && Equal(view.holdNode, view.sealNode) &&
                (!view.leaseExpiresAt.HasValue || view.at < view.leaseExpiresAt);
        }

        public static bool CanContinueSeal(FloodArView view, bool gated, string channelId)
        {
            return CanAct(view, gated) && view.phase == "R3" && view.sealOpen && AtSeal(view) &&
                MatchesSeal(view, channelId);
        }

        public static FloodHoldAction ResolveHoldAction(FloodArView view, bool gated, string channelId,
            bool finishSent, float now, float nextAckAt)
        {
            if (string.IsNullOrEmpty(channelId) || finishSent || view.hostPaused) return FloodHoldAction.None;
            if (!CanContinueSeal(view, gated, channelId)) return FloodHoldAction.Cancel;
            if (view.holdRemainingMs == 0) return FloodHoldAction.Finish;
            return now >= nextAckAt ? FloodHoldAction.Acknowledge : FloodHoldAction.None;
        }

        // RoomLocationPoseSource returns a canonical camera pose. The world marker
        // is a rendering of this same canonical target, including its height.
        public static Vector3 SealTarget(Vector3 canonicalNode) => canonicalNode + Vector3.up * 0.65f;

        public static GazeLockState EvaluateSealGaze(SpatialMotionDetector detector, ref GazeDwellTracker tracker,
            Vector3 cameraPosition, Quaternion cameraRotation, Vector3 target, float deltaTime, bool still, bool holding)
        {
            return detector.EvaluateGazeDwell(ref tracker, cameraPosition, cameraRotation * Vector3.back, target,
                deltaTime, still, requiredDwellSeconds: 0.65f, requireStillness: !holding);
        }

        public static bool SealInterrupted(FloodArView previous, FloodArView current)
        {
            return previous != null && current != null && previous.isFlood && current.isFlood &&
                Equal(previous.playerId, current.playerId) && previous.generation == current.generation &&
                current.phase == "R3" && Equal(previous.holdKind, SealKind) &&
                !string.IsNullOrEmpty(previous.holdId) && !Equal(previous.holdId, current.holdId) &&
                current.sealHp < current.sealMaxHp;
        }

        public static bool ShouldVibrate(FloodRiseWarning warning, int lastSequence)
        {
            return warning != null && warning.remainingMs > 0 && warning.sequence > lastSequence && warning.haptic;
        }

        public static string FormatWarning(FloodArView view, int elapsedMs = 0)
        {
            FloodRiseWarning warning = view?.warning;
            if (warning == null) return "";
            bool paused = view.stopped || view.hostPaused;
            int remaining = warning.remainingMs - (paused ? 0 : Mathf.Max(0, elapsedMs));
            if (remaining <= 0) return "";
            string audience = warning.shared ? "Rise warning" : "Watchman warning";
            string timing = paused ? " (paused)" : "";
            string water = warning.phase == "R2" ? "Water rises in " : "Surge in ";
            return audience + " · " + water + Label(view, warning.target) + " in " +
                Seconds(remaining) + timing + "\nLeave that room. Call it out if you can.";
        }

        public static string FormatStatusBanner(FloodArView view, int elapsedMs = 0)
        {
            if (view == null || !view.isFlood) return "";
            switch (view.phase)
            {
                case "COMPLETE": return "Escaped · Everyone reached the sealed high room";
                case "FAILED":
                    switch (view.outcome)
                    {
                        case "FLOOD_TIME_UP": return "Time ran out before the party reached the sealed high room";
                        case "PARTY_WIPED": return "The party went down";
                        case "INSUFFICIENT_ROSTER": return "Too few players remained to escape";
                        default: return "The flood ended before the party escaped";
                    }
                case "STOPPED": return "All-stop · Waiting for the host to resume";
            }
            if (view.hostPaused) return "Host paused · Waiting to resume";
            if (view.downed) return "Downed · A teammate can revive you";
            if (view.reviving) return "Reviving · Stay within one room of your teammate";
            if (IncomingRemainingMs(view, elapsedMs) > 0)
                return IncomingRemainingMs(view, elapsedMs) <= SidestepWindowMs ? "Swarm attacking here · Sidestep now" :
                    "Swarm attacking here · Wait for the sidestep cue or move away";
            string clock = view.remainingMs.HasValue ? " · " + Seconds(view.remainingMs.Value) + " left" : "";
            string water = view.flooded.Contains(view.nodeId ?? "") ? "Flooded room · Move to dry ground. " : "";
            switch (view.phase)
            {
                case "LOBBY":
                case "PREP":
                    return (view.soloHard ? "Solo: hard · " : "") + "The Flood · Survive the swarm, then reach high ground";
                case "R1":
                    return "Round 1 · " + view.enemiesAlive + " swarm left" + clock;
                case "R2":
                    string role = Equal(view.watchman, view.playerId) ? "Watchman · " : "";
                    string objective = view.wave == view.waves && view.enemiesAlive == 0 ?
                        "Stay on dry ground until the rehearsal rise passes" :
                        "Wave " + view.wave + "/" + view.waves + " · " + view.enemiesAlive + " swarm left";
                    return water + role + objective + clock;
                case "BREATHER_1": return "Breather · Next round: two waves and a rehearsal rise" + clock;
                case "BREATHER_2": return "Breather · Next round: reach and seal " + Label(view, view.highRoom) + clock;
                case "R3":
                    string details = " · " + view.inside + "/" + view.living + " inside · " +
                        view.risesResolved + "/" + view.risesTotal + " rises" + clock;
                    if (!AtSeal(view))
                    {
                        string next = NextRoom(view);
                        return water + "Escape to " + Label(view, view.highRoom) +
                            (next == null ? "" : " via " + Label(view, next)) + details;
                    }
                    if (!view.sealOpen) return "High room · Seal opens after the first rise" + details;
                    if (!string.IsNullOrEmpty(view.repairHolder))
                        return "Sealing · " + Seconds(view.repairRemainingMs) + " to finish" + details;
                    if (view.sealHp == 0)
                        return "Seal open · Hold to restore it" + details;
                    string seal = "Seal " + view.sealHp + "/" + view.sealMaxHp;
                    if (view.living < view.required) return seal + " · Revive to reach " + view.required + " living" + details;
                    return seal + (view.inside < view.living ? " · Wait for everyone inside" :
                        " · Everyone must be connected and tracking") + details;
                default: return "";
            }
        }

        public static string NextRoom(FloodArView view)
        {
            if (view.nodeId == null || view.highRoom == null || Equal(view.nodeId, view.highRoom)) return null;
            return FindNextRoom(view, true) ?? FindNextRoom(view, false);
        }

        private static string FindNextRoom(FloodArView view, bool stayDry)
        {
            var firstHops = new Dictionary<string, string>(StringComparer.Ordinal) { [view.nodeId] = null };
            var queue = new Queue<string>();
            queue.Enqueue(view.nodeId);
            while (queue.Count > 0)
            {
                string node = queue.Dequeue();
                if (!view.nodes.TryGetValue(node, out JObject entry)) continue;
                foreach (string next in Strings(entry["connections"]))
                {
                    if (!view.nodes.ContainsKey(next) || firstHops.ContainsKey(next) ||
                        (stayDry && view.flooded.Contains(next))) continue;
                    string first = firstHops[node] ?? next;
                    if (Equal(next, view.highRoom)) return first;
                    firstHops.Add(next, first);
                    queue.Enqueue(next);
                }
            }
            return null;
        }

        private static bool IsSameOrAdjacent(FloodArView view, string node)
        {
            if (string.IsNullOrEmpty(view.nodeId) || string.IsNullOrEmpty(node)) return false;
            if (Equal(view.nodeId, node)) return true;
            if (!view.nodes.TryGetValue(view.nodeId, out JObject entry)) return false;
            foreach (string next in Strings(entry["connections"]))
                if (Equal(next, node)) return true;
            return false;
        }

        public static string FormatError(string code)
        {
            switch (code)
            {
                case "SEAL_NOT_OPEN": return "Wait for the first rise before sealing";
                case "NOT_AT_SEAL": return "Enter the high room to work on the seal";
                case "SEAL_FULL": return "The seal is already whole";
                case "SEAL_BUSY": return "A teammate is working on the seal";
                case "HOLD_TOO_SHORT": return "Keep holding until the seal completes";
                case "NO_ACTIVE_HOLD":
                case "STALE_CHANNEL":
                case "HOLD_INTERRUPTED": return "Seal interrupted · Release and try again";
                case "TOO_EARLY": return "Sidestep when the attack cue says now";
                case "OUT_OF_RANGE": return "Move within one room to strike";
                case "COOLDOWN": return "Wait briefly before striking again";
                case "ALREADY_CHANNELLING": return "Finish or cancel your current action";
                default: return "";
            }
        }

        private static string Seconds(int ms) => ((int)Math.Ceiling(ms / 1000.0)) + "s";
        private static string Label(FloodArView view, string id) =>
            id != null && view.nodes.TryGetValue(id, out JObject node) ? Text(node, "label") ?? id : id ?? "the high room";
        internal static bool Equal(string left, string right) => string.Equals(left, right, StringComparison.Ordinal);
        private static string Text(JObject obj, string key) => obj?[key]?.Type == JTokenType.String ? (string)obj[key] : null;
        private static bool Flag(JObject obj, string key) => obj?[key]?.Type == JTokenType.Boolean && (bool)obj[key];
        private static int? Number(JObject obj, string key)
        {
            return obj?[key]?.Type == JTokenType.Integer && int.TryParse(obj[key].ToString(), out int number) ? number : (int?)null;
        }
        private static IEnumerable<JObject> Objects(JToken token)
        {
            if (token is JArray array)
                foreach (JToken child in array)
                    if (child is JObject entry) yield return entry;
        }
        private static IEnumerable<string> Strings(JToken token)
        {
            if (token is JArray array)
                foreach (JToken child in array)
                    if (child.Type == JTokenType.String) yield return (string)child;
        }
    }

    // Only a local touch or gaze can start a press. While the host clock is
    // frozen, keep the channel and defer a real release until the first live frame.
    public sealed class FloodSealPress
    {
        public bool Active { get; private set; }
        public bool Pending => Active && ChannelId == null;
        public bool GazeHeld => Active && fromGaze && !Released;
        public bool TouchHeld => Active && !fromGaze && !Released;
        public bool Released { get; private set; }
        public bool Finishing { get; private set; }
        public bool AwaitingSnapshot { get; private set; }
        public string ChannelId { get; private set; }
        private bool fromGaze, retryBegin;
        private string beginCommand, ackCommand, finishCommand;
        private int? pointer;
        private int generation;
        private string player;
        private float beginAt, nextAckAt;
        private float? frozenAt;

        public void Begin(FloodArView view, bool gaze, int? pointerId, float now, string commandId = null)
        {
            Clear();
            Active = true;
            player = view.playerId;
            generation = view.generation;
            fromGaze = gaze;
            pointer = pointerId;
            Sent(FloodHoldAction.Begin, now, commandId);
        }

        public void Clear()
        {
            Active = Released = Finishing = AwaitingSnapshot = retryBegin = false;
            beginCommand = ackCommand = finishCommand = null;
            pointer = null;
            frozenAt = null;
            ChannelId = null;
        }

        public void Release()
        {
            if (Active) Released = true;
        }

        public bool ReleasePointer(int pointerId, bool exit, bool surfaceHiddenOrFrozen)
        {
            if (!TouchHeld || pointer != pointerId || (exit && surfaceHiddenOrFrozen)) return false;
            Release();
            return true;
        }

        public void Observe(FloodArView view, float now)
        {
            if (!Active) return;
            AwaitingSnapshot = false;
            if (!view.isFlood || view.playerId != player || view.generation != generation || view.stopped ||
                view.phase != "R3" || (ChannelId != null && !FloodArLogic.MatchesSeal(view, ChannelId)) ||
                (retryBegin && !string.IsNullOrEmpty(view.holdId)))
            {
                Clear();
                return;
            }
            if (Pending && FloodArLogic.MatchesSeal(view, view.holdId))
            {
                beginCommand = null;
                ChannelId = view.holdId;
                nextAckAt = now;
            }
            if (view.hostPaused && !frozenAt.HasValue) frozenAt = now;
        }

        public FloodHoldAction Next(FloodArView view, float now, bool gated, bool frozen)
        {
            if (!Active) return FloodHoldAction.None;
            if (AwaitingSnapshot || frozen || view.hostPaused)
            {
                if (!frozenAt.HasValue) frozenAt = now;
                return FloodHoldAction.None;
            }
            if (frozenAt.HasValue)
            {
                beginAt += now - frozenAt.Value;
                nextAckAt = now;
                frozenAt = null;
            }
            if (gated || !FloodArLogic.CanAct(view, false) || !FloodArLogic.AtSeal(view)) Release();
            if (Pending)
            {
                if (retryBegin)
                {
                    if (!Released && FloodArLogic.CanBeginSeal(view, gated)) return FloodHoldAction.Begin;
                    Clear();
                    return FloodHoldAction.None;
                }
                if (now - beginAt >= 3f) Clear();
                return FloodHoldAction.None;
            }
            if (Finishing) return FloodHoldAction.None;
            if (Released) return FloodHoldAction.Cancel;
            return FloodArLogic.ResolveHoldAction(view, gated, ChannelId, false, now, nextAckAt);
        }

        public void Sent(FloodHoldAction action, float now, string commandId = null)
        {
            if (action == FloodHoldAction.Begin)
            {
                beginCommand = commandId;
                retryBegin = false;
                beginAt = now;
            }
            else if (action == FloodHoldAction.Acknowledge)
            {
                ackCommand = commandId;
                nextAckAt = now + FloodArLogic.AckIntervalSeconds;
            }
            else if (action == FloodHoldAction.Finish)
            {
                finishCommand = commandId;
                Finishing = true;
            }
            else if (action == FloodHoldAction.Cancel) Clear();
        }

        public void Reject(string code, string commandId, float now)
        {
            if (!Active || string.IsNullOrEmpty(commandId)) return;
            bool begin = commandId == beginCommand;
            bool finish = commandId == finishCommand;
            if (!begin && !finish && commandId != ackCommand) return;
            if (begin) beginCommand = null;
            else if (finish)
            {
                finishCommand = null;
                Finishing = false;
            }
            else ackCommand = null;

            // An error precedes its authoritative snapshot. Do not retry against
            // the previous live frame or let an old command release a new press.
            if (code == "HOST_PAUSED")
            {
                AwaitingSnapshot = true;
                if (!frozenAt.HasValue) frozenAt = now;
                if (begin) retryBegin = true;
            }
            else if (finish && code == "HOLD_TOO_SHORT") AwaitingSnapshot = true;
            else Clear();
        }
    }

    public sealed class FloodArPresenter : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler,
        ISubmitHandler, ICancelHandler
    {
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 34;
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;

        private FloodArView view = new FloodArView();
        private Canvas canvas;
        private Text status, warningText, actionText, reviveText;
        private Image statusBackground, warningBackground, actionBackground, reviveBackground;
        private Image pickupButton, dropButton;
        private RectTransform progress;
        private TextMesh sealMarker;
        private GazeDwellTracker gazeTracker;
        private bool wired, uiAllowed = true;
        private readonly FloodSealPress press = new FloodSealPress();
        private int joinGeneration = -1, lastWarningSequence;
        private string warningSeat;
        private float gazeLost, feedbackUntil, snapshotAt, nextGestureAt;
        private string feedback;
        private const float GazeGraceSeconds = 0.25f;

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => press.Active;
        public int ActiveEnemyCount => Active ? view.enemiesAlive : 0;
        public FloodArView CurrentView => Active ? view : null;
        public bool IsPrivateStripVisible => IsShowing && warningBackground.gameObject.activeSelf;

        private bool Active => client != null && client.IsCurrentSession(client.View) && view.isFlood &&
            joinGeneration == client.JoinGeneration && FloodArLogic.Equal(view.playerId, client.PlayerId);
        private bool LocalizationLost => FloodArLogic.LocalizationLost(requireRoomLocalization,
            tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null && tracker.GameLocation.IsRoomLocationValid,
            RoomLocationPoseSource.MatchesFrame(tracker, client));
        private bool HostFrozen => press.AwaitingSnapshot || view.hostPaused || (client != null && client.HostPaused);
        private bool Gated => !Active || client.ActionsPaused || !uiAllowed || !Application.isFocused ||
            press.AwaitingSnapshot || view.generation != client.StopGeneration || LocalizationLost;
        private bool ItemsGated => Gated || IsHolding;
        private int SnapshotAgeMs => Mathf.FloorToInt((Time.unscaledTime - snapshotAt) * 1000f);

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            ReleaseInput();
            Unwire();
            ClearView();
            if (client != c)
            {
                warningSeat = null;
                lastWarningSequence = 0;
            }
            client = c;
            tracker = t;
            poseSource = p != null ? p : FindObjectOfType<RoomLocationPoseSource>();
            handsFreeController = handsFree != null ? handsFree : FindObjectOfType<SpatialArHandsFreeController>();
            if (isActiveAndEnabled) Connect();
        }

        public void SetUiVisible(bool visible)
        {
            uiAllowed = visible;
            if (!visible) HideHud();
        }

        private void Awake() => BuildHud();

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (tracker == null) tracker = FindObjectOfType<RoomLocationTracker>();
            if (poseSource == null) poseSource = FindObjectOfType<RoomLocationPoseSource>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Connect();
        }

        private void OnDisable()
        {
            ReleaseInput();
            Unwire();
            ClearView();
        }

        private void OnApplicationFocus(bool focused)
        {
            if (!focused) ReleaseInput();
        }

        private void Connect()
        {
            if (wired || client == null) return;
            client.SnapshotReceived += OnSnapshot;
            client.LinkStateChanged += OnLinkChanged;
            client.ActionsPausedChanged += OnPausedChanged;
            client.ServerErrorWithCommand += OnServerError;
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash += OnSlash;
                handsFreeController.OnPhonePoke += OnPoke;
                handsFreeController.OnVolumeUpBatterySwap += OnVolumeUp;
            }
            wired = true;
            if (client.IsCurrentSession(client.View)) OnSnapshot(client.View);
        }

        private void Unwire()
        {
            if (!wired) return;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.LinkStateChanged -= OnLinkChanged;
                client.ActionsPausedChanged -= OnPausedChanged;
                client.ServerErrorWithCommand -= OnServerError;
            }
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash -= OnSlash;
                handsFreeController.OnPhonePoke -= OnPoke;
                handsFreeController.OnVolumeUpBatterySwap -= OnVolumeUp;
            }
            wired = false;
        }

        private void ClearView()
        {
            view = new FloodArView();
            joinGeneration = -1;
            ClearInput();
            feedback = null;
            HideHud();
        }

        private void HideHud()
        {
            if (canvas != null) canvas.enabled = false;
            if (warningText != null) warningText.text = "";
            if (warningBackground != null) warningBackground.gameObject.SetActive(false);
            if (sealMarker != null) sealMarker.gameObject.SetActive(false);
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined || joinGeneration != client.JoinGeneration) ClearView();
        }

        private void OnPausedChanged(bool paused, string reason)
        {
            if (!paused) return;
            if (client.Stopped) ClearInput();
            else if (client.ActionsPausedForTracking) ReleaseInput();
        }

        private void OnSnapshot(MinotaurView incoming)
        {
            bool current = client.IsCurrentSession(incoming);
            var next = FloodArLogic.Parse(incoming?.raw, client.PlayerId, current);
            if (!next.isFlood)
            {
                ClearView();
                return;
            }
            if (!FloodArLogic.Equal(warningSeat, next.playerId) || next.phase == "LOBBY")
            {
                warningSeat = next.playerId;
                lastWarningSequence = 0;
            }
            if (joinGeneration != incoming.joinGeneration || view.generation != next.generation)
            {
                ClearInput();
                feedback = null;
            }
            if (joinGeneration == incoming.joinGeneration && FloodArLogic.SealInterrupted(view, next) &&
                press.ChannelId != null && !press.Released)
            {
                ShowFeedback(next.hp < view.hp ? "Water damage broke your hold · Start again" :
                    "Seal hold interrupted · Start again");
            }
            view = next;
            joinGeneration = incoming.joinGeneration;
            snapshotAt = Time.unscaledTime;
            bool wasHolding = IsHolding;
            press.Observe(view, snapshotAt);
            if (wasHolding && !IsHolding) ResetGaze();
            if (warningText != null && view.warning == null)
            {
                warningText.text = "";
                warningBackground.gameObject.SetActive(false);
            }
        }

        private void Update()
        {
            if (!Active)
            {
                HideHud();
                return;
            }

            float now = Time.unscaledTime;
            if (uiAllowed) TickGaze();
            TickHold(now);
            if (uiAllowed) RefreshHud(now);
            else HideHud();
        }

        private void TickGaze()
        {
            bool canGaze = handsFreeMode && handsFreeController != null && handsFreeController.HandsFreeEnabled &&
                (press.GazeHeld || (!IsHolding && FloodArLogic.CanBeginSeal(view, Gated)));
            bool hasMarker = TryGetSealPosition(out Vector3 target, out Vector3 worldPoint);
            UpdateSealMarker(hasMarker, worldPoint);
            if (canGaze && hasMarker && poseSource.TryGetRoomPose(out Vector3 position, out Quaternion rotation))
            {
                GazeLockState gaze = FloodArLogic.EvaluateSealGaze(handsFreeController.Detector, ref gazeTracker,
                    position, rotation, target, Time.unscaledDeltaTime, handsFreeController.LastMotion.IsStill, press.GazeHeld);
                if (!IsHolding && gaze.locked) BeginHold(true);
                if (press.GazeHeld)
                {
                    gazeLost = gaze.inRange && gaze.inCone ? 0f : gazeLost + Time.unscaledDeltaTime;
                    if (gazeLost >= GazeGraceSeconds) ReleaseInput();
                }
            }
            else if (!HostFrozen)
            {
                if (press.GazeHeld) ReleaseInput();
                ResetGaze();
            }
        }

        private void TickHold(float now)
        {
            if (!IsHolding || !Active) return;
            if (client.Stopped || view.stopped || client.StopGeneration != view.generation)
            {
                ClearInput();
                return;
            }
            // Hiding the widget is not a release. A captured pointer-up can still
            // queue cancellation while hidden or frozen.
            if (!uiAllowed && !press.Released && !HostFrozen) return;
            FloodHoldAction action = press.Next(view, now, Gated, HostFrozen);
            if (action != FloodHoldAction.None && SendSeal(action, out string commandId))
                press.Sent(action, now, commandId);
        }

        private bool SendSeal(FloodHoldAction action, out string commandId)
        {
            string verb;
            switch (action)
            {
                case FloodHoldAction.Begin: verb = "beginSeal"; break;
                case FloodHoldAction.Cancel: verb = "cancel"; break;
                case FloodHoldAction.Finish: verb = "finishSeal"; break;
                case FloodHoldAction.Acknowledge: verb = "holdAck"; break;
                default: commandId = null; return false;
            }
            string id = null;
            bool sent = client.TrySend(verb, out _, frame =>
            {
                id = (string)frame["commandId"];
                if (action != FloodHoldAction.Begin) frame["channelId"] = press.ChannelId;
            });
            commandId = id;
            return sent;
        }

        private void BeginHold(bool fromGaze, int? pointerId = null)
        {
            if (IsHolding || !FloodArLogic.CanBeginSeal(view, Gated) ||
                !SendSeal(FloodHoldAction.Begin, out string commandId)) return;
            press.Begin(view, fromGaze, pointerId, Time.unscaledTime, commandId);
        }

        private void ResetGaze()
        {
            gazeLost = 0f;
            gazeTracker.Reset();
        }

        private void ClearInput()
        {
            press.Clear();
            ResetGaze();
        }

        private void ReleaseInput()
        {
            press.Release();
            ResetGaze();
            TickHold(Time.unscaledTime);
        }

        private void OnServerError(string code, string message, string commandId)
        {
            if (!Active) return;
            bool wasHolding = IsHolding;
            press.Reject(code, commandId, Time.unscaledTime);
            if (wasHolding && !IsHolding) ResetGaze();
            ShowFeedback(FloodArLogic.FormatError(code));
        }

        private void ShowFeedback(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            feedback = text;
            feedbackUntil = Time.unscaledTime + 2.5f;
        }

        private void OnSlash(float magnitude) { if (handsFreeMode) TryStrike(); }
        private void OnPoke(float magnitude) { if (handsFreeMode) TrySidestep(); }
        private void OnVolumeUp() { if (handsFreeMode) TrySidestep(); }
        private void TryStrike()
        {
            if (Time.unscaledTime < nextGestureAt || !FloodArLogic.CanStrike(view, Gated)) return;
            if (client.Strike(view.strikeTarget)) nextGestureAt = Time.unscaledTime + 0.25f;
        }

        private void TrySidestep()
        {
            if (Time.unscaledTime < nextGestureAt || !FloodArLogic.CanSidestep(view, Gated, SnapshotAgeMs)) return;
            if (client.Sidestep()) nextGestureAt = Time.unscaledTime + 0.25f;
        }

        // Forwarded by the action hit target. A release during begin is remembered until the matching hold arrives.
        public void OnPointerDown(PointerEventData eventData)
        {
            if (eventData.button != PointerEventData.InputButton.Left || IsHolding || Gated) return;
            if (FloodArLogic.CanBeginSeal(view, Gated)) BeginHold(false, eventData.pointerId);
            else if (FloodArLogic.CanSidestep(view, Gated, SnapshotAgeMs)) TrySidestep();
            else if (FloodArLogic.CanStrike(view, Gated)) TryStrike();
        }

        public void OnPointerUp(PointerEventData eventData)
        {
            if (press.ReleasePointer(eventData.pointerId, false, HostFrozen || !uiAllowed)) ReleaseInput();
        }

        public void OnPointerExit(PointerEventData eventData)
        {
            if (press.ReleasePointer(eventData.pointerId, true, HostFrozen || !uiAllowed)) ReleaseInput();
        }

        public void OnSubmit(BaseEventData eventData)
        {
            if (press.TouchHeld) { ReleaseInput(); return; }
            if (IsHolding || Gated) return;
            if (FloodArLogic.CanBeginSeal(view, Gated)) BeginHold(false);
            else if (FloodArLogic.CanSidestep(view, Gated, SnapshotAgeMs)) TrySidestep();
            else if (FloodArLogic.CanStrike(view, Gated)) TryStrike();
        }

        public void OnCancel(BaseEventData eventData) => ReleaseInput();

        private bool TryGetSealPosition(out Vector3 canonicalPoint, out Vector3 worldPoint)
        {
            canonicalPoint = worldPoint = default(Vector3);
            if ((Gated && !(HostFrozen && press.GazeHeld && !LocalizationLost)) || handsFreeController == null || tracker == null ||
                !tracker.IsActive || !tracker.HasAlignment || view.phase != "R3" || !view.sealOpen ||
                !FloodArLogic.AtSeal(view) || (!IsHolding && view.sealHp >= view.sealMaxHp)) return false;
            var location = tracker.GameLocation;
            var package = poseSource != null ? poseSource.ActivePackage : null;
            if (location == null || !location.IsRoomLocationValid || package?.nodeBindings == null ||
                !FloodArLogic.Equal(package.frameId, location.RoomFrameId)) return false;
            foreach (var binding in package.nodeBindings)
            {
                if (binding == null || binding.forbidden || binding.position == null || binding.position.Length != 3 ||
                    !FloodArLogic.Equal(binding.nodeId, view.sealNode)) continue;
                canonicalPoint = FloodArLogic.SealTarget(binding.CanonicalPosition);
                return package.TryCanonicalRoomPointToUnityRoom(canonicalPoint, out Vector3 unityPoint, tracker.LastFrameConvention)
                    && location.TryRoomToWorldPosition(unityPoint, out worldPoint);
            }
            return false;
        }

        private void UpdateSealMarker(bool hasPosition, Vector3 position)
        {
            Camera camera = tracker != null ? tracker.TrackedCamera : null;
            bool show = hasPosition && camera != null && handsFreeMode &&
                (IsHolding || FloodArLogic.CanBeginSeal(view, Gated));
            sealMarker.gameObject.SetActive(show);
            if (!show) return;
            sealMarker.transform.position = position;
            sealMarker.transform.rotation = camera.transform.rotation;
            sealMarker.text = view.sealHp > 0 ? "REPAIR SEAL" : "SEAL HIGH ROOM";
        }

        private void BuildHud()
        {
            B4Ui.EnsureEventSystem();
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            canvas = B4Ui.MakeCanvas("FloodHudCanvas", sortingOrder, transform);
            status = MakePanel("FloodStatus", font, false, out statusBackground);
            warningText = MakePanel("FloodPrivateWarning", font, false, out warningBackground);
            actionText = MakePanel("FloodAction", font, true, out actionBackground);
            reviveText = MakePanel("FloodRevive", font, true, out reviveBackground);
            reviveBackground.gameObject.AddComponent<Selectable>().targetGraphic = reviveBackground;
            var reviveButton = reviveBackground.gameObject.AddComponent<B4HoldButton>();
            reviveButton.PointerPressed += _ => TapRevive();
            reviveButton.Submitted += TapRevive;
            pickupButton = ItemButton(font, true);
            dropButton = ItemButton(font, false);
            var trigger = actionBackground.gameObject.AddComponent<EventTrigger>();
            AddTrigger(trigger, EventTriggerType.PointerDown, e => OnPointerDown((PointerEventData)e));
            AddTrigger(trigger, EventTriggerType.PointerUp, e => OnPointerUp((PointerEventData)e));
            AddTrigger(trigger, EventTriggerType.PointerExit, e => OnPointerExit((PointerEventData)e));
            AddTrigger(trigger, EventTriggerType.Submit, OnSubmit);
            AddTrigger(trigger, EventTriggerType.Cancel, OnCancel);
            var selectable = actionBackground.gameObject.AddComponent<Selectable>();
            selectable.targetGraphic = actionBackground;
            var bar = new GameObject("SealProgress", typeof(Image)).GetComponent<Image>();
            bar.transform.SetParent(actionBackground.transform, false);
            bar.transform.SetAsFirstSibling();
            bar.color = new Color(0.25f, 0.62f, 0.8f, 0.65f);
            bar.raycastTarget = false;
            progress = bar.rectTransform;

            sealMarker = new GameObject("FloodSealMarker").AddComponent<TextMesh>();
            sealMarker.transform.SetParent(transform, false);
            sealMarker.anchor = TextAnchor.MiddleCenter;
            sealMarker.alignment = TextAlignment.Center;
            sealMarker.fontSize = 64;
            sealMarker.characterSize = 0.035f;
            sealMarker.color = Color.white;
            HideHud();
        }

        private void TapRevive()
        {
            if (FloodArLogic.TryReviveWire(view, Gated, IsHolding, out string type, out var payload) &&
                client.TrySend(type, out _, payload)) ResetGaze();
        }

        private Image ItemButton(Font font, bool pickup)
        {
            var label = MakePanel(pickup ? "TakeSandbag" : "DropSandbag", font, true, out Image panel);
            label.text = pickup ? "Take sandbag" : "Drop sandbag";
            panel.gameObject.AddComponent<Selectable>().targetGraphic = panel;
            var touch = panel.gameObject.AddComponent<B4HoldButton>();
            void Tap()
            {
                if (FloodArLogic.TryItemWire(view, ItemsGated, pickup, out string type, out var payload))
                    client.TrySend(type, out _, payload);
            }
            // No pending click can cross a reconnect or act on a replacement item after a hold.
            touch.PointerPressed += _ => Tap();
            touch.Submitted += Tap;
            return panel;
        }

        private void RefreshItem(Image button, bool pickup)
        {
            bool show = FloodArLogic.ItemId(view, ItemsGated, pickup) != null;
            button.gameObject.SetActive(show);
            if (!show) return;
            var band = FloodArLogic.ItemBand(FloodArLogic.IsPlay(view), pickup);
            B4Ui.Anchor(button.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
        }

        private Text MakePanel(string name, Font font, bool interactive, out Image background)
        {
            background = new GameObject(name, typeof(Image)).GetComponent<Image>();
            background.transform.SetParent(canvas.transform, false);
            background.color = new Color(0.045f, 0.10f, 0.16f, 0.96f);
            background.raycastTarget = interactive;
            Text label = B4Ui.MakeText(background.transform, "Label", "", 32, font, TextAnchor.MiddleCenter, Color.white);
            label.supportRichText = false;
            label.resizeTextForBestFit = true;
            label.resizeTextMinSize = 17;
            label.resizeTextMaxSize = 32;
            label.verticalOverflow = VerticalWrapMode.Truncate;
            B4Ui.Anchor(label.rectTransform, 0.02f, 0f, 0.98f, 1f);
            return label;
        }

        private static void AddTrigger(EventTrigger trigger, EventTriggerType type, UnityEngine.Events.UnityAction<BaseEventData> action)
        {
            var entry = new EventTrigger.Entry { eventID = type };
            entry.callback.AddListener(action);
            trigger.triggers.Add(entry);
        }

        private void RefreshHud(float now)
        {
            canvas.enabled = true;
            bool breather = view.phase != null && view.phase.StartsWith("BREATHER", StringComparison.Ordinal);
            bool lobby = view.phase == "LOBBY" || view.phase == "PREP";
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking, client.HostPaused);
            float safeTop = HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height);
            string statusLabel = FloodArLogic.FormatStatusBanner(view, SnapshotAgeMs);
            if (!Gated && FloodArLogic.IsPlay(view) && now < feedbackUntil && !view.incomingMs.HasValue) statusLabel = feedback;
            SetPanel(statusBackground, status, HauntArHudBands.ResolveWave13Banner(safeTop, breather, safety), statusLabel);

            var warning = view.warning;
            string warningLabel = FloodArLogic.FormatWarning(view, SnapshotAgeMs);
            SetPanel(warningBackground, warningText, HauntArHudBands.ResolvePrivateStrip(breather, lobby), warningLabel);
            if (IsPrivateStripVisible && FloodArLogic.ShouldVibrate(warning, lastWarningSequence))
            {
                lastWarningSequence = warning.sequence;
#if UNITY_ANDROID || UNITY_IOS
                Handheld.Vibrate();
#endif
            }

            string action = "";
            if (HostFrozen && IsHolding && !client.Stopped)
                action = press.Released ? "Release pending" : "Seal paused";
            else if (!Gated)
            {
                if (IsHolding) action = press.Finishing ? "Finishing seal…" : press.GazeHeld ? "Keep looking at seal" : "Keep holding";
                else if (FloodArLogic.CanSidestep(view, Gated, SnapshotAgeMs)) action = "Sidestep now";
                else if (FloodArLogic.CanStrike(view, Gated)) action = "Strike swarm";
                else if (FloodArLogic.CanBeginSeal(view, Gated)) action = view.sealHp > 0 ? "Hold to repair" : "Hold to seal";
            }
            SetPanel(actionBackground, actionText, HauntArHudBands.ResolveAction(lobby), action);
            string revive = FloodArLogic.ReviveVerb(view, Gated, IsHolding);
            SetPanel(reviveBackground, reviveText, FloodArLogic.ReviveBand,
                revive == "cancelRevive" ? "Cancel revive" : revive == "revive" ? "Revive teammate" : "");
            RefreshItem(pickupButton, true);
            RefreshItem(dropButton, false);
            float filled = IsHolding && view.repairDurationMs > 0 ?
                1f - (float)view.repairRemainingMs / view.repairDurationMs : 0f;
            B4Ui.Anchor(progress, 0f, 0f, Mathf.Clamp01(filled), 0.13f);
        }

        private static void SetPanel(Image background, Text label, HudBand band, string text)
        {
            background.gameObject.SetActive(band.visible && !string.IsNullOrEmpty(text));
            label.text = text;
            B4Ui.Anchor(background.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
        }
    }
}
