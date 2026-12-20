using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    public enum SageAction
    {
        None, SpeakFragment, PlaceWard, BeginWard, BeginBanish, BlessStone, Revive, CancelRevive,
        Strike, Sidestep, HoldAck, Cancel, FinishPlaceWard, FinishWard, FinishBlessStone, FinishBanish,
        PickupItem, DropItem
    }

    public readonly struct SageCommand
    {
        public readonly SageAction action;
        public readonly string id;
        public readonly int fragmentIndex;

        public SageCommand(SageAction action, string id = null, int fragmentIndex = 0)
        {
            this.action = action;
            this.id = id;
            this.fragmentIndex = fragmentIndex;
        }

        public JObject ToWire()
        {
            if (action == SageAction.None) return null;
            string name = action.ToString();
            var wire = new JObject { ["type"] = char.ToLowerInvariant(name[0]) + name.Substring(1) };
            switch (action)
            {
                case SageAction.SpeakFragment:
                    if (fragmentIndex < 1 || fragmentIndex > 3 || string.IsNullOrWhiteSpace(id)) return null;
                    wire["fragmentIndex"] = fragmentIndex;
                    wire["attemptId"] = id;
                    break;
                case SageAction.PickupItem:
                case SageAction.DropItem:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["itemId"] = id;
                    break;
                case SageAction.BlessStone:
                case SageAction.Revive:
                case SageAction.Strike:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["targetId"] = id;
                    break;
                case SageAction.HoldAck:
                case SageAction.Cancel:
                case SageAction.FinishPlaceWard:
                case SageAction.FinishWard:
                case SageAction.FinishBlessStone:
                case SageAction.FinishBanish:
                    if (string.IsNullOrWhiteSpace(id)) return null;
                    wire["channelId"] = id;
                    break;
            }
            return wire;
        }
    }

    public sealed class SageArView
    {
        public bool IsSage { get; internal set; }
        public string phase;
        public string playerId;
        public string nodeId;
        public string attemptId;
        public string namerId;
        public string fragmentText;
        public int fragmentIndex;
        public int nameProgress;
        public int nameCooldownMs;
        public bool nameComplete;
        public bool stone;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public bool soloHard;
        public int generation;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdRemainingMs = -1;
        public string banisher;
        public bool banishPaused;
        public int banishCreditMs;
        public int banishDurationMs = 2000;
        public int tier;
        public int dreadRadius;
        public int impCount;
        public int roundRemainingMs = -1;
        public int wave;
        public bool suppressed;
        public string outcome;
        public string castTarget;
        public int castRemainingMs;
        public int incomingMs = -1;
        public bool canSidestep;
        public bool reviving;
        public int reviveRemainingMs;
        public string blessTarget;
        public string reviveTarget;
        public string strikeTarget;
        internal readonly SortedSet<string> inventory = new SortedSet<string>(StringComparer.Ordinal);
        internal readonly SortedSet<string> nearbyItems = new SortedSet<string>(StringComparer.Ordinal);
        public readonly string[] nameNodes = { "hall", "corner-a", "corner-b" };
        public readonly string[] revealed = new string[3];
        public readonly HashSet<string> placementsRequired = new HashSet<string>(StringComparer.Ordinal);
        public readonly HashSet<string> placed = new HashSet<string>(StringComparer.Ordinal);
        public string doorWard;
        public string spineWard;
        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool BothWards => ActiveWard(doorWard) && ActiveWard(spineWard);

        private static bool ActiveWard(string state) => state == "placed" || state == "held";
    }

    public static class SageArLogic
    {
        public const string ScenarioId = "H9-01.name-and-wards";
        public const float AckSeconds = 0.5f;

        public static SageArView Parse(JObject snapshot, string playerId, bool currentSession)
        {
            if (!currentSession || string.IsNullOrEmpty(playerId) || Str(snapshot?["you"] as JObject, "id") != playerId)
                return new SageArView();
            return Parse(snapshot);
        }

        public static SageArView Parse(JObject snapshot)
        {
            var view = new SageArView();
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), ScenarioId,
                    StringComparison.OrdinalIgnoreCase)) return view;

            view.IsSage = true;
            var self = snapshot["you"] as JObject;
            var sage = snapshot["sage"] as JObject;
            var name = haunt?["name"] as JObject;
            var wards = haunt?["wards"] as JObject;
            var placements = haunt?["placements"] as JObject;
            var banish = haunt?["banish"] as JObject;
            var cast = haunt?["cast"] as JObject;
            var hold = self?["hold"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.stone = Bool(self, "stone");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.stone && !view.downed &&
                Bool(self, "connected") && Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            // The reusable Bless stone is separate. Neither public offerings nor teammates describe this bag.
            if (self?["inventory"] is JArray inventory)
            {
                AddStrings(view.inventory, inventory);
                AddStrings(view.nearbyItems, self["nearbyItems"]);
                view.nearbyItems.ExceptWith(view.inventory);
            }
            view.soloHard = Bool(haunt, "soloHard");
            view.attemptId = Str(name, "attemptId");
            view.namerId = Str(name, "namerId");
            view.nameProgress = Mathf.Clamp(Int(name, "progress"), 0, 3);
            view.nameCooldownMs = Int(name, "cooldownRemainingMs");
            view.nameComplete = Bool(name, "complete");
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            view.doorWard = Str(wards?["door"] as JObject, "state");
            view.spineWard = Str(wards?["mirror"] as JObject, "state");
            view.banisher = Str(banish, "holderId");
            view.banishPaused = Bool(banish, "paused");
            view.banishCreditMs = Int(banish, "creditMs");
            view.banishDurationMs = Math.Max(1, Int(banish, "durationMs", 2000));
            view.castTarget = Str(cast, "targetId");
            view.castRemainingMs = Int(cast, "resolveInMs");
            view.tier = Int(haunt, "tier");
            view.dreadRadius = Int(haunt, "dreadRadius");
            view.impCount = Int(haunt, "impCount");
            view.roundRemainingMs = Int(haunt?["round"] as JObject, "remainingMs", -1);
            view.wave = Int(haunt?["wave"] as JObject, "index");
            view.suppressed = Bool(sage, "suppressed");
            view.outcome = Str(sage, "outcome");
            AddStrings(view.placementsRequired, placements?["required"] ?? (haunt?["quotas"] as JObject)?["placements"]);
            AddStrings(view.placed, placements?["placed"]);

            var nodes = name?["nodes"] as JArray;
            var disclosed = name?["revealed"] as JArray;
            for (int i = 0; i < 3; i++)
            {
                if (nodes != null && i < nodes.Count) view.nameNodes[i] = Str(nodes[i]) ?? view.nameNodes[i];
                if (disclosed != null && i < disclosed.Count) view.revealed[i] = Str(disclosed[i]);
            }

            var fragment = self?["fragment"] as JObject;
            int index = Int(fragment, "index");
            if (view.able && (view.phase == "R2" || view.phase == "R3") &&
                index >= 1 && index <= 3 && view.nodeId == view.nameNodes[index - 1])
            {
                view.fragmentIndex = index;
                view.fragmentText = Str(fragment, "text");
            }

            if (haunt?["attacks"] is JArray attacks && !string.IsNullOrEmpty(view.playerId))
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    int remaining = Int(attack, "hitInMs", -1);
                    if (Str(attack, "targetId") != view.playerId || remaining < 0) continue;
                    if (view.incomingMs < 0 || remaining < view.incomingMs) view.incomingMs = remaining;
                    if (remaining > 0 && remaining <= 500) view.canSidestep = true;
                }

            var rescuing = new HashSet<string>(StringComparer.Ordinal);
            if (haunt?["revives"] is JArray revives)
                foreach (JObject revive in revives.Children<JObject>())
                {
                    rescuing.Add(Str(revive, "targetId"));
                    if (view.playerId == null || Str(revive, "reviverId") != view.playerId) continue;
                    view.reviving = true;
                    view.reviveRemainingMs = Int(revive, "remainingMs");
                }

            var adjacent = new HashSet<string>(StringComparer.Ordinal);
            if (!string.IsNullOrEmpty(view.nodeId)) adjacent.Add(view.nodeId);
            if (snapshot["nodes"] is JArray graph)
                foreach (JObject node in graph.Children<JObject>())
                    if (Str(node, "id") == view.nodeId) AddStrings(adjacent, node["connections"]);

            bool blessReady = Int(self?["bless"] as JObject, "readyInMs", -1) == 0;
            if (snapshot["players"] is JArray players)
                foreach (JObject player in players.Children<JObject>())
                {
                    string id = Str(player, "id");
                    if (string.IsNullOrEmpty(id) || id == view.playerId || !Bool(player, "connected")) continue;
                    string node = Str(player, "nodeId");
                    if (view.blessTarget == null && blessReady && Bool(player, "stone") && node == view.nodeId)
                        view.blessTarget = id;
                    if (view.reviveTarget == null && Bool(player, "downed") && adjacent.Contains(node) && !rescuing.Contains(id))
                        view.reviveTarget = id;
                }

            if (haunt?["strikeTargets"] is JArray targets)
                foreach (JToken target in targets)
                {
                    string id = Str(target);
                    if (string.IsNullOrEmpty(id)) continue;
                    if (id == "sage")
                    {
                        if (view.strikeTarget == null && view.phase == "R3" && !view.suppressed) view.strikeTarget = id;
                        continue;
                    }
                    view.strikeTarget = id;
                    break;
                }
            return view;
        }

        public static bool CanAct(SageArView view, bool gated) =>
            view.IsSage && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(SageArView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        public static SageCommand Item(SageArView view, bool gated, bool pickup)
        {
            if (gated || !view.IsSage || !view.able || view.hostPaused || view.reviving ||
                !string.IsNullOrEmpty(view.holdId) || string.IsNullOrWhiteSpace(view.nodeId) ||
                !(view.Play || view.phase == "PREP" || view.phase == "BREATHER_1" || view.phase == "BREATHER_2"))
                return default;
            if (pickup && view.inventory.Count >= 2) return default;
            string id = (pickup ? view.nearbyItems : view.inventory).Min;
            return id == null ? default : new SageCommand(pickup ? SageAction.PickupItem : SageAction.DropItem, id);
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

        public static SageCommand Fragment(SageArView view, bool gated)
        {
            if (!Idle(view, gated) || view.nameComplete || view.nameCooldownMs > 0 ||
                string.IsNullOrEmpty(view.attemptId) || string.IsNullOrEmpty(view.fragmentText) ||
                view.fragmentIndex <= view.nameProgress ||
                (!string.IsNullOrEmpty(view.namerId) && view.namerId != view.playerId)) return default;
            return new SageCommand(SageAction.SpeakFragment, view.attemptId, view.fragmentIndex);
        }

        public static bool MatchesFragment(SageCommand armed, SageArView current, bool gated)
        {
            var action = Fragment(current, gated);
            return armed.action == SageAction.SpeakFragment && action.action == armed.action &&
                action.id == armed.id && action.fragmentIndex == armed.fragmentIndex;
        }

        // Both fragment verbs claim the same server-side Namer. Movement, combat and further taps stay available.
        private static bool CanStartRole(SageArView view, bool gated) =>
            Idle(view, gated) && view.namerId != view.playerId;

        public static SageCommand Objective(SageArView view, bool gated)
        {
            if (!CanStartRole(view, gated)) return default;
            if (view.blessTarget != null) return new SageCommand(SageAction.BlessStone, view.blessTarget);
            if (view.phase == "R2" && view.placementsRequired.Contains(view.nodeId) && !view.placed.Contains(view.nodeId))
                return new SageCommand(SageAction.PlaceWard);
            if (view.phase != "R3") return default;
            if ((view.nodeId == "tribute-door" && view.doorWard == "open") ||
                (view.nodeId == "spine" && view.spineWard == "open"))
                return new SageCommand(SageAction.BeginWard);
            if (view.nodeId == "mouth" && view.nameComplete && view.BothWards && string.IsNullOrEmpty(view.banisher))
                return new SageCommand(SageAction.BeginBanish);
            return default;
        }

        public static SageCommand Rescue(SageArView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving) return new SageCommand(SageAction.CancelRevive);
            return CanStartRole(view, gated) && view.reviveTarget != null
                ? new SageCommand(SageAction.Revive, view.reviveTarget) : default;
        }

        public static SageCommand Combat(SageArView view, bool gated, bool dodge)
        {
            if (!Idle(view, gated)) return default;
            if (dodge) return view.canSidestep ? new SageCommand(SageAction.Sidestep) : default;
            return view.strikeTarget != null ? new SageCommand(SageAction.Strike, view.strikeTarget) : default;
        }

        internal static string HoldKind(SageAction begin)
        {
            switch (begin)
            {
                case SageAction.PlaceWard: return "sage-place";
                case SageAction.BeginWard: return "sage-ward";
                case SageAction.BeginBanish: return "sage-banish";
                case SageAction.BlessStone: return "sage-bless";
                default: return null;
            }
        }

        public static SageCommand Finish(SageArView view)
        {
            if (string.IsNullOrEmpty(view.holdId)) return default;
            if (view.holdKind == "sage-banish")
                return view.BothWards && !view.banishPaused && view.banisher == view.playerId &&
                    view.banishCreditMs >= view.banishDurationMs ? new SageCommand(SageAction.FinishBanish, view.holdId) : default;
            if (view.holdRemainingMs != 0) return default;
            if (view.holdKind == "sage-place") return new SageCommand(SageAction.FinishPlaceWard, view.holdId);
            if (view.holdKind == "sage-bless") return new SageCommand(SageAction.FinishBlessStone, view.holdId);
            return default;
        }

        public static string Status(SageArView view)
        {
            if (view.phase == "STOPPED") return "ALL-STOP";
            if (view.hostPaused) return "HOST PAUSED";
            if (view.phase == "COMPLETE") return "SAGE BANISHED";
            if (view.phase == "FAILED") return "HAUNT FAILED";
            if (view.stone) return view.phase == "R1" ? "TURNED TO STONE · Tutorial thaw" :
                view.soloHard ? "TURNED TO STONE · Waiting for thaw" : "TURNED TO STONE · Teammate must Bless here";
            if (view.downed) return "DOWNED · A nearby teammate can revive you";
            if (!view.Play)
            {
                if (view.phase == "BREATHER_1") return "Next: clear two imp waves and place required Wards";
                if (view.phase == "BREATHER_2") return "Next: speak the real name, activate both Wards and Banish";
                string quota = view.placementsRequired.Count > 0 ? " · " + view.placementsRequired.Count + " Wards to place in Round 2" : "";
                return "SPEAK THE NAME" + (view.soloHard ? " · Solo: hard" : "") + quota;
            }

            string status = view.phase == "R1" ? "ROUND 1 · Clear the imps" :
                view.phase == "R2" ? $"ROUND 2 · Wave {Math.Max(1, view.wave)}/2 · Wards {view.placed.Count}/{view.placementsRequired.Count}" :
                $"ROUND 3 · Tier {view.tier} · Dread {view.dreadRadius} hops · {view.impCount} imps";
            if (view.roundRemainingMs >= 0) status += $" · {Seconds(view.roundRemainingMs)}s";
            if (view.phase == "R2" || view.phase == "R3")
            {
                string name = view.phase == "R2" ? "Practice" : "Name";
                status += view.nameComplete ? $"\n{name} complete" :
                    $"\n{name} {view.nameProgress}/3 · Next: {NodeLabel(view.nameNodes[Math.Min(2, view.nameProgress)])}";
                if (view.nameCooldownMs > 0) status += $" · Out of order. Retry in {Seconds(view.nameCooldownMs)}s";
                if (Array.Exists(view.revealed, word => !string.IsNullOrEmpty(word)))
                    status += "\nSpoken: " + string.Join(" · ", Array.ConvertAll(view.revealed, word => word ?? "—"));
                if (view.phase == "R3")
                {
                    status += $"\nDoor: {view.doorWard ?? "—"} · Spine: {view.spineWard ?? "—"}";
                    if (view.banisher != null)
                        status += $" · Banish {(view.banishPaused ? "paused " : "")}{view.banishCreditMs}/{view.banishDurationMs} ms";
                    if (view.suppressed) status += " · Sage suppressed";
                }
            }
            if (view.castTarget != null)
                status += view.castTarget == view.playerId
                    ? $"\nTRANSFORMATION ON YOU · {Seconds(view.castRemainingMs)}s"
                    : $"\nTRANSFORMATION · Target: {view.castTarget}";
            if (view.incomingMs >= 0) status += view.canSidestep ? "\nIMP ATTACK · Sidestep now" : "\nIMP ATTACK · Incoming";
            if (view.reviving) status += $"\nReviving · {Seconds(view.reviveRemainingMs)}s";
            return status;
        }

        internal static int Seconds(int ms) => Mathf.CeilToInt(ms / 1000f);
        internal static string NodeLabel(string id) => (id ?? "").Replace('-', ' ');

        private static void AddStrings(ISet<string> set, JToken token)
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


    /// <summary>Owns a single pressed objective and matches its authoritative self hold.</summary>
    public sealed class SageHoldPress
    {
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public bool Active => kind != null;

        public void Begin(SageCommand command, SageArView view, float now)
        {
            kind = SageArLogic.HoldKind(command.action);
            node = view.nodeId;
            phase = view.phase;
            generation = view.generation;
            channel = null;
            released = false;
            deadline = now + 2.5f;
            nextAck = now;
            nextFinish = now;
        }

        public void Reset()
        {
            kind = null;
            channel = null;
        }

        public void Release() { released = true; }

        public SageCommand Step(SageArView view, bool gated, float now)
        {
            if (!Active) return default;
            if (!view.IsSage || generation != view.generation || phase != view.phase)
            {
                Reset();
                return default;
            }

            if (gated || !view.able || view.nodeId != node) released = true;
            bool matching = !string.IsNullOrEmpty(view.holdId) && view.holdKind == kind && view.holdNode == node;
            if (channel == null)
            {
                if (!matching)
                {
                    if (now >= deadline || !string.IsNullOrEmpty(view.holdId)) Reset();
                    return default;
                }
                channel = view.holdId;
            }

            if (!matching || view.holdId != channel)
            {
                Reset();
                return default;
            }

            if (released)
            {
                bool canReleaseWard = !gated && view.able && view.nodeId == node && kind == "sage-ward";
                var cancel = new SageCommand(canReleaseWard ? SageAction.FinishWard : SageAction.Cancel, channel);
                Reset();
                return cancel;
            }

            if (now >= nextAck)
            {
                nextAck = now + SageArLogic.AckSeconds;
                return new SageCommand(SageAction.HoldAck, channel);
            }

            SageCommand finish = SageArLogic.Finish(view);
            if (finish.action == SageAction.None || now < nextFinish) return default;
            nextFinish = now + SageArLogic.AckSeconds;
            return finish;
        }
    }

    public sealed class SageArPresenter : MonoBehaviour
    {
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization;
        [SerializeField] private int sortingOrder = 464;

        private readonly SageHoldPress hold = new SageHoldPress();
        private Canvas canvas;
        private Image veil;
        private Text banner;
        private Button fragmentButton;
        private Button objectiveButton;
        private Button rescueButton;
        private Button strikeButton;
        private Button dodgeButton;
        private Button pickupButton, dropButton;
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private SageCommand armedFragment;
        private int armedPointer;
        private float strikeAt;
        private float dodgeAt;
        private float fragmentAt;
        private string beginCommandId;
        private string feedback;
        private float feedbackUntil;
        private int displayedGeneration;
        private readonly TextMesh[] markers = new TextMesh[6];
        private readonly string[] markerNodes = new string[6];

        public bool HandsFreeMode { get => handsFreeMode; set => handsFreeMode = value; }
        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold.Active;
        public SageArView CurrentView { get; private set; } = new SageArView();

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
            ReleaseHold();
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void Awake()
        {
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas("SageHudCanvas", sortingOrder, transform);
            canvas.enabled = false;
            var font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            veil = new GameObject("Sage Stone Veil", typeof(RectTransform), typeof(Image)).GetComponent<Image>();
            veil.transform.SetParent(canvas.transform, false);
            veil.raycastTarget = false;
            veil.color = new Color(0.35f, 0.35f, 0.42f, 0.26f);
            B4Ui.Anchor(veil.rectTransform, 0, 0, 1, 1);
            banner = B4Ui.MakeText(canvas.transform, "Sage Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 13;
            banner.resizeTextMaxSize = 24;
            var backdrop = banner.gameObject.AddComponent<Outline>();
            backdrop.effectDistance = new Vector2(2, -2);

            fragmentButton = Button("Speak Fragment", font, 0.03f, 0.49f, 0.555f, 0.63f);
            var fragmentTouch = fragmentButton.gameObject.AddComponent<B4HoldButton>();
            fragmentTouch.PointerPressed += pointer =>
            {
                armedPointer = pointer;
                armedFragment = SageArLogic.Fragment(CurrentView, InputGated);
            };
            fragmentTouch.PointerClicked += pointer =>
            {
                if (pointer == armedPointer && SageArLogic.MatchesFragment(armedFragment, CurrentView, InputGated))
                    Speak(armedFragment);
                Disarm();
            };
            fragmentTouch.Submitted += () => Speak(SageArLogic.Fragment(CurrentView, InputGated));

            objectiveButton = Button("Hold Objective", font, 0.03f, 0.49f, 0.485f, 0.55f);
            var objectiveTouch = objectiveButton.gameObject.AddComponent<B4HoldButton>();
            objectiveTouch.PointerPressed += _ => PressHold();
            objectiveTouch.Released += ReleaseHold;

            rescueButton = Button("Revive", font, 0.03f, 0.49f, 0.40f, 0.48f);
            rescueButton.onClick.AddListener(() => Send(SageArLogic.Rescue(CurrentView, InputGated || hold.Active)));
            strikeButton = Button("Strike", font, 0.51f, 0.97f, 0.485f, 0.55f);
            strikeButton.onClick.AddListener(Strike);
            dodgeButton = Button("Sidestep", font, 0.51f, 0.97f, 0.555f, 0.63f);
            dodgeButton.onClick.AddListener(Dodge);
            pickupButton = ItemButton(font, true);
            dropButton = ItemButton(font, false);
        }

        private Button Button(string label, Font font, float left, float right, float bottom, float top)
        {
            Button button = B4Ui.MakeButton(canvas.transform, label, label, font,
                new Color(0.19f, 0.16f, 0.32f, 0.96f), left, bottom, right, top);
            var text = button.GetComponentInChildren<Text>(true);
            text.resizeTextForBestFit = true;
            text.resizeTextMinSize = 14;
            text.resizeTextMaxSize = 24;
            return button;
        }

        private bool ItemsGated => InputGated || hold.Active || !Application.isFocused || CurrentView.generation != client.StopGeneration;

        private Button ItemButton(Font font, bool pickup)
        {
            var button = Button(pickup ? "Take offering" : "Drop offering", font, 0, 0, 0, 0);
            // Act on press so releasing over a changed bag or a new session can never pick a different item.
            var touch = button.gameObject.AddComponent<B4HoldButton>();
            void Tap() => Send(SageArLogic.Item(CurrentView, ItemsGated, pickup));
            touch.PointerPressed += _ => Tap();
            touch.Submitted += Tap;
            return button;
        }

        private void RefreshItem(Button button, bool pickup)
        {
            var command = SageArLogic.Item(CurrentView, ItemsGated, pickup);
            button.gameObject.SetActive(command.action != SageAction.None);
            if (command.action == SageAction.None) return;
            var band = SageArLogic.ItemBand(CurrentView.Play, pickup);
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
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash += OnSlash;
                handsFreeController.OnPhysicalSidestep += OnPhysicalSidestep;
                handsFreeController.OnPoseMotionTelemetry += OnMotion;
            }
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
            if (handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash -= OnSlash;
                handsFreeController.OnPhysicalSidestep -= OnPhysicalSidestep;
                handsFreeController.OnPoseMotionTelemetry -= OnMotion;
            }
        }

        private bool CurrentSeat => client != null && client.IsCurrentSession(client.View) &&
            joinGeneration == client.JoinGeneration && CurrentView.playerId == client.PlayerId;
        private bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused ||
            (requireRoomLocalization && (tracker == null || !tracker.HasAlignment));

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            var next = SageArLogic.Parse(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            if (!next.IsSage || next.phase != CurrentView.phase || next.generation != displayedGeneration ||
                next.attemptId != CurrentView.attemptId || next.nodeId != CurrentView.nodeId || !next.able)
                Disarm();
            if (next.generation != displayedGeneration || next.phase != CurrentView.phase)
            {
                hold.Reset();
                feedback = null;
                strikeAt = dodgeAt = fragmentAt = 0;
            }
            displayedGeneration = next.generation;
            CurrentView = next;
            StepHold();
        }

        private void OnLink(HauntLinkState state)
        {
            if (state != HauntLinkState.Joined || joinGeneration != client.JoinGeneration) ResetPresenter();
        }

        private void OnPause(bool paused, string reason)
        {
            if (!paused) return;
            Disarm();
            ReleaseHold();
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!CurrentView.IsSage) return;
            if (beginCommandId != null && commandId == beginCommandId &&
                string.IsNullOrEmpty(CurrentView.holdId))
            {
                hold.Reset();
                beginCommandId = null;
            }
            switch (code)
            {
                case "STALE_ATTEMPT": feedback = "The name attempt changed. Check the current fragment."; break;
                case "RITUAL_BLOCKED": feedback = "Ritual blocked. Check the name and Wards."; break;
                case "HOLD_INTERRUPTED":
                case "NO_ACTIVE_HOLD":
                case "STALE_CHANNEL": feedback = "Hold interrupted. Press again when ready."; break;
                case "WARD_OCCUPIED":
                case "BLESS_IN_PROGRESS":
                case "ALREADY_REVIVING": feedback = "A teammate is already doing that."; break;
                default: return;
            }
            feedbackUntil = Time.unscaledTime + 2f;
        }

        private void Disarm() { armedFragment = default; }

        private void ResetPresenter()
        {
            Disarm();
            ReleaseHold();
            hold.Reset();
            beginCommandId = null;
            joinGeneration = -1;
            CurrentView = new SageArView();
            feedback = null;
            strikeAt = dodgeAt = fragmentAt = 0;
            if (canvas != null) canvas.enabled = false;
            HideMarkers();
        }

        private void Speak(SageCommand command)
        {
            if (Time.unscaledTime < fragmentAt || hold.Active || !SageArLogic.MatchesFragment(command, CurrentView, InputGated)) return;
            if (Send(command)) fragmentAt = Time.unscaledTime + 0.4f;
        }

        private void PressHold()
        {
            if (hold.Active) return;
            SageCommand command = SageArLogic.Objective(CurrentView, InputGated);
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
            var command = hold.Step(CurrentView, InputGated, Time.unscaledTime);
            Send(command);
        }

        private bool Send(SageCommand command, Action<string> captureCommandId = null)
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
            if (handsFreeMode) Strike();
        }

        private void Strike()
        {
            if (Time.unscaledTime >= strikeAt && Send(SageArLogic.Combat(CurrentView, InputGated || hold.Active, false)))
                strikeAt = Time.unscaledTime + 1f;
        }

        private void OnPhysicalSidestep(float magnitude)
        {
            if (handsFreeMode && !handsFreeController.IsChargeAimedAtMe) Dodge();
        }

        private void Dodge()
        {
            if (Time.unscaledTime >= dodgeAt && Send(SageArLogic.Combat(CurrentView, InputGated || hold.Active, true)))
                dodgeAt = Time.unscaledTime + 0.5f;
        }

        private void OnMotion(SpatialMotionSnapshot motion)
        {
            if (SageArLogic.CanAct(CurrentView, InputGated))
                client.ReportMotion(motion.SpeedMps, motion.LateralImpulseMeters, motion.VerticalDipMeters,
                    motion.IsStill, 0, CurrentView.nodeId, false, 0);
        }

        private void Update()
        {
            StepHold();
            bool show = CurrentView.IsSage && uiAllowed && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            var view = CurrentView;
            bool gated = InputGated;
            bool busy = hold.Active;
            veil.enabled = view.stone;
            string status = SageArLogic.Status(view);
            if (feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
            if (banner.text != status) banner.text = status;
            var safe = Screen.safeArea;
            float height = Math.Max(1, Screen.height);
            bool safety = client.ActionsPaused || view.phase == "STOPPED";
            B4Ui.Anchor(banner.rectTransform, 0.03f, safety || !view.Play ? 0.63f : 0.64f,
                0.97f, Mathf.Min(0.79f, safe.yMax / height));

            SageCommand fragment = SageArLogic.Fragment(view, gated || busy);
            bool localText = !gated && view.fragmentIndex > 0 && !string.IsNullOrEmpty(view.fragmentText);
            SetButton(fragmentButton, localText ? $"Fragment {view.fragmentIndex} · {view.fragmentText}" : null,
                fragment.action != SageAction.None && Time.unscaledTime >= fragmentAt);
            SageCommand objective = SageArLogic.Objective(view, gated || busy);
            string holdLabel = ObjectiveLabel(objective.action);
            if (busy)
            {
                switch (view.holdKind)
                {
                    case "sage-ward": holdLabel = "Ward active · Release to drop"; break;
                    case "sage-banish": holdLabel = view.banishPaused ? "Banish paused · Keep holding" : "Banishing · Keep holding"; break;
                    case "sage-place": holdLabel = "Placing Ward · Keep holding"; break;
                    case "sage-bless": holdLabel = "Blessing · Keep holding"; break;
                    default: holdLabel = "Starting hold…"; break;
                }
            }
            SetButton(objectiveButton, holdLabel, true);
            SageCommand rescue = SageArLogic.Rescue(view, gated || busy);
            SetButton(rescueButton, rescue.action == SageAction.CancelRevive ? "Cancel revive" :
                rescue.action == SageAction.Revive ? "Revive " + rescue.id : null, true);
            SageCommand strike = SageArLogic.Combat(view, gated || busy, false);
            SetButton(strikeButton, strike.action == SageAction.Strike ? "Strike" : null, Time.unscaledTime >= strikeAt);
            SetButton(dodgeButton, view.incomingMs >= 0 && SageArLogic.Idle(view, gated || busy)
                ? (view.canSidestep ? "Sidestep now" : "Wait to sidestep") : null,
                view.canSidestep && Time.unscaledTime >= dodgeAt);
            RefreshItem(pickupButton, true);
            RefreshItem(dropButton, false);
        }

        private static string ObjectiveLabel(SageAction action)
        {
            switch (action)
            {
                case SageAction.PlaceWard: return "Hold to place Ward";
                case SageAction.BeginWard: return "Hold to activate Ward";
                case SageAction.BeginBanish: return "Hold to Banish";
                case SageAction.BlessStone: return "Hold to Bless";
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

            bool naming = view.phase == "R2" || view.phase == "R3";
            for (int i = 0; i < 3; i++)
            {
                markerNodes[i] = view.nameNodes[i];
                SetMarker(i, naming ? $"Fragment {i + 1}" +
                    (string.IsNullOrEmpty(view.revealed[i]) ? "" : " · " + view.revealed[i]) : null, camera, 1.2f);
            }
            markerNodes[3] = "tribute-door";
            markerNodes[4] = "spine";
            markerNodes[5] = "mouth";
            SetMarker(3, WardLabel(view, markerNodes[3], view.doorWard), camera, 1.05f);
            SetMarker(4, WardLabel(view, markerNodes[4], view.spineWard), camera, 1.05f);
            SetMarker(5, view.phase == "R3" ? (view.suppressed ? "Sage · Suppressed" : "Sage · Banish") : null, camera, 1.2f);
        }

        private static string WardLabel(SageArView view, string node, string state)
        {
            if (view.phase == "R3") return "Ward · " + (state ?? "open");
            if (view.phase == "R2" && view.placementsRequired.Contains(node))
                return view.placed.Contains(node) ? "Ward placed" : "Place Ward";
            return null;
        }

        private void SetMarker(int index, string label, Camera camera, float height)
        {
            bool located = TryLocate(markerNodes[index], out Vector3 position);
            if (label == null || !located)
            {
                if (markers[index] != null) markers[index].gameObject.SetActive(false);
                return;
            }

            if (markers[index] == null)
            {
                var marker = new GameObject("Sage Objective " + index).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.color = new Color(0.94f, 0.89f, 1f);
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
