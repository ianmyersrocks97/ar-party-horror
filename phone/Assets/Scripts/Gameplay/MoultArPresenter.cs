using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H3-03 The Moult (scenario H3-03.the-moult and its solo branch) phone verbs. begin, start, skipBreather, resume, ALL-STOP,
    /// move and trackingState belong to the shared controls and the client. A hold is released with cancel.
    /// </summary>
    public enum MoultAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, VoteTaken, BeginEvidence, BeginThaw, BeginTrueName, FinishEvidence, FinishThaw,
        FinishTrueName, HoldAck, Cancel,
    }

    /// <summary>One phone verb. <c>id</c> is the target or channel, <c>attempt</c> the vote attempt.</summary>
    public readonly struct MoultCommand
    {
        public readonly MoultAction action;
        public readonly string id;
        public readonly string attempt;

        public MoultCommand(MoultAction action, string id = null, string attempt = null)
        {
            this.action = action;
            this.id = id;
            this.attempt = attempt;
        }

        public bool Matches(MoultCommand other) =>
            action != MoultAction.None && action == other.action && id == other.id && attempt == other.attempt;

        public JObject ToWire()
        {
            if (action == MoultAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            string key = action == MoultAction.Strike || action == MoultAction.Revive || action == MoultAction.VoteTaken ||
                action == MoultAction.BeginThaw ? "targetId" :
                action == MoultAction.FinishEvidence || action == MoultAction.FinishThaw || action == MoultAction.FinishTrueName ||
                action == MoultAction.HoldAck || action == MoultAction.Cancel ? "channelId" : null;
            if (key != null)
            {
                if (string.IsNullOrWhiteSpace(id)) return null;
                wire[key] = id;
            }
            if (action == MoultAction.VoteTaken)
            {
                if (string.IsNullOrWhiteSpace(attempt)) return null;
                wire["attemptId"] = attempt;
            }
            return wire;
        }
    }

    public sealed class MoultArView
    {
        public bool IsMoult { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool frozen;
        public bool able;
        /// <summary>Connected, tracking and not stopped: enough to vote, even downed or frozen.</summary>
        public bool canTap;
        public bool hostPaused;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs;

        public bool solo;
        public int roundRemainingMs = -1;
        public string outcome;
        public int wave;

        public bool suppressed;
        public int suppressedMs;
        public int recoveries;

        public readonly List<string> stagedIds = new List<string>();
        public readonly List<string> stagedNodes = new List<string>();
        public int collected;
        public int required;

        public bool voteOpen;
        public string attemptId;
        public int resolvesInMs = -1;
        public int splitCooldownMs = -1;
        public int tier;
        public int tierCap = 3;
        public string namedId;
        public bool takenLost;
        public readonly List<string> eligible = new List<string>();
        public readonly List<string> cleared = new List<string>();
        public readonly Dictionary<string, string> ballots = new Dictionary<string, string>(StringComparer.Ordinal);
        /// <summary>The name this phone is about to vote for. Local choice; nothing is sent until tapped.</summary>
        public string chosen;

        public bool beamOnMe;
        public int beamMs = -1;
        public readonly List<string> strikeTargets = new List<string>();
        public readonly List<string> incomingIds = new List<string>();
        public int incomingMs = -1;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;
        public string thawTarget;

        // PRIVATE to this seat (you.taken, you.clues). Only the role panel the holder opens may show them.
        public bool taken;
        public readonly List<string> clearedByClue = new List<string>();

        internal readonly SortedDictionary<string, string> names = new SortedDictionary<string, string>(StringComparer.Ordinal);
        internal readonly Dictionary<string, string> nodes = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> frozenIds = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> awayIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool ProofComplete => required > 0 && collected >= required;
        public bool NameStepDone => solo || namedId != null || takenLost;
        public bool Seated => !string.IsNullOrEmpty(playerId);
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
    }

    public static class MoultArLogic
    {
        public const string ScenarioId = "H3-03.the-moult";
        public const string SoloScenarioId = "H3-03.the-moult.solo-no-traitor";
        public const float AckSeconds = 0.5f;
        public const string EvidenceKind = "moult-evidence";
        public const string ThawKind = "moult-thaw";
        public const string NameKind = "moult-name";
        public const string BeastId = "beast";
        public const string BeastNode = "mouth";
        public const string MirrorNode = "spine";
        public const int SidestepWindowMs = 500;
        public const int TrueNameMs = 5000;

        public static MoultArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new MoultArView();
            return Parse(snapshot);
        }

        public static MoultArView Parse(JObject snapshot)
        {
            var view = new MoultArView();
            var haunt = snapshot?["haunt"] as JObject;
            string scenario = Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId");
            if (!string.Equals(scenario, ScenarioId, StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(scenario, SoloScenarioId, StringComparison.OrdinalIgnoreCase)) return view;

            view.IsMoult = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var boss = snapshot["beast"] as JObject;
            var vote = haunt?["vote"] as JObject;
            var proof = haunt?["evidence"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.frozen = Bool(self, "frozen");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.canTap = view.Seated && Bool(self, "connected") && Str(self, "trackingState") == "tracking" &&
                !Bool(snapshot["stop"] as JObject, "stopped");
            view.able = view.canTap && !view.downed && !view.frozen;
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs");
            view.taken = Bool(self, "taken");
            if (self?["clues"] is JArray clues)
                foreach (JObject clue in clues.Children<JObject>()) view.clearedByClue.Add(Str(clue, "playerId"));

            view.solo = Bool(haunt, "soloHard");
            view.roundRemainingMs = Int(haunt?["round"] as JObject, "remainingMs", -1);
            view.wave = Int(haunt?["wave"] as JObject, "index");

            view.suppressed = Bool(boss, "suppressed");
            view.suppressedMs = Int(boss, "suppressedRemainingMs");
            view.recoveries = Int(boss, "recoveries");
            view.outcome = Str(boss, "outcome");

            view.collected = Int(proof, "collected");
            view.required = Int(proof, "required");
            if (proof?["pieces"] is JArray pieces)
                foreach (JObject piece in pieces.Children<JObject>())
                {
                    if (Str(piece, "state") != "STAGED") continue;
                    view.stagedIds.Add(Str(piece, "id"));
                    view.stagedNodes.Add(Str(piece, "nodeId"));
                }

            view.voteOpen = Bool(vote, "open");
            view.attemptId = Str(vote, "attemptId");
            view.resolvesInMs = Int(vote, "resolvesInMs", -1);
            view.splitCooldownMs = Int(vote, "splitCooldownMs", -1);
            view.tier = Int(vote, "tier");
            view.tierCap = Int(vote, "tierCap", 3);
            view.namedId = Str(vote, "namedTakenId");
            view.takenLost = Bool(vote, "takenLost");
            AddStrings(view.eligible, vote?["eligible"]);
            AddStrings(view.cleared, vote?["cleared"]);
            if (vote?["ballots"] is JArray ballots)
                foreach (JObject ballot in ballots.Children<JObject>())
                    if (Str(ballot, "voterId") != null) view.ballots[Str(ballot, "voterId")] = Str(ballot, "targetId");

            if (haunt?["beam"] is JObject beam)
            {
                var targets = new List<string>();
                AddStrings(targets, beam["targetIds"]);
                view.beamOnMe = view.Seated && targets.Contains(view.playerId);
                view.beamMs = Int(beam, "resolveInMs", -1);
                if (view.beamOnMe && view.beamMs > 0 && view.beamMs <= SidestepWindowMs) view.canSidestep = true;
            }

            AddStrings(view.strikeTargets, haunt?["strikeTargets"]);

            if (haunt?["attacks"] is JArray attacks)
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    int remaining = Int(attack, "hitInMs", -1);
                    if (!view.Seated || Str(attack, "targetId") != view.playerId || remaining < 0) continue;
                    string attackId = Str(attack, "id");
                    if (!string.IsNullOrEmpty(attackId)) view.incomingIds.Add(attackId);
                    if (view.incomingMs < 0 || remaining < view.incomingMs) view.incomingMs = remaining;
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
                    bool connected = Bool(player, "connected");
                    view.names[id] = Str(player, "name");
                    view.nodes[id] = Str(player, "nodeId");
                    if (!connected) view.awayIds.Add(id);
                    if (Bool(player, "frozen"))
                    {
                        view.frozenIds.Add(id);
                        if (id != view.playerId && view.thawTarget == null && connected && Str(player, "nodeId") == view.nodeId)
                            view.thawTarget = id;
                    }
                    if (!Bool(player, "downed")) continue;
                    view.downedIds.Add(id);
                    // Several revivers may work on one seat: a rescue already running does not hide the button.
                    if (id != view.playerId && view.reviveTarget == null && connected && near.Contains(Str(player, "nodeId")))
                        view.reviveTarget = id;
                }
            return view;
        }

        /// <summary>Names this seat may still vote for: never itself, never a cleared seat.</summary>
        public static List<string> Candidates(MoultArView view)
        {
            var result = new List<string>();
            foreach (string id in view.names.Keys)
                if (id != view.playerId && !view.cleared.Contains(id)) result.Add(id);
            return result;
        }

        public static string NextCandidate(MoultArView view)
        {
            var list = Candidates(view);
            return list.Count == 0 ? null : list[(list.IndexOf(view.chosen) + 1) % list.Count];
        }

        public static void Choose(MoultArView view, string id)
        {
            var list = Candidates(view);
            view.chosen = list.Contains(id) ? id : list.Count > 0 ? list[0] : null;
        }

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(MoultArView view, bool gated) =>
            view.IsMoult && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(MoultArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        public static bool VoteStage(MoultArView view) =>
            view.phase == "R3" && !view.NameStepDone && view.ProofComplete;

        /// <summary>A ballot is a tap: downed and frozen seats still vote.</summary>
        public static bool CanVote(MoultArView view, bool gated) =>
            view.IsMoult && VoteStage(view) && view.canTap && !view.hostPaused && !gated &&
            (view.voteOpen ? view.eligible.Contains(view.playerId) : view.splitCooldownMs == 0);

        public static MoultCommand Vote(MoultArView view, bool gated) =>
            CanVote(view, gated) && view.chosen != null &&
            !(view.ballots.TryGetValue(view.playerId, out string mine) && mine == view.chosen)
                ? new MoultCommand(MoultAction.VoteTaken, view.chosen, view.attemptId) : default;

        private static MoultAction HoldHere(MoultArView view)
        {
            if (view.phase != "R3") return MoultAction.None;
            if (view.stagedNodes.Contains(view.nodeId)) return MoultAction.BeginEvidence;
            return view.nodeId == MirrorNode && view.ProofComplete && view.NameStepDone ? MoultAction.BeginTrueName : MoultAction.None;
        }

        private static bool ConnectedFrozen(MoultArView view)
        {
            foreach (string id in view.frozenIds) if (!view.awayIds.Contains(id)) return true;
            return false;
        }

        /// <summary>Why the true name cannot start, from public state only. The host still decides.</summary>
        private static string NameWait(MoultArView view) =>
            view.namedId == view.playerId ? "You were the Taken: another speaks" :
            ConnectedFrozen(view) ? "Thaw everyone first" :
            !view.suppressed ? "Stun the beast first" :
            view.suppressedMs <= TrueNameMs ? "Stun ending: stun again later" : null;

        /// <summary>The evidence or mirror hold this seat can start right now.</summary>
        public static MoultCommand Hold(MoultArView view, bool gated)
        {
            if (!Idle(view, gated)) return default;
            var action = HoldHere(view);
            if (action == MoultAction.None || (action == MoultAction.BeginTrueName && NameWait(view) != null)) return default;
            return new MoultCommand(action);
        }

        public static string HoldLabel(MoultArView view, bool gated, out bool enabled)
        {
            enabled = false;
            if (!Idle(view, gated)) return null;
            var action = HoldHere(view);
            if (action == MoultAction.None) return null;
            string wait = action == MoultAction.BeginTrueName ? NameWait(view) : null;
            if (wait != null) return wait;
            enabled = true;
            return action == MoultAction.BeginEvidence ? "Hold: collect evidence" : "Hold: speak the true name";
        }

        public static MoultCommand Thaw(MoultArView view, bool gated) =>
            Idle(view, gated) && view.thawTarget != null ? new MoultCommand(MoultAction.BeginThaw, view.thawTarget) : default;

        public static MoultCommand Strike(MoultArView view, bool gated, bool beast)
        {
            if (!Idle(view, gated)) return default;
            if (beast) return view.strikeTargets.Contains(BeastId) && !view.suppressed
                ? new MoultCommand(MoultAction.Strike, BeastId) : default;
            foreach (string id in view.strikeTargets)
                if (id != BeastId) return new MoultCommand(MoultAction.Strike, id);
            return default;
        }

        public static MoultCommand Dodge(MoultArView view, bool gated) =>
            Idle(view, gated) && view.canSidestep ? new MoultCommand(MoultAction.Sidestep) : default;

        public static MoultCommand Rescue(MoultArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving) return new MoultCommand(MoultAction.CancelRevive);
            return Idle(view, gated) && view.reviveTarget != null ? new MoultCommand(MoultAction.Revive, view.reviveTarget) : default;
        }

        internal static string HoldKind(MoultAction begin) => begin == MoultAction.BeginEvidence ? EvidenceKind :
            begin == MoultAction.BeginThaw ? ThawKind : begin == MoultAction.BeginTrueName ? NameKind : null;

        /// <summary>The finish goes out only once the host's own clock (you.hold.remainingMs) says the hold is long enough.</summary>
        public static MoultCommand Finish(MoultArView view)
        {
            if (!CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || view.holdRemainingMs > 0) return default;
            var action = view.holdKind == EvidenceKind ? MoultAction.FinishEvidence : view.holdKind == ThawKind ? MoultAction.FinishThaw :
                view.holdKind == NameKind ? MoultAction.FinishTrueName : MoultAction.None;
            return action == MoultAction.None ? default : new MoultCommand(action, view.holdId);
        }

        public static HudBand StatusBand(MoultArView view, float safeTop, bool safety)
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
                case "MOULT_COMPLETE": return "three wrong names: the moult is complete";
                case "MOULT_RECOVERED_X3": return "the beast recovered three times";
                case "MOULT_ALL_FROZEN": return "everyone froze with no one left to thaw";
                case "ROUND_TIME_UP": return "time ran out";
                case "PARTY_WIPED": return "no one is left standing";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                default: return "the haunt failed";
            }
        }

        /// <summary>PRIVATE. The text of the role panel; never used by the status banner, buttons or cues.</summary>
        public static string RoleText(MoultArView view)
        {
            if (view.phase == "LOBBY" || view.phase == "PREP") return "Nobody knows yet. Open this again after stage 1 starts.";
            if (view.solo) return "Solo: there is no Taken and no vote.";
            string text = !view.taken ? "You are NOT the Taken." :
                view.namedId == view.playerId ? "You were the Taken. You are free now." :
                "YOU ARE THE TAKEN. You win or lose with the party. They must name you. You cannot speak the true name.";
            foreach (string id in view.clearedByClue) text += "\nClue: " + ShortLabel(view.NameOf(id)) + " is not the Taken";
            return text;
        }

        public static string Status(MoultArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE TRUE NAME IS SPOKEN";
            if (view.phase == "FAILED") return "IT MOULTS · " + FailureText(view.outcome);
            if (view.phase == "LOBBY" || view.phase == "PREP")
                return view.solo
                    ? "THE MOULT\nSOLO: hard. No Taken and no vote: find the proof, stun the beast, speak its name."
                    : "THE MOULT\nOne of you will secretly be the Taken. Read My role where only you can see.";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: two waves and a freeze beam · hold Thaw next to a frozen friend";
                return view.solo ? "Next: collect the proof, stun the beast, speak its name at the spine mirror"
                    : "Next: collect the proof, name the Taken, speak the true name at the spine mirror";
            }
            if (view.frozen)
                return "FROZEN · you cannot move or act. ALL-STOP and voting still work.\n" +
                    (view.phase == "R1" ? "It wears off by itself" : view.solo ? "It wears off by itself in a few seconds" :
                        "A free teammate in this room must hold Thaw") + VoteLines(view);
            if (view.downed) return "DOWNED · A nearby teammate can revive you" + VoteLines(view);

            string status = view.phase == "R1" ? "STAGE 1 · Kill the greylings" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · thaw frozen friends" : "STAGE 3 · Proof, then the name";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.phase == "R3")
            {
                if (!view.ProofComplete)
                {
                    var at = new List<string>();
                    foreach (string node in view.stagedNodes) at.Add(NodeLabel(node));
                    status += $"\nEvidence {view.collected}/{view.required} · look in the cupboards by {string.Join(", ", at)}";
                }
                status += VoteLines(view);
                if (view.ProofComplete && view.NameStepDone)
                    status += "\nStun the beast, gather everyone free at the spine, then hold the name. Others must hit 40 in that stun.";
                if (view.suppressed) status += $"\nBeast stunned {Seconds(view.suppressedMs)}s";
                else if (!view.solo) status += "\nTwo players must both hit the beast to stun it";
                if (view.recoveries > 0) status += $"\nIt has recovered {view.recoveries}/3";
            }
            foreach (string id in view.frozenIds)
                if (id != view.playerId)
                    status += $"\n{ShortLabel(view.NameOf(id))} is frozen at {NodeLabel(view.nodes.TryGetValue(id, out var n) ? n : null)}";
            if (view.beamOnMe)
                status += $"\nBEAM ON YOU · {Seconds(view.beamMs)}s" +
                    (!string.IsNullOrEmpty(view.holdId) ? " · let go to sidestep" : view.canSidestep ? " · Sidestep now" : " · sidestep at the end");
            if (view.incomingMs >= 0)
                status += "\nGREYLING ATTACK" + (!string.IsNullOrEmpty(view.holdId) ? " · let go to sidestep" :
                    view.canSidestep ? " · Sidestep now" : " · Incoming");
            if (!string.IsNullOrEmpty(view.holdId)) status += "\nStay in this room, finger down";
            if (view.reviving) status += $"\nReviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        private static string VoteLines(MoultArView view)
        {
            if (view.phase != "R3" || view.solo) return "";
            if (view.namedId != null) return "\n" + ShortLabel(view.NameOf(view.namedId)) + " was the Taken and is free";
            if (view.takenLost) return "\nThe Taken is gone with the beast. No vote is needed.";
            string text = "";
            if (view.tier > 0)
            {
                var names = new List<string>();
                foreach (string id in view.cleared) names.Add(ShortLabel(view.NameOf(id)));
                text += $"\nWrong names {view.tier}/{view.tierCap} (cleared: {string.Join(", ", names)}) · beams hit harder";
            }
            if (!view.ProofComplete) return text + (view.tier > 0 ? "\nCollect the extra evidence before the next vote" : "");
            if (view.voteOpen)
            {
                text += "\nVOTE: who is the Taken?";
                foreach (var ballot in view.ballots)
                    text += $" {ShortLabel(view.NameOf(ballot.Key))}→{ShortLabel(view.NameOf(ballot.Value))}";
                // The host does not count while a seat is away past its grace; the phone only sees who is away.
                if (view.resolvesInMs == 0) text += "\nVote is waiting for the roster: it counts once the away player returns or is removed";
                else
                {
                    if (view.resolvesInMs > 0) text += $" · {Seconds(view.resolvesInMs)}s";
                    foreach (string id in view.awayIds)
                        if (view.eligible.Contains(id))
                        {
                            text += $"\n{ShortLabel(view.NameOf(id))} is away: ballots are kept, but the count may wait for them";
                            break;
                        }
                }
            }
            else if (view.splitCooldownMs > 0) text += $"\nSplit vote. A new vote can be called in {Seconds(view.splitCooldownMs)}s";
            else if (view.splitCooldownMs == 0) text += "\nSplit vote. Your next name calls a new vote";
            return text;
        }

        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "INVALID_PARTY": return "This haunt takes one to eight players.";
                case "INVALID_LAYOUT": return "This room layout cannot run the haunt.";
                case "SEATS_NOT_CONNECTED": return "Wait for every player to reconnect.";
                case "PLAYER_FROZEN": return "You are frozen. A teammate must thaw you.";
                case "NO_EVIDENCE_HERE": return "There is no evidence in this room.";
                case "HOLD_COOLDOWN": return "You just let go. Wait 3 seconds before holding again.";
                case "SOLO_NO_VOTE": return "Solo has no vote.";
                case "SELF_VOTE": return "You cannot name yourself.";
                case "NAME_CLEARED": return "That player is already cleared.";
                case "UNKNOWN_PLAYER": return "That player is gone.";
                case "CANNOT_THAW_SELF": return "You cannot thaw yourself.";
                case "NOT_FROZEN": return "They are no longer frozen.";
                case "STALE_ATTEMPT": return "That vote has ended. Vote again.";
                case "RITUAL_BLOCKED": return "Not yet: the vote or the ritual is not ready for that.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "BEAST_SUPPRESSED": return "The beast is stunned. Strikes do nothing until it wakes.";
                case "ALREADY_COMPLETED": return "It is already named.";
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
                case "NO_ACTIVE_REVIVE": return "You are not reviving anyone.";
                case "NOT_DOWNED": return "They are not down.";
                case "NOT_CONNECTED": return "That player is not connected.";
                case "WRONG_NODE": return "You are in the wrong room for that.";
                case "UNKNOWN_NODE":
                case "NOT_ADJACENT": return "That room is not next to you.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "ROSTER_UNSETTLED": return "Waiting for a missing player";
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

        public static bool DropsHold(string code) =>
            code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD" || code == "HOLD_INTERRUPTED";

        /// <summary>The host ended a hold that the finger is still on.</summary>
        public static string BrokeText(MoultArView previous, MoultArView next)
        {
            if (previous.holdId == null || next.holdId != null || previous.phase != next.phase ||
                previous.generation != next.generation || next.hostPaused) return null;
            if (previous.holdKind == NameKind)
                return "The mirror hold broke: the stun ended, someone froze or left, or you were hurt. Wait 3s after your own slips.";
            if (previous.holdKind == EvidenceKind && !next.stagedNodes.Contains(previous.holdNode)) return "A teammate collected it first";
            return "Your hold broke. Stay in the room until it ends.";
        }

        /// <summary>Public host cues from consecutive own-seat snapshots. Never mentions the role or a clue.</summary>
        public static void Cues(MoultArView previous, MoultArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsMoult || !next.IsMoult ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE TRUE NAME IS SPOKEN");
                else if (previous.Play && next.phase == "FAILED") cues.Add("IT MOULTS · " + FailureText(next.outcome));
                return;
            }

            if (next.collected > previous.collected) cues.Add($"Evidence found {next.collected}/{next.required}");
            if (next.tier > previous.tier) cues.Add("Wrong name. One more piece of evidence appears and the beam grows");
            if (previous.namedId == null && next.namedId != null) cues.Add(ShortLabel(next.NameOf(next.namedId)) + " was the Taken");
            if (!previous.takenLost && next.takenLost) cues.Add("The beast takes the Taken away");
            if (previous.splitCooldownMs < 0 && next.splitCooldownMs >= 0) cues.Add("The vote is split");
            if (!previous.beamOnMe && next.beamOnMe) cues.Add("The beam turns on you");
            if (!previous.suppressed && next.suppressed) cues.Add("The beast is stunned");
            if (next.recoveries > previous.recoveries) cues.Add("The beast wakes");

            foreach (string id in next.frozenIds)
                if (!previous.frozenIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are frozen" : ShortLabel(next.NameOf(id)) + " is frozen");
            foreach (string id in previous.frozenIds)
                if (!next.frozenIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are free" : ShortLabel(next.NameOf(id)) + " is free");
            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>Counts attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, MoultArView view)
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
    public sealed class MoultTapPress
    {
        private MoultCommand command;
        private MoultArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, MoultArView view, MoultCommand shown, MoultCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, MoultArView view, MoultCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public MoultCommand Release(int pointer, int join, MoultArView view, MoultCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            MoultCommand result = command;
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
    /// The pressed hold (evidence, thaw or true name). The lease (1500 ms) renews with holdAck every 500 ms while pressed. The finish
    /// goes out only once the host's own clock allows it; any other release or interruption cancels. A host-dropped hold simply ends.
    /// </summary>
    public sealed class MoultHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private MoultCommand retryBegin;
        private MoultCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;
        public string Kind => kind;
        /// <summary>The host granted the hold and the finger is still down.</summary>
        public bool Held => Active && !released && channel != null;

        public void Begin(MoultCommand command, MoultArView view, float now)
        {
            kind = MoultArLogic.HoldKind(command.action);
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

        public MoultCommand Step(MoultArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsMoult || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && retryBegin.action != MoultAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted &&
                            (retry.Matches(MoultArLogic.Hold(view, gated)) || retry.Matches(MoultArLogic.Thaw(view, gated))))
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
                // Letting go after the host says it is long enough still finishes; any earlier release or interruption cancels.
                MoultCommand done = !interrupted ? MoultArLogic.Finish(view) : default;
                var end = done.action != MoultAction.None ? done : new MoultCommand(MoultAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + MoultArLogic.AckSeconds;
                return new MoultCommand(MoultAction.HoldAck, channel);
            }

            MoultCommand finish = MoultArLogic.Finish(view);
            if (finish.action == MoultAction.None || now < nextFinish) return default;
            nextFinish = now + MoultArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class MoultArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly MoultTapPress press = new MoultTapPress();
            public MoultCommand shown;
            public Func<MoultCommand> current;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 474;

        private readonly MoultHoldPress hold = new MoultHoldPress();
        private Canvas canvas;
        private Text banner, roleText;
        private Button holdButton, thawButton, nextButton, roleButton;
        private Tap rescue, strikeBeast, strikeGrey, dodge, vote;
        private Tap[] taps = new Tap[0];
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string chosen;
        private float roleUntil;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private int displayedGeneration;
        private readonly HashSet<string> announcedAttacks = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private readonly TextMesh[] markers = new TextMesh[5]; // the beast, the mirror and up to three pieces of evidence

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public bool IsRoleShowing => Time.unscaledTime < roleUntil;
        public MoultArView CurrentView { get; private set; } = new MoultArView();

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
            HideRole();
            // Keep the pressed surface alive while frozen so pointer-up still reaches the original hold.
            if (canvas != null && !PausedPress) canvas.enabled = false;
            HideMarkers();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("MoultHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, "Moult Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            holdButton = Button("Hold", font, HauntArHudBands.MoultHoldBand);
            var holdTouch = holdButton.gameObject.AddComponent<B4HoldButton>();
            holdTouch.PointerPressed += _ => PressHold(MoultArLogic.Hold(CurrentView, InputGated));
            holdTouch.Released += ReleaseHold;
            thawButton = Button("Thaw", font, HauntArHudBands.MoultThawBand);
            var thawTouch = thawButton.gameObject.AddComponent<B4HoldButton>();
            thawTouch.PointerPressed += _ => PressHold(MoultArLogic.Thaw(CurrentView, InputGated));
            thawTouch.Released += ReleaseHold;

            rescue = BindTap("Revive", font, HauntArHudBands.MoultRescueBand, 0f,
                () => MoultArLogic.Rescue(CurrentView, TapGated));
            strikeBeast = BindTap("Strike beast", font, HauntArHudBands.MoultBossBand, 1f,
                () => MoultArLogic.Strike(CurrentView, TapGated, true));
            strikeGrey = BindTap("Strike greyling", font, HauntArHudBands.MoultStrikeBand, 1f,
                () => MoultArLogic.Strike(CurrentView, TapGated, false));
            dodge = BindTap("Sidestep", font, HauntArHudBands.MoultDodgeBand, 0.5f,
                () => MoultArLogic.Dodge(CurrentView, TapGated));
            vote = BindTap("Name", font, HauntArHudBands.MoultVoteBand, 0.5f,
                () => MoultArLogic.Vote(CurrentView, TapGated));
            taps = new[] { rescue, strikeBeast, strikeGrey, dodge, vote };

            // Choosing a name sends nothing, so it is a plain button. So is the role toggle: every seat has the same one.
            nextButton = Button("Next name", font, HauntArHudBands.MoultNextBand);
            nextButton.onClick.AddListener(() =>
            {
                chosen = MoultArLogic.NextCandidate(CurrentView);
                MoultArLogic.Choose(CurrentView, chosen);
            });
            roleButton = Button("My role", font, HauntArHudBands.MoultRoleBand);
            roleButton.onClick.AddListener(ToggleRole);
            var strip = HauntArHudBands.MoultRoleTextBand;
            roleText = B4Ui.MakeText(canvas.transform, "Moult Role", "", 20, font, TextAnchor.MiddleCenter, new Color(0.8f, 0.8f, 0.8f));
            B4Ui.Anchor(roleText.rectTransform, strip.xMin, strip.yMin, strip.xMax, strip.yMax);
            roleText.raycastTarget = false;
            roleText.supportRichText = false;
            roleText.resizeTextForBestFit = true;
            roleText.resizeTextMinSize = 12;
            roleText.resizeTextMaxSize = 20;
            HideRole();
        }

        private void ToggleRole()
        {
            if (IsRoleShowing || InputGated || hold.Active || !CurrentView.Seated) HideRole();
            else roleUntil = Time.unscaledTime + 6f;
        }

        private void HideRole()
        {
            roleUntil = 0;
            if (roleText != null) { roleText.text = ""; roleText.enabled = false; }
        }

        private Tap BindTap(string label, Font font, HudBand band, float cooldown, Func<MoultCommand> current)
        {
            var tap = new Tap { button = Button(label, font, band), cooldown = cooldown };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : current();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, CurrentView, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, CurrentView, tap.current()));
            touch.Submitted += () =>
            {
                MoultCommand command = tap.current();
                if (tap.shown.Matches(command)) SendTap(tap, command);
            };
            return tap;
        }

        private void SendTap(Tap tap, MoultCommand command)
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
            MoultArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = MoultArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            MoultArLogic.Choose(next, chosen);
            chosen = next.chosen;
            if (!next.IsMoult || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.nodeId != CurrentView.nodeId || !next.canTap)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                HideRole();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                foreach (var tap in taps) tap.readyAt = 0;
            }

            cueScratch.Clear();
            MoultArLogic.Cues(CurrentView, next, cueScratch);
            if (MoultArLogic.FreshAttacks(announcedAttacks, next) > 0) cueScratch.Add("A greyling coils at you");
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            string broke = hold.Held ? MoultArLogic.BrokeText(CurrentView, next) : null;
            if (broke != null) ShowFeedback(broke, 3f);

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

        private void ShowFeedback(string text, float seconds)
        {
            feedback = text;
            feedbackUntil = Time.unscaledTime + seconds;
        }

        private void OnLink(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined || joinGeneration != client.JoinGeneration) ResetPresenter();
        }

        private void OnPause(bool paused, string reason)
        {
            if (!paused) return;
            Disarm();
            HideRole();
            if (client.ActionsPausedForTracking) hold.Release();
            StepHold();
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!CurrentView.IsMoult) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (MoultArLogic.DropsHold(code)) hold.Reset();
            string text = MoultArLogic.ErrorText(code);
            if (text != null) ShowFeedback(text, 2f);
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
            chosen = null;
            HideRole();
            CurrentView = new MoultArView();
            feedback = null;
            cue = null;
            announcedAttacks.Clear();
            foreach (var tap in taps) tap.readyAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void PressHold(MoultCommand command)
        {
            if (hold.Active) return;
            if (Send(command, id => beginCommandId = id))
            {
                HideRole();
                hold.Begin(command, CurrentView, Time.unscaledTime);
            }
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
            MoultCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (MoultArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else if (Send(command) && command.action == MoultAction.Cancel)
                ShowFeedback("You let go: wait 3 seconds before holding again", 3f);
        }

        private bool Send(MoultCommand command, Action<string> captureCommandId = null)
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

        // The slash strikes a greyling first: they are what reaches the holders.
        private void OnSlash(float magnitude)
        {
            if (!handsFreeMode || strikeGrey == null) return;
            var tap = strikeGrey.current().action != MoultAction.None ? strikeGrey : strikeBeast;
            SendTap(tap, tap.current());
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsMoult && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = MoultArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : MoultArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            // The lobby keeps its own panel in this space, so the role button waits for PREP.
            bool seated = view.Seated && view.phase != "LOBBY";
            if (gated || busy || !seated) HideRole();
            bool role = IsRoleShowing;
            string holdLabel = MoultArLogic.HoldLabel(view, gated || busy, out bool holdEnabled);
            string thawLabel = MoultArLogic.Thaw(view, gated || busy).action != MoultAction.None
                ? "Hold: thaw " + view.NameOf(view.thawTarget) : null;
            bool thawEnabled = true;
            // A held button stays up whatever the view says, so lifting the finger always reaches it.
            if (busy)
            {
                string progress = view.holdId == null ? "Starting…" :
                    hold.Kind == MoultArLogic.ThawKind ? $"Thawing · {MoultArLogic.Seconds(view.holdRemainingMs)}s" :
                    view.holdKind == MoultArLogic.NameKind ? $"Speaking · {MoultArLogic.Seconds(view.holdRemainingMs)}s" :
                    $"Collecting · {MoultArLogic.Seconds(view.holdRemainingMs)}s";
                // The pressed button, not the view, decides which one stays up.
                bool thawing = hold.Kind == MoultArLogic.ThawKind;
                holdLabel = thawing ? null : progress;
                thawLabel = thawing ? progress : null;
                holdEnabled = true;
            }
            // While the panel is open it owns the grid.
            SetButton(holdButton, role ? null : holdLabel, holdEnabled);
            SetButton(thawButton, role ? null : thawLabel, thawEnabled);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                string label = tap.shown.action == MoultAction.None || role ? null :
                    tap == rescue ? (tap.shown.action == MoultAction.CancelRevive ? "Cancel revive" : "Revive " + view.NameOf(tap.shown.id)) :
                    tap == strikeBeast ? "Strike beast" : tap == strikeGrey ? "Strike greyling" :
                    tap == dodge ? "Sidestep now" : "Name " + view.NameOf(tap.shown.id) + " as Taken";
                SetButton(tap.button, label, true);
            }
            SetButton(nextButton, !role && !busy && MoultArLogic.CanVote(view, gated) && MoultArLogic.Candidates(view).Count > 1
                ? "Next name" : null, true);
            SetButton(roleButton, seated && !busy && !gated ? (role ? "Hide" : "My role") : null, true);
            roleText.enabled = role;
            string secret = role ? MoultArLogic.RoleText(view) : "";
            if (roleText.text != secret) roleText.text = secret;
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

            bool finale = view.phase == "R3";
            SetMarker(0, finale ? MoultArLogic.BeastNode : null, view.suppressed ? "Stunned" : "THE BEAST", camera, 1.6f);
            MonsterBody.Under(markers[0], "moult", "THE BEAST", 1.6f, camera);
            SetMarker(1, finale ? MoultArLogic.MirrorNode : null, "Mirror", camera, 1.2f);
            for (int i = 0; i < 3; i++)
                SetMarker(2 + i, finale && i < view.stagedNodes.Count ? view.stagedNodes[i] : null, "Evidence", camera, 0.8f);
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
                var marker = new GameObject("Moult Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 0 ? new Color(0.75f, 0.75f, 0.8f) : new Color(1f, 0.85f, 0.5f);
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
