using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    public enum LloronaAction
    {
        None, PickupItem, DropItem, Strike, Sidestep, Revive, CancelRevive,
        BeginCircle, FinishCircle, PresentKeepsake, SpeakTrueName, BeginLight, FinishLight, HoldAck, Cancel
    }

    /// <summary>One phone verb. <c>id</c> is the item, target or channel; <c>attemptId</c> binds a ritual step to its attempt.</summary>
    public readonly struct LloronaCommand
    {
        public readonly LloronaAction action;
        public readonly string id;
        public readonly string attemptId;

        public LloronaCommand(LloronaAction action, string id = null, string attemptId = null)
        {
            this.action = action;
            this.id = id;
            this.attemptId = attemptId;
        }

        public bool Matches(LloronaCommand other) => action != LloronaAction.None &&
            action == other.action && id == other.id && attemptId == other.attemptId;

        public JObject ToWire()
        {
            if (action == LloronaAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            switch (action)
            {
                case LloronaAction.PickupItem:
                case LloronaAction.DropItem:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["itemId"] = id;
                    break;
                case LloronaAction.Strike:
                case LloronaAction.Revive:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["targetId"] = id;
                    break;
                case LloronaAction.HoldAck:
                case LloronaAction.Cancel:
                case LloronaAction.FinishCircle:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["channelId"] = id;
                    break;
                case LloronaAction.PresentKeepsake:
                case LloronaAction.SpeakTrueName:
                case LloronaAction.BeginLight:
                    // A tap carries the attempt it was shown for. The name itself is never typed, spoken into the phone or sent.
                    if (string.IsNullOrWhiteSpace(attemptId)) return null;
                    wire["attemptId"] = attemptId;
                    break;
                case LloronaAction.FinishLight:
                    if (string.IsNullOrWhiteSpace(id) || string.IsNullOrWhiteSpace(attemptId)) return null;
                    wire["attemptId"] = attemptId;
                    wire["channelId"] = id;
                    break;
            }
            return wire;
        }
    }

    /// <summary>One private whisper from <c>you.lies</c>. Only ever shown to this seat and never labelled as untrue.</summary>
    public sealed class LloronaWhisper
    {
        public string id;
        public string kind;
        public string nodeId;
        public string playerId;
        public string label;
        public int remainingMs;
    }

    public sealed class LloronaArView
    {
        public bool IsLlorona { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public bool soloHard;
        public int hp = -1;
        public int sanity = -1;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs = -1;

        public string stage;
        public string step = "idle";
        public string attemptId;
        public string callerId;
        public int creditMs;
        public int durationMs = 5000;
        public int intensity;
        public int verse;
        public int verses;
        public int surge;
        public bool grasp;
        public string circleNode = "hall";
        public string mirrorNode = "spine";
        public int circleRequired;
        public bool circleComplete;
        public int readyInMs;
        public int circleReadyInMs;
        public string keepsakeItem = "keepsake-1";
        public string keepsakeNode;
        public bool keepsakeCarried;
        public readonly HashSet<string> circleHolders = new HashSet<string>(StringComparer.Ordinal);
        public bool iAmCaller;
        public bool iAmCircle;

        public string ghostNode = "mouth";
        public bool suppressed;
        public int suppressedRemainingMs;
        public int recoveries;
        public bool banished;
        public string outcome;

        public int incomingMs = -1;
        public bool canSidestep;
        public readonly List<string> incomingIds = new List<string>();
        public int wave;
        public int roundRemainingMs = -1;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;
        public string strikeTarget;

        internal readonly SortedSet<string> inventory = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> nearbyItems = new SortedSet<string>(StringComparer.Ordinal);
        public readonly List<LloronaWhisper> whispers = new List<LloronaWhisper>();
        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Carrying => inventory.Contains(keepsakeItem);
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
    }

    public static class LloronaArLogic
    {
        public const string ScenarioId = "H4-01.seance-banish";
        public const float AckSeconds = 0.5f;
        public const string CircleKind = "llorona-circle";
        public const string LightKind = "llorona-light";
        public const int MaxWhispers = 3;

        public static LloronaArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new LloronaArView();
            return Parse(snapshot);
        }

        public static LloronaArView Parse(JObject snapshot)
        {
            var view = new LloronaArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsLlorona = true;
            var self = snapshot["you"] as JObject;
            var ghost = snapshot["llorona"] as JObject;
            var rite = haunt?["ritual"] as JObject;
            var circle = rite?["circle"] as JObject;
            var keepsake = rite?["keepsake"] as JObject;
            var hold = self?["hold"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.soloHard = Bool(haunt, "soloHard");
            view.hp = Int(self, "hp", -1);
            view.sanity = Int(self, "sanity", -1);
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            // Self-only bag. The public roster and every other seat's view carry none.
            if (self?["inventory"] is JArray inventory)
            {
                AddStrings(view.inventory, inventory);
                AddStrings(view.nearbyItems, self["nearbyItems"]);
                view.nearbyItems.ExceptWith(view.inventory);
            }

            view.stage = Str(rite, "stage");
            view.step = Str(rite, "step") ?? "idle";
            view.attemptId = Str(rite, "attemptId");
            view.callerId = Str(rite, "callerId");
            view.creditMs = Int(rite, "creditMs");
            view.durationMs = Math.Max(1, Int(rite, "durationMs", 5000));
            view.intensity = Int(rite, "intensity");
            view.verse = Int(rite, "verse");
            view.verses = Int(rite, "stages");
            view.surge = Int(rite, "surge");
            view.circleNode = Str(circle, "nodeId") ?? view.circleNode;
            view.mirrorNode = Str(rite, "mirrorNodeId") ?? view.mirrorNode;
            view.circleRequired = Int(circle, "required");
            view.circleComplete = Bool(circle, "complete");
            view.readyInMs = Int(self, "readyInMs");
            view.circleReadyInMs = Int(circle, "readyInMs");
            AddStrings(view.circleHolders, circle?["holderIds"]);
            view.keepsakeItem = Str(keepsake, "itemId") ?? view.keepsakeItem;
            view.keepsakeNode = Str(keepsake, "nodeId");
            view.keepsakeCarried = Bool(keepsake, "carried");

            view.ghostNode = Str(ghost, "nodeId") ?? view.ghostNode;
            view.suppressed = Bool(ghost, "suppressed");
            view.suppressedRemainingMs = Int(ghost, "suppressedRemainingMs");
            view.recoveries = Int(ghost, "recoveries");
            view.banished = Bool(ghost, "banished");
            view.outcome = Str(ghost, "outcome");
            view.roundRemainingMs = Int(haunt?["round"] as JObject, "remainingMs", -1);
            view.wave = Int(haunt?["wave"] as JObject, "index");

            var roster = snapshot["players"] as JArray;
            if (roster != null)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.names[id] = Str(player, "name");
                    if (id != view.playerId) continue;
                    if (player["roles"] is JArray roles)
                        foreach (JToken role in roles)
                        {
                            if (Str(role) == "caller") view.iAmCaller = true;
                            if (Str(role) == "circle") view.iAmCircle = true;
                        }
                }
            view.iAmCaller |= view.callerId != null && view.callerId == view.playerId && view.step != "idle";
            view.iAmCircle |= view.playerId != null && view.circleHolders.Contains(view.playerId);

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
                        view.grasp = Str(attack, "creatureId") == "llorona";
                    }
                    if (remaining > 0 && remaining <= 500) view.canSidestep = true;
                }

            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                {
                    string target = Str(revive, "targetId");
                    if (view.playerId == null || Str(revive, "reviverId") != view.playerId) continue;
                    view.reviving = true;
                    view.activeReviveTarget = target;
                    view.reviveRemainingMs = Int(revive, "remainingMs");
                }

            var adjacent = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) adjacent.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId) AddStrings(adjacent, node["connections"]);
            if (roster != null)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id) || id == view.playerId || !Bool(player, "connected")) continue;
                    if (view.reviveTarget == null && Bool(player, "downed") && adjacent.Contains(Str(player, "nodeId")))
                        view.reviveTarget = id;
                }

            var surging = new HashSet<string>(StringComparer.Ordinal);
            if (haunt?["enemies"] is JArray enemies)
                foreach (JObject enemy in enemies.Children<JObject>())
                    if (Bool(enemy, "surge")) surging.Add(Str(enemy, "id"));

            if (haunt?["strikeTargets"] is JArray targets)
                foreach (JToken target in targets)
                {
                    string id = Str(target);
                    if (string.IsNullOrEmpty(id)) continue;
                    if (id == "llorona")
                    {
                        if (view.strikeTarget == null && view.phase == "R3" && !view.suppressed) view.strikeTarget = id;
                        continue;
                    }
                    if (view.strikeTarget == null || view.strikeTarget == "llorona") view.strikeTarget = id;
                    if (!surging.Contains(id)) continue;
                    view.strikeTarget = id;
                    break;
                }

            // Lies live ONLY in this seat's own you.lies. Nothing public, per-player or director-side is ever read.
            if (self?["lies"] is JArray lies)
            {
                var seen = new HashSet<string>(StringComparer.Ordinal);
                foreach (JObject lie in lies.Children<JObject>())
                {
                    string id = Str(lie, "id");
                    string kind = Str(lie, "kind");
                    if (string.IsNullOrWhiteSpace(id) || !seen.Add(id) || !IsKind(kind)) continue;
                    int remaining = Int(lie, "remainingMs", -1);
                    if (remaining <= 0) continue;
                    view.whispers.Add(new LloronaWhisper
                    {
                        id = id, kind = kind, nodeId = Str(lie, "claimNodeId"), playerId = Str(lie, "claimPlayerId"),
                        label = Str(lie, "label"), remainingMs = remaining
                    });
                    if (view.whispers.Count >= MaxWhispers) break;
                }
            }
            return view;
        }

        private static bool IsKind(string kind) => kind == "fake-voice" || kind == "fake-knock" || kind == "false-name";

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) =>
            required && active && !roomValid;

        public static bool CanAct(LloronaArView view, bool gated) =>
            view.IsLlorona && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(LloronaArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        public static LloronaCommand Item(LloronaArView view, bool gated, bool pickup)
        {
            if (gated || !view.IsLlorona || !view.able || view.hostPaused || view.reviving ||
                !string.IsNullOrEmpty(view.holdId) || string.IsNullOrWhiteSpace(view.nodeId) ||
                !(view.Play || view.phase == "PREP" || view.phase == "BREATHER_1" || view.phase == "BREATHER_2"))
                return default;
            // The keepsake is only in play in R3; before that the host answers every pickup ITEM_UNAVAILABLE.
            if (pickup && (view.phase != "R3" || view.inventory.Count >= 1)) return default;
            string id = (pickup ? view.nearbyItems : view.inventory).Min;
            return id == null ? default : new LloronaCommand(pickup ? LloronaAction.PickupItem : LloronaAction.DropItem, id);
        }

        public static HudBand ItemBand(bool playing, bool pickup)
        {
            // Beside rescue and below Strike in play. The usual action row stays clear of the breather shop.
            var band = playing ? new HudBand(0.51f, 0.442f, 0.97f, 0.482f) : HauntArHudBands.ActionBand;
            float mid = (band.xMin + band.xMax) * 0.5f;
            if (pickup) band.xMax = mid - 0.005f;
            else band.xMin = mid + 0.005f;
            return band;
        }

        /// <summary>Present the keepsake, then tap once after saying the name aloud. Both bind to the attempt on screen.</summary>
        public static LloronaCommand Ritual(LloronaArView view, bool gated)
        {
            if (!Idle(view, gated) || view.phase != "R3" || string.IsNullOrEmpty(view.attemptId) ||
                view.nodeId != view.mirrorNode) return default;
            if (view.step == "idle" && view.Carrying)
                return new LloronaCommand(LloronaAction.PresentKeepsake, attemptId: view.attemptId);
            if (view.step == "present" && view.callerId == view.playerId)
                return new LloronaCommand(LloronaAction.SpeakTrueName, attemptId: view.attemptId);
            return default;
        }

        public static bool MatchesRitual(LloronaCommand armed, LloronaArView current, bool gated)
        {
            var action = Ritual(current, gated);
            return armed.action != LloronaAction.None && armed.Matches(action);
        }

        /// <summary>The only holds: the circle at the hall, and the caller's light at the mirror.</summary>
        public static LloronaCommand Objective(LloronaArView view, bool gated)
        {
            if (!Idle(view, gated)) return default;
            if (view.phase == "R3" && view.step == "named" && view.callerId == view.playerId &&
                view.nodeId == view.mirrorNode && view.circleComplete && view.surge <= 0 &&
                !(view.soloHard && view.sanity == 0) && !string.IsNullOrEmpty(view.attemptId))
                return new LloronaCommand(LloronaAction.BeginLight, attemptId: view.attemptId);
            // Solo has no circle (NOT_REQUIRED). The caller is never a circle holder.
            if ((view.phase == "R2" || view.phase == "R3") && view.circleRequired > 0 && !view.iAmCaller &&
                view.nodeId == view.circleNode && !view.iAmCircle && !(view.phase == "R3" && view.sanity == 0))
                return new LloronaCommand(LloronaAction.BeginCircle);
            return default;
        }

        public static LloronaCommand Rescue(LloronaArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new LloronaCommand(LloronaAction.CancelRevive, view.activeReviveTarget);
            return Idle(view, gated) && view.reviveTarget != null
                ? new LloronaCommand(LloronaAction.Revive, view.reviveTarget) : default;
        }

        public static LloronaCommand Combat(LloronaArView view, bool gated, bool dodge)
        {
            if (!Idle(view, gated)) return default;
            if (dodge) return view.canSidestep ? new LloronaCommand(LloronaAction.Sidestep) : default;
            return view.strikeTarget != null ? new LloronaCommand(LloronaAction.Strike, view.strikeTarget) : default;
        }

        internal static string HoldKind(LloronaAction begin)
        {
            switch (begin)
            {
                case LloronaAction.BeginCircle: return CircleKind;
                case LloronaAction.BeginLight: return LightKind;
                default: return null;
            }
        }

        /// <summary>Light finish: only the credited, still-complete circle, and only for the pressed hold and attempt.</summary>
        public static LloronaCommand Finish(LloronaArView view)
        {
            if (!CanAct(view, false) || string.IsNullOrEmpty(view.holdId) || view.holdKind != LightKind) return default;
            return view.step == "light" && view.callerId == view.playerId && view.circleComplete &&
                view.creditMs >= view.durationMs && !string.IsNullOrEmpty(view.attemptId)
                ? new LloronaCommand(LloronaAction.FinishLight, view.holdId, view.attemptId) : default;
        }

        /// <summary>Hold the phone and hands steady. The host reads stillness from the normal pose stream, never from a phone claim.</summary>
        public static bool NeedsStillness(LloronaArView view) =>
            view.IsLlorona && (view.holdKind == CircleKind || view.holdKind == LightKind);

        public static HudBand StatusBand(LloronaArView view, float safeTop, bool safety)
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

        /// <summary>
        /// How a private whisper reads. It is staged exactly like a real voice or knock at the claimed node. Nothing here,
        /// and nothing in the status, says which whispers are true: the public roster is the only truth.
        /// </summary>
        public static string WhisperText(LloronaArView view, LloronaWhisper whisper)
        {
            string at = ShortLabel(NodeLabel(whisper.nodeId));
            switch (whisper.kind)
            {
                case "fake-voice":
                    return whisper.playerId != null
                        ? $"{ShortLabel(view.NameOf(whisper.playerId))} calls from {at}"
                        : $"A voice calls from {at}";
                case "fake-knock":
                    return $"A knock at {at}";
                default:
                    return string.IsNullOrEmpty(whisper.label) ? $"A name is whispered at {at}" : $"“{ShortLabel(whisper.label)}” is whispered at {at}";
            }
        }

        public static string Status(LloronaArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "SHE IS LAID TO REST";
            if (view.phase == "FAILED") return "HAUNT FAILED";
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: clear the shadows. Circle practice opens at " + NodeLabel(view.circleNode);
                if (view.phase == "BREATHER_2") return "Next: carry the keepsake to " + NodeLabel(view.mirrorNode) + ", speak her name, hold the light";
                return "THE SEANCE" + (view.soloHard ? " · Solo: hard" : "") + "\nTrust the roster, not the whispers";
            }

            string status = view.phase == "R1" ? "STAGE 1 · Contact · Clear the shadows" :
                view.phase == "R2" ? $"STAGE 2 · Wave {Math.Max(1, view.wave)}/2 · Circle practice at {NodeLabel(view.circleNode)}" :
                "STAGE 3 · Banish";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.phase == "R3" && view.sanity >= 0) status += $" · Sanity {view.sanity}";
            if (view.phase == "R3") status += "\n" + VerseLine(view) + RiteLine(view);
            else if (view.phase == "R2" && view.circleRequired > 0) status += $"\nCircle {view.circleHolders.Count}/{view.circleRequired}";
            if (view.phase == "R3" && view.suppressed)
                status += $" · She is quiet {Seconds(view.suppressedRemainingMs)}s";
            else if (view.phase == "R3" && view.recoveries > 0)
                status += $" · She has recovered {view.recoveries}/3";
            if (NeedsStillness(view)) status += "\nKeep your hands and phone still";
            if (view.incomingMs >= 0)
                status += (view.grasp ? "\nHER GRASP" : "\nSHADOW ATTACK") + (view.canSidestep ? " · Sidestep now" : " · Incoming");
            if (view.reviving) status += $"\nReviving · {Seconds(view.reviveRemainingMs)}s";
            foreach (var whisper in view.whispers) status += "\n" + WhisperText(view, whisper);
            return status;
        }

        /// <summary>The held button's text. A re-pressed circle does not count until readyInMs runs out.</summary>
        public static string HoldingLabel(LloronaArView view) =>
            view.holdKind == LightKind ? $"Light {Math.Min(view.creditMs, view.durationMs)}/{view.durationMs} · Keep still" :
            view.holdKind != CircleKind ? "Starting hold…" :
            view.readyInMs > 0 ? $"Hold steady, {Seconds(view.readyInMs)} s" : "Holding the circle · Keep still";

        /// <summary>Which verse of the rite, and what is holding it back.</summary>
        private static string VerseLine(LloronaArView view)
        {
            if (view.verses <= 0 || view.banished) return "";
            string line = $"Verse {view.verse} of {view.verses}";
            if (view.surge > 0) line += $" · SURGE: kill {view.surge} before the light";
            if (view.sanity == 0) line += "\nSanity broken · wait, without holding, for it to return";
            return line + "\n";
        }

        private static string RiteLine(LloronaArView view)
        {
            if (view.banished) return "Banished";
            string circle = view.circleRequired > 0 ? $" · Circle {view.circleHolders.Count}/{view.circleRequired}" : " · No circle: the light is the circle";
            switch (view.step)
            {
                case "present":
                    return view.callerId == view.playerId
                        ? "Say her true name aloud, then tap" + circle
                        : $"{ShortLabel(view.NameOf(view.callerId))} presented the keepsake" + circle;
                case "named":
                    return view.callerId == view.playerId
                        ? (view.surge > 0 ? "The surge blocks the light" : view.circleReadyInMs > 0 ? $"Circle forming, {Seconds(view.circleReadyInMs)} s" :
                            view.circleComplete ? "Hold the light at the mirror" :
                            "Wait for the circle at " + NodeLabel(view.circleNode)) + circle
                        : $"Hold the circle at {NodeLabel(view.circleNode)}" + circle;
                case "light":
                    return $"LIGHT {Math.Min(view.creditMs, view.durationMs)}/{view.durationMs} ms" + circle;
                default:
                    if (view.keepsakeCarried)
                        return (view.Carrying ? "Carry the keepsake to " + NodeLabel(view.mirrorNode) :
                            "A teammate carries the keepsake") + (view.intensity > 0 ? $" · She grows stronger ({view.intensity})" : "");
                    return "Fetch the keepsake at " + NodeLabel(view.keepsakeNode) + (view.intensity > 0 ? $" · She grows stronger ({view.intensity})" : "");
            }
        }

        /// <summary>
        /// Host cues the phone can derive from consecutive own-seat snapshots: GHOST_WHISPERS, KEEPSAKE_PRESENTED,
        /// TRUE_NAME_SPOKEN, light-started, STAGE_RESET, RITE_ABANDONED, llorona-suppressed / recovered, LLORONA_BANISHED.
        /// Only transitions inside the same seat, generation and round yield a cue, so a replayed frame never repeats one.
        /// </summary>
        public static void Cues(LloronaArView previous, LloronaArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsLlorona || !next.IsLlorona ||
                previous.playerId != next.playerId || previous.generation != next.generation || previous.phase != next.phase)
                return;
            var heard = new HashSet<string>(StringComparer.Ordinal);
            foreach (var whisper in previous.whispers) heard.Add(whisper.id);
            foreach (var whisper in next.whispers)
                if (!heard.Contains(whisper.id)) { cues.Add("She whispers…"); break; }
            // A finished verse also moves the attempt back to idle: it is progress, never an abandonment.
            if (next.verse > previous.verse && previous.verse > 0)
                cues.Add($"Verse {previous.verse} done · verse {next.verse} of {next.verses} · a surge rises");
            else if (previous.attemptId != next.attemptId && previous.step != "idle" && next.step == "idle")
                cues.Add(next.intensity > previous.intensity ? "The rite breaks · she grows stronger" : "The rite is abandoned · fetch the keepsake again");
            else if (previous.step != next.step)
            {
                if (next.step == "present") cues.Add("Keepsake presented");
                else if (next.step == "named") cues.Add(previous.step == "light" ? "The light falters" : "Her true name is spoken");
                else if (next.step == "light") cues.Add("The light holds");
                else if (previous.step == "light" && next.intensity > previous.intensity) cues.Add("The rite breaks · she grows stronger");
            }
            else if (next.intensity > previous.intensity) cues.Add("She grows stronger");
            if (next.verse > 0 && next.verse < previous.verse) cues.Add($"Back to verse {next.verse} of {next.verses}");
            if (next.phase == "R3" && previous.sanity > 0 && next.sanity == 0) cues.Add("Your Sanity breaks");
            if (!previous.suppressed && next.suppressed) cues.Add("She falters");
            if (previous.suppressed && !next.suppressed && next.recoveries > previous.recoveries)
                cues.Add($"She recovers ({next.recoveries}/3)");
            if (!previous.banished && next.banished) cues.Add("LLORONA BANISHED");
        }

        /// <summary>The line shown for a host rejection.</summary>
        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "STALE_ATTEMPT": return "The rite changed. Check the current step.";
                case "RITUAL_BLOCKED":
                    return "The light cannot go on yet. Kill every surge shadow, keep the circle whole and your Sanity above 0.";
                case "SANITY_BROKEN":
                    return "Too shaken to hold the circle. Wait without holding until your Sanity returns.";
                case "ITEM_UNAVAILABLE": return "Nothing to take or drop here.";
                case "NOT_REQUIRED": return "No circle is needed. The light is the circle.";
                case "LLORONA_SUPPRESSED": return "She is quiet. Wait for her to return.";
                case "COOLDOWN": return "Strike is cooling down.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "HOLD_INTERRUPTED":
                case "NO_ACTIVE_HOLD":
                case "STALE_CHANNEL": return "Hold interrupted. Press again when ready.";
                case "ALREADY_REVIVING": return "A teammate is already doing that.";
                default: return null;
            }
        }

        /// <summary>Counts shadow attacks aimed at this seat that were not seen before, so each windup is announced once.</summary>
        public static int FreshAttacks(ISet<string> seen, LloronaArView view)
        {
            int fresh = 0;
            foreach (string id in view.incomingIds) if (seen.Add(id)) fresh++;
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
    public sealed class LloronaTapPress
    {
        private LloronaCommand command;
        private LloronaArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, LloronaArView view, LloronaCommand shown, LloronaCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, LloronaArView view, LloronaCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || pressedView.attemptId != view.attemptId ||
                !command.Matches(current))) Reset();
        }

        public LloronaCommand Release(int pointer, int join, LloronaArView view, LloronaCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            LloronaCommand result = command;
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
    /// The pressed circle or light. Leases renew with holdAck every 500 ms while pressed. A clean circle release finishes it,
    /// every other release or interruption cancels it. The light is finished only when the host reports full credit.
    /// </summary>
    public sealed class LloronaHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private string attempt;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private LloronaCommand retryBegin;
        private LloronaCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;

        public void Begin(LloronaCommand command, LloronaArView view, float now)
        {
            kind = LloronaArLogic.HoldKind(command.action);
            begin = command;
            retryBegin = default;
            node = view.nodeId;
            phase = view.phase;
            attempt = view.attemptId;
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

        public LloronaCommand Step(LloronaArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop, round or (for the light) attempt is a different hold: the host already dropped this one.
            if (!view.IsLlorona || generation != view.generation || phase != view.phase ||
                (kind == LloronaArLogic.LightKind && attempt != view.attemptId))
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
                    if (!frozen && visible && retryBegin.action != LloronaAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(LloronaArLogic.Objective(view, gated)))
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
                bool cleanCircle = !interrupted && kind == LloronaArLogic.CircleKind;
                var end = new LloronaCommand(cleanCircle ? LloronaAction.FinishCircle : LloronaAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + LloronaArLogic.AckSeconds;
                return new LloronaCommand(LloronaAction.HoldAck, channel);
            }

            LloronaCommand finish = LloronaArLogic.Finish(view);
            if (finish.action == LloronaAction.None || now < nextFinish) return default;
            nextFinish = now + LloronaArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class LloronaArPresenter : MonoBehaviour
    {
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 465;

        private readonly LloronaHoldPress hold = new LloronaHoldPress();
        private Canvas canvas;
        private Image veil;
        private Text banner;
        private Button ritualButton;
        private Button objectiveButton;
        private Button rescueButton;
        private Button strikeButton;
        private Button dodgeButton;
        private Button pickupButton, dropButton;
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private readonly LloronaTapPress ritualPress = new LloronaTapPress();
        private readonly LloronaTapPress rescuePress = new LloronaTapPress();
        private readonly LloronaTapPress strikePress = new LloronaTapPress();
        private readonly LloronaTapPress dodgePress = new LloronaTapPress();
        private LloronaCommand shownRitual, shownRescue, shownStrike, shownDodge;
        private float strikeAt;
        private float dodgeAt;
        private float ritualAt;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private int displayedGeneration;
        private readonly HashSet<string> announcedAttacks = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private const int FixedMarkers = 4;
        private readonly TextMesh[] markers = new TextMesh[FixedMarkers + LloronaArLogic.MaxWhispers];
        private readonly string[] markerNodes = new string[FixedMarkers + LloronaArLogic.MaxWhispers];

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public LloronaArView CurrentView { get; private set; } = new LloronaArView();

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
            canvas = B4Ui.MakeCanvas("LloronaHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            veil = new GameObject("Llorona Sanity Veil", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
            veil.transform.SetParent(canvas.transform, false);
            veil.raycastTarget = false;
            veil.color = new Color(0.05f, 0.08f, 0.2f, 0f);
            B4Ui.Anchor(veil.rectTransform, 0, 0, 1, 1);
            banner = B4Ui.MakeText(canvas.transform, "Llorona Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            ritualButton = Button("Ritual", font, HauntArHudBands.LloronaRitualBand);
            BindTap(ritualButton, ritualPress, () => shownRitual, RitualTap, Ritual);

            objectiveButton = Button("Hold Objective", font, HauntArHudBands.LloronaHoldBand);
            var objectiveTouch = objectiveButton.gameObject.AddComponent<B4HoldButton>();
            objectiveTouch.PointerPressed += _ => PressHold();
            objectiveTouch.Released += ReleaseHold;

            rescueButton = Button("Revive", font, HauntArHudBands.LloronaRescueBand);
            BindTap(rescueButton, rescuePress, () => shownRescue,
                () => LloronaArLogic.Rescue(CurrentView, TapGated), command => Send(command));
            strikeButton = Button("Strike", font, HauntArHudBands.LloronaStrikeBand);
            BindTap(strikeButton, strikePress, () => shownStrike, StrikeTap, Strike);
            dodgeButton = Button("Sidestep", font, HauntArHudBands.LloronaDodgeBand);
            BindTap(dodgeButton, dodgePress, () => shownDodge, DodgeTap, Dodge);
            pickupButton = ItemButton(font, true);
            dropButton = ItemButton(font, false);
        }

        private void BindTap(Button button, LloronaTapPress press, Func<LloronaCommand> shown,
            Func<LloronaCommand> current, Action<LloronaCommand> send)
        {
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => press.Begin(pointer, joinGeneration, CurrentView, shown(), current());
            touch.PointerClicked += pointer => send(press.Release(pointer, joinGeneration, CurrentView, current()));
            touch.Submitted += () =>
            {
                LloronaCommand command = current();
                if (shown().Matches(command)) send(command);
            };
        }

        private Button Button(string label, Font font, HudBand band)
        {
            Button button = B4Ui.MakeButton(canvas.transform, label, label, font,
                new Color(0.16f, 0.2f, 0.34f, 0.96f), band.xMin, band.yMin, band.xMax, band.yMax);
            var text = button.GetComponentInChildren<Text>(true);
            text.supportRichText = false;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = 14;
            text.resizeTextMaxSize = 24;
            return button;
        }

        private bool ItemsGated => InputGated || hold.Active || !Application.isFocused;

        private Button ItemButton(Font font, bool pickup)
        {
            var button = Button(pickup ? "Take keepsake" : "Drop keepsake", font, new HudBand(0, 0, 0, 0));
            // Act on press so releasing over a changed bag or a new session can never pick a different item.
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            void Tap() => Send(LloronaArLogic.Item(CurrentView, ItemsGated, pickup));
            touch.PointerPressed += _ => Tap();
            touch.Submitted += Tap;
            return button;
        }

        private void RefreshItem(Button button, bool pickup)
        {
            var command = LloronaArLogic.Item(CurrentView, ItemsGated, pickup);
            button.gameObject.SetActive(command.action != LloronaAction.None);
            if (command.action == LloronaAction.None) return;
            var band = LloronaArLogic.ItemBand(CurrentView.Play, pickup);
            B4Ui.Anchor((RectTransform)button.transform, band.xMin, band.yMin, band.xMax, band.yMax);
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
            // The host derives motion, stillness and physical dodges from pose samples. Keep the touch sidestep.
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
            LloronaArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool FrozenPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = LloronaArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsLlorona || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.attemptId != CurrentView.attemptId || next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                strikeAt = dodgeAt = ritualAt = 0;
            }

            cueScratch.Clear();
            LloronaArLogic.Cues(CurrentView, next, cueScratch);
            if (LloronaArLogic.FreshAttacks(announcedAttacks, next) > 0)
                cueScratch.Add(next.grasp ? "Her grasp reaches for you" :
                    next.canSidestep ? "A shadow lunges · Sidestep now" : "A shadow winds up at you");
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            displayedGeneration = next.generation;
            CurrentView = next;
            awaitingBeginSnapshot = false;
            ritualPress.Revalidate(joinGeneration, next, RitualTap());
            rescuePress.Revalidate(joinGeneration, next, LloronaArLogic.Rescue(next, TapGated));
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
            if (!CurrentView.IsLlorona) return;
            if (beginCommandId != null && commandId == beginCommandId &&
                string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            string text = LloronaArLogic.ErrorText(code);
            if (text == null) return;
            feedback = text;
            feedbackUntil = Time.unscaledTime + 2f;
        }

        private void Disarm()
        {
            ritualPress.Reset();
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
            CurrentView = new LloronaArView();
            feedback = null;
            cue = null;
            announcedAttacks.Clear();
            strikeAt = dodgeAt = ritualAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void Ritual(LloronaCommand command)
        {
            if (Send(command)) ritualAt = Time.unscaledTime + 0.4f;
        }

        private LloronaCommand RitualTap() => Time.unscaledTime < ritualAt
            ? default : LloronaArLogic.Ritual(CurrentView, TapGated);

        private LloronaCommand StrikeTap() => Time.unscaledTime < strikeAt
            ? default : LloronaArLogic.Combat(CurrentView, TapGated, false);

        private LloronaCommand DodgeTap() => Time.unscaledTime < dodgeAt
            ? default : LloronaArLogic.Combat(CurrentView, TapGated, true);

        private void PressHold()
        {
            if (hold.Active) return;
            LloronaCommand command = LloronaArLogic.Objective(CurrentView, InputGated);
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
            LloronaCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (LloronaArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(LloronaCommand command, Action<string> captureCommandId = null)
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

        private void Strike(LloronaCommand command)
        {
            if (Send(command)) strikeAt = Time.unscaledTime + 1f;
        }

        private void Dodge(LloronaCommand command)
        {
            if (Send(command)) dodgeAt = Time.unscaledTime + 0.5f;
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsLlorona && (uiAllowed || FrozenPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            // The veil darkens as this seat's own Sanity falls. It never reads another seat's meter.
            float dread = uiAllowed && view.Play && view.sanity >= 0 ? Mathf.Clamp01((60f - view.sanity) / 60f) * 0.34f : 0f;
            veil.enabled = dread > 0.001f;
            if (veil.enabled) veil.color = new Color(0.05f, 0.08f, 0.2f, dread);
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);
            var band = LloronaArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : LloronaArLogic.Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (view.Play && !safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            shownRitual = RitualTap();
            SetButton(ritualButton, RitualLabel(shownRitual.action), shownRitual.action != LloronaAction.None);
            LloronaCommand objective = LloronaArLogic.Objective(view, gated || busy);
            string holdLabel = ObjectiveLabel(objective.action);
            if (busy) holdLabel = LloronaArLogic.HoldingLabel(view);
            SetButton(objectiveButton, holdLabel, true);
            LloronaCommand rescue = LloronaArLogic.Rescue(view, gated || busy);
            shownRescue = rescue;
            SetButton(rescueButton, rescue.action == LloronaAction.CancelRevive ? "Cancel revive" :
                rescue.action == LloronaAction.Revive ? "Revive " + view.NameOf(rescue.id) : null, true);
            LloronaCommand strike = LloronaArLogic.Combat(view, gated || busy, false);
            shownStrike = StrikeTap();
            SetButton(strikeButton, strike.action == LloronaAction.Strike
                ? (strike.id == "llorona" ? "Strike her" : "Strike") : null, Time.unscaledTime >= strikeAt);
            shownDodge = DodgeTap();
            SetButton(dodgeButton, view.incomingMs >= 0 && LloronaArLogic.Idle(view, gated || busy)
                ? (view.canSidestep ? "Sidestep now" : "Wait to sidestep") : null,
                view.canSidestep && Time.unscaledTime >= dodgeAt);
            RefreshItem(pickupButton, true);
            RefreshItem(dropButton, false);
        }

        private static string RitualLabel(LloronaAction action)
        {
            switch (action)
            {
                case LloronaAction.PresentKeepsake: return "Present the keepsake";
                case LloronaAction.SpeakTrueName: return "I said her true name";
                default: return null;
            }
        }

        private static string ObjectiveLabel(LloronaAction action)
        {
            switch (action)
            {
                case LloronaAction.BeginCircle: return "Hold the circle";
                case LloronaAction.BeginLight: return "Hold the light";
                default: return null;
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
            if (!IsShowing || InputGated || !view.Play || !view.able || room == null || !room.IsRoomLocationValid ||
                tracker == null || !tracker.HasAlignment || package?.nodeBindings == null ||
                package.frameId != room.RoomFrameId || camera == null)
            {
                HideMarkers();
                return;
            }

            bool circleOpen = view.circleRequired > 0 && (view.phase == "R2" || view.phase == "R3");
            markerNodes[0] = view.circleNode;
            SetMarker(0, circleOpen ? $"Circle {view.circleHolders.Count}/{view.circleRequired}" : null, camera, 1.2f);
            markerNodes[1] = view.mirrorNode;
            SetMarker(1, view.phase == "R3" ? MirrorLabel(view) : null, camera, 1.2f);
            markerNodes[2] = view.keepsakeNode;
            SetMarker(2, view.phase == "R3" && !view.keepsakeCarried && view.keepsakeNode != null ? "Keepsake" : null, camera, 0.8f);
            markerNodes[3] = view.ghostNode;
            SetMarker(3, view.phase == "R3" ? (view.suppressed ? "The Weeping Woman · Quiet" : "The Weeping Woman") : null, camera, 1.35f);
            MonsterBody.Under(markers[3], "llorona", "The Weeping Woman", 1.35f, camera);
            // Whispers are staged at the node they claim, exactly like a real voice or knock.
            for (int i = 0; i < LloronaArLogic.MaxWhispers; i++)
            {
                var whisper = i < view.whispers.Count ? view.whispers[i] : null;
                markerNodes[FixedMarkers + i] = whisper?.nodeId;
                SetMarker(FixedMarkers + i, whisper == null || whisper.nodeId == null ? null : WhisperGlyph(view, whisper), camera, 1.55f);
            }
        }

        private static string MirrorLabel(LloronaArView view)
        {
            switch (view.step)
            {
                case "present": return "Mirror · Say her name";
                case "named": return "Mirror · Hold the light";
                case "light": return $"Mirror · Light {Math.Min(view.creditMs, view.durationMs)}/{view.durationMs}";
                default: return "Mirror";
            }
        }

        private static string WhisperGlyph(LloronaArView view, LloronaWhisper whisper)
        {
            switch (whisper.kind)
            {
                case "fake-voice": return whisper.playerId != null ? view.NameOf(whisper.playerId) + "…" : "A voice…";
                case "fake-knock": return "Knock… knock…";
                default: return string.IsNullOrEmpty(whisper.label) ? "…" : whisper.label + "…";
            }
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
                var marker = new GameObject("Llorona Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index >= FixedMarkers ? new Color(0.72f, 0.82f, 1f, 0.9f) : new Color(0.85f, 0.92f, 1f);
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
