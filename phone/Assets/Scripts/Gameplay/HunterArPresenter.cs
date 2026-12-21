using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// H3-02 Reptilian hunter ("No more hiding", scenario H3-02.no-more-hiding) phone verbs. There is deliberately no stillness
    /// verb and no pose verb: the phone only sends its pose stream and the host derives stillness for the freeze beam.
    /// </summary>
    public enum HunterAction
    {
        None, Strike, Sidestep, Revive, CancelRevive, PickupItem, UseItem, BeginMirror, TagHunter, BeginThaw, FinishThaw,
        HoldAck, Cancel
    }

    /// <summary>
    /// One phone verb. <c>id</c> is the target, item, revealId or channel; <c>extra</c> is the thrown-at enemy or the freezeId.
    /// </summary>
    public readonly struct HunterCommand
    {
        public readonly HunterAction action;
        public readonly string id;
        public readonly string extra;

        public HunterCommand(HunterAction action, string id = null, string extra = null)
        {
            this.action = action;
            this.id = id;
            this.extra = extra;
        }

        public bool Matches(HunterCommand other) => action != HunterAction.None &&
            action == other.action && id == other.id && extra == other.extra;

        public JObject ToWire()
        {
            if (action == HunterAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            switch (action)
            {
                case HunterAction.Strike:
                case HunterAction.Revive:
                    return Put(wire, "targetId", id);
                case HunterAction.PickupItem:
                    return Put(wire, "itemId", id);
                case HunterAction.UseItem:
                    return Put(wire, "itemId", id) == null ? null : Put(wire, "targetId", extra);
                case HunterAction.TagHunter:
                    return Put(wire, "revealId", id);
                case HunterAction.BeginThaw:
                    return Put(wire, "targetId", id) == null ? null : Put(wire, "freezeId", extra);
                case HunterAction.FinishThaw:
                case HunterAction.HoldAck:
                case HunterAction.Cancel:
                    return Put(wire, "channelId", id);
                default:
                    return wire; // sidestep, cancelRevive and beginMirror take no field
            }
        }

        private static JObject Put(JObject wire, string key, string value)
        {
            if (string.IsNullOrWhiteSpace(value)) return null;
            wire[key] = value;
            return wire;
        }
    }

    public sealed class HunterEnemy
    {
        public string id;
        public string nodeId;
        public int stunnedMs;
    }

    /// <summary>A public telegraph: kind hunter-beam, hunter-melee or hatchling, locked on one player.</summary>
    public sealed class HunterTell
    {
        public string id;
        public string kind;
        public string targetId;
        public int hitInMs;
    }

    public sealed class HunterArView
    {
        public bool IsHunter { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool frozen;
        public bool able;
        public bool hostPaused;
        public bool trackingImmune;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs = -1;

        public bool soloImpossible;
        public int mirrorOpensInMs = -1;
        public int roundRemainingMs = -1;
        public string mirrorHolderId;

        public bool hunterPresent;
        public bool revealed;
        public string revealId;
        public string hunterNode;
        public bool pinned;
        public int pinRemainingMs;
        public string strikerId;
        public int tags;
        public int tagsRequired = 3;
        public int recoveries;
        public int maxRecoveries = 3;
        public bool practiceTagged;
        public string outcome;

        public readonly List<HunterEnemy> enemies = new List<HunterEnemy>();
        public readonly List<HunterTell> tells = new List<HunterTell>();
        public readonly List<string> inventory = new List<string>();
        public readonly List<string> itemsHere = new List<string>();
        public readonly List<string> strikeTargets = new List<string>();
        public int tagReadyInMs;

        public int incomingMs = -1;
        public bool canSidestep;
        public int beamMs = -1;
        public string thawTarget;
        public string thawFreezeId;
        public string holdTarget;
        public string thawerId;
        public int thawProgressMs;
        public int thawMs = 2000;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;

        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly Dictionary<string, string> nodesOf = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> frozenIds = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly HashSet<string> near = new HashSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Glare => phase == "R2" || phase == "R3";
        public string NameOf(string id) => id != null && names.TryGetValue(id, out string name) && !string.IsNullOrWhiteSpace(name) ? name : id;
        public string NodeOf(string id) => id != null && nodesOf.TryGetValue(id, out string node) ? node : null;
    }

    public static class HunterArLogic
    {
        public const string ScenarioId = "H3-02.no-more-hiding";
        public const float AckSeconds = 0.5f;
        public const string MirrorKind = "mirror";
        public const string ThawKind = "thaw";
        public const string BossId = "hunter";
        /// <summary>The snapshot names no role node, so these follow the host's fixed public roles.</summary>
        public const string MirrorNode = "spine";
        public const string TagNode = "mouth";
        public const int SidestepWindowMs = 500;
        public const int BagSize = 2;

        public static HunterArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new HunterArView();
            return Parse(snapshot);
        }

        public static HunterArView Parse(JObject snapshot)
        {
            var view = new HunterArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsHunter = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            var boss = haunt?["hunter"] as JObject;
            var fall = boss?["fall"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.frozen = self?["frozen"] is JObject;
            view.hostPaused = Bool(haunt, "hostPaused");
            view.trackingImmune = Bool(self, "trackingImmune");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && !view.frozen && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            // Self-only channel. The public roster and every other seat's view carry none.
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            AddStrings(view.inventory, self?["inventory"]);
            AddStrings(view.itemsHere, self?["nearbyItems"]);
            AddStrings(view.strikeTargets, self?["strikeTargets"]);
            view.tagReadyInMs = Int(self, "tagReadyInMs");

            view.soloImpossible = !string.IsNullOrEmpty(Str(haunt, "soloNotice"));
            view.mirrorOpensInMs = Int(haunt, "mirrorOpensInMs", -1);
            view.roundRemainingMs = Int(haunt, "roundDeadlineInMs", -1);
            view.mirrorHolderId = Str(haunt?["mirror"] as JObject, "holderId");

            view.hunterPresent = Bool(boss, "present");
            view.revealed = Bool(boss, "revealed");
            view.revealId = view.revealed ? Str(boss, "revealId") : null;
            view.hunterNode = view.revealed ? Str(boss, "nodeId") : null;
            view.pinned = Bool(boss, "pinned");
            view.pinRemainingMs = Int(fall, "remainingMs");
            view.strikerId = Str(fall, "strikerId");
            view.tags = Int(fall, "tags");
            view.tagsRequired = Math.Max(1, Int(fall, "tagsRequired", 3));
            view.recoveries = Int(boss, "recoveries");
            view.maxRecoveries = Math.Max(1, Int(boss, "maxRecoveries", 3));
            view.practiceTagged = Bool(boss, "practiceTagged");
            view.outcome = Str(haunt, "outcome") ?? Str(boss, "outcome");

            var roster = snapshot["players"] as JArray;
            if (roster != null)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id)) continue;
                    view.names[id] = Str(player, "name");
                    view.nodesOf[id] = Str(player, "nodeId");
                    if (Bool(player, "downed")) view.downedIds.Add(id);
                    if (player["frozen"] is JObject) view.frozenIds.Add(id);
                }

            if (!string.IsNullOrEmpty(view.nodeId)) view.near.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId && node["connections"] is JArray links)
                        foreach (var link in links) view.near.Add(Str(link));

            if (haunt?["enemies"] is JArray enemies)
                foreach (JObject enemy in enemies.Children<JObject>())
                {
                    string id = Str(enemy, "id");
                    if (string.IsNullOrWhiteSpace(id) || (enemy["alive"] != null && !Bool(enemy, "alive"))) continue;
                    view.enemies.Add(new HunterEnemy { id = id, nodeId = Str(enemy, "nodeId"), stunnedMs = Int(enemy, "stunnedMs") });
                }

            if (haunt?["attacks"] is JArray attacks)
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    string id = Str(attack, "id");
                    string kind = Str(attack, "kind");
                    int remaining = Int(attack, "hitInMs", -1);
                    if (string.IsNullOrWhiteSpace(id) || remaining < 0 ||
                        (kind != "hunter-beam" && kind != "hunter-melee" && kind != "hatchling")) continue;
                    var tell = new HunterTell { id = id, kind = kind, targetId = Str(attack, "targetId"), hitInMs = remaining };
                    view.tells.Add(tell);
                    if (tell.targetId != view.playerId || string.IsNullOrEmpty(view.playerId)) continue;
                    // The beam is broken by moving, never by a sidestep.
                    if (kind == "hunter-beam") { view.beamMs = remaining; continue; }
                    if (view.incomingMs < 0 || remaining < view.incomingMs) view.incomingMs = remaining;
                    if (remaining > 0 && remaining <= SidestepWindowMs) view.canSidestep = true;
                }

            var thawing = new HashSet<string>(StringComparer.Ordinal);
            if (haunt?["thaws"] is JArray thaws)
                foreach (JObject thaw in thaws.Children<JObject>())
                {
                    string target = Str(thaw, "targetId");
                    thawing.Add(target);
                    if (Str(thaw, "thawerId") == view.playerId && view.holdKind == ThawKind) view.holdTarget = target;
                    if (target != view.playerId) continue;
                    view.thawerId = Str(thaw, "thawerId");
                    view.thawProgressMs = Int(thaw, "progressMs");
                    view.thawMs = Math.Max(1, Int(thaw, "durationMs", 2000));
                }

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

            if (roster != null)
                foreach (JObject player in roster.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id) || id == view.playerId || !Bool(player, "connected")) continue;
                    string node = Str(player, "nodeId");
                    if (view.reviveTarget == null && Bool(player, "downed") && view.near.Contains(node) && !rescuing.Contains(id))
                        view.reviveTarget = id;
                    // The freeze id comes straight off the public roster; a thaw needs the same room.
                    string freeze = Str(player["frozen"] as JObject, "freezeId");
                    if (view.thawTarget == null && !string.IsNullOrEmpty(freeze) && node == view.nodeId && !thawing.Contains(id))
                    {
                        view.thawTarget = id;
                        view.thawFreezeId = freeze;
                    }
                }
            return view;
        }

        // An inactive tracker is the supported non-AR fallback. Alignment alone can outlive a valid fix.
        public static bool LocalizationLost(bool required, bool active, bool roomValid) => required && active && !roomValid;

        public static bool CanAct(HunterArView view, bool gated) =>
            view.IsHunter && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(HunterArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        private static bool AtColdMirror(HunterArView view, bool gated) => Idle(view, gated) && view.Glare && view.hunterPresent &&
            view.nodeId == MirrorNode && string.IsNullOrEmpty(view.mirrorHolderId);

        public static HunterCommand Mirror(HunterArView view, bool gated) =>
            AtColdMirror(view, gated) && view.mirrorOpensInMs <= 0 ? new HunterCommand(HunterAction.BeginMirror) : default;

        public static string MirrorLabel(HunterArView view, bool gated, out bool enabled)
        {
            enabled = Mirror(view, gated).action != HunterAction.None;
            if (enabled) return "Hold the mirror";
            return AtColdMirror(view, gated) ? $"Mirror cold · {Seconds(view.mirrorOpensInMs)}s" : null;
        }

        public static HunterCommand Thaw(HunterArView view, bool gated) => Idle(view, gated) && view.Glare && view.thawTarget != null
            ? new HunterCommand(HunterAction.BeginThaw, view.thawTarget, view.thawFreezeId) : default;

        public static HunterCommand Begin(HunterArView view, bool gated, HunterAction begin) =>
            begin == HunterAction.BeginMirror ? Mirror(view, gated) : begin == HunterAction.BeginThaw ? Thaw(view, gated) : default;

        /// <summary>
        /// The one button against the hunter itself, only while revealed: the tag from mouth (R2 practice, or R3 while pinned),
        /// otherwise the R3 strike that builds the pin.
        /// </summary>
        public static HunterCommand AtHunter(HunterArView view, bool gated)
        {
            if (!Idle(view, gated) || !view.Glare || !view.revealed || view.hunterNode == null || !view.near.Contains(view.hunterNode))
                return default;
            bool taggable = view.phase == "R2" ? !view.practiceTagged : view.pinned;
            if (taggable && view.nodeId == TagNode && view.tagReadyInMs <= 0)
                return new HunterCommand(HunterAction.TagHunter, view.revealId);
            return view.phase == "R3" && !view.pinned && view.strikeTargets.Contains(BossId)
                ? new HunterCommand(HunterAction.Strike, BossId) : default;
        }

        public static HunterCommand Combat(HunterArView view, bool gated, bool dodge)
        {
            if (!Idle(view, gated)) return default;
            if (dodge) return view.canSidestep ? new HunterCommand(HunterAction.Sidestep) : default;
            foreach (string target in view.strikeTargets)
                if (target != BossId) return new HunterCommand(HunterAction.Strike, target);
            return default;
        }

        public static HunterCommand Rescue(HunterArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving && !string.IsNullOrEmpty(view.activeReviveTarget))
                return new HunterCommand(HunterAction.CancelRevive, view.activeReviveTarget);
            return Idle(view, gated) && view.reviveTarget != null
                ? new HunterCommand(HunterAction.Revive, view.reviveTarget) : default;
        }

        /// <summary>The spent throwable: picked up in PREP, play or a breather; thrown only at a hatchling that is not stunned.</summary>
        public static HunterCommand Item(HunterArView view, bool gated, bool pickup)
        {
            bool breather = view.phase == "BREATHER_1" || view.phase == "BREATHER_2";
            if (!view.IsHunter || !view.able || view.hostPaused || gated || !string.IsNullOrEmpty(view.holdId) || view.reviving ||
                !(view.Play || (pickup && (view.phase == "PREP" || breather)))) return default;
            if (pickup)
                return view.itemsHere.Count > 0 && view.inventory.Count < BagSize
                    ? new HunterCommand(HunterAction.PickupItem, view.itemsHere[0]) : default;
            if (view.inventory.Count == 0) return default;
            foreach (var enemy in view.enemies)
                if (enemy.stunnedMs <= 0 && view.strikeTargets.Contains(enemy.id))
                    return new HunterCommand(HunterAction.UseItem, view.inventory[0], enemy.id);
            return default;
        }

        public static HudBand ItemBand(bool playing, bool pickup)
        {
            // Under Strike in play; outside play the usual action row stays clear of the breather shop.
            if (!playing) return HauntArHudBands.ActionBand;
            return pickup ? HauntArHudBands.HunterPickupBand : HauntArHudBands.HunterThrowBand;
        }

        internal static string HoldKind(HunterAction begin) =>
            begin == HunterAction.BeginMirror ? MirrorKind : begin == HunterAction.BeginThaw ? ThawKind : null;

        /// <summary>Only a thaw finishes, after the host's own 2 s. The mirror is open-ended: it is released with cancel.</summary>
        public static HunterCommand Finish(HunterArView view) =>
            CanAct(view, false) && view.holdKind == ThawKind && view.holdRemainingMs == 0 && !string.IsNullOrEmpty(view.holdId)
                ? new HunterCommand(HunterAction.FinishThaw, view.holdId) : default;

        public static HudBand StatusBand(HunterArView view, float safeTop, bool safety)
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
                case "PARTY_WIPED": return "everyone is down";
                case "PARTY_FROZEN": return "everyone is frozen";
                case "INSUFFICIENT_ROSTER": return "too few players are left";
                case "HUNTER_RECOVERED_X3": return "the hunter recovered three times";
                case "ROUND_TIME_UP": return "the round ran out of time";
                default: return "the haunt failed";
            }
        }

        /// <summary>Full-banner alarm while the freeze beam is locked on this seat; null otherwise.</summary>
        public static string BeamAlert(HunterArView view) => view.IsHunter && view.Play && !view.frozen && !view.downed && view.beamMs >= 0
            ? $"DO NOT STAND STILL\nFREEZE BEAM ON YOU · {Seconds(view.beamMs)}s\nWALK OR SWAY YOUR PHONE NOW"
            : null;

        public static string Status(HunterArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "NO MORE HIDING · the hunter is exposed";
            if (view.phase == "FAILED") return "THE HUNT WINS · " + FailureText(view.outcome);
            if (view.frozen)
                return "FROZEN · a teammate in your room must thaw you" + (view.thawerId == null ? "" :
                    $"\n{ShortLabel(view.NameOf(view.thawerId))} is thawing you · " +
                    $"{Seconds(Math.Max(0, view.thawMs - view.thawProgressMs))}s");
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: the hunter arrives. Keep moving in its sight\nMirror at spine, tag from mouth";
                if (view.phase == "BREATHER_2") return "Next: hold the mirror, strike it until pinned,\nthen tag it 3 times from mouth";
                return view.soloImpossible
                    ? "NO MORE HIDING · Solo: impossible\nA second player must hold the mirror"
                    : "NO MORE HIDING\nOne holds the mirror at spine, another tags from mouth";
            }

            string status = view.phase == "R1" ? $"STAGE 1 · Clear the hatchlings · {view.enemies.Count} left" :
                view.phase == "R2" ? "STAGE 2 · The hunter is near" : "STAGE 3 · No more hiding";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.Glare && view.hunterPresent) status += "\n" + HunterLine(view);
            string danger = DangerLine(view);
            if (danger != null) status += "\n" + danger;
            foreach (string id in view.frozenIds)
            {
                status += $"\n{ShortLabel(view.NameOf(id))} is frozen in {NodeLabel(view.NodeOf(id))} · thaw them there";
                break;
            }
            string hold = HoldLine(view);
            if (hold != null) status += "\n" + hold;
            return status;
        }

        private static string HunterLine(HunterArView view)
        {
            string recovered = view.recoveries > 0 ? $" · recovered {view.recoveries}/{view.maxRecoveries}" : "";
            if (view.phase == "R2" && view.practiceTagged) return "Practice tag landed · clear the hatchlings";
            if (view.pinned)
                return $"PINNED {Seconds(view.pinRemainingMs)}s · tags {view.tags}/{view.tagsRequired} from mouth" +
                    (view.revealed ? "" : " · HOLD THE MIRROR") + recovered;
            string holder = view.mirrorHolderId == view.playerId ? "you" : ShortLabel(view.NameOf(view.mirrorHolderId));
            if (view.revealed)
                return $"REVEALED at {NodeLabel(view.hunterNode)} · mirror: {holder}" +
                    (view.phase == "R2" ? " · tag it from mouth" : " · strike to pin it") + recovered;
            if (view.mirrorOpensInMs > 0) return $"Mirror cold · opens in {Seconds(view.mirrorOpensInMs)}s · survive" + recovered;
            return "The hunter is hidden · someone hold the mirror at spine" + recovered;
        }

        private static string DangerLine(HunterArView view)
        {
            if (view.incomingMs < 0) return null;
            if (view.holdKind == MirrorKind) return "ATTACK INCOMING · let go of the mirror to sidestep";
            return view.canSidestep ? "ATTACK ON YOU · Sidestep now" : "ATTACK ON YOU · Incoming";
        }

        private static string HoldLine(HunterArView view)
        {
            if (view.holdKind == MirrorKind) return "Holding the mirror · keep your finger down";
            if (view.holdKind == ThawKind && view.holdRemainingMs >= 0)
                return $"Thawing {ShortLabel(view.NameOf(view.holdTarget))} · {Seconds(view.holdRemainingMs)}s";
            if (view.reviving) return $"Reviving {ShortLabel(view.NameOf(view.activeReviveTarget))} · {Seconds(view.reviveRemainingMs)}s";
            return null;
        }

        /// <summary>The line shown for a host rejection.</summary>
        public static string ErrorText(string code)
        {
            switch (code)
            {
                case "SOLO_IMPOSSIBLE": return "Solo: impossible. A second player must hold the mirror.";
                case "MIRROR_COLD": return "The mirror is still cold. Survive the hunt.";
                case "MIRROR_IN_USE": return "Someone already holds the mirror.";
                case "HUNTER_ABSENT": return "The hunter has not arrived.";
                case "HUNTER_HIDDEN": return "The hunter is hidden. A teammate must hold the mirror.";
                case "STALE_REVEAL": return "It vanished. Tag the next reveal.";
                case "HUNTER_INVULNERABLE": return "It cannot be hurt until the finale.";
                case "HUNTER_PINNED": return "It is pinned. Tag it from mouth.";
                case "HUNTER_NOT_PINNED": return "Pin it first: strike it while revealed.";
                case "STRIKER_LOST": return "The Striker is out. Wait for the pin to end.";
                case "PRACTICE_DONE": return "Practice tag already landed.";
                case "NOT_AT_TAG_NODE": return "Tag from mouth.";
                case "NOT_FROZEN": return "They are not frozen.";
                case "STALE_FREEZE": return "That freeze is over.";
                case "THAW_IN_PROGRESS": return "A teammate is already thawing them.";
                case "FROZEN": return "You are frozen.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "COOLDOWN": return "Still cooling down.";
                case "NOT_ADJACENT": return "That room is not next to you.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "SIDESTEP_TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "ITEM_UNAVAILABLE": return "That item is unavailable.";
                case "BAG_FULL": return "Your hands are full.";
                case "ALREADY_STUNNED": return "It is already stunned.";
                case "TARGET_DEAD":
                case "NOT_IN_WAVE": return "That target is gone.";
                case "WRONG_PHASE": return "Not available right now.";
                case "PLAYER_DOWNED": return "You are down.";
                case "NOT_ABLE": return "You cannot act right now.";
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "HOST_PAUSED": return "The host is paused.";
                case "STOPPED": return "All-stop is active.";
                case "STALE_GENERATION": return "That command is out of date. Try again.";
                case "TRACKING_LOST": return "Tracking lost. Look around to recover.";
                case "BAD_COMMAND": return "The host rejected that command.";
                case "ALREADY_REVIVING": return "A teammate is already doing that.";
                case "NOT_DOWNED": return "They are not down.";
                case "WRONG_NODE": return "Move to the same room first.";
                default: return null;
            }
        }

        /// <summary>A host answer that says the hold is gone: the phone drops its hold UI and sends nothing more for it.</summary>
        public static bool DropsHold(string code) =>
            code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD" || code == "HOLD_INTERRUPTED" || code == "FROZEN";

        /// <summary>
        /// Host cues derived from consecutive own-seat snapshots. A cue needs the same seat and stop generation; only the terminal
        /// verdict may cross a phase. A replayed frame never repeats one.
        /// </summary>
        public static void Cues(HunterArView previous, HunterArView next, List<string> cues)
        {
            if (previous == null || next == null || !previous.IsHunter || !next.IsHunter ||
                previous.playerId != next.playerId || previous.generation != next.generation) return;
            if (previous.phase != next.phase)
            {
                if (previous.Play && next.phase == "COMPLETE") cues.Add("NO MORE HIDING · the hunter is exposed");
                else if (previous.Play && next.phase == "FAILED") cues.Add("THE HUNT WINS · " + FailureText(next.outcome));
                return;
            }

            if (!previous.hunterPresent && next.hunterPresent) cues.Add("The hunter has arrived. You cannot see it");
            if (!previous.revealed && next.revealed) cues.Add("The mirror shows the hunter at " + NodeLabel(next.hunterNode));
            else if (previous.revealed && !next.revealed && next.hunterPresent) cues.Add("The hunter vanishes");
            if (previous.mirrorOpensInMs > 0 && next.mirrorOpensInMs < 0 && next.phase == "R3") cues.Add("The mirror is ready");
            if (!previous.pinned && next.pinned) cues.Add("PINNED · tag it from mouth");
            else if (next.recoveries > previous.recoveries) cues.Add($"The hunter breaks free ({next.recoveries}/{next.maxRecoveries})");
            else if (next.pinned && next.tags > previous.tags) cues.Add($"Tag {next.tags}/{next.tagsRequired}");
            if (!previous.practiceTagged && next.practiceTagged) cues.Add("Practice tag landed");

            Changes(previous.frozenIds, next, next.frozenIds, "You are frozen", " is frozen", "You are thawed", " is thawed", cues);
            Changes(previous.downedIds, next, next.downedIds, "You are down", " is down", "You are back up", " is back up", cues);
        }

        private static void Changes(SortedSet<string> before, HunterArView view, SortedSet<string> after,
            string selfOn, string mateOn, string selfOff, string mateOff, List<string> cues)
        {
            foreach (string id in after)
                if (!before.Contains(id)) cues.Add(id == view.playerId ? selfOn : ShortLabel(view.NameOf(id)) + mateOn);
            foreach (string id in before)
                if (!after.Contains(id)) cues.Add(id == view.playerId ? selfOff : ShortLabel(view.NameOf(id)) + mateOff);
        }

        /// <summary>
        /// Announces each windup once, keyed by tell id: any freeze beam, a strike only when it is locked on this seat.
        /// <paramref name="seen"/> must be cleared when the round or stop generation changes.
        /// </summary>
        public static int FreshWindups(ISet<string> seen, HunterArView view, List<string> cues)
        {
            int fresh = 0;
            foreach (var tell in view.tells)
            {
                if (!seen.Add(tell.id)) continue;
                bool me = tell.targetId == view.playerId && !string.IsNullOrEmpty(view.playerId);
                if (tell.kind == "hunter-beam")
                    cues.Add(me ? "FREEZE BEAM · DO NOT STAND STILL"
                        : $"Freeze beam on {ShortLabel(view.NameOf(tell.targetId))} · tell them to move");
                else if (!me) continue;
                else
                {
                    string what = tell.kind == "hatchling" ? "A hatchling lunges at you" : "The hunter strikes at you";
                    cues.Add(view.canSidestep ? what + " · Sidestep now" : what);
                }
                fresh++;
            }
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
    public sealed class HunterTapPress
    {
        private HunterCommand command;
        private HunterArView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, HunterArView view, HunterCommand shown, HunterCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, HunterArView view, HunterCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public HunterCommand Release(int pointer, int join, HunterArView view, HunterCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            HunterCommand result = command;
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
    /// The pressed mirror or thaw. The lease (1500 ms) renews with holdAck every 500 ms while pressed. A thaw sends finishThaw only
    /// once the host's own clock says it is complete; any other release or interruption cancels. A finished or host-dropped hold
    /// simply ends: nothing stale is ever sent for it.
    /// </summary>
    public sealed class HunterHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private HunterCommand retryBegin;
        private HunterCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;
        public string Kind => kind;

        public void Begin(HunterCommand command, HunterArView view, float now)
        {
            kind = HunterArLogic.HoldKind(command.action);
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

        public HunterCommand Step(HunterArView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.IsHunter || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && retryBegin.action != HunterAction.None)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(HunterArLogic.Begin(view, gated, retry.action)))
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
                // Letting go on the last tick still finishes a thaw; any earlier release or interruption cancels.
                HunterCommand done = !interrupted ? HunterArLogic.Finish(view) : default;
                var end = done.action != HunterAction.None ? done : new HunterCommand(HunterAction.Cancel, channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + HunterArLogic.AckSeconds;
                return new HunterCommand(HunterAction.HoldAck, channel);
            }

            HunterCommand finish = HunterArLogic.Finish(view);
            if (finish.action == HunterAction.None || now < nextFinish) return default;
            nextFinish = now + HunterArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class HunterArPresenter : MonoBehaviour
    {
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 467;

        private readonly HunterHoldPress hold = new HunterHoldPress();
        private Canvas canvas;
        private Image veil;
        private Text banner;
        private Button mirrorButton, thawButton, rescueButton, strikeButton, dodgeButton, hunterButton, pickupButton, throwButton;
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private readonly HunterTapPress rescuePress = new HunterTapPress();
        private readonly HunterTapPress strikePress = new HunterTapPress();
        private readonly HunterTapPress dodgePress = new HunterTapPress();
        private readonly HunterTapPress hunterPress = new HunterTapPress();
        private HunterCommand shownRescue, shownStrike, shownDodge, shownHunter;
        private float strikeAt; // one local cooldown for both strikes and the tag (each 1000 ms on the host)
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
        private readonly TextMesh[] markers = new TextMesh[3]; // mirror, tag spot, revealed hunter

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public HunterArView CurrentView { get; private set; } = new HunterArView();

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
            canvas = B4Ui.MakeCanvas("HunterHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            veil = new GameObject("Hunter Beam Veil", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
            veil.transform.SetParent(canvas.transform, false);
            veil.raycastTarget = false;
            veil.enabled = false;
            B4Ui.Anchor(veil.rectTransform, 0, 0, 1, 1);
            banner = B4Ui.MakeText(canvas.transform, "Hunter Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            mirrorButton = Button("Mirror", font, HauntArHudBands.HunterMirrorBand);
            BindHold(mirrorButton, HunterAction.BeginMirror);
            thawButton = Button("Thaw", font, HauntArHudBands.HunterThawBand);
            BindHold(thawButton, HunterAction.BeginThaw);

            // Same band as the mirror: it shows only while the hunter is revealed, when the mirror button is hidden.
            hunterButton = Button("Hunter", font, HauntArHudBands.HunterMirrorBand);
            BindTap(hunterButton, hunterPress, () => shownHunter, HunterTap, Strike);
            rescueButton = Button("Revive", font, HauntArHudBands.HunterRescueBand);
            BindTap(rescueButton, rescuePress, () => shownRescue,
                () => HunterArLogic.Rescue(CurrentView, TapGated), command => Send(command));
            strikeButton = Button("Strike", font, HauntArHudBands.HunterStrikeBand);
            BindTap(strikeButton, strikePress, () => shownStrike, StrikeTap, Strike);
            dodgeButton = Button("Sidestep", font, HauntArHudBands.HunterDodgeBand);
            BindTap(dodgeButton, dodgePress, () => shownDodge, DodgeTap, Dodge);
            pickupButton = ItemButton(font, true);
            throwButton = ItemButton(font, false);
        }

        private bool ItemsGated => InputGated || hold.Active || !Application.isFocused;

        private Button ItemButton(Font font, bool pickup)
        {
            var button = Button(pickup ? "Take throwable" : "Throw", font, new HudBand(0, 0, 0, 0));
            // Act on press so releasing over a changed bag or a new session can never pick a different item.
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            void Tap() => Send(HunterArLogic.Item(CurrentView, ItemsGated, pickup));
            touch.PointerPressed += _ => Tap();
            touch.Submitted += Tap;
            return button;
        }

        private void RefreshItem(Button button, bool pickup)
        {
            var command = HunterArLogic.Item(CurrentView, ItemsGated, pickup);
            SetButton(button, command.action == HunterAction.PickupItem ? "Take throwable" :
                command.action == HunterAction.UseItem ? "Throw · stun" : null, true);
            var band = HunterArLogic.ItemBand(CurrentView.Play, pickup);
            B4Ui.Anchor((RectTransform)button.transform, band.xMin, band.yMin, band.xMax, band.yMax);
        }

        private void BindHold(Button button, HunterAction begin)
        {
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += _ => PressHold(begin);
            touch.Released += ReleaseHold;
        }

        private void BindTap(Button button, HunterTapPress press, Func<HunterCommand> shown,
            Func<HunterCommand> current, Action<HunterCommand> send)
        {
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => press.Begin(pointer, joinGeneration, CurrentView, shown(), current());
            touch.PointerClicked += pointer => send(press.Release(pointer, joinGeneration, CurrentView, current()));
            touch.Submitted += () =>
            {
                HunterCommand command = current();
                if (shown().Matches(command)) send(command);
            };
        }

        private Button Button(string label, Font font, HudBand band)
        {
            Button button = B4Ui.MakeButton(canvas.transform, label, label, font,
                new Color(0.1f, 0.26f, 0.16f, 0.96f), band.xMin, band.yMin, band.xMax, band.yMax);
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
            HunterArLogic.LocalizationLost(requireRoomLocalization,
                tracker != null && tracker.IsActive, tracker != null && tracker.GameLocation != null &&
                tracker.GameLocation.IsRoomLocationValid);
        private bool PausedPress => hold.Active && CurrentSeat && !client.Stopped && (client.HostPaused || CurrentView.hostPaused);
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        private bool TapGated => InputGated || hold.Active;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = HunterArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsHunter || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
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
            HunterArLogic.Cues(CurrentView, next, cueScratch);
            HunterArLogic.FreshWindups(announcedTells, next, cueScratch);
            if (cueScratch.Count > 0) ShowCue(cueScratch[cueScratch.Count - 1]);

            displayedGeneration = next.generation;
            CurrentView = next;
            awaitingBeginSnapshot = false;
            rescuePress.Revalidate(joinGeneration, next, HunterArLogic.Rescue(next, TapGated));
            strikePress.Revalidate(joinGeneration, next, StrikeTap());
            hunterPress.Revalidate(joinGeneration, next, HunterTap());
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
            if (!CurrentView.IsHunter) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            // The host says this hold is gone: drop the hold UI and stop renewing or finishing it.
            if (HunterArLogic.DropsHold(code)) hold.Reset();
            string text = HunterArLogic.ErrorText(code);
            if (text == null) return;
            feedback = text;
            feedbackUntil = Time.unscaledTime + 2f;
        }

        private void Disarm()
        {
            rescuePress.Reset();
            strikePress.Reset();
            hunterPress.Reset();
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
            CurrentView = new HunterArView();
            feedback = null;
            cue = null;
            announcedTells.Clear();
            strikeAt = dodgeAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private HunterCommand StrikeTap() => Time.unscaledTime < strikeAt
            ? default : HunterArLogic.Combat(CurrentView, TapGated, false);

        private HunterCommand HunterTap() => Time.unscaledTime < strikeAt
            ? default : HunterArLogic.AtHunter(CurrentView, TapGated);

        private HunterCommand DodgeTap() => Time.unscaledTime < dodgeAt
            ? default : HunterArLogic.Combat(CurrentView, TapGated, true);

        private void PressHold(HunterAction begin)
        {
            if (hold.Active) return;
            HunterCommand command = HunterArLogic.Begin(CurrentView, InputGated, begin);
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
            HunterCommand command = hold.Step(CurrentView, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (HunterArLogic.HoldKind(command.action) != null)
                Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(HunterCommand command, Action<string> captureCommandId = null)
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
            if (!handsFreeMode) return;
            HunterCommand command = StrikeTap();
            if (command.action == HunterAction.None && HunterTap().action == HunterAction.Strike) command = HunterTap();
            Strike(command);
        }

        private void Strike(HunterCommand command)
        {
            if (Send(command)) strikeAt = Time.unscaledTime + 1f;
        }

        private void Dodge(HunterCommand command)
        {
            if (Send(command)) dodgeAt = Time.unscaledTime + 0.5f;
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsHunter && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            string beam = safety || !uiAllowed ? null : HunterArLogic.BeamAlert(view);
            // Red pulse while the beam locks, a steady ice tint while frozen.
            veil.enabled = beam != null || (uiAllowed && view.frozen && view.Play);
            if (veil.enabled)
                veil.color = beam != null ? new Color(0.9f, 0.05f, 0.02f, 0.12f + 0.22f * Mathf.PingPong(Time.unscaledTime * 3f, 1f))
                    : new Color(0.45f, 0.75f, 1f, 0.3f);

            var band = HunterArLogic.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                banner.resizeTextMaxSize = beam != null ? 40 : 24;
                banner.color = beam != null ? new Color(1f, 0.9f, 0.3f) : Color.white;
                string status = client.ActionsPaused ? client.PauseReason : beam ?? HunterArLogic.Status(view);
                if (beam == null && view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (beam == null && view.Play && !safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (!view.Play && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            string mirrorLabel = HunterArLogic.MirrorLabel(view, gated || busy, out bool mirrorEnabled);
            if (busy && hold.Kind == HunterArLogic.MirrorKind)
            {
                mirrorLabel = view.holdId == null ? "Starting…" : "Holding the mirror";
                mirrorEnabled = true;
            }
            SetButton(mirrorButton, mirrorLabel, mirrorEnabled);
            string thawLabel = HunterArLogic.Thaw(view, gated || busy).action != HunterAction.None
                ? "Hold to thaw " + view.NameOf(view.thawTarget) : null;
            if (busy && hold.Kind == HunterArLogic.ThawKind)
                thawLabel = view.holdId == null ? "Starting…" : $"Thawing · {HunterArLogic.Seconds(Math.Max(0, view.holdRemainingMs))}s";
            SetButton(thawButton, thawLabel, true);

            HunterCommand atHunter = HunterArLogic.AtHunter(view, gated || busy);
            shownHunter = HunterTap();
            SetButton(hunterButton, atHunter.action == HunterAction.TagHunter
                    ? (view.phase == "R2" ? "Practice tag" : $"TAG · {view.tags}/{view.tagsRequired}")
                    : atHunter.action == HunterAction.Strike ? "Strike the hunter" : null, Time.unscaledTime >= strikeAt);
            HunterCommand rescue = HunterArLogic.Rescue(view, gated || busy);
            shownRescue = rescue;
            SetButton(rescueButton, rescue.action == HunterAction.CancelRevive ? "Cancel revive" :
                rescue.action == HunterAction.Revive ? "Revive " + view.NameOf(rescue.id) : null, true);
            HunterCommand strike = HunterArLogic.Combat(view, gated || busy, false);
            shownStrike = StrikeTap();
            SetButton(strikeButton, strike.action == HunterAction.Strike ? "Strike hatchling" : null, Time.unscaledTime >= strikeAt);
            shownDodge = DodgeTap();
            SetButton(dodgeButton, view.incomingMs >= 0 && HunterArLogic.Idle(view, gated || busy)
                ? (view.canSidestep ? "Sidestep now" : "Wait to sidestep") : null,
                view.canSidestep && Time.unscaledTime >= dodgeAt);
            RefreshItem(pickupButton, true);
            RefreshItem(throwButton, false);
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
            if (!IsShowing || InputGated || !view.Glare || !view.hunterPresent || room == null || !room.IsRoomLocationValid ||
                tracker == null || !tracker.HasAlignment || package?.nodeBindings == null ||
                package.frameId != room.RoomFrameId || camera == null)
            {
                HideMarkers();
                return;
            }

            SetMarker(0, HunterArLogic.MirrorNode, view.mirrorHolderId == null ? "Mirror" : "Mirror · " + view.NameOf(view.mirrorHolderId),
                camera, 1.2f);
            SetMarker(1, HunterArLogic.TagNode, "Tag from here", camera, 1.2f);
            // The hunter is drawn only while the host discloses its node.
            SetMarker(2, view.hunterNode, view.pinned ? "THE HUNTER · PINNED" : "THE HUNTER", camera, 1.6f);
        }

        private void SetMarker(int index, string nodeId, string label, Camera camera, float height)
        {
            if (nodeId == null || !TryLocate(nodeId, out Vector3 position))
            {
                if (markers[index] != null) markers[index].gameObject.SetActive(false);
                return;
            }

            if (markers[index] == null)
            {
                var marker = new GameObject("Hunter Marker " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = index == 2 ? new Color(0.6f, 1f, 0.35f) : new Color(0.85f, 0.95f, 1f);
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
