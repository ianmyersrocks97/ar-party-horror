using System;
using System.Collections.Generic;
using System.Linq;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;
using ARPartyHorror.Spatial;

namespace ARPartyHorror.Haunt
{
    public sealed class GuardianWakesView
    {
        public string phase, playerId, nodeId, webEntry, tracking, outcome, bossNode, strikerId, wiperId, bossTell;
        public bool active, connected, downed, stopped, hostPaused, solo, nameSpoken, bossPresent, fallen, invulnerable, wiping;
        public int sanity, generation, recoveries, maxRecoveries, windowMs, wipeMs, wipeProgressMs, cutMs, wave, roundMs, bossTellMs;
        public long at;
        public GuardianHold hold;
        public string reviveTarget;
        public readonly List<GuardianNode> nodes = new List<GuardianNode>();
        public readonly List<GuardianWeb> webs = new List<GuardianWeb>();
        public readonly List<GuardianActor> players = new List<GuardianActor>();
        public readonly List<GuardianActor> enemies = new List<GuardianActor>();
        public readonly List<GuardianTell> tells = new List<GuardianTell>();
        public readonly List<GuardianItem> items = new List<GuardianItem>();
        public readonly List<string> nearbyItems = new List<string>();
        public readonly List<string> inventory = new List<string>();
        public readonly List<string> revivers = new List<string>();
        public readonly List<string> reviveTargets = new List<string>();
    }

    public sealed class GuardianNode
    {
        public string id, label;
        public bool forbidden;
        public readonly List<string> edges = new List<string>();
    }

    public sealed class GuardianWeb
    {
        public string id, node, state;
        public bool reserved;
    }

    public sealed class GuardianActor
    {
        public string id, node, name;
        public bool downed, connected, stone;
        public bool Available => connected && !downed && !stone;
    }

    public sealed class GuardianTell
    {
        public string id, kind, target;
        public int hitInMs;
    }

    public sealed class GuardianItem
    {
        public string id;
        public int uses, readyInMs;
    }

    public sealed class GuardianHold
    {
        public string id, kind, node;
        public long startedAt, completeAt, leaseAt;
    }

    public sealed class GuardianAction
    {
        public readonly string verb, label, field, value, gazeNode, holdKind;
        public bool IsHold => holdKind != null;
        public string Key => verb + ":" + value;

        public GuardianAction(string verb, string label, string field = null, string value = null,
            string gazeNode = null, string holdKind = null)
        {
            this.verb = verb;
            this.label = label;
            this.field = field;
            this.value = value;
            this.gazeNode = gazeNode;
            this.holdKind = holdKind;
        }

        public void WritePayload(JObject frame)
        {
            if (field != null) frame[field] = value;
        }
    }

    public static class GuardianWakesLogic
    {
        public const string GuardianScenarioId = "H7-03.guardian-wakes";
        public const string WebHold = "guardian-web";
        public const string WipeHold = "guardian-wipe";
        public const string Win = "GUARDIAN_UNMADE";
        public const string ThirdRecovery = "GUARDIAN_RECOVERED_X3";
        public const int AckMs = 500;

        private static string Str(JToken token) => token?.Type == JTokenType.String ? token.Value<string>() : null;
        private static bool Flag(JToken token) => token?.Type == JTokenType.Boolean && token.Value<bool>();
        private static long TimeValue(JToken token, long fallback = 0)
        {
            return token?.Type == JTokenType.Integer && long.TryParse(token.ToString(), out long value) && value >= 0
                ? value : fallback;
        }

        private static int Number(JToken token, int fallback = 0) => (int)Math.Min(int.MaxValue, TimeValue(token, fallback));
        private static IEnumerable<JObject> Objects(JToken token) =>
            token is JArray array ? array.OfType<JObject>() : Enumerable.Empty<JObject>();
        private static void Strings(JToken token, List<string> target)
        {
            if (!(token is JArray array)) return;
            foreach (JToken entry in array)
            {
                string value = Str(entry);
                if (!string.IsNullOrEmpty(value)) target.Add(value);
            }
        }

