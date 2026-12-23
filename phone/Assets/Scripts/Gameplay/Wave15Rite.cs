using System;
using System.Collections.Generic;
using ARPartyHorror.Spatial;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    // Shared by the Wave 15 phone presenters (first written for Star-spawn H2-03 and Smoke in the Lamp H5-02): the same snapshot envelope, lease holds
    // and touch rules as the earlier per-haunt presenters, written once for the two.

    /// <summary>One phone verb as sent (without commandId / stopGeneration, which the client adds). A type starting "local:" never
    /// leaves the phone.</summary>
    public readonly struct RiteCommand
    {
        private readonly JObject wire;
        /// <summary>The host's hold kind this command starts, or null.</summary>
        public readonly string holdKind;

        public RiteCommand(string type, string holdKind = null, string key = null, JToken value = null, string attempt = null,
            JObject extra = null)
        {
            this.holdKind = holdKind;
            wire = null;
            if (key != null && (value == null || value.Type == JTokenType.Null || value.ToString().Length == 0)) return;
            var o = new JObject { ["type"] = type };
            if (key != null) o[key] = value;
            if (attempt != null) o["attemptId"] = attempt;
            if (extra != null) o.Merge(extra);
            wire = o;
        }

        public bool IsNone => wire == null;
        public string Type => (string)wire?["type"];
        public bool IsLocal => Type != null && Type.StartsWith("local:", StringComparison.Ordinal);
        public JObject ToWire() => wire == null ? null : (JObject)wire.DeepClone();
        public bool Matches(RiteCommand other) => wire != null && other.wire != null && JToken.DeepEquals(wire, other.wire);
    }

    /// <summary>The fields both snapshots share. Everything private is read from <c>you</c> only.</summary>
    public abstract class RiteView
    {
        public bool active;
        public string phase;
        public string playerId;
        public string nodeId;
        public int generation;
        public bool downed;
        public bool able;
        public bool hostPaused;
        public bool solo;
        public string holdId;
        public string holdKind;
        public string holdNode;
        public int holdReadyMs;
        public int holdRemainingMs = -1;
        public int roundRemainingMs = -1;
        public string outcome;
        public int wave;
        public string attemptId;
        public readonly List<string> strikeTargets = new List<string>();
        public readonly List<string> incomingIds = new List<string>();
        /// <summary>The own-seat attacks inside the sidestep window.</summary>
        public readonly List<string> closeIds = new List<string>();
        /// <summary>The seat's room, then the rooms next to it.</summary>
        internal readonly List<string> near = new List<string>();
        public int incomingMs = -1;
        public bool incomingBoss;
        public bool canSidestep;
        public bool reviving;
        public string activeReviveTarget;
        public int reviveRemainingMs;
        public string reviveTarget;
        internal readonly Dictionary<string, string> names = new Dictionary<string, string>(StringComparer.Ordinal);
        internal readonly Dictionary<string, List<string>> roles = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        internal readonly SortedSet<string> downedIds = new SortedSet<string>(StringComparer.Ordinal);

        public bool Play => phase == "R1" || phase == "R2" || phase == "R3";
        public bool Over => phase == "COMPLETE" || phase == "FAILED";
        public string NameOf(string id)
        {
            if (id == null || !names.TryGetValue(id, out string name) || string.IsNullOrWhiteSpace(name)) return id;
            name = name.Replace('\r', ' ').Replace('\n', ' ');
            return name.Length > 18 ? name.Substring(0, 17) + "…" : name;
        }
    }

    /// <summary>One in-room label. Public facts only: anyone looking at the screen may read it.</summary>
    public readonly struct RiteMarker
    {
        public readonly string node;
        public readonly string label;
        public readonly float height;
        public readonly Color colour;
        /// <summary>The MonsterBody that stands here, and the label that only names it; null for a plain label.</summary>
        public readonly string monster;
        public readonly string bareName;

        public RiteMarker(string node, string label, float height, Color colour, string monster = null, string bareName = null)
        {
            this.monster = monster;
            this.bareName = bareName;
            this.node = node;
            this.label = label;
            this.height = height;
            this.colour = colour;
        }
    }

    public static class RiteAr
    {
        public const float AckSeconds = 0.5f;
        public const int SidestepWindowMs = 500;

        /// <summary>False when the frame is another scenario's.</summary>
        internal static bool Parse(RiteView view, JObject snapshot, string scenarioId, string bossId)
        {
            var haunt = snapshot?["haunt"] as JObject;
            if (!string.Equals(Str(snapshot, "scenarioId") ?? Str(haunt, "scenarioId"), scenarioId,
                    StringComparison.OrdinalIgnoreCase)) return false;
            view.active = true;
            var self = snapshot["you"] as JObject;
            var hold = self?["hold"] as JObject;
            view.phase = Str(haunt, "phase");
            view.playerId = Str(self, "id");
            view.nodeId = Str(self, "nodeId");
            view.generation = Int(snapshot, "stopGeneration");
            view.downed = Bool(self, "downed");
            view.hostPaused = Bool(haunt, "hostPaused");
            view.solo = Str(haunt, "soloNotice") == "solo: hard";
            view.able = !string.IsNullOrEmpty(view.playerId) && !view.downed && Bool(self, "connected") &&
                Str(self, "trackingState") == "tracking" && !Bool(snapshot["stop"] as JObject, "stopped");
            view.holdId = Str(hold, "id");
            view.holdKind = Str(hold, "kind");
            view.holdNode = Str(hold, "nodeId");
            view.holdRemainingMs = Int(hold, "remainingMs", -1);
            view.holdReadyMs = Int(self, "holdReadyInMs");
            view.roundRemainingMs = Int(haunt?["round"] as JObject, "remainingMs", -1);
            view.wave = Int(haunt?["wave"] as JObject, "index");
            AddStrings(view.strikeTargets, haunt?["strikeTargets"]);

            if (haunt?["attacks"] is JArray attacks)
                foreach (JObject attack in attacks.Children<JObject>())
                {
                    int remaining = Int(attack, "hitInMs", -1);
                    if (string.IsNullOrEmpty(view.playerId) || Str(attack, "targetId") != view.playerId || remaining < 0) continue;
                    string attackId = Str(attack, "id");
                    if (!string.IsNullOrEmpty(attackId)) view.incomingIds.Add(attackId);
                    if (view.incomingMs < 0 || remaining < view.incomingMs)
                    {
                        view.incomingMs = remaining;
                        view.incomingBoss = Str(attack, "creatureId") == bossId;
                    }
                    if (remaining <= 0 || remaining > SidestepWindowMs) continue;
                    view.canSidestep = true;
                    if (!string.IsNullOrEmpty(attackId)) view.closeIds.Add(attackId);
                }

            var near = view.near;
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
                    var held = new List<string>();
                    AddStrings(held, player["roles"]);
                    view.roles[id] = held;
                    if (!Bool(player, "downed")) continue;
                    view.downedIds.Add(id);
                    // Offered even while someone else revives the same hero: first to finish wins.
                    if (id != view.playerId && view.reviveTarget == null && Bool(player, "connected") &&
                        near.Contains(Str(player, "nodeId")))
                        view.reviveTarget = id;
                }
            return true;
        }

        public static bool CanAct(RiteView view, bool gated) =>
            view.active && view.Play && view.able && !view.hostPaused && !gated;

        public static bool Idle(RiteView view, bool gated) =>
            CanAct(view, gated) && string.IsNullOrEmpty(view.holdId) && !view.reviving;

        public static RiteCommand Strike(RiteView view, bool gated, string bossId, bool boss)
        {
            if (!Idle(view, gated)) return default;
            foreach (string id in view.strikeTargets)
                if (boss == (id == bossId)) return new RiteCommand("strike", key: "targetId", value: id);
            return default;
        }

        public static RiteCommand Dodge(RiteView view, bool gated) =>
            Idle(view, gated) && view.canSidestep ? new RiteCommand("sidestep") : default;

        public static RiteCommand Rescue(RiteView view, bool gated)
        {
            if (CanAct(view, gated) && view.reviving) return new RiteCommand("cancelRevive");
            return Idle(view, gated) && view.reviveTarget != null
                ? new RiteCommand("revive", key: "targetId", value: view.reviveTarget) : default;
        }

        /// <summary>Down / up cues from two own-seat snapshots of the same phase.</summary>
        internal static void RosterCues(RiteView previous, RiteView next, List<string> cues)
        {
            foreach (string id in next.downedIds)
                if (!previous.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are down" : next.NameOf(id) + " is down");
            foreach (string id in previous.downedIds)
                if (!next.downedIds.Contains(id))
                    cues.Add(id == next.playerId ? "You are back up" : next.NameOf(id) + " is back up");
        }

        internal static bool Comparable(RiteView previous, RiteView next) =>
            previous != null && next != null && previous.active && next.active && previous.playerId == next.playerId &&
            previous.generation == next.generation;

        /// <summary>Refusals both haunts share; each haunt words its own first.</summary>
        internal static string CommonError(string code)
        {
            switch (code)
            {
                case "ALREADY_CHANNELLING": return "Finish what you are holding first.";
                case "FORBIDDEN_NODE": return "That room is off limits.";
                case "HOLD_TOO_SHORT": return "Keep holding. Not long enough yet.";
                case "INVALID_PARTY": return "This haunt takes one to eight players.";
                case "ITEM_UNAVAILABLE": return "There is nothing to take here.";
                case "NOT_ADJACENT":
                case "UNKNOWN_NODE": return "That room is not next to you.";
                case "NOT_CONNECTED": return "That player is not connected.";
                case "NOT_DOWNED": return "They are not down.";
                case "NOT_FOUND": return "That target is gone.";
                case "NOT_HOST": return "Only the host can do that.";
                case "NOT_STARTED": return "The host has not begun yet.";
                case "NO_ACTIVE_REVIVE": return "You are not reviving anyone.";
                case "NO_CHARGE": return "Nothing you can sidestep is aimed at you.";
                case "OUT_OF_RANGE": return "Too far. Move next to it.";
                case "PLAYER_DOWNED": return "You are down.";
                case "ROSTER_UNSETTLED": return "The party is changing. Wait a moment.";
                case "SEATS_NOT_CONNECTED": return "Wait for every player to reconnect.";
                case "STALE_ATTEMPT": return "That attempt has ended. Try again.";
                case "TOO_EARLY": return "Too early. Sidestep in the last half second.";
                case "WRONG_NODE": return "You are in the wrong room for that.";
                case "WRONG_PHASE": return "Not available right now.";
                case "HAUNT_OVER": return "The haunt is over.";
                case "HOLD_INTERRUPTED": return "Hold interrupted. Press again when ready.";
                case "STALE_CHANNEL":
                case "NO_ACTIVE_HOLD": return "That hold has ended. Press again when ready.";
                case "HOST_PAUSED": return "The host is paused.";
                case "STOPPED": return "All-stop is active.";
                case "STALE_GENERATION": return "That command is out of date. Try again.";
                case "TRACKING_LOST": return "Tracking lost. Look around to recover.";
                case "INVALID_VOTE": return "That vote was not accepted.";
                case "UNKNOWN_PLAYER": return "The host does not know this phone. Rejoin.";
                case "INTERNAL": return "The host had a problem. Try again.";
                case "UNKNOWN_COMMAND":
                case "BAD_COMMAND":
                case "INVALID_COMMAND": return "The host rejected that command.";
                default: return null;
            }
        }

        /// <summary>A host answer that says the hold is gone: the phone drops its hold UI and sends nothing more for it.</summary>
        public static bool DropsHold(string code) =>
            code == "STALE_CHANNEL" || code == "NO_ACTIVE_HOLD" || code == "HOLD_INTERRUPTED";

        /// <summary>The status band sits above the touch grid while there is no lobby or breather panel to hide behind.</summary>
        public static HudBand StatusBand(RiteView view, float safeTop, bool safety)
        {
            bool breather = view.phase == "BREATHER_1" || view.phase == "BREATHER_2";
            safety |= view.hostPaused || view.phase == "STOPPED";
            if (view.phase == "LOBBY" || view.phase == "PREP")
                return HauntArHudBands.ResolveWave13Banner(safeTop, breather, safety);
            var band = HauntArHudBands.ResolveBanner(safeTop, breather, safetyOverlay: safety);
            if ((view.Play || view.Over) && !safety)
            {
                band = HauntArHudBands.MidBannerBand;
                band.yMin = 0.64f;
                band.yMax = Math.Min(0.79f, safeTop - HauntArHudBands.RecRowHeight);
                band.visible = band.yMax >= HauntArHudBands.MidBannerBand.yMax;
            }
            return band;
        }

        internal static int Seconds(int ms) => Mathf.CeilToInt(Math.Max(0, ms) / 1000f);
        internal static int Percent(int part, int whole) => part * 100 / Math.Max(1, whole);
        internal static string Place(string id) => (id ?? "").Replace('-', ' ');

        internal static void AddStrings(List<string> into, JToken token)
        {
            if (token is JArray array)
                foreach (var item in array)
                {
                    string value = Str(item);
                    if (!string.IsNullOrEmpty(value)) into.Add(value);
                }
        }

        internal static string Str(JToken token) => token?.Type == JTokenType.String ? token.Value<string>() : null;
        internal static string Str(JObject obj, string key) => Str(obj?[key]);
        internal static bool Bool(JObject obj, string key) => obj?[key]?.Type == JTokenType.Boolean && obj[key].Value<bool>();
        internal static int Int(JObject obj, string key, int fallback = 0)
        {
            var token = obj?[key];
            return token?.Type == JTokenType.Integer && int.TryParse(token.ToString(), out int value) ? value : fallback;
        }
    }

    /// <summary>Owns a single pressed tap and matches the authoritative view it was shown against.</summary>
    public sealed class RiteTapPress
    {
        private RiteCommand command;
        private RiteView pressedView;
        private int pressedPointer;
        private int pressedJoin;

        public void Begin(int pointer, int join, RiteView view, RiteCommand shown, RiteCommand current)
        {
            Reset();
            if (!shown.Matches(current)) return;
            command = shown;
            pressedView = view;
            pressedPointer = pointer;
            pressedJoin = join;
        }

        public void Revalidate(int join, RiteView view, RiteCommand current)
        {
            if (pressedView != null && (pressedJoin != join || pressedView.playerId != view.playerId ||
                pressedView.generation != view.generation || pressedView.phase != view.phase ||
                pressedView.nodeId != view.nodeId || !command.Matches(current))) Reset();
        }

        public RiteCommand Release(int pointer, int join, RiteView view, RiteCommand current)
        {
            if (pressedView == null || pressedPointer != pointer) return default;
            Revalidate(join, view, current);
            RiteCommand result = command;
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
    /// The pressed hold. The lease (1500 ms) renews with holdAck every 500 ms while pressed. The finish goes out only once the
    /// host's own clock allows it; any other release or interruption cancels. A host-dropped hold simply ends.
    /// </summary>
    public sealed class RiteHoldPress
    {
        private readonly Func<RiteView, bool, RiteCommand> hold;
        private readonly Func<RiteView, RiteCommand> finishOf;
        private string kind;
        private string node;
        private string phase;
        private int generation;
        private string channel;
        private bool released;
        private bool frozen;
        private bool interrupted;
        private RiteCommand retryBegin;
        private RiteCommand begin;
        private float deadline;
        private float nextAck;
        private float nextFinish;

        public RiteHoldPress(Func<RiteView, bool, RiteCommand> hold, Func<RiteView, RiteCommand> finish)
        {
            this.hold = hold;
            finishOf = finish;
        }

        public bool Active => kind != null;
        /// <summary>The host granted the hold and the finger is still down.</summary>
        public bool Held => Active && !released && channel != null;

        public void Begin(RiteCommand command, RiteView view, float now)
        {
            kind = command.holdKind;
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

        public RiteCommand Step(RiteView view, bool gated, float now, bool hostPaused = false, bool visible = true)
        {
            if (!Active) return default;
            // A new stop or round is a different hold: the host already dropped this one.
            if (!view.active || generation != view.generation || phase != view.phase)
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
                    if (!frozen && visible && !retryBegin.IsNone)
                    {
                        var retry = retryBegin;
                        retryBegin = default;
                        if (!released && !interrupted && retry.Matches(hold(view, gated))) return retry;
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
                RiteCommand done = !interrupted ? finishOf(view) : default;
                var end = !done.IsNone ? done : new RiteCommand("cancel", key: "channelId", value: channel);
                Reset();
                return end;
            }

            if (!visible) return default;
            if (now >= nextAck)
            {
                nextAck = now + RiteAr.AckSeconds;
                return new RiteCommand("holdAck", key: "channelId", value: channel);
            }

            RiteCommand finish = finishOf(view);
            if (finish.IsNone || now < nextFinish) return default;
            nextFinish = now + RiteAr.AckSeconds;
            return finish;
        }
    }

    /// <summary>Canvas, wiring, sending and the pressed hold. A haunt supplies its parser, verbs and words.</summary>
    public abstract class RiteArPresenter : MonoBehaviour
    {
        private sealed class Tap
        {
            public Button button;
            public readonly RiteTapPress press = new RiteTapPress();
            public RiteCommand shown;
            public Func<RiteCommand> current;
            public Func<RiteCommand, string> label;
            public float readyAt;
            public float cooldown;
        }

        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker tracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private bool handsFreeMode = true;
        [SerializeField] private bool requireRoomLocalization = true;

        private readonly List<Tap> taps = new List<Tap>();
        private readonly HashSet<string> announcedAttacks = new HashSet<string>(StringComparer.Ordinal);
        private readonly List<string> cueScratch = new List<string>();
        private readonly List<RiteMarker> wanted = new List<RiteMarker>();
        private readonly List<TextMesh> markers = new List<TextMesh>();
        private RiteHoldPress hold;
        private Canvas canvas;
        private Text banner;
        private Button holdButton;
        private Font font;
        private Tap slashTap;
        private int joinGeneration = -1;
        private bool uiAllowed = true;
        private bool wired;
        private string beginCommandId;
        private bool awaitingBeginSnapshot;
        private string feedback;
        private float feedbackUntil;
        private string cue;
        private float cueUntil;
        private RiteView current;

        public bool IsShowing => canvas != null && canvas.enabled;
        public bool IsHolding => hold != null && hold.Active;
        protected RiteView View => current ?? (current = ParseView(null, null, false));

        protected abstract string Title { get; }
        protected abstract int SortingOrder { get; }
        protected abstract HudBand HoldBand { get; }
        protected abstract RiteView ParseView(JObject raw, string playerId, bool currentSession);
        protected abstract void BuildTaps();
        protected abstract RiteCommand HoldCommand(RiteView view, bool gated);
        protected abstract string HoldLabel(RiteView view, bool gated, out bool enabled);
        protected abstract string HeldLabel(RiteView view);
        protected abstract RiteCommand Finish(RiteView view);
        protected abstract string Status(RiteView view);
        protected abstract string ErrorText(string code);
        protected abstract string BrokeText(RiteView previous, RiteView next);
        protected abstract void Cues(RiteView previous, RiteView next, List<string> cues);
        protected virtual void OnView(RiteView previous, RiteView next) { }
        protected virtual void OnLocal(string type) { }
        protected virtual string IncomingCue(RiteView view) => "Something lashes at you";
        /// <summary>A one-shot verb left the phone.</summary>
        protected virtual void OnSent(RiteCommand command) { }
        /// <summary>Anything private the seat opened on screen is closed again.</summary>
        protected virtual void ClosePrivate() { }
        /// <summary>The in-room labels for this view. Placed only while the room is tracked.</summary>
        protected virtual void Markers(RiteView view, List<RiteMarker> into) { }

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
            ClosePrivate();
            // Keep the pressed surface alive while frozen so pointer-up still reaches the original hold.
            if (canvas != null && !PausedPress) canvas.enabled = false;
        }

        private void Awake()
        {
            hold = new RiteHoldPress(HoldCommand, Finish);
            B4Ui.EnsureEventSystem();
            canvas = B4Ui.MakeCanvas(Title + "HudCanvas", SortingOrder, transform);
            canvas.enabled = false;
            font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            banner = B4Ui.MakeText(canvas.transform, Title + " Status", "", 24, font, TextAnchor.MiddleCenter, Color.white);
            banner.raycastTarget = false;
            banner.supportRichText = false;
            banner.verticalOverflow = VerticalWrapMode.Truncate;
            banner.resizeTextForBestFit = true;
            banner.resizeTextMinSize = 14;
            banner.resizeTextMaxSize = 24;
            banner.gameObject.AddComponent<Outline>().effectDistance = new Vector2(2, -2);

            holdButton = MakeButton("Hold", HoldBand);
            var holdTouch = holdButton.gameObject.AddComponent<B4HoldButton>();
            holdTouch.PointerPressed += _ => PressHold();
            holdTouch.Released += ReleaseHold;
            BuildTaps();
        }

        /// <summary>A one-shot button. It shows only while <paramref name="command"/> returns something to send.</summary>
        protected void AddTap(string name, HudBand band, float cooldown, Func<RiteCommand> command,
            Func<RiteCommand, string> label, bool slash = false)
        {
            var tap = new Tap { button = MakeButton(name, band), cooldown = cooldown, label = label };
            tap.current = () => Time.unscaledTime < tap.readyAt ? default : command();
            var touch = tap.button.gameObject.AddComponent<B4HoldButton>();
            touch.PointerPressed += pointer => tap.press.Begin(pointer, joinGeneration, View, tap.shown, tap.current());
            touch.PointerClicked += pointer => SendTap(tap, tap.press.Release(pointer, joinGeneration, View, tap.current()));
            touch.Submitted += () =>
            {
                RiteCommand now = tap.current();
                if (tap.shown.Matches(now)) SendTap(tap, now);
            };
            taps.Add(tap);
            if (slash) slashTap = tap;
        }

        private void SendTap(Tap tap, RiteCommand command)
        {
            if (command.IsLocal) { if (CurrentSeat) OnLocal(command.Type); }
            else if (Send(command))
            {
                tap.readyAt = Time.unscaledTime + tap.cooldown;
                OnSent(command);
            }
        }

        private Button MakeButton(string name, HudBand band)
        {
            Button button = B4Ui.MakeButton(canvas.transform, name, name, font,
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

        // Update does not run in the background: let go of the hold and hide private words now.
        private void OnApplicationPause(bool paused)
        {
            if (!paused) return;
            Disarm();
            ClosePrivate();
            ReleaseHold();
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
            joinGeneration == client.JoinGeneration && View.playerId == client.PlayerId &&
            View.generation == client.StopGeneration;
        private bool LocalizationLost => !RoomLocationPoseSource.MatchesFrame(tracker, client) ||
            (requireRoomLocalization && tracker != null && tracker.IsActive &&
                !(tracker.GameLocation != null && tracker.GameLocation.IsRoomLocationValid));
        private bool PausedPress => IsHolding && CurrentSeat && !client.Stopped && (client.HostPaused || View.hostPaused);
        protected bool InputGated => !uiAllowed || !CurrentSeat || client.ActionsPaused || LocalizationLost;
        protected bool TapGated => InputGated || IsHolding;

        private void OnSnapshot(MinotaurView latest)
        {
            if (client == null) return;
            RiteView previous = View;
            RiteView next = ParseView(latest?.raw, client.PlayerId, client.IsCurrentSession(latest));
            joinGeneration = latest?.joinGeneration ?? -1;
            bool turned = next.generation != previous.generation || next.phase != previous.phase;
            if (!next.active || turned || next.nodeId != previous.nodeId || !next.able) Disarm();
            if (turned)
            {
                hold.Reset();
                feedback = null;
                cue = null;
                announcedAttacks.Clear();
                foreach (var tap in taps) tap.readyAt = 0;
            }

            cueScratch.Clear();
            Cues(previous, next, cueScratch);
            bool fresh = false;
            foreach (string id in next.incomingIds) fresh |= announcedAttacks.Add(id);
            if (fresh) cueScratch.Add(IncomingCue(next));
            if (cueScratch.Count > 0)
            {
                cue = cueScratch[cueScratch.Count - 1];
                cueUntil = Time.unscaledTime + 3.5f;
            }

            string broke = hold.Held ? BrokeText(previous, next) : null;
            if (broke != null) { feedback = broke; feedbackUntil = Time.unscaledTime + 3f; }

            current = next;
            OnView(previous, next);
            awaitingBeginSnapshot = false;
            foreach (var tap in taps) tap.press.Revalidate(joinGeneration, next, tap.current());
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
            if (client.ActionsPausedForTracking) hold.Release();
            StepHold();
        }

        private void OnError(string code, string message, string commandId)
        {
            if (!View.active) return;
            if (beginCommandId != null && commandId == beginCommandId && string.IsNullOrEmpty(View.holdId))
            {
                hold.RejectBegin(code);
                awaitingBeginSnapshot = code == "HOST_PAUSED";
                beginCommandId = null;
            }
            if (RiteAr.DropsHold(code)) hold.Reset();
            string text = ErrorText(code);
            if (text == null) return;
            feedback = text;
            feedbackUntil = Time.unscaledTime + 2.5f;
        }

        private void Disarm()
        {
            foreach (var tap in taps) tap.press.Reset();
        }

        private void ResetPresenter()
        {
            Disarm();
            ClosePrivate();
            ReleaseHold();
            hold?.Reset();
            beginCommandId = null;
            awaitingBeginSnapshot = false;
            joinGeneration = -1;
            current = null;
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
            RiteCommand command = HoldCommand(View, InputGated);
            if (Send(command, id => beginCommandId = id)) hold.Begin(command, View, Time.unscaledTime);
        }

        private void ReleaseHold()
        {
            hold?.Release();
            StepHold();
        }

        private void StepHold()
        {
            if (!IsHolding || awaitingBeginSnapshot) return;
            if (!CurrentSeat || client.Stopped) { hold.Reset(); return; }
            RiteCommand command = hold.Step(View, client.ActionsPausedForTracking || LocalizationLost,
                Time.unscaledTime, client.HostPaused, uiAllowed);
            if (command.holdKind != null) Send(command, id => beginCommandId = id);
            else Send(command);
        }

        private bool Send(RiteCommand command, Action<string> captureCommandId = null)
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
            if (handsFreeMode && slashTap != null) SendTap(slashTap, slashTap.current());
        }

        private void Update()
        {
            StepHold();
            RiteView view = View;
            bool show = view.active && (uiAllowed || PausedPress) && CurrentSeat;
            canvas.enabled = show;
            if (!show) return;
            bool gated = InputGated;
            bool safety = HauntArHudBands.IsSafetyOverlayShowing(client.Stopped, client.ActionsPausedForTracking,
                client.HostPaused || view.hostPaused);

            var band = RiteAr.StatusBand(view, HauntArHudBands.NormalizedSafeTop(Screen.safeArea, Screen.height), safety);
            banner.enabled = uiAllowed && band.visible;
            if (banner.enabled)
            {
                B4Ui.Anchor(banner.rectTransform, band.xMin, band.yMin, band.xMax, band.yMax);
                string status = client.ActionsPaused ? client.PauseReason : Status(view);
                if (view.Play && !safety && cue != null && Time.unscaledTime < cueUntil) status = cue + "\n" + status;
                if (!safety && feedback != null && Time.unscaledTime < feedbackUntil) status += "\n" + feedback;
                if (banner.text != status) banner.text = status;
            }

            string holdLabel = HoldLabel(view, gated || hold.Active, out bool holdEnabled);
            // A held button stays up whatever the view says, so lifting the finger always reaches it.
            if (hold.Active)
            {
                holdLabel = view.holdId == null ? "Starting…" : HeldLabel(view);
                holdEnabled = true;
            }
            SetButton(holdButton, holdLabel, holdEnabled);
            foreach (var tap in taps)
            {
                tap.shown = tap.current();
                SetButton(tap.button, tap.shown.IsNone ? null : tap.label(tap.shown), true);
            }
        }

        private void LateUpdate()
        {
            RiteView view = View;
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

            wanted.Clear();
            Markers(view, wanted);
            for (int i = 0; i < wanted.Count; i++) SetMarker(i, wanted[i], camera);
            for (int i = wanted.Count; i < markers.Count; i++) markers[i].gameObject.SetActive(false);
        }

        private void SetMarker(int index, RiteMarker wantedMarker, Camera camera)
        {
            while (markers.Count <= index)
            {
                var marker = new GameObject(Title + " Marker " + markers.Count).AddComponent<TextMesh>();
                marker.transform.SetParent(transform, false);
                marker.anchor = TextAnchor.MiddleCenter;
                marker.alignment = TextAlignment.Center;
                marker.fontSize = 52;
                marker.characterSize = 0.019f;
                marker.gameObject.SetActive(false);
                markers.Add(marker);
            }

            var text = markers[index];
            if (wantedMarker.node == null || !TryLocate(wantedMarker.node, out Vector3 position))
            {
                text.gameObject.SetActive(false);
                return;
            }
            text.gameObject.SetActive(true);
            if (text.text != wantedMarker.label) text.text = wantedMarker.label;
            text.color = wantedMarker.colour;
            text.transform.SetPositionAndRotation(position + Vector3.up * wantedMarker.height, camera.transform.rotation);
            Things.Under(text, position);
            if (wantedMarker.monster == null) MonsterBody.Release(text);
            else MonsterBody.Under(text, wantedMarker.monster, wantedMarker.bareName, wantedMarker.height, camera);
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

        private static void SetButton(Button button, string label, bool enabled)
        {
            button.gameObject.SetActive(label != null);
            button.interactable = enabled;
            if (label == null) return;
            var text = button.GetComponentInChildren<Text>(true);
            if (text.text != label) text.text = label;
        }
    }
}
