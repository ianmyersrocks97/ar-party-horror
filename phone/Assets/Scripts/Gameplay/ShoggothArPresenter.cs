using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H2-02 Shoggoth (scenario H2-02.shoggoth-banish) phone verbs. The host derives hands-in-view from the pose stream, so there is
    /// no motion verb. The true name is a tap: no string is sent. begin, start, skipBreather, resume, ALL-STOP, move and
    /// trackingState belong to the shared controls and the client. A circle hold is released with cancel.
    /// </summary>
    public enum ShoggothAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, SpeakTrueName, BeginCircle, BeginTouch, BeginYield, BeginMirror, FinishCure,
        FinishMirror, HoldAck, Cancel,
    }

    /// <summary>One phone verb. <c>id</c> is the target or channel, <c>attempt</c> the rite attempt.</summary>
    public readonly struct ShoggothCommand
    {
        public readonly ShoggothAction action;
        public readonly string id;
        public readonly string attempt;

        public ShoggothCommand(ShoggothAction action, string id = null, string attempt = null)
        {
            this.action = action;
            this.id = id;
            this.attempt = attempt;
        }

        public bool Matches(ShoggothCommand other) =>
            action != ShoggothAction.None && action == other.action && id == other.id && attempt == other.attempt;

        public JObject ToWire()
        {
            if (action == ShoggothAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = action == ShoggothAction.Strike || action == ShoggothAction.Revive ? "targetId" :
                action == ShoggothAction.FinishCure || action == ShoggothAction.FinishMirror ||
                action == ShoggothAction.HoldAck || action == ShoggothAction.Cancel ? "channelId" : null;
            if (key != null)
            {
                if (string.IsNullOrWhiteSpace(id)) return null;
                wire[key] = id;
            }
            if (action == ShoggothAction.SpeakTrueName || action == ShoggothAction.BeginTouch || action == ShoggothAction.BeginYield ||
                action == ShoggothAction.BeginMirror || action == ShoggothAction.FinishCure || action == ShoggothAction.FinishMirror)
            {
                if (string.IsNullOrWhiteSpace(attempt)) return null;
                wire["attemptId"] = attempt;
            }
            return wire;
        }
    }

    public sealed class ShoggothArView
    {
        public bool IsShoggoth { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public int sanity = -1;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdReadyMs;

        public bool impossibleSolo;
        public int minPlayers = 2;
        public int roundRemainingMs = -1;
        public string outcome;
        public int wave;

        public string stage;
        public string step;
        public string attemptId;
        public string callerId;
        public string chosenId;
        public int creditMs;
        public int durationMs = 5000;
        public int intensity;
        public int throughRemainingMs = -1;
        public string cureNode = "hall";
        public int cureRequired;
        public readonly List<string> touchers = new List<string>();
        public bool yielding;
        public int cureCreditMs;
        public int cureDurationMs = 26000;
        public bool calm;
        public string circleNode = "hall";
        public int circleRequired;
        public readonly List<string> circleHolders = new List<string>();
        public bool circleComplete;
        public string mirrorNode = "spine";

        public bool suppressed;
        public int suppressedMs;
        public int recoveries;

        public readonly List<string> strikeTargets = new List<string>();
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool incomingLunge;
        public bool canSidestep;
        /// <summary>The public node the Shoggoth is lunging at, whoever it aims at.</summary>
        public string lungeNode;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;

        // PRIVATE to this seat (you.lies). Never labelled as untrue, never taken from anywhere else.
        public readonly List<string> lieIds = new List<string>();
        public readonly List<string> lies = new List<string>();

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly Dictionary<string, string> nodes = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        /// <summary>From four seats a toucher may finish the cure and a stun needs two different strikers.</summary>
        public bool BigParty => names.Count >= 4;
        public bool Chosen => chosenId != null && chosenId == playerId;
        public bool Rite(string name) => phase == "R3" && stage == name;
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
        public string NodeOf(string id) => id != null && nodes.TryGetValue(id, out string node) ? node : null;
    }

    public static class ShoggothArLogic
    {
        public const string ScenarioId = "H2-02.shoggoth-banish";
        public const float AckSeconds = 0.5f;
        public const string CircleKind = "shoggoth-circle";
        public const string TouchKind = "shoggoth-touch";
        public const string YieldKind = "shoggoth-yield";
        public const string MirrorKind = "shoggoth-mirror";
        public const string BossId = "shoggoth";
        public const string BossNode = "mouth";
        public const int SidestepWindowMs = 500;

        public static ShoggothArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new ShoggothArView();
            return Parse(snapshot);
        }

        public static ShoggothArView Parse(JObject snapshot)
        {
            var view = new ShoggothArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsShoggoth = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var rite = haunt?["ritual"] as JObject;
            var cure = rite?["cure"] as JObject;
            var circle = rite?["circle"] as JObject;
            var boss = snapshot["shoggoth"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            view.sanity = Int(self, "sanity", -1);
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdReadyMs = Int(self, "holdReadyInMs");

            view.impossibleSolo = Bool(haunt, "impossibleSolo");
            view.minPlayers = Math.Max(2, Int(haunt, "minPlayers", 2));
            view.roundRemainingMs = Int(haunt?["round"] as JObject, "remainingMs", -1);
            view.wave = Int(haunt?["wave"] as JObject, "index");

            view.stage = Str(rite, "stage");
            view.step = Str(rite, "step");
            view.attemptId = Str(rite, "attemptId");
            view.callerId = Str(rite, "callerId");
            view.chosenId = Str(rite, "chosenId");
            view.creditMs = Int(rite, "creditMs");
            view.durationMs = Math.Max(1, Int(rite, "durationMs", 5000));
            view.intensity = Int(rite, "intensity");
            view.throughRemainingMs = Int(rite, "throughRemainingMs", -1);
            view.cureNode = Str(cure, "nodeId") ?? view.cureNode;
            view.cureRequired = Int(cure, "required");
            AddStrings(view.touchers, cure?["toucherIds"]);
            view.yielding = Bool(cure, "yielding");
            view.cureCreditMs = Int(cure, "creditMs");
            view.cureDurationMs = Math.Max(1, Int(cure, "durationMs", 26000));
            view.calm = Bool(cure, "calm");
            view.circleNode = Str(circle, "nodeId") ?? view.circleNode;
            view.circleRequired = Int(circle, "required");
            AddStrings(view.circleHolders, circle?["holderIds"]);
            view.circleComplete = Bool(circle, "complete");
            view.mirrorNode = Str(rite, "mirrorNodeId") ?? view.mirrorNode;

            view.suppressed = Bool(boss, "suppressed");
            view.suppressedMs = Int(boss, "suppressedRemainingMs");
            view.recoveries = Int(boss, "recoveries");
            view.outcome = Str(boss, "outcome");

            AddStrings(view.strikeTargets, haunt?["strikeTargets"]);

            if (haunt?["attacks"] is JArray attacks)
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    int remaining = Int(attack, "hitInMs", -1);
                    bool lunge = Str(attack, "creatureId") == BossId;
                    if (lunge && remaining >= 0) view.lungeNode = Str(attack, "nodeId");
                    if (string.IsNullOrEmpty(view.playerId) || Str(attack, "targetId") != view.playerId || remaining < 0) continue;
                    string attackId = Str(attack, "id");
                    if (!string.IsNullOrEmpty(attackId)) view.incomingIds.Add(attackId);
                    if (view.incomingMs < 0 || remaining < view.incomingMs)
                    {
                        view.incomingMs = remaining;
                        view.incomingLunge = lunge;
                    }
                    if (remaining > 0 && remaining <= SidestepWindowMs) view.canSidestep = true;
                }

            var near = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) near.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId && node["connections"] is JArray links)
                        foreach (var link in links) near.Add(Str(link));

            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                {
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
                    view.names[id] = Str(player, "name");
                    view.nodes[id] = Str(player, "nodeId");
                    if (!Bool(player, "downed")) continue;
                    view.downedIds.Add(id);
                    if (id != view.playerId && view.reviveTarget == null && Bool(player, "connected") &&
                        near.Contains(Str(player, "nodeId")))
                        view.reviveTarget = id;
                }

            // Self only: hallucinations arrive on the target's own view.
            if (self?["lies"] is JArray lies)
                foreach (JObject lie in lies.Children<JObject>())
                {
                    string kind = Str(lie, "kind");
                    string at = NodeLabel(Str(lie, "claimNodeId"));
                    string text = kind == "fake-footsteps" ? "Footsteps at " + at :
                        kind == "false-reflection" ? ShortLabel(view.NameOf(Str(lie, "claimPlayerId"))) + "'s reflection at " + at :
                        kind == "false-name" ? "“" + ShortLabel(Str(lie, "label")) + "” is whispered" : null;
                    if (text == null) continue;
                    view.lieIds.Add(Str(lie, "id"));
                    view.lies.Add(text);
                }
            return view;
        }

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(ShoggothArView view, bool gated) =>
            view.IsShoggoth && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(ShoggothArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        /// <summary>Which hold belongs to this seat where it stands, ignoring its own cooldown and sanity.</summary>
        private static ShoggothAction HoldHere(ShoggothArView view)
        {
            if (view.phase == "R2") return view.nodeId == view.circleNode ? ShoggothAction.BeginCircle : ShoggothAction.None;
            if (view.Rite("possession"))
            {
                if (view.chosenId == null || view.nodeId != view.cureNode) return ShoggothAction.None;
                if (view.Chosen) return ShoggothAction.BeginYield;
                return view.NodeOf(view.chosenId) == view.cureNode ? ShoggothAction.BeginTouch : ShoggothAction.None;
            }
            if (!view.Rite("banish")) return ShoggothAction.None;
            if (view.step != "idle" && view.callerId == view.playerId)
                return view.step == "named" && view.nodeId == view.mirrorNode ? ShoggothAction.BeginMirror : ShoggothAction.None;
            return view.nodeId == view.circleNode ? ShoggothAction.BeginCircle : ShoggothAction.None;
        }

        private static bool Shaken(ShoggothArView view) => view.phase == "R3" && view.sanity == 0;

        /// <summary>The one hold button: yield, touch, circle or mirror, whichever this seat can start right now.</summary>
        public static ShoggothCommand Hold(ShoggothArView view, bool gated)
        {
            if (!Idle(view, gated) || view.holdReadyMs > 0 || Shaken(view)) return default;
            var action = HoldHere(view);
            if (action == ShoggothAction.None || (action == ShoggothAction.BeginMirror && !view.circleComplete)) return default;
            return new ShoggothCommand(action, attempt: action == ShoggothAction.BeginCircle ? null : view.attemptId);
        }

        /// <summary>The hold button's label; disabled with the reason while this seat's own cooldown or sanity blocks it.</summary>
        public static string HoldLabel(ShoggothArView view, bool gated, out bool enabled)
        {
            enabled = false;
            if (!Idle(view, gated)) return null;
            var action = HoldHere(view);
            if (action == ShoggothAction.None) return null;
            if (Shaken(view)) return "Too shaken to hold";
            if (view.holdReadyMs > 0) return $"Hold again in {Seconds(view.holdReadyMs)}s";
            if (action == ShoggothAction.BeginMirror && !view.circleComplete) return "Waiting for the circle";
            enabled = true;
            return action == ShoggothAction.BeginYield ? "Hold: I let go" : action == ShoggothAction.BeginTouch ? "Hold: gentle touch" :
                action == ShoggothAction.BeginMirror ? "Hold the mirror" : "Hold the circle";
        }

        public static ShoggothCommand Speak(ShoggothArView view, bool gated) =>
            Idle(view, gated) && view.Rite("banish") && view.step == "idle" && view.nodeId == view.mirrorNode
                ? new ShoggothCommand(ShoggothAction.SpeakTrueName, attempt: view.attemptId) : default;

        public static ShoggothCommand Strike(ShoggothArView view, bool gated, bool boss)
        {
            if (!Idle(view, gated) || view.Chosen) return default;
            if (boss) return view.strikeTargets.Contains(BossId) && !view.suppressed
                ? new ShoggothCommand(ShoggothAction.Strike, BossId) : default;
            foreach (string id in view.strikeTargets)
                if (id != BossId) return new ShoggothCommand(ShoggothAction.Strike, id);
            return default;
        }

        public static ShoggothCommand Dodge(ShoggothArView view, bool gated) =>
            Idle(view, gated) && view.canSidestep ? new ShoggothCommand(ShoggothAction.Sidestep) : default;

        public static ShoggothCommand Rescue(ShoggothArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving) return new ShoggothCommand(ShoggothAction.CancelRevive);
            return Idle(view, gated) && !view.Chosen && view.reviveTarget != null
                ? new ShoggothCommand(ShoggothAction.Revive, view.reviveTarget) : default;
        }

        internal static string HoldKind(ShoggothAction begin) => begin == ShoggothAction.BeginCircle ? CircleKind :
            begin == ShoggothAction.BeginTouch ? TouchKind : begin == ShoggothAction.BeginYield ? YieldKind :
            begin == ShoggothAction.BeginMirror ? MirrorKind : null;

        /// <summary>The Chosen finishes the cure (from four seats a toucher may too); only the caller finishes the mirror; a circle has no finish.</summary>
        public static ShoggothCommand Finish(ShoggothArView view)
        {
            if (!CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || string.IsNullOrEmpty(view.attemptId)) return default;
            if (view.holdKind == YieldKind || (view.holdKind == TouchKind && view.BigParty))
                return view.Rite("possession") && view.Chosen == (view.holdKind == YieldKind) && view.yielding && view.calm && view.touchers.Count >= view.cureRequired &&
                    view.cureCreditMs >= view.cureDurationMs
                    ? new ShoggothCommand(ShoggothAction.FinishCure, view.holdId, view.attemptId) : default;
            return view.holdKind == MirrorKind && view.Rite("banish") && view.step == "mirror" && view.callerId == view.playerId &&
                view.circleComplete && view.creditMs >= view.durationMs
                ? new ShoggothCommand(ShoggothAction.FinishMirror, view.holdId, view.attemptId) : default;
        }

        public static HudBand StatusBand(ShoggothArView view, float safeTop, bool safety)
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
                case "SHOGGOTH_RECOVERED_X3": return "it recovered three times";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left to save the others";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        public static string Status(ShoggothArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE SHOGGOTH IS BANISHED";
            if (view.phase == "FAILED") return "IT STAYS · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you" + Lies(view);
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: two waves of husks · practise the circle at " + NodeLabel(view.circleNode);
                if (view.phase == "BREATHER_2") return "Next: it comes through and takes one of you · cure them, then banish it";
                return $"IT COMES THROUGH\nImpossible solo: needs at least {view.minPlayers} players." +
                    (view.impossibleSolo ? "\nYou are alone: it cannot start." : "\nCure the Chosen, then speak the name at the mirror.");
            }

            string status = view.phase == "R1" ? "STAGE 1 · Kill the husks" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · Circle practice at {NodeLabel(view.circleNode)}" :
                view.stage == "through" ? "STAGE 3 · It comes through" :
                view.stage == "possession" ? "STAGE 3 · Cure the Chosen" : "STAGE 3 · Banish it";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.Chosen)
                status += "\nYOU ARE THE CHOSEN and cannot be hurt. You can: walk, sidestep, hold \"I let go\" at " + NodeLabel(view.cureNode) +
                    ". You cannot: strike, hold the circle, touch or revive.";
            if (view.phase == "R3") status += "\n" + RiteLine(view);
            if (view.suppressed)
                status += view.stage == "banish"
                    ? $"\nStunned {Seconds(view.suppressedMs)}s: nothing counts, and its lunge only waits until it wakes"
                    : $"\nStunned {Seconds(view.suppressedMs)}s: cure and mirror do not count";
            else if (view.phase == "R3" && view.recoveries > 0) status += $"\nIt has recovered {view.recoveries}/3";
            if (view.BigParty && !view.suppressed && !view.Chosen && view.strikeTargets.Contains(BossId))
                status += "\nTwo of you must strike it to stun it";
            if (view.lungeNode != null) status += "\nIT LUNGES AT " + NodeLabel(view.lungeNode).ToUpperInvariant();
            if (view.incomingMs >= 0)
                status += (view.incomingLunge ? "\nLUNGE AT YOU" : "\nHUSK ATTACK") + (!string.IsNullOrEmpty(view.holdId)
                    ? " · let go to sidestep" : view.canSidestep ? " · Sidestep now" : " · Incoming");
            if (!string.IsNullOrEmpty(view.holdId)) status += "\nKeep your hands and phone still, finger down";
            if (Shaken(view)) status += "\nYour mind is too shaken to hold. Wait out of the circle.";
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return status + Lies(view);
        }

        private static string Lies(ShoggothArView view) => view.lies.Count == 0 ? "" : "\n" + string.Join("\n", view.lies);

        private static string RiteLine(ShoggothArView view)
        {
            string intensity = view.intensity > 0 ? $" · intensity {view.intensity}" : "";
            if (view.stage == "through")
                return (view.throughRemainingMs > 0 ? $"{Seconds(view.throughRemainingMs)}s, then clear every husk" :
                    "Clear every husk and it takes someone") + intensity;
            if (view.stage == "possession")
            {
                if (view.chosenId == null) return "It cannot take the last one standing · revive a friend" + intensity;
                string line = (view.Chosen ? "Your cure" : "Cure " + ShortLabel(view.NameOf(view.chosenId))) +
                    $" at {NodeLabel(view.cureNode)} {Percent(view.cureCreditMs, view.cureDurationMs)}% · touching {view.touchers.Count}/{view.cureRequired}" +
                    (view.yielding ? " · letting go held" : " · waiting for the Chosen's hold") + intensity;
                if (!view.calm) line += "\nPAUSED: a husk is in the " + NodeLabel(view.cureNode);
                return line + "\nA slipped hold loses some progress";
            }
            string circle = $"circle at {NodeLabel(view.circleNode)} {view.circleHolders.Count}/{view.circleRequired}";
            string caller = view.callerId == view.playerId ? "You" : ShortLabel(view.NameOf(view.callerId));
            if (view.step == "named") return $"{caller} spoke the name · {circle} · then the mirror hold" + intensity;
            if (view.step == "mirror")
                return $"Mirror {Percent(view.creditMs, view.durationMs)}% · {circle} · a break takes someone again" + intensity;
            string others = view.circleRequired == 1 ? "1 other holds" : $"{view.circleRequired} others hold";
            return $"One speaks the name at {NodeLabel(view.mirrorNode)}, {others} the {circle}" + intensity;
        }

        private static int Percent(int part, int whole) => part * 100 / Math.Max(1, whole);

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "IMPOSSIBLE_SOLO": return "Impossible solo: this haunt needs at least two players.";
                case "INVALID_PARTY": return "This haunt takes two to eight players.";
                case "INVALID_LAYOUT": return "This room layout cannot run the haunt.";
                case "SEATS_NOT_CONNECTED": return "Wait for every player to reconnect.";
                case "POSSESSED": return "You are the Chosen: you cannot do that until you are cured.";
                case "RITUAL_BLOCKED": return "Not yet. If your mirror hold just failed, let someone else speak the name.";
                case "STALE_ATTEMPT": return "That attempt has ended. Try again.";
                case "HOLD_COOLDOWN": return "You just let go. Wait a few seconds before holding again.";
                case "SANITY_BROKEN": return "Your mind is too shaken to hold. Wait out of the circle.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "SHOGGOTH_SUPPRESSED": return "It is stunned. Strikes do nothing until it wakes.";
                case "ALREADY_COMPLETED": return "It is already banished.";
                case "ITEM_UNAVAILABLE": return "There is nothing to take here.";
                case "NOT_FOUND": return "That target is gone.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Strike is cooling down.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "TOO_EARLY": return "Too early. Sidestep in the last half second.";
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

        /// <summary>The host ended a hold that the finger is still on. Null when the rite simply moved on.</summary>
        public static string BrokeText(ShoggothArView previous, ShoggothArView next) =>
            previous.holdId != null && next.holdId == null && previous.phase == next.phase && previous.stage == next.stage &&
            previous.generation == next.generation && !next.hostPaused
                ? previous.holdKind == CircleKind
                    ? "Your hold broke. A circle lasts 20s at most; moving breaks it sooner. Press again shortly."
                    : "Your hold broke. Keep your hands and phone still." : null;

        /// <summary>
        /// Host cues from consecutive own-seat snapshots. A cue needs the same seat and stop generation; only the terminal verdict
        /// may cross a phase. A hallucination is never quoted in a cue.
        /// </summary>
        public static void Cues(ShoggothArView previous, ShoggothArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsShoggoth || !next.IsShoggoth ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE SHOGGOTH IS BANISHED");
                else if (previous.Play && next.phase == "FAILED") cues.Add("IT STAYS · " + FailureText(next.outcome));
                return;
            }

            foreach (string id in next.lieIds)
                if (!previous.lieIds.Contains(id)) { cues.Add("It whispers…"); break; }
            if (previous.chosenId != next.chosenId && next.chosenId != null)
                cues.Add(next.Chosen ? "It takes you" : "It takes " + ShortLabel(next.NameOf(next.chosenId)));
            // Same attempt and Chosen: credit only falls when a required hold slipped.
            if (next.Rite("possession") && previous.Rite("possession") && next.chosenId != null && previous.chosenId == next.chosenId &&
                previous.attemptId == next.attemptId && next.cureCreditMs < previous.cureCreditMs)
                cues.Add($"A hold slipped: cure fell to {Percent(next.cureCreditMs, next.cureDurationMs)}%");
            if (previous.stage == "possession" && next.stage == "banish") cues.Add("The Chosen is cured");
            if (previous.stage == "banish" && next.stage == "possession") cues.Add("The rite breaks · it takes hold again, stronger");
            if (!previous.suppressed && next.suppressed)
                cues.Add(next.stage == "banish" ? "It is stunned · its lunge is only delayed" : "It is stunned");

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, ShoggothArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
            return fresh;
        }

        private static void AddStrings(List<string> into, JToken token)
        {
            if (token is JArray array)
                foreach (var item in array)
                {
                    string value = Str(item);
                    if (!string.IsNullOrEmpty(value)) into.Add(value);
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
    public sealed class ShoggothTapPress
    {
        private ShoggothCommand command;
        private ShoggothArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, ShoggothArView view, ShoggothCommand shown, ShoggothCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, ShoggothArView view, ShoggothCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public ShoggothCommand Release(int pointer, int join, ShoggothArView view, ShoggothCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            ShoggothCommand result = command;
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
    /// The pressed hold (yield, touch, circle or mirror). The lease (1500 ms) renews with holdAck every 500 ms while pressed. The finish goes out only
    /// once the host's own clock allows it; any other release or interruption cancels. A host-dropped hold simply ends.
    /// </summary>
    public sealed class ShoggothHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private ShoggothCommand retryBegin;
        private ShoggothCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;
        /// <summary>The host granted the hold and the finger is still down.</summary>
        public bool Held => Active && !released && channel != null;

        public void Begin(ShoggothCommand command, ShoggothArView view, float now)
        {
            kind = ShoggothArLogic.HoldKind(command.action);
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

        public ShoggothCommand Step(ShoggothArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsShoggoth || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && retryBegin.action != ShoggothAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(ShoggothArLogic.Hold(view, gated)))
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
                ShoggothCommand done = !interrupted ? ShoggothArLogic.Finish(view) : default;
                var end = done.action != ShoggothAction.None ? done : new ShoggothCommand(ShoggothAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + ShoggothArLogic.AckSeconds;
                return new ShoggothCommand(ShoggothAction.HoldAck, channel);
            }

            ShoggothCommand finish = ShoggothArLogic.Finish(view);
            if (finish.action == ShoggothAction.None || now < nextFinish) return default;
            nextFinish = now + ShoggothArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class ShoggothArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly ShoggothTapPress press = new ShoggothTapPress();
            public ShoggothCommand shown;
            public Func<ShoggothCommand> current;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 473;

        private readonly ShoggothHoldPress hold = new ShoggothHoldPress();
        private Canvas canvas;
        private Text banner;
        private Button holdButton;
        private Tap rescue, strikeBoss, strikeHusk, dodge, speak;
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
        private readonly TextMesh[] markers = new TextMesh[3]; // the Shoggoth, the Chosen and the mirror

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public ShoggothArView CurrentView { get; private set; } = new ShoggothArView();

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
            canvas = B4Ui.MakeCanvas("ShoggothHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Shoggoth Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            holdButton = Button("Hold", font, HauntArHudBands.ShoggothHoldBand);
            var holdTouch = holdButton.gameObject.AddComponent<B4HoldButton>();
            holdTouch.PointerPressed += _ => PressHold();
            holdTouch.Released += ReleaseHold;

            rescue = BindTap("Revive", font, HauntArHudBands.ShoggothRescueBand, 0f,
                () => ShoggothArLogic.Rescue(CurrentView, TapGated));
            strikeBoss = BindTap("Strike it", font, HauntArHudBands.ShoggothBossBand, 1f,
                () => ShoggothArLogic.Strike(CurrentView, TapGated, true));
            strikeHusk = BindTap("Strike husk", font, HauntArHudBands.ShoggothStrikeBand, 1f,
                () => ShoggothArLogic.Strike(CurrentView, TapGated, false));
            dodge = BindTap("Sidestep", font, HauntArHudBands.ShoggothDodgeBand, 0.5f,
                () => ShoggothArLogic.Dodge(CurrentView, TapGated));
            speak = BindTap("Speak the name", font, HauntArHudBands.ShoggothSpeakBand, 0.5f,
                () => ShoggothArLogic.Speak(CurrentView, TapGated));
            taps = new[] { rescue, strikeBoss, strikeHusk, dodge, speak };
        }

        private Tap BindTap(string label, Font font, HudBand band, float cooldown, Func<ShoggothCommand> current)
        {
            var tap = new Tap { button = Button(label, font, band), cooldown = cooldown };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : current();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, CurrentView, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, CurrentView, tap.current()));
            touch.Submitted += () =>
            {
                ShoggothCommand command = tap.current();
                if (tap.shown.Matches(command)) SendTap(tap, command);
            };
            return tap;
        }

        private void SendTap(Tap tap, ShoggothCommand command)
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
            ShoggothArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = ShoggothArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsShoggoth || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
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
            ShoggothArLogic.Cues(CurrentView, next, cueScratch);
            if (ShoggothArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.incomingLunge ? "It rears back at you" : "A husk coils at you");
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            string broke = hold.Held ? ShoggothArLogic.BrokeText(CurrentView, next) : null;
            if (broke != null) { feedback = broke; feedbackUntil = Time.unscaledTime + 3f; }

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
            if (!CurrentView.IsShoggoth) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (ShoggothArLogic.DropsHold(code)) hold.Reset();
            string text = ShoggothArLogic.ErrorText(code);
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
            CurrentView = new ShoggothArView();
            feedback = null;
            cue = null;
            announcedAttacks.Clear();
            foreach (var tap in taps) tap.readyAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void PressHold()
        {
            if (hold.Active) return;
            ShoggothCommand command = ShoggothArLogic.Hold(CurrentView, InputGated);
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
            ShoggothCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (ShoggothArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(ShoggothCommand command, Action<string> captureCommandId = null)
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

        // The slash strikes a husk first: they are what stops the cure.
        private void OnSlash(float magnitude)
        {
            if (!handsFreeMode || strikeHusk == null) return;
            var tap = strikeHusk.current().action != ShoggothAction.None ? strikeHusk : strikeBoss;
            SendTap(tap, tap.current());
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsShoggoth && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = ShoggothArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : ShoggothArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            string holdLabel = ShoggothArLogic.HoldLabel(view, gated || busy, out bool holdEnabled);
            // A held button stays up whatever the view says, so lifting the finger always reaches it.
            if (busy)
            {
                holdLabel = view.holdId == null ? "Starting…" :
                    view.holdKind == ShoggothArLogic.YieldKind ? "Letting go · keep still" :
                    view.holdKind == ShoggothArLogic.TouchKind ? "Touching · keep still" :
                    view.holdKind == ShoggothArLogic.MirrorKind ? "Holding the mirror · keep still" : "Holding the circle · keep still";
                holdEnabled = true;
            }
            SetButton(holdButton, holdLabel, holdEnabled);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                string label = tap.shown.action == ShoggothAction.None ? null :
                    tap == rescue ? (tap.shown.action == ShoggothAction.CancelRevive ? "Cancel revive" : "Revive " + view.NameOf(tap.shown.id)) :
                    tap == strikeBoss ? "Strike it" : tap == strikeHusk ? "Strike husk" :
                    tap == dodge ? "Sidestep now" : "Speak the name";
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

            SetMarker(0, view.phase == "R3" ? ShoggothArLogic.BossNode : null, view.suppressed ? "Stunned" : "THE SHOGGOTH", camera, 1.6f);
            MonsterBody.Under(markers[0], "shoggoth", "THE SHOGGOTH", 1.6f, camera);
            SetMarker(1, view.Chosen ? null : view.NodeOf(view.chosenId),
                view.chosenId == null ? null : view.NameOf(view.chosenId) + " (taken)", camera, 1.8f);
            SetMarker(2, view.Rite("banish") ? view.mirrorNode : null, "Mirror", camera, 1.2f);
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
                var marker = new GameObject("Shoggoth Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 0 ? new Color(0.6f, 1f, 0.5f) : new Color(0.8f, 0.6f, 1f);
                markers[index] = marker;
            }
            var text = markers[index];
            text.gameObject.SetActive(true);
            if (text.text != label) text.text = label;
            text.transform.SetPositionAndRotation(position + Vector3.up * height, camera.transform.rotation);
            Things.Under(text, position);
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