        public static GuardianWakesView Parse(JObject snapshot)
        {
            var v = new GuardianWakesView();
            var haunt = snapshot?["haunt"] as JObject;
            var round = snapshot?["round"] as JObject;
            if ((Str(snapshot?["scenarioId"]) ?? Str(haunt?["scenarioId"]) ?? Str(round?["scenarioId"])) != GuardianScenarioId)
                return v;

            v.active = true;
            v.phase = Str(haunt?["phase"]) ?? Str(round?["state"]);
            v.at = TimeValue(snapshot["at"]);
            var stop = snapshot["stop"] as JObject;
            v.generation = Number(snapshot["stopGeneration"], Number(stop?["generation"]));
            v.stopped = v.phase == "STOPPED" || Flag(stop?["stopped"]);
            v.hostPaused = Flag(haunt?["hostPaused"]);
            v.solo = Flag(haunt?["soloHard"]);
            v.nameSpoken = Flag(haunt?["nameSpoken"]);
            v.cutMs = Number(haunt?["webCutDurationMs"], 2000);
            v.roundMs = Number(haunt?["roundRemainingMs"]);
            v.wave = Number((haunt?["wave"] as JObject)?["index"]);

            var boss = haunt?["boss"] as JObject;
            v.bossPresent = Flag(boss?["present"]);
            v.bossNode = Str(boss?["nodeId"]);
            v.fallen = Flag(boss?["fallen"]);
            v.invulnerable = Flag(boss?["invulnerable"]);
            v.strikerId = Str(boss?["strikerId"]);
            v.recoveries = Number(boss?["recoveries"]);
            v.maxRecoveries = Number(boss?["maxRecoveries"], 3);
            v.outcome = Str(boss?["outcome"]);
            var tell = boss?["tell"] as JObject;
            v.bossTell = Str(tell?["code"]);
            v.bossTellMs = Number(tell?["hitInMs"]);
            var wipe = haunt?["wipe"] as JObject;
            v.wiping = Flag(wipe?["active"]);
            v.wiperId = Str(wipe?["wiperId"]);
            v.wipeMs = Number(wipe?["durationMs"], 3000);
            v.wipeProgressMs = Number(wipe?["progressMs"]);
            v.windowMs = Number(wipe?["windowRemainingMs"]);

            foreach (JObject n in Objects(snapshot["nodes"]))
            {
                string id = Str(n["id"]);
                if (string.IsNullOrEmpty(id)) continue;
                var node = new GuardianNode { id = id, label = Str(n["label"]), forbidden = Flag(n["forbidden"]) };
                Strings(n["connections"], node.edges);
                v.nodes.Add(node);
            }
            foreach (JObject w in Objects(haunt?["webs"]))
            {
                string id = Str(w["id"]);
                if (id != "web-1" && id != "web-2" && id != "web-3") continue;
                v.webs.Add(new GuardianWeb { id = id, node = Str(w["nodeId"]), state = Str(w["state"]), reserved = Flag(w["reserved"]) });
            }
            foreach (JObject p in Objects(snapshot["players"]))
            {
                v.players.Add(new GuardianActor
                {
                    id = Str(p["id"]), node = Str(p["nodeId"]), name = Str(p["name"]),
                    connected = Flag(p["connected"]),
                    downed = Flag(p["downed"]), stone = Flag(p["stone"])
                });
            }
            foreach (JObject e in Objects(haunt?["enemies"]))
            {
                string kind = Str(e["kind"]);
                if (!Flag(e["alive"]) || (kind != "spider" && kind != "spiderling")) continue;
                v.enemies.Add(new GuardianActor { id = Str(e["id"]), name = kind, node = Str(e["nodeId"]) });
            }
            foreach (JObject a in Objects(haunt?["tells"]))
            {
                string kind = Str(a["kind"]);
                if (kind != "stone-grind" && kind != "spider-bite" && kind != "spiderling-bite") continue;
                v.tells.Add(new GuardianTell
                {
                    id = Str(a["id"]), kind = kind, target = Str(a["targetId"]), hitInMs = Number(a["hitInMs"])
                });
            }
            foreach (JObject r in Objects(haunt?["revives"]))
            {
                string reviver = Str(r["reviverId"]);
                string target = Str(r["targetId"]);
                if (!string.IsNullOrEmpty(reviver)) v.revivers.Add(reviver);
                if (!string.IsNullOrEmpty(target)) v.reviveTargets.Add(target);
            }

            // IDs usable in item commands and channel timing come only from the authenticated self view.
            var you = snapshot["you"] as JObject;
            v.playerId = Str(you?["id"]);
            v.nodeId = Str(you?["nodeId"]);
            v.webEntry = Str(you?["webEntry"]);
            v.tracking = Str(you?["trackingState"]);
            v.connected = Flag(you?["connected"]);
            v.downed = Flag(you?["downed"]);
            v.sanity = Number(you?["sanity"]);
            Strings(you?["inventory"], v.inventory);
            Strings(you?["nearbyItems"], v.nearbyItems);
            foreach (JObject i in Objects(you?["items"]))
            {
                string id = Str(i["id"]);
                if (Str(i["typeId"]) == "D286" && v.inventory.Contains(id))
                    v.items.Add(new GuardianItem { id = id, uses = Number(i["usesLeft"]), readyInMs = Number(i["readyInMs"]) });
            }
            v.reviveTarget = Str((you?["revive"] as JObject)?["targetId"]);
            var hold = you?["hold"] as JObject;
            string holdId = Str(hold?["id"]);
            if (!string.IsNullOrEmpty(holdId))
            {
                v.hold = new GuardianHold
                {
                    id = holdId, kind = Str(hold["kind"]), node = Str(hold["nodeId"]),
                    startedAt = TimeValue(hold["startedAt"]), completeAt = TimeValue(hold["completeAt"]),
                    leaseAt = TimeValue(hold["leaseExpiresAt"])
                };
            }
            return v;
        }

        public static bool IsPlay(string phase) => phase == "R1" || phase == "R2" || phase == "R3";
        private static bool Moving(string phase) => IsPlay(phase) || phase == "PREP" || phase == "BREATHER_1" || phase == "BREATHER_2";

        public static bool CanAct(GuardianWakesView v) => v != null && v.active && v.connected && !v.downed &&
            !v.stopped && !v.hostPaused && v.tracking == "tracking" && !string.IsNullOrEmpty(v.playerId) &&
            Moving(v.phase) && v.nodes.Any(n => n.id == v.nodeId && !n.forbidden);

        private static bool AllCut(GuardianWakesView v) =>
            v.webs.Any(w => w.id == "web-1" && w.state == "cut") &&
            v.webs.Any(w => w.id == "web-2" && w.state == "cut") &&
            v.webs.Any(w => w.id == "web-3" && w.state == "cut");

        private static bool Near(GuardianWakesView v, string from, string to)
        {
            GuardianNode source = v.nodes.Find(n => n.id == from && !n.forbidden);
            return source != null && v.nodes.Any(n => n.id == to && !n.forbidden) &&
                (from == to || source.edges.Contains(to));
        }

        public static GuardianTell Incoming(GuardianWakesView v, int elapsedMs) => v.tells
            .Where(a => a.target == v.playerId && a.hitInMs > elapsedMs)
            .OrderBy(a => a.hitInMs).FirstOrDefault();

        public static bool RejectDodge(TouchDodgeAttempt attempt, string code, string commandId,
            ref string offeredDodge, ref float nextTapAt)
        {
            bool retry = code == "HOST_PAUSED" || code == "SIDESTEP_TOO_EARLY";
            if (!attempt.Rejected(commandId, retry)) return false;
            if (retry)
            {
                // A fresh press still has to pass Actions' current attack and timing checks.
                offeredDodge = null;
                nextTapAt = 0f;
            }
            return true;
        }

