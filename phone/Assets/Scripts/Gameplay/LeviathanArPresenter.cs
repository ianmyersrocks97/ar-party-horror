using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H7-01 Leviathan ("The coil closes", scenario H7-01.three-seals) phone verbs. There is no item verb (the host answers every
    /// pickup and drop ITEM_UNAVAILABLE), no stillness verb and no pose verb: the serpent needs no stillness, so the phone only
    /// keeps the normal pose heartbeat.
    /// </summary>
    public enum LeviathanAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, BeginSeal, FinishSeal, BeginClear, FinishClear, HoldAck, Cancel
    }

    /// <summary>One phone verb. <c>id</c> is the target, denied node or channel; <c>weapon</c> is only ever sword or punch.</summary>
    public readonly struct LeviathanCommand
    {
        public readonly LeviathanAction action;
        public readonly string id;
        public readonly string weapon;

        public LeviathanCommand(LeviathanAction action, string id = null, string weapon = null)
        {
            this.action = action;
            this.id = id;
            this.weapon = weapon;
        }

        public bool Matches(LeviathanCommand other) => action != LeviathanAction.None &&
            action == other.action && id == other.id && weapon == other.weapon;

        public JObject ToWire()
        {
            if (action == LeviathanAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            switch (action)
            {
                case LeviathanAction.Strike:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["targetId"] = id;
                    if (weapon != null)
                    {
                        if (weapon != "sword" && weapon != "punch") return null;
                        wire["weapon"] = weapon;
                    }
                    break;
                case LeviathanAction.Revive:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["targetId"] = id;
                    break;
                case LeviathanAction.BeginClear:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["nodeId"] = id;
                    break;
                case LeviathanAction.FinishSeal:
                case LeviathanAction.FinishClear:
                case LeviathanAction.HoldAck:
                case LeviathanAction.Cancel:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["channelId"] = id;
                    break;
            }
            return wire;
        }
    }

    public sealed class LeviathanAnchor
    {
        public string role;
        public string nodeId;
        public bool active;
        public string holderId;
        public bool sealed_;
        public bool denied;
        public int crushInMs = -1;
    }

    public sealed class LeviathanEnemy
    {
        public string id;
        public string nodeId;
        public int health;
    }

    /// <summary>A public telegraph. Crush tells have no target; lash and flood-spawn-strike tells lock one player.</summary>
    public sealed class LeviathanTell
    {
        public string id;
        public string kind;
        public string targetId;
        public string nodeId;
        public int hitInMs;
    }

    public sealed class LeviathanArView
    {
        public bool IsLeviathan { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public int hp = -1;
        public int sanity = -1;
        public bool trackingImmune;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs = -1;

        public bool soloHard;
        public int partyN;
        public int sealsRequired;
        public string sealMode;
        public int sealedCount;
        public bool overlapActive;
        public int overlapMs;
        public int sealMs = 5000;
        public bool sealsOpen;
        public int clearsDone;
        public int clearsNeeded;
        public int clearMs = 2000;
        public string deniedNode;
        public int coilRemainingMs = -1;
        public int roundRemainingMs = -1;
        public int wave;
        public readonly List<LeviathanAnchor> anchors = new List<LeviathanAnchor>();

        public bool bossPresent;
        public string bossNode;
        public bool withdrawn;
        public int suppressionRemainingMs;
        public int recoveries;
        public int maxRecoveries = 3;
        public string outcome;
        public readonly List<LeviathanEnemy> enemies = new List<LeviathanEnemy>();
        public readonly List<LeviathanTell> tells = new List<LeviathanTell>();

        public int incomingMs = -1;
        public bool canSidestep;
        public readonly List<string> incomingIds = new List<string>();
        public int crushMs = -1;
        public string crushNode;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;
        public string strikeTarget;

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly HashSet<string> near = new HashSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Solo => soloHard || sealMode == "sequential";
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
        public LeviathanAnchor AnchorAt(string node) => anchors.Find(a => a.nodeId == node);
        public int HeldAnchors { get { int n = 0; foreach (var a in anchors) if (!string.IsNullOrEmpty(a.holderId)) n++; return n; } }
    }

    public static class LeviathanArLogic
    {
        public const string ScenarioId = "H7-01.three-seals";
        public const float AckSeconds = 0.5f;
        public const string SealKind = "leviathan-seal";
        public const string ClearKind = "leviathan-clear";
        public const string BossId = "leviathan";
        public const int SidestepWindowMs = 500;

        public static LeviathanArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new LeviathanArView();
            return Parse(snapshot);
        }

        public static LeviathanArView Parse(JObject snapshot)
        {
            var view = new LeviathanArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsLeviathan = true;
            var self = snapshot["you"] as JObject;
            var seals = haunt?["seals"] as JObject;
            var boss = haunt?["boss"] as JObject;
            var hold = self?["hold"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.hp = Int(self, "hp", -1);
            view.sanity = Int(self, "sanity", -1);
            view.trackingImmune = Bool(self, "trackingImmune");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            // Self-only channel. The public roster and every other seat's view carry none.
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);

            view.soloHard = Bool(haunt, "soloHard");
            view.partyN = Int(haunt, "partyN");
            view.sealsRequired = Int(haunt, "sealsRequired");
            view.sealMode = Str(seals, "mode");
            view.sealedCount = Int(seals, "sealedCount");
            view.overlapActive = Bool(seals, "overlapActive");
            view.overlapMs = Int(seals, "overlapMs");
            view.sealMs = Math.Max(1, Int(seals, "durationMs", 5000));
            view.sealsOpen = Bool(haunt, "sealsOpen");
            view.clearsDone = Int(haunt, "clearsDone");
            view.clearsNeeded = Int(haunt, "clearsNeeded");
            view.clearMs = Math.Max(1, Int(haunt, "clearDurationMs", 2000));
            view.deniedNode = Str(haunt, "deniedNode");
            view.coilRemainingMs = Int(haunt, "coilRemainingMs", -1);
            view.roundRemainingMs = Int(haunt, "roundRemainingMs", -1);
            view.wave = Int(haunt?["wave"] as JObject, "index");

            if (haunt?["anchors"] is JArray anchors)
                foreach (JObject anchor in anchors.Children<JObject>())
                {
                    string node = Str(anchor, "nodeId");
                    if (string.IsNullOrWhiteSpace(node)) continue;
                    view.anchors.Add(new LeviathanAnchor
                    {
                        role = Str(anchor, "role"), nodeId = node, active = Bool(anchor, "active"),
                        holderId = Str(anchor, "holderId"), sealed_ = Bool(anchor, "sealed"), denied = Bool(anchor, "denied"),
                        crushInMs = Int(anchor, "crushInMs", -1)
                    });
                }

            view.bossPresent = Bool(boss, "present");
            view.bossNode = Str(boss, "nodeId");
            view.withdrawn = Bool(boss, "withdrawn");
            view.suppressionRemainingMs = Int(boss, "suppressionRemainingMs");
            view.recoveries = Int(boss, "recoveries");
            view.maxRecoveries = Math.Max(1, Int(boss, "maxRecoveries", 3));
            view.outcome = Str(boss, "outcome");

            var roster = snapshot["players"] as JArray;
            if (roster != null)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.names[id] = Str(player, "name");
                    if (Bool(player, "downed")) view.downedIds.Add(id);
                }

            var adjacent = view.near;
            if (!string.IsNullOrEmpty(view.nodeId)) adjacent.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId) AddStrings(adjacent, node["connections"]);

            if (haunt?["enemies"] is JArray enemies)
                foreach (JObject enemy in enemies.Children<JObject>())
                {
                    string id = Str(enemy, "id");
                    if (string.IsNullOrWhiteSpace(id) || (enemy["alive"] != null && !Bool(enemy, "alive"))) continue;
                    view.enemies.Add(new LeviathanEnemy { id = id, nodeId = Str(enemy, "nodeId"), health = Int(enemy, "health") });
                }

            if (haunt?["tells"] is JArray tells)
                foreach (JObject tell in tells.Children<JObject>())
                {
                    string id = Str(tell, "id");
                    string kind = Str(tell, "kind");
                    int remaining = Int(tell, "hitInMs", -1);
                    if (string.IsNullOrWhiteSpace(id) || remaining < 0 || !IsTellKind(kind)) continue;
                    var parsed = new LeviathanTell
                    { id = id, kind = kind, targetId = Str(tell, "targetId"), nodeId = Str(tell, "nodeId"), hitInMs = remaining };
                    view.tells.Add(parsed);
                    if (kind == "coil-crush")
                    {
                        if (view.crushMs < 0 || remaining < view.crushMs) { view.crushMs = remaining; view.crushNode = parsed.nodeId; }
                        continue;
                    }
                    if (parsed.targetId != view.playerId || string.IsNullOrEmpty(view.playerId)) continue;
                    view.incomingIds.Add(id);
                    if (view.incomingMs < 0 || remaining < view.incomingMs) view.incomingMs = remaining;
                    if (remaining > 0 && remaining <= SidestepWindowMs) view.canSidestep = true;
                }

            var rescuing = new HashSet<string>(StringComparer.Ordinal);
            if (self?["revive"] is JObject mine && !string.IsNullOrEmpty(Str(mine, "targetId")))
            {
                view.reviving = true;
                view.activeReviveTarget = Str(mine, "targetId");
                view.reviveRemainingMs = Int(mine, "remainingMs");
            }
            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                    rescuing.Add(Str(revive, "targetId"));

            if (roster != null)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id) || id == view.playerId || !Bool(player, "connected")) continue;
                    if (view.reviveTarget == null && Bool(player, "downed") && view.near.Contains(Str(player, "nodeId")) &&
                        !rescuing.Contains(id))
                        view.reviveTarget = id;
                }

            // Strike: a flood-spawn within one hop first, the serpent only when it is present, awake and within one hop.
            if (view.Play)
            {
                foreach (var enemy in view.enemies)
                    if (enemy.nodeId == view.nodeId) { view.strikeTarget = enemy.id; break; }
                if (view.strikeTarget == null)
                    foreach (var enemy in view.enemies)
                        if (enemy.nodeId != null && view.near.Contains(enemy.nodeId)) { view.strikeTarget = enemy.id; break; }
                if (view.strikeTarget == null && view.phase == "R3" && view.bossPresent && !view.withdrawn &&
                    view.bossNode != null && view.near.Contains(view.bossNode))
                    view.strikeTarget = BossId;
            }
            return view;
        }

        private static bool IsTellKind(string kind) => kind == "coil-crush" || kind == "lash" || kind == "flood-spawn-strike";

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) =>
            required && active && !roomValid;

        public static bool CanAct(LeviathanArView view, bool gated) =>
            view.IsLeviathan && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(LeviathanArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        public static bool CrushAt(LeviathanArView view, string node)
        {
            if (string.IsNullOrEmpty(node)) return false;
            foreach (var tell in view.tells) if (tell.kind == "coil-crush" && tell.nodeId == node) return true;
            return false;
        }

        /// <summary>Seal: R3 only, after enough doors are cleared, at an active, free, unsealed anchor with no crush aimed at it.</summary>
        public static LeviathanCommand Seal(LeviathanArView view, bool gated)
        {
            if (!Idle(view, gated) || view.phase != "R3" || !view.sealsOpen) return default;
            var anchor = view.AnchorAt(view.nodeId);
            if (anchor == null || !anchor.active || anchor.denied || anchor.sealed_ ||
                !string.IsNullOrEmpty(anchor.holderId) || CrushAt(view, anchor.nodeId)) return default;
            return new LeviathanCommand(LeviathanAction.BeginSeal);
        }

        /// <summary>True while standing at a live, unsealed anchor before the doors have been cleared (the seal reads "N of M").</summary>
        public static bool SealLocked(LeviathanArView view, bool gated)
        {
            if (!Idle(view, gated) || view.phase != "R3" || view.sealsOpen) return false;
            var anchor = view.AnchorAt(view.nodeId);
            return anchor != null && anchor.active && !anchor.sealed_;
        }

        /// <summary>Clear: from a room next to the crushed door, never from inside it.</summary>
        public static LeviathanCommand Clear(LeviathanArView view, bool gated)
        {
            if (!Idle(view, gated) || (view.phase != "R2" && view.phase != "R3") || string.IsNullOrEmpty(view.deniedNode) ||
                view.nodeId == view.deniedNode || !view.near.Contains(view.deniedNode)) return default;
            return new LeviathanCommand(LeviathanAction.BeginClear, view.deniedNode);
        }

        public static LeviathanCommand Begin(LeviathanArView view, bool gated, LeviathanAction begin) =>
            begin == LeviathanAction.BeginSeal ? Seal(view, gated) : begin == LeviathanAction.BeginClear ? Clear(view, gated) : default;

        public static LeviathanCommand Rescue(LeviathanArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new LeviathanCommand(LeviathanAction.CancelRevive, view.activeReviveTarget);
            return Idle(view, gated) && view.reviveTarget != null
                ? new LeviathanCommand(LeviathanAction.Revive, view.reviveTarget) : default;
        }

        public static LeviathanCommand Combat(LeviathanArView view, bool gated, bool dodge)
        {
            if (!Idle(view, gated)) return default;
            if (dodge) return view.canSidestep ? new LeviathanCommand(LeviathanAction.Sidestep) : default;
            return view.strikeTarget != null ? new LeviathanCommand(LeviathanAction.Strike, view.strikeTarget) : default;
        }

        internal static string HoldKind(LeviathanAction begin)
        {
            switch (begin)
            {
                case LeviathanAction.BeginSeal: return SealKind;
                case LeviathanAction.BeginClear: return ClearKind;
                default: return null;
            }
        }

        /// <summary>
        /// A hold may be finished only when the host would accept it: a clear after its own 2 s, a solo seal after its own 5 s,
        /// a multiplayer seal once the shared overlap clock reaches 5 s. An early finish is refused HOLD_TOO_SHORT by the host.
        /// </summary>
        public static bool FinishReady(LeviathanArView view)
        {
            if (!CanAct(view, false) || string.IsNullOrEmpty(view.holdId)) return false;
            if (view.holdKind == ClearKind) return view.holdRemainingMs == 0;
            if (view.holdKind != SealKind) return false;
            return view.Solo ? view.holdRemainingMs == 0 : view.overlapActive && view.overlapMs >= view.sealMs;
        }

        public static LeviathanCommand Finish(LeviathanArView view)
        {
            if (!FinishReady(view)) return default;
            return new LeviathanCommand(view.holdKind == SealKind ? LeviathanAction.FinishSeal : LeviathanAction.FinishClear, view.holdId);
        }

        public static HudBand StatusBand(LeviathanArView view, float safeTop, bool safety)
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
                case "COIL_CLOSED": return "the coil closed before the seals held";
                case "PARTY_WIPED": return "everyone is down";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                case "LEVIATHAN_RECOVERED_X3": return "the serpent recovered three times";
                case "ROUND_TIME_UP": return "the round ran out of time";
                default: return "the haunt failed";
            }
        }

        public static string DoorsText(LeviathanArView view) => $"{view.clearsDone} of {view.clearsNeeded} doors cleared";

        public static string Status(LeviathanArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "THE COIL OPENS · the seals hold";
            if (view.phase == "FAILED") return "THE COIL CLOSES · " + FailureText(view.outcome);
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: a door will crush shut. Clear it from the room next to it";
                if (view.phase == "BREATHER_2") return "Next: clear doors until the seals open, then hold them\n" + ModeLine(view);
                return "THE COIL CLOSES" + (view.soloHard ? " · Solo: hard" : "") + "\n" + ModeLine(view);
            }

            string head = view.phase == "R1" ? $"STAGE 1 · Clear the flood-spawn · {view.enemies.Count} left" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · Practise the door clear" :
                "STAGE 3 · Open the seals";
            int clock = view.phase == "R3" ? view.coilRemainingMs : view.roundRemainingMs;
            if (clock >= 0) head += (view.phase == "R3" ? " · Coil closes in " : " · ") + Seconds(clock) + "s";
            string status = head;
            if (view.phase == "R3") status += "\n" + SealLine(view);
            string danger = DangerLine(view);
            if (danger != null) status += "\n" + danger;
            if (view.phase == "R3" && view.bossPresent) status += "\n" + SerpentLine(view);
            string hold = HoldLine(view);
            if (hold != null) status += "\n" + hold;
            return status;
        }

        private static string ModeLine(LeviathanArView view) => view.sealsRequired <= 0 ? "Waiting for the host" : view.soloHard
            ? $"{view.sealsRequired} seals, one at a time"
            : $"{view.sealsRequired} seals, held together";

        private static string SealLine(LeviathanArView view)
        {
            if (!view.sealsOpen) return DoorsText(view) + " · seals locked";
            if (view.Solo) return $"SEALS OPEN · {view.sealedCount}/{view.sealsRequired} set, one at a time";
            return $"SEALS OPEN · hold {view.sealsRequired} together" +
                (view.overlapActive ? $" · {Math.Min(view.overlapMs, view.sealMs) / 1000}s of {view.sealMs / 1000}s" : "");
        }

        private static string DangerLine(LeviathanArView view)
        {
            if (view.incomingMs >= 0) return view.canSidestep ? "SERPENT STRIKE · Sidestep now" : "SERPENT STRIKE · Incoming";
            if (view.crushMs >= 0)
                return view.crushNode == view.nodeId && !string.IsNullOrEmpty(view.nodeId)
                    ? $"COIL CRUSH HERE in {Seconds(view.crushMs)}s · MOVE"
                    : $"Coil crushing {NodeLabel(view.crushNode)} in {Seconds(view.crushMs)}s";
            if (!string.IsNullOrEmpty(view.deniedNode))
                return view.deniedNode == view.nodeId ? $"{NodeLabel(view.deniedNode)} is crushed shut · LEAVE" :
                    $"{NodeLabel(view.deniedNode)} is crushed shut · clear it from next door";
            return null;
        }

        private static string SerpentLine(LeviathanArView view)
        {
            if (view.withdrawn)
                return $"The serpent withdrew {Seconds(view.suppressionRemainingMs)}s · recovered {view.recoveries}/{view.maxRecoveries}";
            return view.recoveries > 0 ? $"The serpent has recovered {view.recoveries}/{view.maxRecoveries}" : "The serpent coils at " + NodeLabel(view.bossNode);
        }

        private static string HoldLine(LeviathanArView view)
        {
            if (view.holdKind == SealKind && view.holdRemainingMs >= 0)
                return view.Solo ? $"Holding the seal · {Seconds(view.holdRemainingMs)}s" :
                    $"Holding the seal · {Math.Min(view.overlapMs, view.sealMs) / 1000}s of {view.sealMs / 1000}s together";
            if (view.holdKind == ClearKind && view.holdRemainingMs >= 0) return $"Clearing the door · {Seconds(view.holdRemainingMs)}s";
            if (view.reviving) return $"Reviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return null;
        }

        /// <summary>Label for the seal hold button: a ready hold, or the locked reading with the doors still to clear.</summary>
        public static string SealLabel(LeviathanArView view, bool gated, out bool enabled)
        {
            enabled = false;
            if (Seal(view, gated).action != LeviathanAction.None)
            {
                enabled = true;
                return "Hold the seal";
            }
            return SealLocked(view, gated) ? "Seals locked · " + DoorsText(view) : null;
        }

        /// <summary>The line shown for a host rejection. Item answers are generic and show nothing: there is no item UI.</summary>
        public static string ErrorText(string code, LeviathanArView view)
        {
            switch (code)
            {
                case "SEALS_LOCKED": return DoorsText(view) + " · seals locked";
                case "COIL_INCOMING": return "The coil is about to crush here. Move.";
                case "NODE_DENIED": return "That room is crushed shut. Clear it from next door.";
                case "ANCHOR_BUSY": return "Someone is already holding that seal.";
                case "SEAL_ALREADY_SET": return "That seal is already set.";
                case "NOT_AT_SEAL": return "Stand at a seal first.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "PARTNERS_NOT_READY": return "Keep holding. Your partners must hold their seals too.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "NOT_DENIED": return "That door is not crushed.";
                case "NOT_NEAR_DENIAL": return "Stand in a room next to the crushed door.";
                case "CLEAR_RESERVED": return "A teammate is already clearing that door.";
                case "NOT_IN_PLAY": return "The serpent is not here yet.";
                case "LEVIATHAN_WITHDRAWN": return "The serpent has withdrawn.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Strike is cooling down.";
                case "NOT_ADJACENT": return "That room is not next to you.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "NO_CHARGE": return "Nothing is aimed at you.";
                case "SIDESTEP_TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "WRONG_PHASE": return "Not available right now.";
                case "PLAYER_DOWNED": return "You are down.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "HOST_PAUSED": return "The host is paused.";
                case "STOPPED": return "All-stop is active.";
                case "STALE_GENERATION": return "That command is out of date. Try again.";
                case "TRACKING_LOST": return "Tracking lost. Look around to recover.";
                case "BAD_COMMAND": return "The host rejected that command.";
                case "ALREADY_REVIVING": return "A teammate is already doing that.";
                case "NOT_DOWNED": return "They are not down.";
                case "WRONG_NODE": return "Move closer to revive.";
                default: return null;
            }
        }

        /// <summary>A host answer that says the hold is gone: the phone drops its hold UI and sends nothing more for it.</summary>
        public static bool DropsHold(string code) =>
            code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD" || code == "HOLD_INTERRUPTED";

        /// <summary>
        /// Host cues the phone can derive from consecutive own-seat snapshots: node crushed, node cleared (seals open), seal started,
        /// seal set, serpent withdrew / recovered, downed / revived, complete / failed. A cue needs the same seat and stop generation;
        /// only the terminal verdict may cross a phase. A replayed frame never repeats one.
        /// </summary>
        public static void Cues(LeviathanArView previous, LeviathanArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsLeviathan || !next.IsLeviathan ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("THE COIL OPENS · the seals hold");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE COIL CLOSES · " + FailureText(next.outcome));
                return;
            }

            if (string.IsNullOrEmpty(previous.deniedNode) && !string.IsNullOrEmpty(next.deniedNode))
                cues.Add(NodeLabel(next.deniedNode) + " is crushed shut");
            else if (!string.IsNullOrEmpty(previous.deniedNode) && string.IsNullOrEmpty(next.deniedNode) &&
                     (next.clearsDone > previous.clearsDone || next.phase == "R2"))
                cues.Add(!previous.sealsOpen && next.sealsOpen ? "The coil gives · the seals are open" :
                    next.phase == "R2" ? "Door cleared" : "Door cleared · " + DoorsText(next));

            if (previous.holdKind != SealKind && next.holdKind == SealKind) cues.Add("Seal started · keep holding");
            else if (next.HeldAnchors > previous.HeldAnchors && next.holdKind != SealKind) cues.Add("A teammate starts a seal");
            if (next.sealedCount > previous.sealedCount) cues.Add($"Seal set · {next.sealedCount}/{next.sealsRequired}");

            if (!previous.withdrawn && next.withdrawn) cues.Add("The serpent withdraws");
            else if (previous.withdrawn && !next.withdrawn && next.recoveries > previous.recoveries)
                cues.Add($"The serpent recovers ({next.recoveries}/{next.maxRecoveries})");

            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id)) cues.Add(id == next.playerId ? "You are down" : ShortLabel(next.NameOf(id)) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id)) cues.Add(id == next.playerId ? "You are back up" : ShortLabel(next.NameOf(id)) + " is back up");
        }

        /// <summary>
        /// Announces each windup once, keyed by tell id: a crush telegraph for anyone, a lash or flood-spawn strike only when it is
        /// locked on this seat. <paramref name="seen"/> must be cleared when the round or stop generation changes.
        /// </summary>
        public static int FreshWindups(ISet<string> seen, LeviathanArView view, List<string> cues)
        {
            int fresh = 0;
            foreach (var tell in view.tells)
            {
                if (!seen.Add(tell.id)) continue;
                if (tell.kind == "coil-crush")
                {
                    bool here = !string.IsNullOrEmpty(view.nodeId) && tell.nodeId == view.nodeId;
                    cues.Add($"The coil tightens · {NodeLabel(tell.nodeId)} crushes in {Seconds(tell.hitInMs)}s" + (here ? " · MOVE" : ""));
                    fresh++;
                }
                else if (tell.targetId == view.playerId && !string.IsNullOrEmpty(view.playerId))
                {
                    string what = tell.kind == "lash" ? "The serpent lashes at you" : "A flood-spawn lunges at you";
                    cues.Add(view.canSidestep ? what + " · Sidestep now" : what);
                    fresh++;
                }
            }
            return fresh;
        }

        internal static void AddStrings(ISet<string> set, JToken token)
        {
            if (!(token is JArray array)) return;
            foreach (JToken entry in array)
            {
                string value = Str(entry);
                if (!string.IsNullOrWhiteSpace(value) && value == value.Trim()) set.Add(value);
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
    public sealed class LeviathanTapPress
    {
        private LeviathanCommand command;
        private LeviathanArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, LeviathanArView view, LeviathanCommand shown, LeviathanCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, LeviathanArView view, LeviathanCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public LeviathanCommand Release(int pointer, int join, LeviathanArView view, LeviathanCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            LeviathanCommand result = command;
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
    /// The pressed seal or clear. The lease (1500 ms) renews with holdAck every 500 ms while pressed. The finish is sent only when the
    /// host would accept it (see <see cref="LeviathanArLogic.FinishReady"/>) and retried every 500 ms while it is refused early; any
    /// other release or interruption cancels. A finished or host-dropped hold simply ends: nothing stale is ever sent for it.
    /// </summary>
    public sealed class LeviathanHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private LeviathanCommand retryBegin;
        private LeviathanCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;
        public string Kind => kind;

        public void Begin(LeviathanCommand command, LeviathanArView view, float now)
        {
            kind = LeviathanArLogic.HoldKind(command.action);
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

        public LeviathanCommand Step(LeviathanArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsLeviathan || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && retryBegin.action != LeviathanAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(LeviathanArLogic.Begin(view, gated, retry.action)))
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
                // Letting go on the last tick still finishes it; any earlier release or interruption cancels.
                LeviathanCommand done = !interrupted ? LeviathanArLogic.Finish(view) : default;
                var end = done.action != LeviathanAction.None ? done : new LeviathanCommand(LeviathanAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + LeviathanArLogic.AckSeconds;
                return new LeviathanCommand(LeviathanAction.HoldAck, channel);
            }

            LeviathanCommand finish = LeviathanArLogic.Finish(view);
            if (finish.action == LeviathanAction.None || now < nextFinish) return default;
            nextFinish = now + LeviathanArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class LeviathanArPresenter : MonoBehaviour
    {
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 466;

        private readonly LeviathanHoldPress hold = new LeviathanHoldPress();
        private Canvas canvas;
        private Image veil;
        private Text banner;
        private Button sealButton;
        private Button clearButton;
        private Button rescueButton;
        private Button strikeButton;
        private Button dodgeButton;
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private readonly LeviathanTapPress rescuePress = new LeviathanTapPress();
        private readonly LeviathanTapPress strikePress = new LeviathanTapPress();
        private readonly LeviathanTapPress dodgePress = new LeviathanTapPress();
        private LeviathanCommand shownRescue, shownStrike, shownDodge;
        private float strikeAt;
        private float dodgeAt;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private int displayedGeneration;
        private readonly HashSet<string> announcedTells = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private const int Markers = 4; // the three anchors, then the serpent
        private readonly TextMesh[] markers = new TextMesh[Markers];
        private readonly string[] markerNodes = new string[Markers];

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public LeviathanArView CurrentView { get; private set; } = new LeviathanArView();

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
            if (canvas != null && !FrozenPress) canvas.enabled = false;
            HideMarkers();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("LeviathanHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            veil = new GameObject("Leviathan Sanity Veil", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
            veil.transform.SetParent(canvas.transform, false);
            veil.raycastTarget = false;
            veil.color = new Color(0.02f, 0.12f, 0.14f, 0f);
            B4Ui.Anchor(veil.rectTransform, 0, 0, 1, 1);
            banner = B4Ui.MakeText(canvas.transform, "Leviathan Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            sealButton = Button("Seal", font, HauntArHudBands.LeviathanSealBand);
            var sealTouch = sealButton.gameObject.AddComponent<B4HoldButton>();
            sealTouch.PointerPressed += _ => PressHold(LeviathanAction.BeginSeal);
            sealTouch.Released += ReleaseHold;

            clearButton = Button("Clear", font, HauntArHudBands.LeviathanClearBand);
            var clearTouch = clearButton.gameObject.AddComponent<B4HoldButton>();
            clearTouch.PointerPressed += _ => PressHold(LeviathanAction.BeginClear);
            clearTouch.Released += ReleaseHold;

            rescueButton = Button("Revive", font, HauntArHudBands.LeviathanRescueBand);
            BindTap(rescueButton, rescuePress, () => shownRescue,
                () => LeviathanArLogic.Rescue(CurrentView, TapGated), command => Send(command));
            strikeButton = Button("Strike", font, HauntArHudBands.LeviathanStrikeBand);
            BindTap(strikeButton, strikePress, () => shownStrike, StrikeTap, Strike);
            dodgeButton = Button("Sidestep", font, HauntArHudBands.LeviathanDodgeBand);
            BindTap(dodgeButton, dodgePress, () => shownDodge, DodgeTap, Dodge);
        }

        private void BindTap(Button button, LeviathanTapPress press, Func<LeviathanCommand> shown,
            Func<LeviathanCommand> current, Action<LeviathanCommand> send)
        {
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => press.Begin(pointer, joinGeneration, CurrentView, shown(), current());
            touch.PointerClicked += pointer => send(press.Release(pointer, joinGeneration, CurrentView, current()));
            touch.Submitted += () =>
            {
                LeviathanCommand command = current();
                if (shown().Matches(command)) send(command);
            };
        }

        private Button Button(string label, Font font, HudBand band)
        {
            Button button = B4Ui.MakeButton(canvas.transform, label, label, font,
                new Color(0.1f, 0.24f, 0.28f, 0.96f), band.xMin, band.yMin, band.xMax, band.yMax);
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
            // The host owns movement, tracking and the physical dodge window. Keep the touch sidestep and the slash strike.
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
            LeviathanArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool FrozenPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = LeviathanArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsLeviathan || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedTells.Clear();
                strikeAt = dodgeAt = 0;
            }

            cueScratch.Clear();
            LeviathanArLogic.Cues(CurrentView, next, cueScratch);
            LeviathanArLogic.FreshWindups(announcedTells, next, cueScratch);
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            displayedGeneration = next.generation;
            CurrentView = next;
            awaitingBeginSnapshot = false;
            rescuePress.Revalidate(joinGeneration, next, LeviathanArLogic.Rescue(next, TapGated));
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
            if (!CurrentView.IsLeviathan) return;
            if (beginCommandId != null && commandId == beginCommandId &&
                string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (LeviathanArLogic.DropsHold(code)) hold.Reset();
            string text = LeviathanArLogic.ErrorText(code, CurrentView);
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
            CurrentView = new LeviathanArView();
            feedback = null;
            cue = null;
            announcedTells.Clear();
            strikeAt = dodgeAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private LeviathanCommand StrikeTap() => Time.unscaledTime < strikeAt
            ? default : LeviathanArLogic.Combat(CurrentView, TapGated, false);

        private LeviathanCommand DodgeTap() => Time.unscaledTime < dodgeAt
            ? default : LeviathanArLogic.Combat(CurrentView, TapGated, true);

        private void PressHold(LeviathanAction begin)
        {
            if (hold.Active) return;
            LeviathanCommand command = LeviathanArLogic.Begin(CurrentView, InputGated, begin);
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
            LeviathanCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (LeviathanArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(LeviathanCommand command, Action<string> captureCommandId = null)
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

        private void Strike(LeviathanCommand command)
        {
            if (Send(command)) strikeAt = Time.unscaledTime + 1f;
        }

        private void Dodge(LeviathanCommand command)
        {
            if (Send(command)) dodgeAt = Time.unscaledTime + 0.5f;
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsLeviathan && (uiAllowed || FrozenPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            // The veil darkens as this seat's own Sanity falls. It never reads another seat's meter.
            float dread = uiAllowed && view.Play && view.sanity >= 0 ? Mathf.Clamp01((60f - view.sanity) / 60f) * 0.34f : 0f;
            veil.enabled = dread > 0.001f;
            if (veil.enabled) veil.color = new Color(0.02f, 0.12f, 0.14f, dread);
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);
            var band = LeviathanArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : LeviathanArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (view.Play && !safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            string sealLabel = LeviathanArLogic.SealLabel(view, gated || busy, out bool sealEnabled);
            if (busy && hold.Kind == LeviathanArLogic.SealKind) { sealLabel = HoldingLabel(view); sealEnabled = true; }
            SetButton(sealButton, sealLabel, sealEnabled);
            string clearLabel = LeviathanArLogic.Clear(view, gated || busy).action != LeviathanAction.None ? "Clear the door" : null;
            if (busy && hold.Kind == LeviathanArLogic.ClearKind) clearLabel = HoldingLabel(view);
            SetButton(clearButton, clearLabel, true);
            LeviathanCommand rescue = LeviathanArLogic.Rescue(view, gated || busy);
            shownRescue = rescue;
            SetButton(rescueButton, rescue.action == LeviathanAction.CancelRevive ? "Cancel revive" :
                rescue.action == LeviathanAction.Revive ? "Revive " + view.NameOf(rescue.id) : null, true);
            LeviathanCommand strike = LeviathanArLogic.Combat(view, gated || busy, false);
            shownStrike = StrikeTap();
            SetButton(strikeButton, strike.action == LeviathanAction.Strike
                ? (strike.id == LeviathanArLogic.BossId ? "Strike the serpent" : "Strike") : null, Time.unscaledTime >= strikeAt);
            shownDodge = DodgeTap();
            SetButton(dodgeButton, view.incomingMs >= 0 && LeviathanArLogic.Idle(view, gated || busy)
                ? (view.canSidestep ? "Sidestep now" : "Wait to sidestep") : null,
                view.canSidestep && Time.unscaledTime >= dodgeAt);
        }

        private static string HoldingLabel(LeviathanArView view)
        {
            if (view.holdKind == LeviathanArLogic.SealKind)
                return view.Solo ? $"Sealing · {LeviathanArLogic.Seconds(Math.Max(0, view.holdRemainingMs))}s" :
                    $"Sealing · {Math.Min(view.overlapMs, view.sealMs) / 1000}s of {view.sealMs / 1000}s together";
            if (view.holdKind == LeviathanArLogic.ClearKind) return $"Clearing · {LeviathanArLogic.Seconds(Math.Max(0, view.holdRemainingMs))}s";
            return "Starting hold…";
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
            if (!IsShowing || InputGated || !view.Play || !view.able || room == null || !room.IsRoomLocationValid ||
                tracker == null || !tracker.HasAlignment || package?.nodeBindings == null ||
                package.frameId != room.RoomFrameId || camera == null)
            {
                HideMarkers();
                return;
            }

            // Anchors carry their own label; a crush telegraph and a denied door ride the same marker.
            for (int i = 0; i < 3; i++)
            {
                var anchor = i < view.anchors.Count ? view.anchors[i] : null;
                markerNodes[i] = anchor?.nodeId;
                SetMarker(i, anchor != null && anchor.active && view.phase != "R1" ? AnchorLabel(view, anchor) : null, camera, 1.2f);
            }
            markerNodes[3] = view.bossNode;
            SetMarker(3, view.phase == "R3" && view.bossPresent ? (view.withdrawn ? "The Serpent · Withdrawn" : "The Serpent") : null, camera, 1.5f);
        }

        private static string AnchorLabel(LeviathanArView view, LeviathanAnchor anchor)
        {
            if (anchor.sealed_) return "Seal · SET";
            if (anchor.denied) return "CRUSHED · clear from next door";
            if (anchor.crushInMs >= 0) return $"CRUSH in {LeviathanArLogic.Seconds(anchor.crushInMs)}s";
            if (!string.IsNullOrEmpty(anchor.holderId)) return "Seal · " + view.NameOf(anchor.holderId);
            return view.sealsOpen ? "Seal · OPEN" : "Seal · locked";
        }

        private void SetMarker(int index, string label, Camera camera, float height)
        {
            Vector3 position = default;
            bool located = markerNodes[index] != null && TryLocate(markerNodes[index], out position);
            if (label == null || !located)
            {
                if (markers[index] != null) markers[index].gameObject.SetActive(false);
                return;
            }

            if (markers[index] == null)
            {
                var marker = new GameObject("Leviathan Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = new Color(0.8f, 0.96f, 0.95f);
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
