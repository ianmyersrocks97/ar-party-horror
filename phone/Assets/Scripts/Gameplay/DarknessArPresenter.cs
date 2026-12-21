using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H1-01 The Darkness ("Burn the Darkness", scenario H1-01.burn-the-darkness) phone verbs. The engine has no items and reads no
    /// stillness, so there is no pickup, use or motion verb. begin, start, skipBreather, resume, ALL-STOP, move and trackingState
    /// belong to the shared controls and the client.
    /// </summary>
    public enum DarknessAction { None, Strike, Sidestep, Revive, CancelRevive, BeginBurn, FinishBurn, HoldAck, Cancel }

    /// <summary>One phone verb. <c>id</c> is the target or channel.</summary>
    public readonly struct DarknessCommand
    {
        public readonly DarknessAction action;
        public readonly string id;

        public DarknessCommand(DarknessAction action, string id = null)
        {
            this.action = action;
            this.id = id;
        }

        public bool Matches(DarknessCommand other) => action != DarknessAction.None && action == other.action && id == other.id;

        public JObject ToWire()
        {
            if (action == DarknessAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = action == DarknessAction.Strike || action == DarknessAction.Revive ? "targetId" :
                action == DarknessAction.FinishBurn || action == DarknessAction.HoldAck || action == DarknessAction.Cancel
                    ? "channelId" : null;
            if (key == null) return wire; // sidestep, cancelRevive and beginBurn take no field
            if (string.IsNullOrWhiteSpace(id)) return null;
            wire[key] = id;
            return wire;
        }
    }

    public sealed class DarknessAnchor
    {
        public string nodeId;
        public bool burned;
        public int stage;
        public int stages = 1;
        public string burnerId;
        public int progressMs;
        public int durationMs = 5000;
        public bool paused;
    }

    public sealed class DarknessArView
    {
        public bool IsDarkness { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public bool soloHard;
        public string soloRule;
        public int hp = -1;
        public int tags;
        public int tagLimit = 3;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs = -1;
        public int burnReadyInMs;
        public int strikeReadyInMs;

        public int roundRemainingMs = -1;
        public int burnedCount;
        public int anchorsRequired = 5;
        public bool rehearsalDone;
        public string watcherHint;
        public string outcome;

        public bool darknessPresent;
        public string darknessNode;
        public int nextStepInMs = -1;
        public int nextCheckInMs = -1;

        public readonly List<DarknessAnchor> anchors = new List<DarknessAnchor>();
        public readonly List<string> strikeTargets = new List<string>();
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool incomingFromDark;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Burning => phase == "R2" || phase == "R3";
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
        public DarknessAnchor Anchor(string id) => anchors.Find(anchor => anchor.nodeId == id);
        public DarknessAnchor ActiveBurn => anchors.Find(anchor => anchor.burnerId != null);
    }

    public static class DarknessArLogic
    {
        public const string ScenarioId = "H1-01.burn-the-darkness";
        public const float AckSeconds = 0.5f;
        public const string BurnKind = "burn";
        public const string BossId = "darkness";
        public const int SidestepWindowMs = 500;

        public static DarknessArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new DarknessArView();
            return Parse(snapshot);
        }

        public static DarknessArView Parse(JObject snapshot)
        {
            var view = new DarknessArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsDarkness = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var dark = haunt?["darkness"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            view.hp = Int(self, "hp", -1);
            view.tags = Int(self, "tags");
            // Self-only channel. The public roster and every other seat's view carry none.
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            view.burnReadyInMs = Int(self, "burnReadyInMs");
            view.strikeReadyInMs = Int(self, "strikeReadyInMs");
            AddStrings(view.strikeTargets, self?["strikeTargets"]);

            view.soloHard = Bool(haunt, "soloHard");
            view.soloRule = Str(haunt, "soloRule");
            view.tagLimit = Math.Max(1, Int(haunt, "tagLimit", 3));
            view.roundRemainingMs = Int(haunt, "roundDeadlineInMs", -1);
            view.burnedCount = Int(haunt, "burnedCount");
            view.anchorsRequired = Math.Max(1, Int(haunt, "anchorsRequired", 5));
            view.rehearsalDone = Bool(haunt, "rehearsalDone");
            view.watcherHint = Str(haunt, "watcherHint");
            view.outcome = Str(haunt, "outcome");

            view.darknessPresent = Bool(dark, "present");
            view.darknessNode = view.darknessPresent ? Str(dark, "nodeId") : null;
            view.nextStepInMs = Int(dark, "nextStepInMs", -1);
            view.nextCheckInMs = Int(dark, "nextCheckInMs", -1);

            if (haunt?["anchors"] is JArray anchors)
                foreach (JObject entry in anchors.Children<JObject>())
                {
                    string node = Str(entry, "nodeId");
                    if (string.IsNullOrWhiteSpace(node)) continue;
                    var burn = entry["burn"] as JObject;
                    view.anchors.Add(new DarknessAnchor
                    {
                        nodeId = node, burned = Bool(entry, "burned"), stage = Int(entry, "stage"),
                        stages = Math.Max(1, Int(entry, "stages", 1)), burnerId = Str(burn, "burnerId"),
                        progressMs = Int(burn, "progressMs"), durationMs = Math.Max(1, Int(burn, "durationMs", 5000)),
                        paused = Bool(burn, "paused"),
                    });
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
                        view.incomingFromDark = Str(attack, "sourceId") == BossId;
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
            if (self?["revive"] is JObject mine && !string.IsNullOrEmpty(Str(mine, "targetId")))
            {
                view.reviving = true;
                view.activeReviveTarget = Str(mine, "targetId");
            }
            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                {
                    rescuing.Add(Str(revive, "targetId"));
                    if (Str(revive, "reviverId") == view.playerId) view.reviveRemainingMs = Int(revive, "remainingMs");
                }

            if (snapshot["players"] is JArray roster)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.names[id] = Str(player, "name");
                    if (Bool(player, "downed")) view.downedIds.Add(id);
                    if (id != view.playerId && view.reviveTarget == null && Bool(player, "connected") &&
                        Bool(player, "downed") && near.Contains(Str(player, "nodeId")) && !rescuing.Contains(id))
                        view.reviveTarget = id;
                }
            return view;
        }

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(DarknessArView view, bool gated) =>
            view.IsDarkness && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(DarknessArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        /// <summary>The unburned anchor this seat stands on while the room's one flame is free. The Watcher rule is the host's.</summary>
        private static bool AtFreeAnchor(DarknessArView view, bool gated) => Idle(view, gated) && view.Burning &&
            view.Anchor(view.nodeId) is DarknessAnchor anchor && !anchor.burned && view.ActiveBurn == null;

        public static DarknessCommand Burn(DarknessArView view, bool gated) =>
            AtFreeAnchor(view, gated) && view.burnReadyInMs <= 0 ? new DarknessCommand(DarknessAction.BeginBurn) : default;

        public static string BurnLabel(DarknessArView view, bool gated, out bool enabled)
        {
            enabled = Burn(view, gated).action != DarknessAction.None;
            if (enabled)
            {
                var anchor = view.Anchor(view.nodeId);
                return anchor.stages > 1 ? $"Hold to burn · {anchor.stage + 1}/{anchor.stages}" : "Hold to burn";
            }
            return AtFreeAnchor(view, gated) ? $"Flame relights in {Seconds(view.burnReadyInMs)}s" : null;
        }

        public static DarknessCommand Combat(DarknessArView view, bool gated, bool dodge)
        {
            if (!Idle(view, gated)) return default;
            if (dodge) return view.canSidestep ? new DarknessCommand(DarknessAction.Sidestep) : default;
            if (view.strikeReadyInMs > 0) return default;
            foreach (string target in view.strikeTargets)
                if (target != BossId) return new DarknessCommand(DarknessAction.Strike, target);
            return default;
        }

        public static DarknessCommand Rescue(DarknessArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new DarknessCommand(DarknessAction.CancelRevive);
            return Idle(view, gated) && view.reviveTarget != null
                ? new DarknessCommand(DarknessAction.Revive, view.reviveTarget) : default;
        }

        internal static string HoldKind(DarknessAction begin) => begin == DarknessAction.BeginBurn ? BurnKind : null;

        /// <summary>Only after the host's own clock says the 5 s are burned (a shambler on the anchor pauses it).</summary>
        public static DarknessCommand Finish(DarknessArView view) =>
            CanAct(view, false) && view.holdKind == BurnKind && view.holdRemainingMs == 0 && !string.IsNullOrEmpty(view.holdId)
                ? new DarknessCommand(DarknessAction.FinishBurn, view.holdId) : default;

        public static HudBand StatusBand(DarknessArView view, float safeTop, bool safety)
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

        internal static int Seconds(int ms) => Mathf.CeilToInt(ms / 1000f);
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
                case "DARKNESS_THREE_TAGS": return "the dark tagged you three times";
                case "PARTY_WIPED": return "everyone is down";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                case "ROUND_TIME_UP": return "the round ran out of time";
                default: return "the haunt failed";
            }
        }

        public static string Status(DarknessArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE DARKNESS IS BURNED OUT";
            if (view.phase == "FAILED") return "THE DARK WINS · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: kill the dead and burn one practice anchor";
                if (view.phase == "BREATHER_2") return $"Next: burn all {view.anchorsRequired} anchors while the dark hunts";
                string head = "BURN THE DARKNESS";
                return view.soloRule != null
                    ? head + " · Solo: hard\n" + char.ToUpperInvariant(view.soloRule[0]) + view.soloRule.Substring(1)
                    : head + "\nOne burns an anchor while another watches from the same or next room";
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the shambling dead" :
                view.phase == "R2" ? "STAGE 2 · " + (view.rehearsalDone ? "Anchor burned · kill the dead" : "Burn one practice anchor") :
                $"STAGE 3 · Anchors {view.burnedCount}/{view.anchorsRequired}";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.tags > 0) status += $" · Tagged {view.tags}/{view.tagLimit}";
            if (view.darknessPresent)
                status += $"\nThe dark is at {NodeLabel(view.darknessNode)} · steps in {Seconds(Math.Max(0, view.nextStepInMs))}s" +
                    $" · reaches in {Seconds(Math.Max(0, view.nextCheckInMs))}s";
            var burn = view.ActiveBurn;
            if (burn != null)
                status += $"\n{(burn.burnerId == view.playerId ? "You are" : ShortLabel(view.NameOf(burn.burnerId)) + " is")} burning " +
                    $"{NodeLabel(burn.nodeId)} · {burn.progressMs * 100 / burn.durationMs}%" +
                    (burn.paused ? " · PAUSED: kill what stands on it" : "");
            else if (view.Burning)
            {
                var open = new List<string>();
                foreach (var anchor in view.anchors)
                    if (!anchor.burned)
                        open.Add(NodeLabel(anchor.nodeId) + (anchor.stage > 0 ? $" {anchor.stage}/{anchor.stages}" : ""));
                if (open.Count > 0) status += "\nStill alight: " + string.Join(", ", open);
            }
            if (view.watcherHint != null && burn != null && burn.burnerId != view.playerId)
                status += "\nWatch: " + view.watcherHint;
            if (view.incomingMs >= 0)
            {
                string what = view.incomingFromDark ? "THE DARK REACHES FOR YOU" : "SHAMBLER ATTACK";
                status += "\n" + what + (view.holdKind == BurnKind ? " · let go to sidestep" :
                    view.canSidestep ? " · Sidestep now" : " · Incoming");
            }
            if (view.holdKind == BurnKind) status += "\nBurning · keep your finger down";
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        /// <summary>The line shown for a host rejection.</summary>
        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "NO_WATCHER": return "You need a free teammate in this room or the next to watch.";
                case "NOT_AT_ANCHOR": return "Reach an anchor first.";
                case "ALREADY_BURNED": return "That anchor is already burned out.";
                case "BURN_COOLDOWN": return "Your flame is not ready to relight yet.";
                case "ANCHOR_BUSY": return "Only one flame at a time. Someone is already burning.";
                case "DARKNESS_UNTOUCHABLE": return "The dark cannot be struck. Burn its anchors.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "HOLD_INTERRUPTED": return "Burn interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Strike is cooling down.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "SIDESTEP_TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "TARGET_DEAD":
                case "NOT_IN_WAVE": return "That target is gone.";
                case "WRONG_PHASE": return "Not available right now.";
                case "PLAYER_DOWNED": return "You are down.";
                case "NOT_ABLE": return "You cannot act right now.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "ALREADY_REVIVING": return "A teammate is already doing that.";
                case "NO_ACTIVE_REVIVE": return "You are not reviving anyone.";
                case "NOT_DOWNED": return "They are not down.";
                case "NOT_CONNECTED": return "That player is not connected.";
                case "WRONG_NODE": return "Move closer first.";
                case "NOT_ADJACENT": return "That room is not next to you.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "HOST_PAUSED": return "The host is paused.";
                case "STOPPED": return "All-stop is active.";
                case "STALE_GENERATION": return "That command is out of date. Try again.";
                case "TRACKING_LOST": return "Tracking lost. Look around to recover.";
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
        public static void Cues(DarknessArView previous, DarknessArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsDarkness || !next.IsDarkness ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE DARKNESS IS BURNED OUT");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE DARK WINS · " + FailureText(next.outcome));
                return;
            }

            if (!previous.darknessPresent && next.darknessPresent) cues.Add("The dark has arrived");
            foreach (var anchor in next.anchors)
            {
                var before = previous.Anchor(anchor.nodeId);
                if (before == null) continue;
                string at = NodeLabel(anchor.nodeId);
                if (!before.burned && anchor.burned) cues.Add($"Anchor at {at} burned out ({next.burnedCount}/{next.anchorsRequired})");
                else if (anchor.stage > before.stage) cues.Add($"Anchor at {at} dims {anchor.stage}/{anchor.stages}");
                else if (!anchor.burned && anchor.stage < before.stage) cues.Add($"The dark relights {at}");
                else if (before.burnerId == null && anchor.burnerId != null && anchor.burnerId != next.playerId)
                    cues.Add($"{ShortLabel(next.NameOf(anchor.burnerId))} is burning {at} · watch them");
                else if (before.burnerId != null && anchor.burnerId == null) cues.Add($"The flame at {at} went out");
            }
            if (next.tags > previous.tags) cues.Add($"The dark tags you ({next.tags}/{next.tagLimit})");

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, DarknessArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
            return fresh;
        }

        private static void AddStrings(List<string> list, JToken token)
        {
            if (!(token is JArray array)) return;
            foreach (JToken entry in array)
            {
                string value = Str(entry);
                if (!string.IsNullOrWhiteSpace(value)) list.Add(value);
            }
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
    public sealed class DarknessTapPress
    {
        private DarknessCommand command;
        private DarknessArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, DarknessArView view, DarknessCommand shown, DarknessCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, DarknessArView view, DarknessCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public DarknessCommand Release(int pointer, int join, DarknessArView view, DarknessCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            DarknessCommand result = command;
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
    /// The pressed burn. The lease (1500 ms) renews with holdAck every 500 ms while pressed. finishBurn goes out only once the
    /// host's own clock says the burn is complete; any other release or interruption cancels. A finished or host-dropped hold
    /// simply ends: nothing stale is ever sent for it.
    /// </summary>
    public sealed class DarknessHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private DarknessCommand retryBegin;
        private DarknessCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;

        public void Begin(DarknessCommand command, DarknessArView view, float now)
        {
            kind = DarknessArLogic.HoldKind(command.action);
            begin = command;
            retryBegin = default;
            node = view.nodeId;
            phase = view.phase;
            generation = view.generation;
            channel = null;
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

        public DarknessCommand Step(DarknessArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsDarkness || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && retryBegin.action != DarknessAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(DarknessArLogic.Burn(view, gated)))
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
                // Letting go on the last tick still finishes the burn; any earlier release or interruption cancels.
                DarknessCommand done = !interrupted ? DarknessArLogic.Finish(view) : default;
                var end = done.action != DarknessAction.None ? done : new DarknessCommand(DarknessAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + DarknessArLogic.AckSeconds;
                return new DarknessCommand(DarknessAction.HoldAck, channel);
            }

            DarknessCommand finish = DarknessArLogic.Finish(view);
            if (finish.action == DarknessAction.None || now < nextFinish) return default;
            nextFinish = now + DarknessArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class DarknessArPresenter : MonoBehaviour
    {
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 468;

        private readonly DarknessHoldPress hold = new DarknessHoldPress();
        private Canvas canvas;
        private Text banner;
        private Button burnButton, rescueButton, strikeButton, dodgeButton;
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private readonly DarknessTapPress rescuePress = new DarknessTapPress();
        private readonly DarknessTapPress strikePress = new DarknessTapPress();
        private readonly DarknessTapPress dodgePress = new DarknessTapPress();
        private DarknessCommand shownRescue, shownStrike, shownDodge;
        private float strikeAt;
        private float dodgeAt;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private int displayedGeneration;
        private readonly HashSet<string> announcedAttacks = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private readonly TextMesh[] markers = new TextMesh[6]; // five anchors and the Darkness

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public DarknessArView CurrentView { get; private set; } = new DarknessArView();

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
            canvas = B4Ui.MakeCanvas("DarknessHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Darkness Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            burnButton = Button("Burn", font, HauntArHudBands.DarknessBurnBand);
            var burnTouch = burnButton.gameObject.AddComponent<B4HoldButton>();
            burnTouch.PointerPressed += _ => PressHold();
            burnTouch.Released += ReleaseHold;

            rescueButton = Button("Revive", font, HauntArHudBands.DarknessRescueBand);
            BindTap(rescueButton, rescuePress, () => shownRescue,
                () => DarknessArLogic.Rescue(CurrentView, TapGated), command => Send(command));
            strikeButton = Button("Strike", font, HauntArHudBands.DarknessStrikeBand);
            BindTap(strikeButton, strikePress, () => shownStrike, StrikeTap, Strike);
            dodgeButton = Button("Sidestep", font, HauntArHudBands.DarknessDodgeBand);
            BindTap(dodgeButton, dodgePress, () => shownDodge, DodgeTap, Dodge);
        }

        private void BindTap(Button button, DarknessTapPress press, Func<DarknessCommand> shown,
            Func<DarknessCommand> current, Action<DarknessCommand> send)
        {
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => press.Begin(pointer, joinGeneration, CurrentView, shown(), current());
            touch.PointerClicked += pointer => send(press.Release(pointer, joinGeneration, CurrentView, current()));
            touch.Submitted += () =>
            {
                DarknessCommand command = current();
                if (shown().Matches(command)) send(command);
            };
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
            // The host owns movement, tracking and the dodge window. Keep the touch sidestep and the slash strike.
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
            DarknessArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = DarknessArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsDarkness || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                strikeAt = dodgeAt = 0;
            }

            cueScratch.Clear();
            DarknessArLogic.Cues(CurrentView, next, cueScratch);
            if (DarknessArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.incomingFromDark ? "The dark reaches for you" : "A shambler winds up at you");
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            displayedGeneration = next.generation;
            CurrentView = next;
            awaitingBeginSnapshot = false;
            rescuePress.Revalidate(joinGeneration, next, DarknessArLogic.Rescue(next, TapGated));
            strikePress.Revalidate(joinGeneration, next, StrikeTap());
            dodgePress.Revalidate(joinGeneration, next, DodgeTap());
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
            if (!CurrentView.IsDarkness) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (DarknessArLogic.DropsHold(code)) hold.Reset();
            string text = DarknessArLogic.ErrorText(code);
            if (text == null) return;
            feedback = text;
            feedbackUntil = Time.unscaledTime + 2f;
        }

        private void Disarm()
        {
            rescuePress.Reset();
            strikePress.Reset();
            dodgePress.Reset();
        }

        private void ResetPresenter()
        {
            Disarm();
            ReleaseHold();
            hold.Reset();
            beginCommandId = null;
            awaitingBeginSnapshot = false;
            joinGeneration = -1;
            CurrentView = new DarknessArView();
            feedback = null;
            cue = null;
            announcedAttacks.Clear();
            strikeAt = dodgeAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private DarknessCommand StrikeTap() => Time.unscaledTime < strikeAt
            ? default : DarknessArLogic.Combat(CurrentView, TapGated, false);

        private DarknessCommand DodgeTap() => Time.unscaledTime < dodgeAt
            ? default : DarknessArLogic.Combat(CurrentView, TapGated, true);

        private void PressHold()
        {
            if (hold.Active) return;
            DarknessCommand command = DarknessArLogic.Burn(CurrentView, InputGated);
            if (Send(command, id => beginCommandId = id))
                hold.Begin(command, CurrentView, Time.unscaledTime);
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
            DarknessCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (DarknessArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(DarknessCommand command, Action<string> captureCommandId = null)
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
            if (handsFreeMode) Strike(StrikeTap());
        }

        private void Strike(DarknessCommand command)
        {
            if (Send(command)) strikeAt = Time.unscaledTime + 1f;
        }

        private void Dodge(DarknessCommand command)
        {
            if (Send(command)) dodgeAt = Time.unscaledTime + 0.5f;
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsDarkness && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = DarknessArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : DarknessArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            string burnLabel = DarknessArLogic.BurnLabel(view, gated || busy, out bool burnEnabled);
            if (busy)
            {
                var mine = view.Anchor(view.holdNode);
                burnLabel = view.holdId == null || mine == null ? "Starting…" :
                    mine.paused ? "Burn paused" : $"Burning · {DarknessArLogic.Seconds(Math.Max(0, view.holdRemainingMs))}s";
                burnEnabled = true;
            }
            SetButton(burnButton, burnLabel, burnEnabled);
            DarknessCommand rescue = DarknessArLogic.Rescue(view, gated || busy);
            shownRescue = rescue;
            SetButton(rescueButton, rescue.action == DarknessAction.CancelRevive ? "Cancel revive" :
                rescue.action == DarknessAction.Revive ? "Revive " + view.NameOf(rescue.id) : null, true);
            DarknessCommand strike = DarknessArLogic.Combat(view, gated || busy, false);
            shownStrike = StrikeTap();
            SetButton(strikeButton, strike.action == DarknessAction.Strike ? "Strike" : null, Time.unscaledTime >= strikeAt);
            shownDodge = DodgeTap();
            SetButton(dodgeButton, view.incomingMs >= 0 && DarknessArLogic.Idle(view, gated || busy)
                ? (view.canSidestep ? "Sidestep now" : "Wait to sidestep") : null,
                view.canSidestep && Time.unscaledTime >= dodgeAt);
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

            for (int i = 0; i < 5; i++)
            {
                var anchor = view.Burning && i < view.anchors.Count ? view.anchors[i] : null;
                string label = anchor == null ? null : anchor.burned ? "Burned out" :
                    anchor.burnerId != null ? $"Burning {anchor.progressMs * 100 / anchor.durationMs}%" :
                    anchor.stage > 0 ? $"Anchor {anchor.stage}/{anchor.stages}" : "Anchor";
                SetMarker(i, anchor?.nodeId, label, camera, 1.0f);
            }
            SetMarker(5, view.darknessNode, "THE DARKNESS", camera, 1.6f);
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
                var marker = new GameObject("Darkness Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 5 ? new Color(0.65f, 0.45f, 1f) : new Color(1f, 0.75f, 0.35f);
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