        public static bool CanWipe(GuardianWakesView v, int elapsedMs)
        {
            if (!CanAct(v) || v.hold != null || !string.IsNullOrEmpty(v.reviveTarget) ||
                v.phase != "R3" || v.nodeId != "mouth" || !AllCut(v) || !v.nameSpoken ||
                !v.fallen || v.wiping || v.windowMs - elapsedMs <= v.wipeMs) return false;
            // Peer tracking is private. The host checks it again when beginWipe arrives.
            return v.solo || (!string.IsNullOrEmpty(v.strikerId) && v.playerId != v.strikerId &&
                v.players.Any(p => p.id == v.strikerId && p.Available) && !v.revivers.Contains(v.strikerId));
        }

        public static List<GuardianAction> Actions(GuardianWakesView v, int elapsedMs, bool strikeReady = true)
        {
            var actions = new List<GuardianAction>();
            if (!CanAct(v) || v.hold != null) return actions;
            GuardianNode current = v.nodes.Find(n => n.id == v.nodeId);
            GuardianWeb here = v.webs.Find(w => w.node == v.nodeId && w.state == "intact");
            bool busy = !string.IsNullOrEmpty(v.reviveTarget) || v.revivers.Contains(v.playerId);
            bool committed = !v.solo && v.wiping && v.strikerId == v.playerId;
            if (busy)
                actions.Add(new GuardianAction("cancelRevive", "CANCEL REVIVE"));
            else if (IsPlay(v.phase))
            {
                GuardianTell incoming = Incoming(v, elapsedMs);
                if (here == null && incoming != null && incoming.hitInMs - elapsedMs <= 500)
                    actions.Add(new GuardianAction("sidestep", "SIDESTEP NOW", value: incoming.id));

                if (CanWipe(v, elapsedMs))
                    actions.Add(new GuardianAction("beginWipe", "WIPE FOREHEAD", gazeNode: "mouth", holdKind: WipeHold));

                foreach (GuardianWeb web in v.webs.OrderBy(w => w.id, StringComparer.Ordinal))
                {
                    if (committed || web.state != "intact" || web.reserved ||
                        (here != null ? here.id != web.id : !Near(v, web.node, v.nodeId))) continue;
                    actions.Add(new GuardianAction("beginCutWeb", "CUT WEB " + web.id.Substring(4),
                        "webId", web.id, web.node, WebHold));
                }

                if (here != null && !here.reserved && v.sanity >= 10)
                {
                    foreach (GuardianItem item in v.items)
                        if (item.uses > 0 && item.readyInMs <= elapsedMs)
                            actions.Add(new GuardianAction("useItem", "UNWEAVE WITH SHUTTLE", "itemId", item.id, v.nodeId));
                }

                if (here == null)
                {
                    if (v.phase == "R3" && v.nodeId == "spine" && AllCut(v) && !v.nameSpoken)
                        actions.Add(new GuardianAction("speakTrueName", "SPEAK TRUE NAME", gazeNode: "spine"));

                    if (strikeReady)
                    {
                        if (v.phase == "R3" && v.nameSpoken && v.bossPresent && !v.fallen &&
                            !v.invulnerable && Near(v, v.nodeId, v.bossNode))
                            actions.Add(new GuardianAction("strike", "STRIKE GUARDIAN", "targetId", "talos", v.bossNode));
                        foreach (GuardianActor enemy in v.enemies.OrderBy(e => e.node != v.nodeId).ThenBy(e => e.id, StringComparer.Ordinal))
                            if (!string.IsNullOrEmpty(enemy.id) && Near(v, v.nodeId, enemy.node))
                                actions.Add(new GuardianAction("strike", enemy.name == "spider" ? "STRIKE SPIDER" : "STRIKE SPIDERLING",
                                    "targetId", enemy.id, enemy.node));
                    }
                    foreach (GuardianActor ally in v.players)
                        if (!committed && ally.id != v.playerId && !string.IsNullOrEmpty(ally.id) && ally.downed && ally.connected &&
                            !v.reviveTargets.Contains(ally.id) && Near(v, v.nodeId, ally.node))
                            actions.Add(new GuardianAction("revive", "REVIVE " + (ally.name ?? "ALLY"), "targetId", ally.id, ally.node));
                }
            }

            if (!busy && here == null)
            {
                if (v.inventory.Count < 2)
                    foreach (string item in v.nearbyItems)
                        actions.Add(new GuardianAction("pickupItem", "PICK UP SHUTTLE", "itemId", item, v.nodeId));
                foreach (GuardianItem item in v.items)
                    actions.Add(new GuardianAction("dropItem", "DROP SHUTTLE", "itemId", item.id));
            }

            foreach (string edge in current.edges)
            {
                GuardianNode node = v.nodes.Find(n => n.id == edge && !n.forbidden);
                if (node == null || (edge == "tribute-door" && v.bossPresent && !v.fallen && v.bossNode == edge)) continue;
                if (here != null && (v.webs.Any(w => w.node == edge && w.state == "intact") ||
                    (!string.IsNullOrEmpty(v.webEntry) && v.webEntry != edge))) continue;
                actions.Add(new GuardianAction("move", (here != null ? "RETREAT TO " : "MOVE TO ") + (node.label ?? edge),
                    "toNodeId", edge));
            }
            return actions;
        }

        public static HudBand StatusBand(GuardianWakesView v, float safeTop, bool safetyOverlay) =>
            HauntArHudBands.ResolveWave13Banner(safeTop, v.phase == "BREATHER_1" || v.phase == "BREATHER_2",
                safetyOverlay || v.stopped || v.hostPaused);

