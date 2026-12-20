using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    public enum BruteActionKind
    {
        None, BeginBoard, FinishBoard, BeginWipe, FinishWipe, HoldAck, Cancel,
        Sidestep, Strike, UseItem, PickupItem, DropItem, Revive, CancelRevive
    }

    public readonly struct BruteAction
    {
        public readonly BruteActionKind Kind;
        public readonly string ItemId, TargetId, ChannelId, Label;

        public BruteAction(BruteActionKind kind, string label = null, string itemId = null,
            string targetId = null, string channelId = null)
        {
            Kind = kind;
            Label = label;
            ItemId = itemId;
            TargetId = targetId;
            ChannelId = channelId;
        }

        public bool BeginsHold => Kind == BruteActionKind.BeginBoard || Kind == BruteActionKind.BeginWipe;
    }

    public sealed class BruteView
    {
        public string ScenarioId, Phase, MyId, MyNode, HoldId, HoldKind, StrikerId, WiperId, BoarderId;
        public string BossNode, BossState, Outcome, Windup, WindupTarget, ReviveTarget, SoloNotice, IncomingId;
        public int BoardHp, BoardMax, BoardProgress, WipeProgress, FallMs, FailedFalls, MaxFalls;
        public int HoldRemainingMs, IncomingMs = -1, WindupMs, StrikeReadyMs, ReviveMs, Hp;
        public long At, LeaseExpiresAt, StopGeneration;
        public bool Solo, Present, Able, HostPaused, StrikerAvailable, RepairedThisRound;
        public readonly List<string> Inventory = new List<string>();
        public readonly List<string> ItemsHere = new List<string>();
        public readonly List<string> StrikeTargets = new List<string>();
        public readonly List<string> ThrowableTargets = new List<string>();
        public readonly List<string> ReviveTargets = new List<string>();
        public readonly List<string> TagCues = new List<string>();
        public readonly Dictionary<string, string> Names = new Dictionary<string, string>(StringComparer.Ordinal);

        public bool IsBrute => ScenarioId == BruteLogic.ScenarioId;
        public bool HasSeat => !string.IsNullOrEmpty(MyId);
        public bool Playing => Phase == "R1" || Phase == "R2" || Phase == "R3";
        public bool Breather => Phase == "BREATHER_1" || Phase == "BREATHER_2";
        public bool Busy => HoldKind != null || ReviveTarget != null;
        public bool StrikerCommitted => !Solo && MyId == StrikerId && WiperId != null;
        public string Name(string id) => id == null ? "" : Names.TryGetValue(id, out string name) ? name : "player";
    }

    public static class BruteLogic
    {
        public const string ScenarioId = "H1-02.lay-them-to-rest";
        public const string BoardNode = "spine", WipeNode = "mouth";
        public const int BoardMs = 10000, WipeMs = 3000, DodgeMs = 500;
        public const float AckSeconds = 0.5f;

        private static string Str(JToken value) => value?.Type == JTokenType.String ? (string)value : null;
        private static long Long(JToken value, long fallback = 0) =>
            value?.Type == JTokenType.Integer && long.TryParse(value.ToString(), out long parsed) ? parsed : fallback;
        private static int Ms(JToken value, int fallback = 0) => (int)Math.Min(int.MaxValue, Math.Max(0, Long(value, fallback)));
        private static bool Flag(JToken value, bool fallback = false) => value?.Type == JTokenType.Boolean ? (bool)value : fallback;
        private static IEnumerable<JObject> Objects(JToken token) => (token as JArray ?? new JArray()).Children<JObject>();

        private static void ReadIds(JToken token, List<string> output)
        {
            if (!(token is JArray entries)) return;
            foreach (JToken entry in entries)
            {
                string id = Str(entry);
                if (!string.IsNullOrWhiteSpace(id)) output.Add(id);
            }
        }

        public static BruteView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            var haunt = snapshot?["haunt"] as JObject;
            var round = snapshot?["round"] as JObject;
            var board = haunt?["barricade"] as JObject;
            var repair = board?["repair"] as JObject;
            var boss = haunt?["brute"] as JObject;
            var fall = boss?["fall"] as JObject;
            var wipe = fall?["wipe"] as JObject;
            var windup = boss?["windup"] as JObject;
            var view = new BruteView
            {
                ScenarioId = Str(snapshot?["scenarioId"]) ?? Str(haunt?["scenarioId"]) ?? Str(round?["scenarioId"]),
                Phase = Str(haunt?["phase"]) ?? Str(round?["state"]),
                At = Long(snapshot?["at"]), StopGeneration = Long(snapshot?["stopGeneration"]),
                HostPaused = Flag(haunt?["hostPaused"]), Solo = Flag(haunt?["soloHard"]), SoloNotice = Str(haunt?["soloNotice"]),
                BoardHp = Ms(board?["hp"]), BoardMax = Ms(board?["maxHp"]), RepairedThisRound = Flag(board?["repairedThisRound"]),
                BoarderId = Str(repair?["boarderId"]), BoardProgress = Math.Min(BoardMs, Ms(repair?["progressMs"])),
                Present = Flag(boss?["present"]), BossState = Str(boss?["state"]), BossNode = Str(boss?["nodeId"]),
                FallMs = Ms(fall?["remainingMs"]), StrikerId = Str(fall?["strikerId"]),
                WiperId = Str(wipe?["wiperId"]), WipeProgress = Math.Min(WipeMs, Ms(wipe?["progressMs"])),
                FailedFalls = Ms(boss?["failedFalls"]), MaxFalls = Ms(boss?["maxFalls"], 3),
                Outcome = Str(haunt?["outcome"]) ?? Str(boss?["outcome"]),
                Windup = Str(windup?["kind"]), WindupTarget = Str(windup?["targetId"]), WindupMs = Ms(windup?["hitInMs"])
            };
            if (!view.IsBrute) return view;

            var claimed = new HashSet<string>(StringComparer.Ordinal);
            bool strikerReviving = false;
            foreach (JObject revive in Objects(haunt?["revives"]))
            {
                claimed.Add(Str(revive["targetId"]));
                if (view.StrikerId != null && Str(revive["reviverId"]) == view.StrikerId) strikerReviving = true;
            }

            var you = snapshot?["you"] as JObject;
            if (currentSession && !string.IsNullOrEmpty(playerId) && Str(you?["id"]) == playerId)
            {
                view.MyId = playerId;
                view.MyNode = Str(you["nodeId"]);
                view.Able = Flag(you["connected"]) && !Flag(you["downed"]) && Str(you["trackingState"]) == "tracking";
                view.Hp = Ms(you["hp"], 100);
                view.StrikeReadyMs = Ms(you["strikeReadyInMs"]);
                ReadIds(you["inventory"], view.Inventory);
                ReadIds(you["nearbyItems"], view.ItemsHere);
                ReadIds(you["strikeTargets"], view.StrikeTargets);
                var hold = you["hold"] as JObject;
                view.HoldId = Str(hold?["id"]);
                view.HoldKind = Str(hold?["kind"]);
                view.HoldRemainingMs = Ms(hold?["remainingMs"], int.MaxValue);
                view.LeaseExpiresAt = Long(hold?["leaseExpiresAt"]);
                view.ReviveTarget = Str((you["revive"] as JObject)?["targetId"]);
            }

            var nearby = new List<string>();
            var forbidden = new HashSet<string>(StringComparer.Ordinal);
            foreach (JObject node in Objects(snapshot?["nodes"]))
            {
                string id = Str(node["id"]);
                if (Flag(node["forbidden"])) forbidden.Add(id);
                if (view.HasSeat && id == view.MyNode)
                    ReadIds(node["connections"], nearby);
            }

            foreach (JObject player in Objects(snapshot?["players"]))
            {
                string id = Str(player["id"]);
                if (string.IsNullOrEmpty(id)) continue;
                view.Names[id] = Str(player["name"]) ?? "player";
                bool connected = Flag(player["connected"]);
                bool downed = Flag(player["downed"]);
                if (id == view.StrikerId)
                    view.StrikerAvailable = connected && !downed && !Flag(player["stone"]) && !strikerReviving && id != view.BoarderId;
                string node = Str(player["nodeId"]);
                if (view.HasSeat && id != view.MyId && connected && downed && !claimed.Contains(id) &&
                    !string.IsNullOrEmpty(node) && (node == view.MyNode || (nearby.Contains(node) && !forbidden.Contains(node))))
                    view.ReviveTargets.Add(id);
            }

            foreach (JObject tag in Objects(haunt?["tags"]))
            {
                string victim = Str(tag["victimId"]);
                if (victim == null) continue;
                string target = Str(tag["targetId"]);
                string node = Str(tag["nodeId"]);
                string cue = "Chain Tag on " + view.Name(victim);
                if (target != null) cue += " → " + view.Name(target) + (node == null ? "" : " at " + node);
                view.TagCues.Add(cue);
            }

            if (!view.HasSeat) return view;
            foreach (JObject enemy in Objects(haunt?["enemies"]))
            {
                string id = Str(enemy["id"]);
                if (id != null && id != "brute" && view.StrikeTargets.Contains(id) && Flag(enemy["alive"]) && Ms(enemy["stunnedMs"]) == 0)
                    view.ThrowableTargets.Add(id);
            }
            foreach (JObject attack in Objects(haunt?["attacks"]))
            {
                string kind = Str(attack["kind"]);
                if (Str(attack["targetId"]) != view.MyId || (kind != "brute-hero" && kind != "shambler" && kind != "chain")) continue;
                int hitMs = Ms(attack["hitInMs"], int.MaxValue);
                if (view.IncomingMs >= 0 && hitMs >= view.IncomingMs) continue;
                view.IncomingMs = hitMs;
                view.IncomingId = Str(attack["id"]);
            }
            foreach (JObject revive in Objects(haunt?["revives"]))
                if (Str(revive["reviverId"]) == view.MyId && Str(revive["targetId"]) == view.ReviveTarget)
                    view.ReviveMs = Ms(revive["remainingMs"]);
            return view;
        }

        public static bool CanAct(BruteView view) => view.IsBrute && view.HasSeat && view.Able && !view.HostPaused;

        public static BruteAction Combat(BruteView view)
        {
            if (!CanAct(view) || !view.Playing || view.Busy || view.StrikeReadyMs > 0) return default;
            if (view.Phase == "R3" && view.FallMs == 0 && view.StrikeTargets.Contains("brute"))
                return new BruteAction(BruteActionKind.Strike, "Strike Brute", targetId: "brute");
            foreach (string id in view.StrikeTargets)
                if (id != "brute") return new BruteAction(BruteActionKind.Strike, "Strike shambler", targetId: id);
            return default;
        }

        public static bool CanDodge(BruteView view, int elapsedMs) => CanAct(view) && view.Playing && !view.Busy &&
            view.IncomingMs > elapsedMs && view.IncomingMs - elapsedMs <= DodgeMs;

        public static void GetActions(BruteView view, int elapsedMs, List<BruteAction> actions)
        {
            actions.Clear();
            if (!CanAct(view)) return;
            if (view.ReviveTarget != null && view.Playing)
                actions.Add(new BruteAction(BruteActionKind.CancelRevive, "Cancel revive", targetId: view.ReviveTarget));
            if (view.Busy) return;

            if (CanDodge(view, elapsedMs))
                actions.Add(new BruteAction(BruteActionKind.Sidestep, "Sidestep now", targetId: view.IncomingId));
            if (view.Playing)
            {
                if (!view.StrikerCommitted && view.Phase != "R1" && view.Present && view.MyNode == BoardNode &&
                    view.BoarderId == null && view.BoardHp < view.BoardMax)
                    actions.Add(new BruteAction(BruteActionKind.BeginBoard, "Hold to repair"));
                if (view.Phase == "R3" && view.MyNode == WipeNode && view.BoardHp > 0 && view.FallMs - elapsedMs > WipeMs &&
                    view.WiperId == null && view.StrikerAvailable && (view.Solo || view.StrikerId != view.MyId))
                    actions.Add(new BruteAction(BruteActionKind.BeginWipe, "Hold to wipe"));

                BruteAction strike = Combat(view);
                if (strike.Kind != BruteActionKind.None) actions.Add(strike);
                for (int i = 0; i < view.StrikeTargets.Count; i++)
                {
                    string id = view.StrikeTargets[i];
                    if (view.StrikeReadyMs == 0 && id != "brute" && id != strike.TargetId)
                        actions.Add(new BruteAction(BruteActionKind.Strike, "Strike shambler " + (i + 1), targetId: id));
                }
                if (view.Inventory.Count > 0)
                    for (int i = 0; i < view.ThrowableTargets.Count; i++)
                        actions.Add(new BruteAction(BruteActionKind.UseItem, "Stun shambler " + (i + 1),
                            itemId: view.Inventory[0], targetId: view.ThrowableTargets[i]));
                if (!view.StrikerCommitted)
                    foreach (string id in view.ReviveTargets)
                        actions.Add(new BruteAction(BruteActionKind.Revive, "Revive " + view.Name(id), targetId: id));
            }

            if (!(view.Playing || view.Breather || view.Phase == "PREP")) return;
            if (view.Inventory.Count < 2 && view.ItemsHere.Count > 0)
                actions.Add(new BruteAction(BruteActionKind.PickupItem, "Pick up throwable", itemId: view.ItemsHere[0]));
            if (view.Inventory.Count > 0)
                actions.Add(new BruteAction(BruteActionKind.DropItem, "Drop throwable", itemId: view.Inventory[0]));
        }

        public static bool TryWire(BruteAction action, out string verb, out Action<JObject> payload)
        {
            verb = null;
            payload = null;
            switch (action.Kind)
            {
                case BruteActionKind.BeginBoard: verb = "beginBoard"; break;
                case BruteActionKind.BeginWipe: verb = "beginWipe"; break;
                case BruteActionKind.Sidestep: verb = "sidestep"; break;
                case BruteActionKind.CancelRevive: verb = "cancelRevive"; break;
                case BruteActionKind.FinishBoard: verb = "finishBoard"; break;
                case BruteActionKind.FinishWipe: verb = "finishWipe"; break;
                case BruteActionKind.HoldAck: verb = "holdAck"; break;
                case BruteActionKind.Cancel: verb = "cancel"; break;
                case BruteActionKind.Strike: verb = "strike"; break;
                case BruteActionKind.Revive: verb = "revive"; break;
                case BruteActionKind.PickupItem: verb = "pickupItem"; break;
                case BruteActionKind.DropItem: verb = "dropItem"; break;
                case BruteActionKind.UseItem: verb = "useItem"; break;
            }

            switch (action.Kind)
            {
                case BruteActionKind.FinishBoard:
                case BruteActionKind.FinishWipe:
                case BruteActionKind.HoldAck:
                case BruteActionKind.Cancel:
                    if (string.IsNullOrWhiteSpace(action.ChannelId)) return false;
                    payload = frame => frame["channelId"] = action.ChannelId;
                    break;
                case BruteActionKind.Strike:
                case BruteActionKind.Revive:
                    if (string.IsNullOrWhiteSpace(action.TargetId)) return false;
                    payload = frame => frame["targetId"] = action.TargetId;
                    break;
                case BruteActionKind.PickupItem:
                case BruteActionKind.DropItem:
                    if (string.IsNullOrWhiteSpace(action.ItemId)) return false;
                    payload = frame => frame["itemId"] = action.ItemId;
                    break;
                case BruteActionKind.UseItem:
                    if (string.IsNullOrWhiteSpace(action.ItemId) || string.IsNullOrWhiteSpace(action.TargetId) || action.TargetId == "brute") return false;
                    payload = frame => { frame["itemId"] = action.ItemId; frame["targetId"] = action.TargetId; };
                    break;
            }
            return verb != null;
        }

        public static string FormatStatusBanner(BruteView view, int elapsedMs)
        {
            if (view.Outcome == "BRUTE_LAID_TO_REST") return "Brute laid to rest";
            if (view.Outcome == "BRUTE_RECOVERED_X3") return "The Brute recovered three times";
            if (view.Phase == "FAILED") return "Haunt failed";
            if (view.Phase == "LOBBY") return view.Solo ? view.SoloNotice ?? "Solo: hard" : "Two retained players required in multiplayer";
            if (view.Phase == "PREP") return (view.Solo ? "Solo: hard · " : "") + "Pick up throwables at Hall";
            if (view.Breather) return "Breather · Regroup at Hall";
            string tags = view.TagCues.Count > 0 ? " · " + string.Join(" · ", view.TagCues) : "";
            if (view.Phase == "R1" || (view.Phase == "R2" && !view.Present))
                return view.Phase + " · Clear the shamblers" + tags;

            string status = $"Boards {view.BoardHp}/{view.BoardMax} · Brute {view.BossState} at {view.BossNode}";
            if (view.BoarderId != null) status += $" · {view.Name(view.BoarderId)} repairing {view.BoardProgress * 100 / BoardMs}%";
            if (view.FallMs > 0)
            {
                status += $" · Fall {Math.Max(0, view.FallMs - elapsedMs) / 1000f:0.0}s · {view.Name(view.StrikerId)} is Striker";
                if (view.WiperId != null) status += $" · {view.Name(view.WiperId)} wiping {view.WipeProgress * 100 / WipeMs}%";
                else status += view.BoardHp > 0 ? " · Wipe at Mouth" : " · Repair from Spine";
            }
            else if (view.Phase == "R2" && !view.RepairedThisRound) status += " · Repair once from Spine";
            if (view.Phase == "R3") status += $" · Recoveries {view.FailedFalls}/{view.MaxFalls}";
            if (view.Windup != null)
                status += " · Brute winding up at " + (view.Windup == "brute-board" ? "boards" : view.Name(view.WindupTarget)) +
                    $" ({Math.Max(0, view.WindupMs - elapsedMs) / 1000f:0.0}s)";
            return status + tags;
        }
    }

    /// <summary>Tracks only a locally initiated press. A snapshot cannot restart a released or interrupted hold.</summary>
    public sealed class BruteHoldPress
    {
        public string Kind { get; private set; }
        public string ChannelId { get; private set; }
        public bool Active => Kind != null;
        public bool Finishing { get; private set; }
        public bool Released { get; private set; }
        private long generation;
        private string holdCommand, lastAckCommand;
        private bool awaitingThaw;
        private float nextAckAt;
        private float beginAt;

        public void Begin(BruteActionKind action, long stopGeneration, float now, string commandId = null)
        {
            Clear();
            Kind = action == BruteActionKind.BeginBoard ? "board" : "wipe";
            generation = stopGeneration;
            beginAt = now;
            holdCommand = commandId;
        }

        public void Clear()
        {
            Kind = null;
            ChannelId = null;
            Finishing = false;
            Released = false;
            holdCommand = lastAckCommand = null;
            awaitingThaw = false;
        }

        public void Release() => Released = true;

        public bool Rejected(string code, string commandId)
        {
            if (!Active || string.IsNullOrEmpty(commandId)) return false;
            bool ack = commandId == lastAckCommand;
            if (!ack && commandId != holdCommand) return false;
            if (code == "HOST_PAUSED" && ChannelId != null && (ack || Finishing))
            {
                // The error may arrive before the freeze snapshot. Recheck the
                // same live channel on thaw and preserve a real pointer release.
                awaitingThaw = true;
                if (ack) lastAckCommand = null;
                else
                {
                    holdCommand = null;
                    Finishing = false;
                }
                nextAckAt = 0f;
                return true;
            }

            if (ChannelId == null || Finishing) Clear();
            else
            {
                holdCommand = lastAckCommand = null;
                Release();
            }
            return true;
        }

        public void Observe(BruteView view, float now)
        {
            if (!Active) return;
            if (!view.HasSeat || generation != view.StopGeneration || !view.Playing)
            {
                Clear();
                return;
            }

            if (ChannelId != null)
            {
                if (ChannelId != view.HoldId || Kind != view.HoldKind || view.At >= view.LeaseExpiresAt)
                {
                    Clear();
                    return;
                }
                if (!view.HostPaused) awaitingThaw = false;
            }
            else if (Kind == view.HoldKind && !string.IsNullOrEmpty(view.HoldId) && view.LeaseExpiresAt > view.At)
            {
                ChannelId = view.HoldId;
                holdCommand = null;
                nextAckAt = now;
            }

            if (Active && (!view.Able || view.MyNode != (Kind == "board" ? BruteLogic.BoardNode : BruteLogic.WipeNode))) Release();
        }

        public BruteAction Next(BruteView view, float now, bool paused)
        {
            if (!Active || paused || view.HostPaused || awaitingThaw) return default;
            if (ChannelId == null)
            {
                if (now - beginAt >= 2f) Clear();
                return default;
            }
            if (Finishing || view.HoldId != ChannelId || view.At >= view.LeaseExpiresAt) return default;
            if (Released) return new BruteAction(BruteActionKind.Cancel, channelId: ChannelId);
            if (view.HoldRemainingMs == 0)
                return new BruteAction(Kind == "board" ? BruteActionKind.FinishBoard : BruteActionKind.FinishWipe, channelId: ChannelId);
            if (now >= nextAckAt) return new BruteAction(BruteActionKind.HoldAck, channelId: ChannelId);
            return default;
        }

        public void Sent(BruteActionKind action, float now, string commandId = null)
        {
            if (action == BruteActionKind.Cancel) Clear();
            else if (action == BruteActionKind.HoldAck)
            {
                lastAckCommand = commandId;
                nextAckAt = now + BruteLogic.AckSeconds;
            }
            else if (action == BruteActionKind.FinishBoard || action == BruteActionKind.FinishWipe)
            {
                holdCommand = commandId;
                Finishing = true;
            }
        }
    }

    public sealed class TouchDodgeAttempt
    {
        private string attackId, commandId;

        public bool Blocks(string incomingId) => attackId != null && attackId == incomingId;

        public void Sent(string incomingId, string sentId)
        {
            attackId = incomingId;
            commandId = sentId;
        }

        public bool Rejected(string rejectedId, bool retry)
        {
            if (commandId == null || commandId != rejectedId) return false;
            commandId = null;
            if (retry) attackId = null;
            return true;
        }

        public void Observe(string incomingId)
        {
            if (attackId != incomingId) Clear();
        }

        public void Clear() => attackId = commandId = null;
    }

    public sealed class BruteArPresenter : MonoBehaviour
    {
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;
        [SerializeField] private int sortingOrder = 32;

        private readonly BruteHoldPress press = new BruteHoldPress();
        private readonly List<BruteAction> actions = new List<BruteAction>();
        private BruteView view = new BruteView();
        private BruteAction selected, pointerAction;
        private int joinGeneration = -1, releaseFrame = -1;
        private int actionPointerId;
        private float snapshotAt, strikeAt, cueUntil, pendingUntil;
        private string pendingCommand, offeredDodgeId, cue;
        private readonly TouchDodgeAttempt dodge = new TouchDodgeAttempt();
        private bool wired, pointerArmed, uiVisible = true;
        private Canvas canvas;
        private Text banner, label, worldLabel;
        private Button actionButton, nextButton;
        private RectTransform holdBar;

        public void Bind(MinotaurClient c, RoomLocationTracker t, SpatialArHandsFreeController handsFree)
        {
            Bind(c, t, poseSource, handsFree);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, RoomLocationPoseSource p = null,
            SpatialArHandsFreeController handsFree = null)
        {
            ReleaseForTeardown();
            Unwire();
            ResetSession();
            client = c;
            tracker = t;
            poseSource = p != null ? p : FindObjectOfType<RoomLocationPoseSource>();
            handsFreeController = handsFree != null ? handsFree : FindObjectOfType<SpatialArHandsFreeController>();
            if (isActiveAndEnabled) Wire();
        }

        public void SetUiVisible(bool visible)
        {
            uiVisible = visible;
            if (!visible && press.Active) ReleaseHold();
            if (canvas != null) canvas.enabled = visible && CurrentSeat;
        }

        private bool CurrentSeat => client != null && client.IsJoined && joinGeneration == client.JoinGeneration &&
            view.IsBrute && view.HasSeat && view.MyId == client.PlayerId;

        private bool LocalizationLost => !RoomLocationPoseSource.MatchesFrame(tracker, client) ||
            (requireRoomLocalization && tracker != null && tracker.IsActive &&
             (tracker.GameLocation == null || !tracker.GameLocation.IsRoomLocationValid));

        private bool Gated => !CurrentSeat || !uiVisible || client.ActionsPaused || LocalizationLost || !BruteLogic.CanAct(view);
        private int ElapsedMs => (int)(Mathf.Max(0f, Time.realtimeSinceStartup - snapshotAt) * 1000f);

        private void Awake()
        {
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            var blue = new Color(0.12f, 0.22f, 0.30f, 0.96f);
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("BruteHudCanvas", sortingOrder, transform);
            banner = B4Ui.MakeText(canvas.transform, "BruteStatus", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 12;
            banner.resizeTextMaxSize = 24;
            var band = HauntArHudBands.ActionBand;
            actionButton = B4Ui.MakeButton(canvas.transform, "BruteAction", "", font, blue, band.xMin, band.yMin, 0.36f, band.yMax);
            nextButton = B4Ui.MakeButton(canvas.transform, "BruteNextAction", "More", font, blue, 0.37f, band.yMin, band.xMax, band.yMax);
            label = actionButton.GetComponentInChildren<Text>(true);
            label.resizeTextForBestFit = true;
            label.resizeTextMinSize = 12;
            holdBar = B4Ui.AddHoldBar(actionButton);
            var detector = actionButton.gameObject.AddComponent<B4HoldButton>();
            detector.PointerPressed += OnPointerPressed;
            detector.Released += ReleaseHold;
            detector.PointerClicked += OnPointerClicked;
            detector.Submitted += () => TapAction(selected);
            nextButton.onClick.AddListener(CycleAction);

            worldLabel = B4Ui.MakeText(canvas.transform, "BruteAnchor", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            worldLabel.raycastTarget = false;
            var outline = worldLabel.gameObject.AddComponent<Outline>();
            outline.effectColor = Color.black;
            worldLabel.rectTransform.sizeDelta = new Vector2(220f, 50f);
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
            ReleaseForTeardown();
            Unwire();
            ResetSession();
        }

        private void Wire()
        {
            if (wired || client == null) return;
            wired = true;
            client.SnapshotReceived += OnSnapshot;
            client.LinkStateChanged += OnLinkChanged;
            client.AllStopped += OnAllStop;
            client.ServerErrorWithCommand += OnError;
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash += OnCombatGesture;
                handsFreeController.OnPhonePoke += OnCombatGesture;
            }
            OnSnapshot(client.View);
        }

        private void Unwire()
        {
            if (!wired) return;
            wired = false;
            if (client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.LinkStateChanged -= OnLinkChanged;
                client.AllStopped -= OnAllStop;
                client.ServerErrorWithCommand -= OnError;
            }
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash -= OnCombatGesture;
                handsFreeController.OnPhonePoke -= OnCombatGesture;
            }
        }

        private void ResetSession()
        {
            view = new BruteView();
            joinGeneration = -1;
            press.Clear();
            selected = pointerAction = default;
            pointerArmed = false;
            actions.Clear();
            pendingCommand = offeredDodgeId = cue = null;
            dodge.Clear();
            strikeAt = cueUntil = pendingUntil = 0f;
            if (banner != null) banner.text = "";
            if (label != null) label.text = "";
            if (canvas != null) canvas.enabled = false;
        }

        private void OnLinkChanged(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined) ResetSession();
        }

        private void OnAllStop(MinotaurAllStopEvent evt)
        {
            press.Clear();
            pendingCommand = null;
            dodge.Clear();
            offeredDodgeId = null;
        }

        private void OnSnapshot(MinotaurView snapshot)
        {
            if (client == null || !client.IsCurrentSession(snapshot)) { ResetSession(); return; }
            BruteView parsed = BruteLogic.Parse(snapshot.raw, client.PlayerId, true);
            if (!parsed.IsBrute || !parsed.HasSeat) { ResetSession(); return; }
            if (joinGeneration != client.JoinGeneration) ResetSession();
            joinGeneration = client.JoinGeneration;
            bool hadHold = press.ChannelId != null;
            bool finishing = press.Finishing;
            string oldKind = press.Kind;
            bool sameGeneration = parsed.StopGeneration == view.StopGeneration;
            if (!sameGeneration || view.Phase != parsed.Phase)
            {
                dodge.Clear();
                offeredDodgeId = null;
            }
            dodge.Observe(parsed.IncomingId);
            if (sameGeneration && view.Able && parsed.Hp < view.Hp) ShowCue("You were hit");
            if (view.Phase != parsed.Phase) strikeAt = 0f;
            view = parsed;
            snapshotAt = Time.realtimeSinceStartup;
            press.Observe(view, snapshotAt);
            if (hadHold && !press.Active && sameGeneration && view.Phase != "STOPPED")
            {
                bool completed = finishing && (oldKind == "board" ? view.BoardHp == view.BoardMax : view.Outcome == "BRUTE_LAID_TO_REST");
                ShowCue(completed ? (oldKind == "board" ? "Barricade repaired" : "Brute laid to rest") : "Hold interrupted");
            }
        }

        private void ShowCue(string text)
        {
            cue = text;
            cueUntil = Time.realtimeSinceStartup + 3.5f;
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!CurrentSeat || string.IsNullOrEmpty(commandId)) return;
            bool retryDodge = code == "HOST_PAUSED" || code == "SIDESTEP_TOO_EARLY";
            if (dodge.Rejected(commandId, retryDodge))
            {
                if (retryDodge)
                {
                    offeredDodgeId = null;
                    pendingUntil = 0f;
                }
                if (code == "HOST_PAUSED") return;
            }
            else if (press.Rejected(code, commandId))
            {
                if (code == "HOST_PAUSED" && press.Active) return;
            }
            else if (commandId == pendingCommand) pendingCommand = null;
            else return;

            switch (code)
            {
                case "BARRICADE_DOWN": ShowCue("Repair the boards before wiping"); break;
                case "WINDOW_TOO_SHORT": ShowCue("Too little time left to wipe"); break;
                case "SAME_STRIKER": ShowCue("Another player must wipe"); break;
                case "STRIKER_LOST":
                case "STRIKER_BUSY": ShowCue("The Striker must be ready"); break;
                case "SIDESTEP_TOO_EARLY": ShowCue("Wait for Sidestep now"); break;
                default: ShowCue("Action interrupted or unavailable"); break;
            }
        }

        private bool Send(BruteAction action, out string commandId)
        {
            commandId = null;
            if (!CurrentSeat || !BruteLogic.TryWire(action, out string verb, out Action<JObject> payload)) return false;
            string sentId = null;
            bool sent = client.TrySend(verb, out _, frame =>
            {
                payload?.Invoke(frame);
                sentId = (string)frame["commandId"];
            });
            commandId = sentId;
            return sent;
        }

        private BruteAction RefreshSelection()
        {
            BruteLogic.GetActions(view, ElapsedMs, actions);
            if (actions.Count == 0) return selected = default;
            if (actions[0].Kind == BruteActionKind.Sidestep && offeredDodgeId != view.IncomingId)
            {
                offeredDodgeId = view.IncomingId;
                return selected = actions[0];
            }
            foreach (BruteAction action in actions)
                if (action.Kind == selected.Kind && action.TargetId == selected.TargetId && action.ItemId == selected.ItemId) return selected = action;
            return selected = actions[0];
        }

        private void CycleAction()
        {
            if (Gated || press.Active || actions.Count < 2) return;
            int index = actions.IndexOf(selected);
            selected = actions[(index + 1) % actions.Count];
        }

        private void OnPointerPressed(int pointerId)
        {
            pointerArmed = !Gated && !press.Active;
            if (!pointerArmed) return;
            pointerAction = selected;
            actionPointerId = pointerId;
            if (pointerAction.BeginsHold) BeginHold(pointerAction);
        }

        private void OnPointerClicked(int pointerId)
        {
            if (!pointerArmed || actionPointerId != pointerId) return;
            pointerArmed = false;
            TapAction(pointerAction);
        }

        private void BeginHold(BruteAction action)
        {
            if (Gated || press.Active || Time.realtimeSinceStartup < pendingUntil) return;
            BruteLogic.GetActions(view, ElapsedMs, actions);
            if (!actions.Contains(action) || !Send(action, out string commandId)) return;
            press.Begin(action.Kind, view.StopGeneration, Time.realtimeSinceStartup, commandId);
        }

        private void ReleaseHold()
        {
            if (!press.Active) return;
            releaseFrame = Time.frameCount;
            press.Release();
            TickHold(Time.realtimeSinceStartup);
        }

        private void ReleaseForTeardown()
        {
            if (!press.Active || press.Finishing || press.ChannelId == null || client == null || client.Stopped) return;
            Send(new BruteAction(BruteActionKind.Cancel, channelId: press.ChannelId), out _);
        }

        private void TickHold(float now)
        {
            if (!press.Active || !CurrentSeat) return;
            if (client.Stopped) { press.Clear(); return; }
            if (!uiVisible || LocalizationLost || client.ActionsPausedForTracking || !view.Able) press.Release();
            BruteAction step = press.Next(view, now, client.HostPaused || view.HostPaused);
            if (step.Kind == BruteActionKind.None || !Send(step, out string commandId)) return;
            press.Sent(step.Kind, now, commandId);
        }

        private void TapAction(BruteAction displayed)
        {
            if (Gated || press.Active || releaseFrame == Time.frameCount) return;
            // Revalidate the displayed action. A snapshot between press and click must never turn it into a different command.
            BruteLogic.GetActions(view, ElapsedMs, actions);
            if (!displayed.BeginsHold && actions.Contains(displayed)) Execute(displayed);
        }

        private void OnCombatGesture(float magnitude)
        {
            if (handsFreeMode && !Gated && !press.Active) Execute(BruteLogic.Combat(view));
        }

        private void Execute(BruteAction action)
        {
            float now = Time.realtimeSinceStartup;
            if (action.Kind == BruteActionKind.None || now < pendingUntil) return;
            if (action.Kind == BruteActionKind.Strike && now < strikeAt) return;
            if (action.Kind == BruteActionKind.Sidestep && dodge.Blocks(action.TargetId)) return;
            if (!Send(action, out string commandId)) return;
            if (action.Kind == BruteActionKind.Sidestep) dodge.Sent(action.TargetId, commandId);
            else pendingCommand = commandId;
            pendingUntil = now + 0.25f;
            if (action.Kind == BruteActionKind.Strike) strikeAt = now + 1f;
        }

        private void Update()
        {
            if (joinGeneration >= 0 && !CurrentSeat) ResetSession();
            TickHold(Time.realtimeSinceStartup);
            canvas.enabled = uiVisible && CurrentSeat;
            if (!canvas.enabled) return;

            var band = HauntArHudBands.ResolveWave13Banner(HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height),
                view.Breather, client.ActionsPaused);
            banner.gameObject.SetActive(band.visible);
            if (band.visible)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string text = BruteLogic.FormatStatusBanner(view, client.ActionsPaused ? 0 : ElapsedMs);
                if (view.ReviveTarget != null) text += $" · Reviving {view.Name(view.ReviveTarget)} {view.ReviveMs / 1000f:0.0}s";
                if (!Gated && view.IncomingMs > ElapsedMs)
                    text += BruteLogic.CanDodge(view, ElapsedMs) ? " · Sidestep now" : " · Incoming attack";
                if (cueUntil > Time.realtimeSinceStartup) text = cue + " · " + text;
                banner.text = text;
            }

            BruteAction action = Gated || press.Active ? default : RefreshSelection();
            // Leave the pressed surface in place during a host freeze so the same pointer can release it.
            bool frozenPress = press.Active && (client.HostPaused || view.HostPaused) && !client.Stopped;
            bool showButton = frozenPress || (!Gated && (press.Active || action.Kind != BruteActionKind.None));
            actionButton.gameObject.SetActive(showButton);
            nextButton.gameObject.SetActive(showButton && !press.Active && actions.Count > 1);
            if (!showButton) return;
            int progress = press.Kind == "board" ? view.BoardProgress : view.WipeProgress;
            float fraction = press.Active ? Mathf.Clamp01((float)progress / (press.Kind == "board" ? BruteLogic.BoardMs : BruteLogic.WipeMs)) : 0f;
            B4Ui.Anchor(holdBar, 0f, 0f, fraction, 0.16f);
            label.text = press.Active ? (press.Finishing ? "Finishing…" : press.Released ? "Releasing…" :
                (press.Kind == "board" ? "Repair " : "Wipe ") + Mathf.RoundToInt(fraction * 100f) + "%") : action.Label;
        }

        private void LateUpdate()
        {
            if (worldLabel == null) return;
            worldLabel.enabled = false;
            if (!canvas.enabled || !view.Playing || tracker == null || !tracker.IsActive || !tracker.HasAlignment || LocalizationLost) return;
            RoomGameLocation location = tracker.GameLocation;
            RoomPackageV2 package = poseSource != null ? poseSource.ActivePackage : null;
            Camera camera = tracker.TrackedCamera;
            if (location == null || package?.nodeBindings == null || package.frameId != location.RoomFrameId || camera == null) return;

            string node = view.FallMs > 0 && view.BoardHp > 0 ? BruteLogic.WipeNode :
                view.BoardHp < view.BoardMax && view.Present ? BruteLogic.BoardNode : view.BossNode;
            if (string.IsNullOrEmpty(node)) return;
            foreach (RoomNodeBindingV2 binding in package.nodeBindings)
            {
                if (binding == null || binding.nodeId != node) continue;
                Vector3 room = binding.GetUnityRoomPosition(package, tracker.LastFrameConvention);
                if (!location.TryRoomToWorldPosition(room, out Vector3 world)) return;
                Vector3 point = camera.WorldToViewportPoint(world + Vector3.up * 0.35f);
                if (point.z <= 0f || point.x < 0.1f || point.x > 0.9f || point.y < 0.45f || point.y > 0.65f) return;
                var rect = worldLabel.rectTransform;
                rect.anchorMin = rect.anchorMax = new Vector2(point.x, point.y);
                rect.anchoredPosition = Vector2.zero;
                worldLabel.text = node == BruteLogic.WipeNode ? "Wipe · Mouth" : node == BruteLogic.BoardNode ? "Repair · Spine" : "Brute";
                worldLabel.enabled = true;
                return;
            }
        }
    }
}