        public static string Status(GuardianWakesView v, int elapsedMs)
        {
            if (v.stopped) return "All-stop active";
            if (v.hostPaused) return "Waiting for host to reconnect";
            if (v.outcome == Win) return "GUARDIAN UNMADE";
            if (v.outcome == ThirdRecovery) return "Guardian recovered three times";
            if (v.phase == "FAILED") return "Haunt failed";
            if (v.downed) return "Downed. Wait for an ally to revive you";
            if (v.tracking != "tracking") return "Restore room tracking";
            if (v.phase == "LOBBY") return v.solo ? "Solo: hard. You may strike and wipe" : "Waiting for the host";
            if (v.phase == "PREP") return "Optional: pick up Athena's Shuttle at Hall";
            if (v.phase == "BREATHER_1" || v.phase == "BREATHER_2") return "Breather. Regroup at Hall";
            if (!IsPlay(v.phase)) return "";

            GuardianTell incoming = Incoming(v, elapsedMs);
            if (incoming != null)
            {
                string attack = incoming.kind == "stone-grind" ? "Stone grind" :
                    (incoming.kind == "spider-bite" ? "Spider bite" : "Spiderling bite");
                int remaining = incoming.hitInMs - elapsedMs;
                if (remaining > 500) return attack + $" · incoming in {remaining / 1000f:0.0}s";
                if (v.hold != null) return attack + " · Hold active";
                if (v.webs.Any(w => w.node == v.nodeId && w.state == "intact")) return attack + " · Retreat from the web";
                return attack + " · SIDESTEP NOW";
            }
            if (v.bossTell == "GUARDIAN_STEP" && v.bossTellMs > elapsedMs) return "Guardian stepping";
            if (v.phase == "R1") return "R1 · Clear three spiderlings and cut web 1";
            if (v.phase == "R2") return v.wave == 1 ? "R2 · Wave 1 of 2. Clear the spiderlings" :
                "R2 · Wave 2 of 2. Cut web 2 and clear the spiders. Guardian invulnerable";
            if (!AllCut(v)) return "R3 · Cut all three webs";
            if (!v.nameSpoken) return "R3 · Go to Spine and speak the name";
            if (!v.fallen) return $"NAME SPOKEN · Strike the guardian together · Recoveries {v.recoveries}/{v.maxRecoveries}";

            string striker = v.players.Find(p => p.id == v.strikerId)?.name ?? "Striker";
            string timing = $"{Math.Max(0, v.windowMs - elapsedMs) / 1000f:0.0}s left · Recoveries {v.recoveries}/{v.maxRecoveries}";
            if (v.wiping)
                return !v.solo && v.strikerId == v.playerId ? "Maintain the fall for your ally · " + timing :
                    $"Forehead wipe {v.wipeProgressMs / 1000f:0.0}/{v.wipeMs / 1000f:0.0}s · {timing}";
            if (v.windowMs - elapsedMs <= v.wipeMs) return "Too late to start a wipe · " + timing;
            if (!v.solo && v.strikerId == v.playerId) return "You are the Striker. An ally must wipe at Mouth · " + timing;
            if (!v.solo && !v.players.Any(p => p.id == v.strikerId && p.Available))
                return "Striker unavailable. Prepare for recovery · " + timing;
            return (v.solo ? "Guardian down" : striker + " holds the guardian down") + " · Wipe at Mouth · " + timing;
        }

        public static string Feedback(string code)
        {
            switch (code)
            {
                case "WEBS_NOT_CUT": return "Cut all three webs first";
                case "NAME_NOT_SPOKEN": return "Speak the name at Spine first";
                case "NODE_WEBBED": return "Cut the web or retreat along your entry path";
                case "NODE_BLOCKED": return "Guardian blocks the doorway. Use another route";
                case "WEB_RESERVED": return "Someone is cutting that web";
                case "NOT_NEAR_WEB": return "Move onto the web or to an open adjacent room";
                case "NOT_ON_WEB": return "Stand on the intact web to use the shuttle";
                case "ITEM_COOLDOWN": return "Shuttle cooling down. Cut by hand";
                case "ITEM_SPENT": return "Shuttle spent. Cut by hand";
                case "INSUFFICIENT_SANITY": return "Shuttle needs 10 sanity. Cut by hand";
                case "TALOS_INVULNERABLE": return "Clear the spiders. The guardian is invulnerable this round";
                case "GUARDIAN_NOT_DOWN": return "Land enough strikes to bring the guardian down";
                case "GUARDIAN_DOWN": return "Guardian down. Wipe at Mouth";
                case "WIPER_SAME_AS_STUNNER": return "Another player must wipe at Mouth";
                case "STRIKER_BUSY":
                case "STRIKER_UNAVAILABLE": return "Wipe needs an available Striker";
                case "STRIKER_COMMITTED": return "Maintain the fall while your ally wipes";
                case "WIPE_IN_PROGRESS": return "An ally is already wiping";
                case "WINDOW_TOO_SHORT":
                case "WINDOW_CLOSED": return "Wipe window closed. Prepare for recovery";
                case "LEASE_EXPIRED":
                case "NO_ACTIVE_HOLD":
                case "STALE_CHANNEL":
                case "HOLD_INTERRUPTED": return "Hold interrupted. Check the objective before trying again";
                case "SIDESTEP_TOO_EARLY": return "Sidestep in the final half-second";
                case "OUT_OF_RANGE": return "Move closer to your target";
                case "WRONG_NODE": return "Move to the objective room";
                case "TRACKING_PAUSED": return "Restore room tracking";
                default: return null;
            }
        }
    }

    /// <summary>Tracks a locally initiated hold. Server snapshots supply the channel and clock.</summary>
    public sealed class GuardianHoldInput
    {
        public GuardianAction Action { get; private set; }
        public string ChannelId { get; private set; }
        public bool Released { get; private set; }
        public bool AwaitingPauseSnapshot { get; private set; }
        private string anchor;
        private string phase;
        private int generation;
        private long startedAt;
        private float beganAt;
        private float? pausedAt;
        private float nextAckAt;
        private float nextFinishAt;

        public void Begin(GuardianAction action, GuardianWakesView view, float now)
        {
            Clear();
            Action = action;
            anchor = view.nodeId;
            phase = view.phase;
            generation = view.generation;
            startedAt = view.at;
            beganAt = now;
        }

        public void Release() => Released = true;

        public void Clear()
        {
            Action = null;
            ChannelId = null;
            Released = false;
            AwaitingPauseSnapshot = false;
            pausedAt = null;
            nextAckAt = 0f;
            nextFinishAt = 0f;
        }

        public void Rejected(string code, bool begin)
        {
            if (begin)
            {
                if (ChannelId == null) Clear();
                return;
            }
            if (code == "HOST_PAUSED" && ChannelId != null)
            {
                // The error frame can arrive before the paused snapshot. Do not spend a release or
                // extrapolate the old clock. On a short thaw, retry without the rejected send's cooldown.
                AwaitingPauseSnapshot = true;
                nextAckAt = nextFinishAt = 0f;
            }
            else if (code == "NO_ACTIVE_HOLD" || code == "STALE_CHANNEL" || code == "LEASE_EXPIRED")
                Clear();
        }

        public bool Observe(GuardianWakesView view)
        {
            if (Action == null) return false;
            AwaitingPauseSnapshot = false;
            if (view == null || !view.active || view.stopped || view.generation != generation ||
                view.phase != phase || view.nodeId != anchor || view.downed || !view.connected ||
                view.tracking != "tracking")
            {
                Clear();
                return false;
            }

            GuardianHold hold = view.hold;
            if (ChannelId != null && hold?.id != ChannelId)
            {
                Clear();
                return true;
            }
            if (hold != null && hold.kind == Action.holdKind && hold.node == anchor && hold.startedAt >= startedAt)
                ChannelId = hold.id;
            return false;
        }

        public GuardianAction Step(GuardianWakesView view, int elapsedMs, float now, bool hostPaused = false)
        {
            if (Action == null || view.stopped) return null;
            if (AwaitingPauseSnapshot || hostPaused || view.hostPaused)
            {
                if (!pausedAt.HasValue) pausedAt = now;
                return null;
            }
            if (pausedAt.HasValue)
            {
                beganAt += now - pausedAt.Value;
                pausedAt = null;
            }
            if (ChannelId == null)
            {
                if (now - beganAt >= 1.5f) Clear();
                return null;
            }
            if (Released) return new GuardianAction("cancel", "", "channelId", ChannelId);

            GuardianHold hold = view.hold;
            if (hold == null || hold.id != ChannelId) return null;
            long estimatedAt = view.at + (long)elapsedMs;
            if (estimatedAt >= hold.leaseAt) return null;
            if (Action.holdKind == GuardianWakesLogic.WipeHold && elapsedMs >= view.windowMs) return null;

            if (now >= nextAckAt)
                return new GuardianAction("holdAck", "", "channelId", ChannelId);
            if (estimatedAt >= hold.completeAt && now >= nextFinishAt)
                return new GuardianAction(Action.holdKind == GuardianWakesLogic.WebHold ? "finishCutWeb" : "finishWipe",
                    "", "channelId", ChannelId);
            return null;
        }

        public void Sent(string verb, float now)
        {
            if (verb == "holdAck") nextAckAt = now + GuardianWakesLogic.AckMs / 1000f;
            else if (verb == "cancel") Clear();
            else nextFinishAt = now + 0.45f;
        }

        public float Progress(GuardianWakesView view, int elapsedMs)
        {
            GuardianHold hold = view.hold;
            if (hold == null || ChannelId != hold.id || hold.completeAt <= hold.startedAt) return 0f;
            double credited = view.at - hold.startedAt + (double)elapsedMs;
            return Mathf.Clamp01((float)(credited / (hold.completeAt - hold.startedAt)));
        }
    }

    /// <summary>H7-03 scoped HUD and local gaze, gesture and touch input.</summary>
    [DisallowMultipleComponent]
    public sealed class GuardianWakesArPresenter : MonoBehaviour
    {
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 35;

        private readonly GuardianHoldInput holdInput = new GuardianHoldInput();

        private GazeDwellTracker gaze;
        private GuardianWakesView current;
        private MinotaurView sourceSnapshot;
        private float receivedAt, strikeReadyAt, nextTapAt, cueUntil, nextPaintAt, gazeLostAt;
        private string selectedKey, pressedKey, gazeKey, gazeLatch, offeredDodge, cue;
        private readonly TouchDodgeAttempt dodgeAttempt = new TouchDodgeAttempt();
        private string beginCommandId, ackCommandId, holdCommandId, actionCommandId;
        private bool wired, visible = true, gazeHold, pointerHold, buttonHeld;
        private Canvas canvas;
        private Image banner;
        private Text status, actionText, arCue;
        private Button actionButton, nextButton;
        private RectTransform progress;
        private List<GuardianAction> choices = new List<GuardianAction>();

        public GuardianWakesView CurrentView => current;
        public GuardianAction CurrentRecommendation => SelectedAction();
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => holdInput.Action != null;
        public bool HandsFreeMode
        {
            get => handsFreeMode;
            set
            {
                if (handsFreeMode == value) return;
                handsFreeMode = value;
                if (gazeHold) ReleaseHold();
                ResetGaze();
            }
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            ReleaseHold();
            Unwire();
            ClearSession();
            client = c;
            tracker = t;
            poseSource = p != null ? p : FindObjectOfType<RoomLocationPoseSource>();
            handsFreeController = handsFree != null ? handsFree : FindObjectOfType<SpatialArHandsFreeController>();
            if (isActiveAndEnabled) Wire();
        }

        public void SetUiVisible(bool value)
        {
            visible = value;
            if (canvas != null) canvas.enabled = value && current != null;
            if (!value) ReleaseHold();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            Font font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            canvas = B4Ui.MakeCanvas("GuardianWakesHudCanvas", sortingOrder, transform);
            var panel = new GameObject("GuardianStatus", typeof(RectTransform), typeof(Image));
            panel.transform.SetParent(canvas.transform, false);
            banner = panel.GetComponent<Image>();
            banner.color = new Color(0.08f, 0.05f, 0.03f, 0.94f);
            banner.raycastTarget = false;
            status = B4Ui.MakeText(panel.transform, "Status", "", 25, font, TextAnchor.MiddleCenter, Color.white);
            status.raycastTarget = false;
            status.supportRichText = false;
            status.verticalOverflow = VerticalWrapMode.Truncate;
            status.resizeTextForBestFit = true;
            status.resizeTextMinSize = 14;
            status.resizeTextMaxSize = 25;
            B4Ui.Anchor(status.rectTransform, 0.02f, 0f, 0.98f, 1f);

            HudBand band = HauntArHudBands.ActionBand;
            float split = band.xMax - 0.11f;
            var color = new Color(0.25f, 0.16f, 0.09f, 0.98f);
            actionButton = B4Ui.MakeButton(canvas.transform, "GuardianAction", "", font, color,
                band.xMin, band.yMin, split, band.yMax);
            actionText = actionButton.GetComponentInChildren<Text>(true);
            actionText.resizeTextForBestFit = true;
            actionText.resizeTextMinSize = 14;
            actionText.resizeTextMaxSize = 24;
            progress = B4Ui.AddHoldBar(actionButton);
            B4HoldButton button = actionButton.gameObject.AddComponent<B4HoldButton>();
            button.PointerPressed += OnPointerPressed;
            button.Released += OnPointerReleased;
            button.PointerClicked += _ => OnPointerClicked();
            button.Submitted += OnSubmit;
            nextButton = B4Ui.MakeButton(canvas.transform, "GuardianNextAction", "NEXT", font, color,
                split + 0.005f, band.yMin, band.xMax, band.yMax);
            nextButton.onClick.AddListener(CycleAction);
            arCue = B4Ui.MakeText(canvas.transform, "GuardianObjectiveCue", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            arCue.raycastTarget = false;
            arCue.gameObject.SetActive(false);
            canvas.enabled = false;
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
            ReleaseHold();
            Unwire();
            ClearSession();
        }

        private void Wire()
        {
            if (wired) return;
            wired = true;
            if (client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.AllStopped += OnAllStop;
                client.LinkStateChanged += OnLinkChanged;
                client.ActionsPausedChanged += OnPaused;
                client.ServerErrorWithCommand += OnServerError;
                if (client.IsCurrentSession(client.View)) OnSnapshot(client.View);
            }
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash += OnSlash;
                handsFreeController.OnPhonePoke += OnPoke;
            }
        }

        private void Unwire()
        {
            if (!wired) return;
            wired = false;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.AllStopped -= OnAllStop;
                client.LinkStateChanged -= OnLinkChanged;
                client.ActionsPausedChanged -= OnPaused;
                client.ServerErrorWithCommand -= OnServerError;
            }
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash -= OnSlash;
                handsFreeController.OnPhonePoke -= OnPoke;
            }
        }

        private void ClearSession()
        {
            holdInput.Clear();
            current = null;
            sourceSnapshot = null;
            choices.Clear();
            selectedKey = pressedKey = offeredDodge = cue = null;
            dodgeAttempt.Clear();
            beginCommandId = ackCommandId = holdCommandId = actionCommandId = null;
            strikeReadyAt = nextTapAt = nextPaintAt = 0f;
            pointerHold = buttonHeld = false;
            ResetGaze();
            if (canvas != null) canvas.enabled = false;
        }

        private void ResetGaze()
        {
            gaze.Reset();
            gazeHold = false;
            gazeKey = null;
            ClearGazeLatch();
            gazeLostAt = -1f;
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined) ClearSession();
        }

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            ClearSession();
        }

        private void OnPaused(bool paused, string reason)
        {
            if (!paused || current == null) return;
            if (client.Stopped) ClearSession();
            else if (client.ActionsPausedForTracking) ReleaseHold();
        }

        private void OnSnapshot(MinotaurView snapshot)
        {
            if (client == null || !client.IsCurrentSession(snapshot))
            {
                ClearSession();
                return;
            }

            GuardianWakesView next = GuardianWakesLogic.Parse(snapshot.raw);
            if (!next.active || string.IsNullOrEmpty(client.PlayerId) || next.playerId != client.PlayerId)
            {
                ClearSession();
                return;
            }

            if (current != null && sourceSnapshot.joinGeneration != snapshot.joinGeneration)
                ClearSession();

            if (current != null && (current.generation != next.generation || current.phase != next.phase))
            {
                holdInput.Clear();
                pointerHold = buttonHeld = false;
                pressedKey = selectedKey = cue = null;
                beginCommandId = ackCommandId = holdCommandId = actionCommandId = null;
                dodgeAttempt.Clear();
                offeredDodge = null;
                strikeReadyAt = 0f;
                ResetGaze();
            }

            GuardianAction previousHold = holdInput.Action;
            bool released = holdInput.Released;
            if (holdInput.Observe(next) && !released)
            {
                bool completed = previousHold.holdKind == GuardianWakesLogic.WebHold
                    ? next.webs.Any(w => w.id == previousHold.value && w.state == "cut")
                    : next.outcome == GuardianWakesLogic.Win;
                if (!completed) Cue("Hold interrupted. Check the objective before trying again");
            }
            dodgeAttempt.Observe(GuardianWakesLogic.Incoming(next, 0)?.id);
            current = next;
            sourceSnapshot = snapshot;
            receivedAt = Time.realtimeSinceStartup;
            RefreshChoices(receivedAt);
            nextPaintAt = 0f;
        }

        private void OnServerError(string code, string message, string commandId)
        {
            if (!IsCurrent() || string.IsNullOrEmpty(commandId)) return;
            bool begin = commandId == beginCommandId;
            if (GuardianWakesLogic.RejectDodge(dodgeAttempt, code, commandId, ref offeredDodge, ref nextTapAt))
            {
                nextPaintAt = 0f;
                if (code == "HOST_PAUSED") return;
            }
            else if (begin || commandId == holdCommandId || commandId == ackCommandId)
                holdInput.Rejected(code, begin);
            else if (commandId != actionCommandId) return;
            if (code == "HOLD_TOO_SHORT") return;
            string feedback = GuardianWakesLogic.Feedback(code);
            if (feedback != null) Cue(feedback);
        }

        private void Cue(string text)
        {
            cue = text;
            cueUntil = Time.realtimeSinceStartup + 2.5f;
            nextPaintAt = 0f;
        }

        private bool IsCurrent() => current != null && client != null && client.IsCurrentSession(sourceSnapshot) &&
            current.generation == client.StopGeneration;

        private bool HostPaused => client.HostPaused || current.hostPaused || holdInput.AwaitingPauseSnapshot;

        private bool HasRequiredLocalization() => RoomLocationPoseSource.MatchesFrame(tracker, client) &&
            (!requireRoomLocalization || tracker == null || !tracker.IsActive ||
             (tracker.GameLocation != null && tracker.GameLocation.IsRoomLocationValid));

        private bool CanInput() => visible && IsCurrent() && !client.ActionsPaused && !holdInput.AwaitingPauseSnapshot &&
            GuardianWakesLogic.CanAct(current) && HasRequiredLocalization();

        private int Elapsed(float now) => current == null || HostPaused || current.stopped
            ? 0 : Mathf.Max(0, Mathf.FloorToInt((now - receivedAt) * 1000f));

        private void RefreshChoices(float now)
        {
            choices = CanInput() ? GuardianWakesLogic.Actions(current, Elapsed(now), now >= strikeReadyAt) : new List<GuardianAction>();
            choices.RemoveAll(a => a.verb == "sidestep" && dodgeAttempt.Blocks(a.value));
            GuardianAction dodge = choices.Find(a => a.verb == "sidestep");
            if (dodge != null && !buttonHeld && offeredDodge != dodge.value)
            {
                offeredDodge = dodge.value;
                selectedKey = dodge.Key;
            }
        }

        private GuardianAction SelectedAction() => choices.Find(a => a.Key == selectedKey) ?? choices.FirstOrDefault();

        private void CycleAction()
        {
            if (IsHolding || choices.Count < 2) return;
            int index = choices.IndexOf(SelectedAction());
            selectedKey = choices[(index + 1) % choices.Count].Key;
            nextPaintAt = 0f;
        }

        private void OnPointerPressed(int pointerId)
        {
            if (buttonHeld || !CanInput() || !visible) return;
            buttonHeld = true;
            GuardianAction action = SelectedAction();
            pressedKey = action?.Key;
            pointerHold = action != null && action.IsHold && !IsHolding;
            if (pointerHold) Execute(action);
        }

        private void OnPointerReleased()
        {
            buttonHeld = false;
            if (pointerHold) ReleaseHold();
        }

        private void OnPointerClicked()
        {
            if (!visible) return;
            if (pointerHold)
            {
                pointerHold = false;
                return;
            }
            if (IsHolding)
            {
                ReleaseHold();
                return;
            }
            if (pressedKey != null)
            {
                GuardianAction action = choices.Find(a => a.Key == pressedKey && !a.IsHold);
                if (action != null) Execute(action);
            }
            pressedKey = null;
        }

        // Keyboard and controller players can start a timed hold with Submit and cancel with another Submit.
        private void OnSubmit()
        {
            if (!visible) return;
            if (IsHolding) ReleaseHold();
            else Execute(SelectedAction());
        }

        private void OnSlash(float magnitude)
        {
            if (!HandsFreeMode || IsHolding || !CanInput()) return;
            GuardianAction chosen = choices.FirstOrDefault(a => a.verb == "strike" && IsAimedAt(a));
            Execute(chosen);
        }

        private void OnPoke(float magnitude)
        {
            if (!HandsFreeMode || IsHolding || !CanInput()) return;
            GuardianAction chosen = choices.FirstOrDefault(a => (a.verb == "speakTrueName" || a.verb == "pickupItem" ||
                a.verb == "revive" || a.verb == "useItem") && IsAimedAt(a));
            Execute(chosen);
        }

        private bool TryObjectiveRoomPoint(GuardianAction action, out Vector3 target)
        {
            target = default;
            if (action?.gazeNode == null || poseSource == null) return false;
            var package = poseSource.ActivePackage;
            if (package?.nodeBindings == null) return false;
            var binding = package.nodeBindings.FirstOrDefault(n => n != null && n.nodeId == action.gazeNode);
            if (binding == null) return false;
            var convention = tracker != null ? tracker.LastFrameConvention : RoomFrameConvention.OpenCvYDown;
            target = binding.GetUnityRoomPosition(package, convention) + Vector3.up;
            return true;
        }

        private GazeLockState EvaluateGaze(GuardianAction action, float dt, float dwell)
        {
            if (handsFreeController == null || !handsFreeController.HandsFreeEnabled ||
                !TryObjectiveRoomPoint(action, out Vector3 room) ||
                !poseSource.TryGetRoomPose(out Vector3 position, out Quaternion rotation)) return default;

            var convention = tracker != null ? tracker.LastFrameConvention : RoomFrameConvention.OpenCvYDown;
            if (!poseSource.ActivePackage.TryUnityRoomPointToCanonicalRoom(room, out Vector3 target, convention)) return default;

            // TryGetRoomPose returns a canonical right-handed camera orientation with local -Z forward.
            Vector3 forward = rotation * Vector3.back;
            if (dt > 0f)
                return handsFreeController.Detector.EvaluateGazeDwell(ref gaze, position, forward,
                    target, dt, handsFreeController.LastMotion.IsStill, requiredDwellSeconds: dwell, requireStillness: !IsHolding);
            var probe = new GazeDwellTracker();
            return handsFreeController.Detector.EvaluateGazeDwell(ref probe, position, forward,
                target, 0f, true, requiredDwellSeconds: dwell, requireStillness: false);
        }

        private void TickGaze(float now)
        {
            bool maintainingHold = gazeHold && IsHolding && !holdInput.Released;
            if (!HandsFreeMode || handsFreeController == null || !handsFreeController.HandsFreeEnabled)
            {
                if (maintainingHold) ReleaseHold();
                return;
            }
            if (!maintainingHold && !CanInput()) return;

            GuardianAction target = maintainingHold ? holdInput.Action :
                choices.FirstOrDefault(a => a.IsHold && IsAimedAt(a));
            if (target?.Key != gazeKey)
            {
                gaze.Reset();
                gazeKey = target?.Key;
            }
            if (target == null)
            {
                // Keep the latch while the same target is still in view, even if its hold is temporarily unavailable.
                GuardianAction latched = gazeLatchTarget;
                if (latched == null || !IsAimedAt(latched)) ClearGazeLatch();
                return;
            }

            GazeLockState lockState = EvaluateGaze(target, Time.unscaledDeltaTime, 0.65f);
            if (gazeHold && IsHolding)
            {
                if (lockState.inCone && lockState.inRange) gazeLostAt = -1f;
                else if (gazeLostAt < 0f) gazeLostAt = now;
                else if (now - gazeLostAt >= 0.45f) ReleaseHold();
            }
            else if (!IsHolding && !buttonHeld && lockState.locked && gazeLatch != target.Key && Execute(target))
            {
                gazeHold = true;
                gazeLostAt = -1f;
                gazeLatch = target.Key;
                gazeLatchTarget = target;
            }
        }

        private GuardianAction gazeLatchTarget;

        private bool IsAimedAt(GuardianAction action)
        {
            GazeLockState probe = EvaluateGaze(action, 0f, 0.05f);
            return probe.inCone && probe.inRange;
        }

        private void ClearGazeLatch()
        {
            gazeLatch = null;
            gazeLatchTarget = null;
        }

        private bool Send(GuardianAction action, out string commandId)
        {
            string id = null;
            bool sent = client.TrySend(action.verb, out _, frame =>
            {
                id = (string)frame["commandId"];
                action.WritePayload(frame);
            });
            commandId = id;
            return sent;
        }

        private bool Execute(GuardianAction requested)
        {
            if (requested == null || IsHolding || !CanInput()) return false;
            float now = Time.realtimeSinceStartup;
            if (now < nextTapAt) return false;
            RefreshChoices(now);
            GuardianAction action = choices.Find(a => a.Key == requested.Key);
            if (action == null || !Send(action, out string id)) return false;
            nextTapAt = now + 0.25f;
            if (action.IsHold)
            {
                gazeHold = false;
                holdInput.Begin(action, current, now);
                beginCommandId = id;
                ackCommandId = holdCommandId = null;
            }
            else
            {
                if (action.verb == "sidestep") dodgeAttempt.Sent(action.value, id);
                else actionCommandId = id;
                if (action.verb == "strike") strikeReadyAt = now + 1f;
            }
            nextPaintAt = 0f;
            return true;
        }

        private void ReleaseHold()
        {
            if (!IsHolding) return;
            holdInput.Release();
            gazeHold = false;
            if (IsCurrent() && !client.Stopped) TickHold(Time.realtimeSinceStartup);
        }

        private void TickHold(float now)
        {
            GuardianAction action = holdInput.Step(current, Elapsed(now), now, HostPaused);
            if (action == null || !Send(action, out string id)) return;
            if (action.verb == "holdAck") ackCommandId = id;
            else holdCommandId = id;
            holdInput.Sent(action.verb, now);
        }

        private void Update()
        {
            if (!IsCurrent())
            {
                if (canvas != null) canvas.enabled = false;
                return;
            }

            float now = Time.realtimeSinceStartup;
            bool canInput = CanInput();
            bool invalidated = !visible || client.ActionsPausedForTracking || !HasRequiredLocalization();
            if (IsHolding && !holdInput.Released && (invalidated || (!canInput && !HostPaused)))
                ReleaseHold();
            if (!canInput && !HostPaused) gaze.Reset();
            if (IsHolding && !client.Stopped) TickHold(now);

            // Recompute choices on the same cadence as the text, including the dodge and wipe timing gates.
            if (now < nextPaintAt) { TickGaze(now); return; }
            nextPaintAt = now + 0.075f;
            RefreshChoices(now);
            TickGaze(now);
            Draw(now, canInput);
        }

        private void Draw(float now, bool canInput)
        {
            canvas.enabled = visible;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking, HostPaused);
            HudBand band = GuardianWakesLogic.StatusBand(current,
                HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.gameObject.SetActive(band.visible);
            if (band.visible)
            {
                B4Ui.Anchor((RectTransform)banner.transform, band.xMin, band.yMin, band.xMax, band.yMax);
                status.text = cue != null && now < cueUntil ? cue : GuardianWakesLogic.Status(current, Elapsed(now));
            }

            GuardianAction choice = SelectedAction();
            bool holding = IsHolding;
            // B4HoldButton releases on disable. Keep the pressed surface through a host freeze.
            bool frozenHold = holding && HostPaused && !client.Stopped;
            actionButton.gameObject.SetActive(frozenHold || (canInput && (holding || choice != null)));
            nextButton.gameObject.SetActive(canInput && !holding && choices.Count > 1);
            if (actionButton.gameObject.activeSelf)
                actionText.text = holding ? holdInput.Action.label + (holdInput.Released ? " · RELEASING" : "…") : choice.IsHold ? "HOLD TO " + choice.label : choice.label;
            progress.anchorMax = new Vector2(holding ? holdInput.Progress(current, Elapsed(now)) : 0f, progress.anchorMax.y);
            DrawObjectiveCue(canInput ? (holding ? holdInput.Action : choice) : null);
        }

        private void DrawObjectiveCue(GuardianAction action)
        {
            arCue.gameObject.SetActive(false);
            if (!HandsFreeMode || tracker == null || tracker.GameLocation == null ||
                !tracker.GameLocation.IsRoomLocationValid || !TryObjectiveRoomPoint(action, out Vector3 room) ||
                !tracker.GameLocation.TryRoomToWorldPosition(room, out Vector3 world)) return;
            Camera camera = tracker.TrackedCamera != null ? tracker.TrackedCamera : Camera.main;
            if (camera == null) return;
            Vector3 point = camera.WorldToViewportPoint(world);
            if (point.z <= 0f || point.x < 0.12f || point.x > 0.88f || point.y < 0.48f || point.y > 0.63f) return;

            arCue.text = action.label;
            B4Ui.Anchor(arCue.rectTransform, point.x - 0.12f, point.y - 0.02f, point.x + 0.12f, point.y + 0.02f);
            arCue.gameObject.SetActive(true);
        }
    }
}
