using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Deterministic action emitted by <see cref="MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep"/>.</summary>
    public enum MinotaurHandsFreeAction
    {
        None,
        PickupOffering,
        BeginDeliver,
        SendHoldAck,
        FinishDelivery,
        CancelDelivery,
        BeginRevive,
        CancelRevive
    }

    /// <summary>Pure-C# step evaluation result for Minotaur hands-free auto-pickup, auto-deliver, and auto-revive.</summary>
    [Serializable]
    public struct MinotaurHandsFreeDecision
    {
        public MinotaurHandsFreeAction action;
        public string offeringId;
        public string channelId;
        public string reviveTargetId;
        public bool sendServerCancel;
        public float progress01;
    }

    /// <summary>
    /// Pure-C# hands-free step evaluator for the Minotaur haunt (EditMode testable without Unity runtime or AR hardware).
    /// </summary>
    public static class MinotaurHandsFreeLogic
    {
        public const float DefaultSteadyStillnessSeconds = 0.6f;
        public const float DefaultRetryBackoffSeconds = 1.0f;
        public const float DefaultDeliverDurationSeconds = 3.0f;
        public const float DefaultReviveDurationSeconds = 3.0f;

        public static bool OwnsSidestep(MinotaurView view) => view != null && !view.IsWave13Haunt;

        public static bool IsActivePhase(string phase)
        {
            if (string.IsNullOrEmpty(phase)) return false;
            return !string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase) &&
                   !string.Equals(phase, "COMPLETE", StringComparison.OrdinalIgnoreCase) &&
                   !string.Equals(phase, "FAILED", StringComparison.OrdinalIgnoreCase) &&
                   !string.Equals(phase, "STOPPED", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsDeliverBeginErrorCode(string code)
        {
            if (string.IsNullOrEmpty(code)) return false;
            return string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                   string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                   string.Equals(code, "NEED_WITNESS", StringComparison.Ordinal) ||
                   string.Equals(code, "NOT_CARRYING", StringComparison.Ordinal) ||
                   string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal) ||
                   string.Equals(code, "PLAYER_DOWNED", StringComparison.Ordinal) ||
                   string.Equals(code, "STALE_GENERATION", StringComparison.Ordinal) ||
                   string.Equals(code, "TRACKING_LOST", StringComparison.Ordinal) ||
                   string.Equals(code, "HOST_PAUSED", StringComparison.Ordinal) ||
                   string.Equals(code, "STOPPED", StringComparison.Ordinal);
        }

        /// <summary>
        /// True when the snapshot says this player already runs a server channel the engine counts as busy: a non-empty <c>you.hold.id</c>
        /// (Demon/Troll holds) or a <c>haunt.revives[]</c> entry whose reviverId is me. Used to gate the shared auto-revive.
        /// </summary>
        public static bool IsBusyWithServerChannel(JObject raw, string myId)
        {
            if (raw == null) return false;
            if (raw["you"] is JObject you && you["hold"] is JObject hold)
            {
                JToken hid = hold["id"];
                if (hid != null && hid.Type == JTokenType.String && !string.IsNullOrEmpty((string)hid)) return true;
            }
            if (!string.IsNullOrEmpty(myId) && raw["haunt"] is JObject haunt && haunt["revives"] is JArray revives)
            {
                for (int i = 0; i < revives.Count; i++)
                {
                    if (revives[i] is JObject rev && rev["reviverId"] != null && rev["reviverId"].Type == JTokenType.String &&
                        string.Equals((string)rev["reviverId"], myId, StringComparison.Ordinal)) return true;
                }
            }
            return false;
        }

        /// <summary>
        /// Evaluates a single deterministic hands-free step for Minotaur:
        /// - Standing steady (&gt;= 0.6s) on a downed teammate auto-starts <c>Revive</c> and cancels on walk-away/gating
        /// - Standing steady at the tribute door while carrying an offering auto-starts <c>Deliver</c>, sustains <c>HoldAck</c>,
        ///   calls <c>FinishDelivery</c> at 3s, and cancels on walk-away/tracking loss (never sending server cancel on ALL-STOP)
        /// - Standing steady on a staged offering auto-calls <c>Pickup</c> with 1.0s retry backoff.
        /// </summary>
        public static MinotaurHandsFreeDecision EvaluateMinotaurHandsFreeStep(
            bool isMinotaurActive,
            bool actionsGated,
            bool isStopped,
            bool meDowned,
            bool isStill,
            float stillnessSeconds,
            string nearOfferingId,
            string carryingOfferingId,
            bool atDoor,
            bool requireWitness,
            int witnesses,
            string downedMateId,
            bool holdingDeliver,
            string channelId,
            float channelProgress,
            float deliverElapsedSec,
            float nextAckAt,
            bool finishSent,
            float finishRetryAfter,
            bool reviveInProgress,
            string activeReviveTargetId,
            float reviveElapsedSec,
            float nowSec,
            float nextPickupRetryAt = 0f,
            float nextDeliverRetryAt = 0f,
            float nextReviveRetryAt = 0f,
            float requiredStillnessSec = DefaultSteadyStillnessSeconds,
            float deliverDurationSec = DefaultDeliverDurationSeconds,
            float reviveDurationSec = DefaultReviveDurationSeconds,
            bool reviveActive = false,
            bool meBusyWithServerChannel = false)
        {
            var decision = new MinotaurHandsFreeDecision
            {
                action = MinotaurHandsFreeAction.None,
                channelId = channelId,
                reviveTargetId = activeReviveTargetId
            };

            bool canRunRevive = reviveActive || isMinotaurActive;

            if (!isMinotaurActive && holdingDeliver)
            {
                decision.action = MinotaurHandsFreeAction.CancelDelivery;
                decision.sendServerCancel = !finishSent && !isStopped && !meDowned && !string.IsNullOrEmpty(channelId);
                return decision;
            }

            if (!canRunRevive)
            {
                if (reviveInProgress)
                {
                    decision.action = MinotaurHandsFreeAction.CancelRevive;
                    decision.sendServerCancel = !isStopped && !meDowned;
                }
                return decision;
            }

            // 1. Active delivery hold lifecycle (Minotaur only)
            if (isMinotaurActive && holdingDeliver)
            {
                bool stillEligible = !actionsGated &&
                                     !meDowned &&
                                     isStill &&
                                     atDoor &&
                                     !string.IsNullOrEmpty(carryingOfferingId);

                if (!stillEligible)
                {
                    decision.action = MinotaurHandsFreeAction.CancelDelivery;
                    decision.channelId = channelId;
                    decision.sendServerCancel = !finishSent && !isStopped && !meDowned && !string.IsNullOrEmpty(channelId);
                    decision.progress01 = 0f;
                    return decision;
                }

                float duration = Mathf.Max(0.25f, deliverDurationSec);
                float progress = !string.IsNullOrEmpty(channelId)
                    ? Mathf.Clamp01(channelProgress)
                    : Mathf.Clamp01(Mathf.Max(0f, deliverElapsedSec) / duration);
                decision.progress01 = progress;

                bool serverDone = !string.IsNullOrEmpty(channelId) && channelProgress >= 1f;
                bool elapsedDone = !string.IsNullOrEmpty(channelId) && deliverElapsedSec >= duration;

                if (!finishSent && nowSec >= finishRetryAfter && (serverDone || elapsedDone))
                {
                    decision.action = MinotaurHandsFreeAction.FinishDelivery;
                    decision.channelId = channelId;
                    return decision;
                }

                if (nowSec >= nextAckAt && !string.IsNullOrEmpty(channelId))
                {
                    decision.action = MinotaurHandsFreeAction.SendHoldAck;
                    decision.channelId = channelId;
                    return decision;
                }

                return decision;
            }

            // 2. Active revive hold lifecycle
            if (reviveInProgress)
            {
                bool targetStillHere = !string.IsNullOrEmpty(downedMateId) &&
                                       (string.IsNullOrEmpty(activeReviveTargetId) ||
                                        string.Equals(downedMateId, activeReviveTargetId, StringComparison.Ordinal));
                bool stillEligible = !actionsGated && !meDowned && isStill && targetStillHere;

                if (!stillEligible)
                {
                    decision.action = MinotaurHandsFreeAction.CancelRevive;
                    decision.reviveTargetId = activeReviveTargetId;
                    decision.sendServerCancel = !isStopped && !meDowned;
                    decision.progress01 = 0f;
                    return decision;
                }

                float duration = Mathf.Max(0.25f, reviveDurationSec);
                decision.progress01 = Mathf.Clamp01(Mathf.Max(0f, reviveElapsedSec) / duration);
                return decision;
            }

            // 3. Idle: require ungated, alive, and steady stillness >= requiredStillnessSec
            if (actionsGated || meDowned) return decision;
            bool steady = isStill && stillnessSeconds >= Mathf.Max(0.05f, requiredStillnessSec);
            if (!steady) return decision;

            // Priority A: Auto-Revive downed teammate at current node (all haunts).
            // Never while I already run a server hold (Demon/Troll you.hold) or revive: the engine rejects it with ALREADY_CHANNELLING,
            // and the retry re-adopts the hold and used to restart the ritual timers (loophole/bless/circuit never finished).
            if (canRunRevive && !meBusyWithServerChannel && !string.IsNullOrEmpty(downedMateId) && nowSec >= nextReviveRetryAt)
            {
                decision.action = MinotaurHandsFreeAction.BeginRevive;
                decision.reviveTargetId = downedMateId;
                return decision;
            }

            if (!isMinotaurActive) return decision;

            // Priority B: Auto-Deliver carried offering at tribute door (with witness satisfied if required)
            if (!string.IsNullOrEmpty(carryingOfferingId) &&
                atDoor &&
                (!requireWitness || witnesses > 0) &&
                nowSec >= nextDeliverRetryAt)
            {
                decision.action = MinotaurHandsFreeAction.BeginDeliver;
                decision.offeringId = carryingOfferingId;
                return decision;
            }

            // Priority C: Auto-Pickup staged offering at current node
            if (string.IsNullOrEmpty(carryingOfferingId) &&
                !string.IsNullOrEmpty(nearOfferingId) &&
                nowSec >= nextPickupRetryAt)
            {
                decision.action = MinotaurHandsFreeAction.PickupOffering;
                decision.offeringId = nearOfferingId;
                return decision;
            }

            return decision;
        }
    }

    /// <summary>
    /// Lane B4 player controls for the Minotaur round: pick up, 3 s hold-to-deliver at the tribute door (witness indicator),
    /// 3 s hold-to-revive with live countdown and server cancelRevive on early release/gating, sidestep during a charge telegraph,
    /// strike (cooldown, targeting nearest strikable support creature), and optional standalone ALL-STOP / host-only RESUME
    /// (disabled by default when RecHudOverlay owns the permanent ALL-STOP + RESUME bar).
    ///
    /// Every outgoing action goes through MinotaurClient (which mirrors the server's TRACKING / HOST-PAUSED / STOPPED allow-lists);
    /// on top of that this controller gates locally the moment room localization or AR tracking is lost or ALL-STOP is active,
    /// and cancels any running hold (Cancel and cancelRevive are on every server allow-list, so holds are released even while paused).
    /// Works standalone: if the Button references are empty a portrait Canvas is built from code (legacy font, no prefabs).
    /// Server proximity is authoritative: "near" = the node the server says we are on (MinotaurView.myNodeId).
    /// </summary>
    public sealed class OfferingInteractionController : MonoBehaviour
    {
        [Header("Wiring (auto-found when empty)")]
        [SerializeField] MinotaurClient client;
        [SerializeField] RoomLocationTracker locationTracker;
        [SerializeField] SupportCreatureArPresenter creaturePresenter;
        [SerializeField] SpatialArHandsFreeController handsFreeController;

        [Header("Hands-Free Mode")]
        [SerializeField] bool handsFreeMode = true;
        [SerializeField] float handsFreeStillnessSeconds = MinotaurHandsFreeLogic.DefaultSteadyStillnessSeconds;
        [SerializeField] float handsFreeRetryBackoffSeconds = MinotaurHandsFreeLogic.DefaultRetryBackoffSeconds;
        [SerializeField] float deliverDurationSeconds = MinotaurHandsFreeLogic.DefaultDeliverDurationSeconds;

        [Header("Optional UI (built from code if null)")]
        [SerializeField] Button pickupButton;
        [SerializeField] Button cancelButton;      // releases a running pickup/delivery channel (the server has no drop command)
        [SerializeField] Button deliverButton;     // hold
        [SerializeField] Button reviveButton;      // 3 s hold-to-revive (sends cancelRevive on early release / pause)
        [SerializeField] Button sidestepButton;
        [SerializeField] Button strikeButton;
        [SerializeField] Button allStopButton;
        [SerializeField] Button resumeButton;
        [SerializeField] Text statusText;
        [SerializeField] int sortingOrder = 450;
        [SerializeField, Tooltip("Keep false when RecHudOverlay is present so ALL-STOP/RESUME live permanently on RecHudOverlay and SetUiVisible(false) can never hide ALL-STOP.")] bool showSafetyButtons = false;

        [Header("Tuning")]
        [SerializeField, Tooltip("haunt.js REVIVE_MS")] float reviveDurationSeconds = 3f;
        [SerializeField, Tooltip("Server HOLD_LEASE_MS is 1000: ack well inside it.")] float holdAckIntervalSeconds = 0.3f;
        [SerializeField, Tooltip("haunt.js STRIKE_COOLDOWN_MS (server enforces; this only greys the button).")] float strikeCooldownSeconds = 1f;
        [SerializeField] float holdStartTimeoutSeconds = 2f;
        [SerializeField] bool requireRoomLocalization = true;

        // ---- snapshot-derived state (rebuilt on SnapshotReceived, never per frame) ----
        MinotaurView _view;
        string _myId, _nearOfferingId, _nearOfferingLabel, _carryingId, _downedMateId, _strikeTargetId;
        bool _atDoor, _meDowned, _meStone, _requireWitness = true, _chargeAimed;
        int _witnesses;
        float _chargeHitAt;

        // ---- hold / channel / revive state ----
        bool _holdDeliver, _holdDeliverViaTouch, _reviveInProgress, _reviveViaTouch, _reviveServerSeen, _finishSent, _channelSeen;
        bool _touchDeliverDown, _pendingTouchCancel;
        float _holdStartedAt, _nextAckAt, _finishRetryAfter, _reviveStartedAt, _strikeReadyAt;
        float _nextPickupRetryAt, _nextDeliverRetryAt, _nextReviveRetryAt;
        float _fallbackStillSeconds;
        string _reviveTarget, _lastCancelledChannelId, _lastStillNodeId;

        // ---- ui ----
        Canvas _canvas;
        Font _font;
        RectTransform _deliverBar, _reviveBar;
        Text _reviveLabel, _sidestepLabel;
        bool _uiDirty = true, _lastGated = true, _lastStrikeCooldown, _lastHadStrikeTarget, _lastHandsFreeMode = true;
        string _lastBanner = "";
        int _lastTenths = -1, _lastReviveTenths = -1, _lastDeliverBannerTenths = -1;
        bool _wired, _handsFreeWired;

        public bool ActionsGated => Gated();
        public string StatusText => _lastBanner;
        public bool HandsFreeMode
        {
            get => handsFreeMode;
            set
            {
                if (handsFreeMode != value)
                {
                    handsFreeMode = value;
                    _uiDirty = true;
                }
            }
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t)
        {
            Bind(c, t, creaturePresenter, handsFreeController);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, SupportCreatureArPresenter creatures)
        {
            Bind(c, t, creatures, handsFreeController);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, SupportCreatureArPresenter creatures, SpatialArHandsFreeController handsFree)
        {
            ClearView(sendServerCancel: true);
            Unwire();
            client = c; locationTracker = t; creaturePresenter = creatures;
            if (handsFree != null) handsFreeController = handsFree;
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            OnSnapshot(client?.View);
        }

        public void SetShowSafetyButtons(bool show)
        {
            if (showSafetyButtons == show) return;
            showSafetyButtons = show;
            if (!showSafetyButtons)
            {
                if (allStopButton != null) allStopButton.gameObject.SetActive(false);
                if (resumeButton != null) resumeButton.gameObject.SetActive(false);
            }
            else
            {
                EnsureSafetyButtonsBuilt();
            }
            _uiDirty = true;
        }

        public void SetUiVisible(bool visible) { if (_canvas != null) _canvas.enabled = visible; }

        void Awake()
        {
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            BuildUiIfNeeded();
        }

        void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (locationTracker == null) locationTracker = FindObjectOfType<RoomLocationTracker>();
            if (creaturePresenter == null) creaturePresenter = FindObjectOfType<SupportCreatureArPresenter>();
            if (handsFreeController == null) handsFreeController = FindObjectOfType<SpatialArHandsFreeController>();
            Wire();
            OnSnapshot(client?.View);
        }

        void OnDisable() { ClearView(sendServerCancel: true); Unwire(); }
        void OnDestroy() { Unwire(); }

        void Wire()
        {
            if (!_wired && client != null)
            {
                client.SnapshotReceived += OnSnapshot;
                client.ActionsPausedChanged += OnPausedChanged;
                client.AllStopped += OnAllStop;
                client.Resumed += OnResumed;
                client.LinkStateChanged += OnLinkChanged;
                client.Joined += OnJoined;
                client.HostChanged += OnHostChanged;
                client.ServerError += OnServerError;
                _wired = true;
            }
            if (!_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash += OnHandsFreeStrikeGesture;
                handsFreeController.OnPhonePoke += OnHandsFreeStrikeGesture;
                handsFreeController.OnVolumeUpBatterySwap += OnHandsFreeVolumeUp;
                _handsFreeWired = true;
            }
        }

        void Unwire()
        {
            if (_wired && client != null)
            {
                client.SnapshotReceived -= OnSnapshot;
                client.ActionsPausedChanged -= OnPausedChanged;
                client.AllStopped -= OnAllStop;
                client.Resumed -= OnResumed;
                client.LinkStateChanged -= OnLinkChanged;
                client.Joined -= OnJoined;
                client.HostChanged -= OnHostChanged;
                client.ServerError -= OnServerError;
            }
            _wired = false;
            if (_handsFreeWired && handsFreeController != null)
            {
                handsFreeController.OnPhoneSlash -= OnHandsFreeStrikeGesture;
                handsFreeController.OnPhonePoke -= OnHandsFreeStrikeGesture;
                handsFreeController.OnVolumeUpBatterySwap -= OnHandsFreeVolumeUp;
            }
            _handsFreeWired = false;
        }

        void OnHandsFreeStrikeGesture(float magnitude)
        {
            if (!handsFreeMode || !IsMinotaurActive() || Gated()) return;
            OnStrike();
        }

        void OnHandsFreeVolumeUp()
        {
            // Reserved hands-free hook; Minotaur has no volume-up quick-use item.
        }

        void OnPausedChanged(bool paused, string reason) { if (paused) CancelHolds(sendServerCancel: client != null && !client.Stopped); _uiDirty = true; }
        void OnAllStop(MinotaurAllStopEvent e) { _touchDeliverDown = false; _pendingTouchCancel = false; CancelHolds(sendServerCancel: false); _uiDirty = true; }
        void OnResumed(MinotaurResumedEvent e) { _uiDirty = true; }
        void OnLinkChanged(HauntLinkState state)
        {
            if (!HasCurrentView()) ClearView();
            _uiDirty = true;
        }

        void OnJoined(string playerId, bool rejoined) => OnLinkChanged(HauntLinkState.Joined);
        void OnHostChanged(MinotaurHostChangedEvent e) { _uiDirty = true; }

        void OnServerError(string code, string message)
        {
            float now = Time.realtimeSinceStartup;
            if (_holdDeliver && _finishSent && string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal))
            {
                _finishSent = false;
                _finishRetryAfter = now + 0.15f;
                return;
            }
            if (string.Equals(code, "ALREADY_CHANNELLING", StringComparison.Ordinal))
            {
                _nextDeliverRetryAt = now + Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);
                if (!_holdDeliver && (handsFreeMode || _touchDeliverDown) && _view != null && !string.IsNullOrEmpty(_view.channelId) &&
                    !string.Equals(_view.channelId, _lastCancelledChannelId, StringComparison.Ordinal) && !_meDowned && IsMinotaurActive())
                {
                    AdoptDeliveryChannel(!handsFreeMode, now);
                }
                else if (_holdDeliver && !_channelSeen)
                {
                    ClearDeliverState();
                }
                _uiDirty = true;
                return;
            }
            if (_holdDeliver && !_channelSeen && now - _holdStartedAt < 0.75f && MinotaurHandsFreeLogic.IsDeliverBeginErrorCode(code))
            {
                ClearDeliverState();
                _nextDeliverRetryAt = now + Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);
                _uiDirty = true;
            }
            if (_reviveInProgress && now - _reviveStartedAt < 0.5f &&
                (string.Equals(code, "ALREADY_REVIVING", StringComparison.Ordinal) ||
                 string.Equals(code, "NOT_DOWNED", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_PHASE", StringComparison.Ordinal) ||
                 string.Equals(code, "WRONG_NODE", StringComparison.Ordinal) ||
                 string.Equals(code, "PLAYER_DOWNED", StringComparison.Ordinal) ||
                 string.Equals(code, "STALE_GENERATION", StringComparison.Ordinal) ||
                 string.Equals(code, "TRACKING_LOST", StringComparison.Ordinal) ||
                 string.Equals(code, "HOST_PAUSED", StringComparison.Ordinal) ||
                 string.Equals(code, "STOPPED", StringComparison.Ordinal)))
            {
                ClearReviveState();
                _nextReviveRetryAt = now + Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);
                _uiDirty = true;
            }
        }

        // =================================================================== snapshot -> context

        static string Str(JToken t) { return t is JValue ? (string)t : null; }

        void ClearView(bool sendServerCancel = false)
        {
            CancelHolds(sendServerCancel);
            _view = null;
            _myId = _nearOfferingId = _nearOfferingLabel = _carryingId = _downedMateId = _strikeTargetId = null;
            _atDoor = _meDowned = _meStone = _chargeAimed = false;
            _requireWitness = true;
            _witnesses = 0;
            _chargeHitAt = _strikeReadyAt = _nextPickupRetryAt = _nextDeliverRetryAt = _nextReviveRetryAt = 0f;
            _touchDeliverDown = _pendingTouchCancel = false;
            _lastCancelledChannelId = _lastStillNodeId = null;
            _fallbackStillSeconds = 0f;
            RefreshUi();
            _uiDirty = true;
        }

        void OnSnapshot(MinotaurView v)
        {
            if (!SharedSessionControls.IsCurrent(client, v))
            {
                ClearView();
                return;
            }

            if (_view != null && !HasCurrentView()) ClearView();

            _view = v;
            if (!SharedSessionControls.OwnsRevive(v) && _reviveInProgress) ClearReviveState();
            var raw = v.raw;
            _myId = client.PlayerId;
            string myNode = v.myNodeId;
            string doorNode = client != null ? client.TributeDoorNodeId : MinotaurClient.DefaultTributeDoorNodeId;
            // A petrified (Troll) player is not 'downed' on the server, but every action (pickup/deliver/revive) is rejected with
            // PLAYER_STONE and their channels are already cancelled, so the shared controls treat them as down.
            _meStone = v.stone;
            _meDowned = v.downed || v.stone;
            _carryingId = v.carryingOfferingId;
            _atDoor = !string.IsNullOrEmpty(myNode) && myNode == doorNode;

            _nearOfferingId = _nearOfferingLabel = null;
            if (string.IsNullOrEmpty(_carryingId) && !string.IsNullOrEmpty(myNode))
            {
                for (int i = 0; i < v.offerings.Count; i++)
                {
                    var o = v.offerings[i];
                    if (o.state == "STAGED" && o.nodeId == myNode && string.IsNullOrEmpty(o.carriedBy)) { _nearOfferingId = o.id; _nearOfferingLabel = o.label; break; }
                }
            }

            _witnesses = 0; _downedMateId = null;
            bool reviveTargetStillDowned = false;
            if (raw?["players"] is JArray players)
            {
                for (int i = 0; i < players.Count; i++)
                {
                    if (!(players[i] is JObject p)) continue;
                    string id = Str(p["id"]);
                    if (string.IsNullOrEmpty(id) || id == _myId) continue;
                    string node = Str(p["nodeId"]);
                    bool downed = (bool?)p["downed"] ?? false;
                    bool connected = (bool?)p["connected"] ?? true;
                    if (!downed && connected && node == doorNode) _witnesses++;
                    // A petrified teammate is freed by a bless, not a revive (Troll H9-03).
                    bool stonePlayer = v.stonePlayerIds != null && v.stonePlayerIds.Contains(id);
                    if (downed && !stonePlayer && !string.IsNullOrEmpty(myNode) && node == myNode)
                    {
                        if (_downedMateId == null) _downedMateId = id;
                        if (id == _reviveTarget) reviveTargetStillDowned = true;
                    }
                }
            }
            _requireWitness = (bool?)(raw?["round"] as JObject)?["requireWitness"] ?? true;

            _chargeAimed = false;
            var hauntObj = raw?["haunt"] as JObject;
            if (MinotaurHandsFreeLogic.OwnsSidestep(v) && hauntObj?["attacks"] is JArray attacks)
            {
                for (int i = 0; i < attacks.Count; i++)
                {
                    if (!(attacks[i] is JObject atk)) continue;
                    if (Str(atk["targetId"]) != _myId) continue;
                    float hitIn = (float?)atk["hitInMs"] ?? 0f;
                    float at = Time.realtimeSinceStartup + hitIn * 0.001f;
                    if (!_chargeAimed || at < _chargeHitAt) _chargeHitAt = at;
                    _chargeAimed = true;
                }
            }
            _strikeTargetId = null;
            var strikeTargets = SupportCreatureLogic.ParseStrikeTargets(hauntObj);
            if (strikeTargets.Count > 0)
            {
                var creatures = SupportCreatureLogic.ParseCreatures(hauntObj);
                if (creatures.Count > 0)
                {
                    for (int i = 0; i < creatures.Count; i++)
                    {
                        var c = creatures[i];
                        if (c.alive && !string.IsNullOrEmpty(c.id) && strikeTargets.Contains(c.id))
                        {
                            if (_strikeTargetId == null || string.CompareOrdinal(c.id, _strikeTargetId) < 0)
                                _strikeTargetId = c.id;
                        }
                    }
                }
                else if (hauntObj?["strikeTargets"] is JArray st && st.Count > 0)
                {
                    _strikeTargetId = Str(st[0]);
                }
            }

            if (_reviveInProgress)
            {
                bool activeOnServer = false;
                float serverRemainingSec = 0f;
                if (hauntObj?["revives"] is JArray revives)
                {
                    for (int i = 0; i < revives.Count; i++)
                    {
                        if (!(revives[i] is JObject rev)) continue;
                        if (string.Equals(Str(rev["reviverId"]), _myId, StringComparison.Ordinal))
                        {
                            activeOnServer = true;
                            serverRemainingSec = Mathf.Max(0f, ((float?)rev["remainingMs"] ?? 0f) * 0.001f);
                            break;
                        }
                    }
                }

                if (activeOnServer)
                {
                    _reviveServerSeen = true;
                    float duration = Mathf.Max(0.1f, reviveDurationSeconds);
                    _reviveStartedAt = Time.realtimeSinceStartup - Mathf.Clamp(duration - serverRemainingSec, 0f, duration);
                }
                else if (!reviveTargetStillDowned || _reviveServerSeen || Time.realtimeSinceStartup - _reviveStartedAt > 0.5f)
                {
                    ClearReviveState();
                }
            }

            if (string.IsNullOrEmpty(v.channelId) ||
                (!string.IsNullOrEmpty(_lastCancelledChannelId) &&
                 !string.Equals(v.channelId, _lastCancelledChannelId, StringComparison.Ordinal)))
            {
                _lastCancelledChannelId = null;
            }

            if (!_holdDeliver)
            {
                if (_pendingTouchCancel && !string.IsNullOrEmpty(v.channelId))
                {
                    string cancelledId = v.channelId;
                    _lastCancelledChannelId = cancelledId;
                    _pendingTouchCancel = false;
                    if (client != null && client.IsJoined && !client.Stopped)
                    {
                        client.Cancel(cancelledId);
                    }
                }
                else if ((handsFreeMode || _touchDeliverDown) &&
                         !string.IsNullOrEmpty(v.channelId) &&
                         !string.Equals(v.channelId, _lastCancelledChannelId, StringComparison.Ordinal) &&
                         !_meDowned &&
                         IsMinotaurActive())
                {
                    AdoptDeliveryChannel(!handsFreeMode, Time.realtimeSinceStartup);
                }
            }
            else if (!string.IsNullOrEmpty(v.channelId) &&
                     !string.Equals(v.channelId, _lastCancelledChannelId, StringComparison.Ordinal))
            {
                _channelSeen = true;
            }
            _uiDirty = true;
        }

        // =================================================================== gating

        bool HasCurrentView() => SharedSessionControls.IsCurrent(client, _view);

        bool IsMinotaurActive()
        {
            return HasCurrentView() && !_view.IsNonMinotaurHaunt &&
                   MinotaurHandsFreeLogic.IsActivePhase(_view.phase);
        }

        bool IsReviveActive()
        {
            return HasCurrentView() && SharedSessionControls.OwnsRevive(_view) &&
                   MinotaurHandsFreeLogic.IsActivePhase(_view.phase);
        }

        bool LocalizationLost()
        {
            if (!requireRoomLocalization || locationTracker == null || !locationTracker.IsActive) return false;
            var loc = locationTracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        /// <summary>True when ordinary gameplay actions must not be sent (tracking lost, localization lost, ALL-STOP, host pause, down, unjoined).</summary>
        bool Gated()
        {
            return !HasCurrentView() || client.ActionsPaused || client.Stopped || client.HostPaused ||
                   client.LocalTracking != HauntTracking.Tracking || LocalizationLost() || _meDowned;
        }

        void CancelHolds(bool sendServerCancel = true)
        {
            sendServerCancel = sendServerCancel && HasCurrentView();
            if (_holdDeliver)
            {
                string ch = _view != null ? _view.channelId : null;
                if (sendServerCancel && !string.IsNullOrEmpty(ch) && !_finishSent && client != null && !client.Stopped)
                {
                    _lastCancelledChannelId = ch;
                    client.Cancel(ch); // allowed under tracking loss & host pause; never sent under ALL-STOP
                }
            }
            if (_reviveInProgress && sendServerCancel && SharedSessionControls.OwnsRevive(_view) && !client.Stopped)
            {
                client.SendCancelRevive(); // allowed under tracking loss and host pause; ALL-STOP clears revives server-side
            }
            ClearDeliverState();
            ClearReviveState();
        }

        void ClearDeliverState()
        {
            _holdDeliver = false; _holdDeliverViaTouch = false; _finishSent = false; _channelSeen = false;
            _finishRetryAfter = 0f; _holdStartedAt = 0f; _nextAckAt = 0f; _lastDeliverBannerTenths = -1;
            SetBar(_deliverBar, 0f);
        }

        void AdoptDeliveryChannel(bool viaTouch, float now)
        {
            _holdDeliver = true;
            _holdDeliverViaTouch = viaTouch;
            _finishSent = false;
            _channelSeen = true;
            _finishRetryAfter = 0f;
            float dur = Mathf.Max(0.25f, deliverDurationSeconds);
            float progress = _view != null ? Mathf.Clamp01(_view.channelProgress) : 0f;
            _holdStartedAt = now - progress * dur;
            _nextAckAt = now;
        }

        void ClearReviveState()
        {
            _reviveInProgress = false; _reviveViaTouch = false; _reviveServerSeen = false; _reviveStartedAt = 0f; _reviveTarget = null; _lastReviveTenths = -1;
            SetBar(_reviveBar, 0f);
        }

        string ResolveStrikeTargetId()
        {
            if (!HasCurrentView()) return null;
            if (creaturePresenter != null && creaturePresenter.TryGetNearestStrikableTarget(out string nearest))
                return nearest;
            return _strikeTargetId;
        }

        // =================================================================== button handlers

        void OnPickup()
        {
            if (Gated() || string.IsNullOrEmpty(_nearOfferingId)) return;
            client.PickupOffering(_nearOfferingId);
        }

        void OnCancelChannel()
        {
            if (!HasCurrentView() || string.IsNullOrEmpty(_view.channelId)) return;
            client.Cancel(_view.channelId); // allowed even while paused
            _holdDeliver = false; _finishSent = false; _channelSeen = false; _finishRetryAfter = 0f;
        }

        void OnDeliverDown()
        {
            if (!HasCurrentView()) return;
            _touchDeliverDown = true;
            _pendingTouchCancel = false;
            if (handsFreeMode || Gated() || string.IsNullOrEmpty(_carryingId)) return;
            if (!_atDoor) { client.InteractTributeDoor(); return; } // not at the door yet: walk there first
            _holdDeliver = true; _holdDeliverViaTouch = true; _finishSent = false; _channelSeen = false; _finishRetryAfter = 0f;
            _holdStartedAt = Time.realtimeSinceStartup;
            _nextAckAt = 0f;
            if (!client.DeliverOffering(_carryingId)) ClearDeliverState();
        }

        void OnDeliverUp()
        {
            _touchDeliverDown = false;
            if (!_holdDeliver || !_holdDeliverViaTouch) return;
            string ch = _view != null ? _view.channelId : null;
            if (!_finishSent)
            {
                if (!_channelSeen && string.IsNullOrEmpty(ch))
                {
                    _pendingTouchCancel = true;
                }
                else if (!string.IsNullOrEmpty(ch) && HasCurrentView() && !client.Stopped)
                {
                    _lastCancelledChannelId = ch;
                    client.Cancel(ch);
                }
            }
            ClearDeliverState();
        }

        void OnReviveDown()
        {
            bool allowFallbackReviveTouch = _view != null && _view.IsNonMinotaurHaunt;
            if (!SharedSessionControls.OwnsRevive(_view) || (handsFreeMode && !allowFallbackReviveTouch) || Gated() || _reviveInProgress || string.IsNullOrEmpty(_downedMateId)) return;
            if (MinotaurHandsFreeLogic.IsBusyWithServerChannel(_view != null ? _view.raw : null, _myId)) return; // engine: ALREADY_CHANNELLING
            if (client.Revive(_downedMateId))
            {
                _reviveInProgress = true;
                _reviveViaTouch = true;
                _reviveServerSeen = false;
                _reviveTarget = _downedMateId;
                _reviveStartedAt = Time.realtimeSinceStartup;
                _lastReviveTenths = -1;
                SetBar(_reviveBar, 0f);
                _uiDirty = true;
            }
        }

        void OnReviveUp()
        {
            if (!_reviveInProgress || !_reviveViaTouch) return;
            if (HasCurrentView() && SharedSessionControls.OwnsRevive(_view) && !client.Stopped)
            {
                client.SendCancelRevive();
            }
            ClearReviveState();
            _uiDirty = true;
        }

        void OnSidestep() { if (!Gated() && _chargeAimed) client.Sidestep(); }

        void OnStrike()
        {
            if (Gated() || Time.realtimeSinceStartup < _strikeReadyAt) return;
            string targetId = ResolveStrikeTargetId();
            if (string.IsNullOrEmpty(targetId)) return;
            if (client.Strike(targetId))
            {
                _strikeReadyAt = Time.realtimeSinceStartup + strikeCooldownSeconds;
                _uiDirty = true;
            }
        }

        void OnAllStopPressed() { if (client != null) client.AllStop(); }
        void OnResumePressed() { if (client != null) client.ResumeAfterStop(); }

        // =================================================================== per-frame (no allocations unless the label changes)

        void Update()
        {
            if (client == null) return;
            if (_view != null && !HasCurrentView()) ClearView();
            float now = Time.realtimeSinceStartup;
            float dt = Time.unscaledDeltaTime;

            bool gated = Gated();
            if (gated != _lastGated || handsFreeMode != _lastHandsFreeMode)
            {
                _lastGated = gated;
                _lastHandsFreeMode = handsFreeMode;
                _uiDirty = true;
            }
            if (gated && (_holdDeliver || _reviveInProgress)) CancelHolds(sendServerCancel: !client.Stopped); // tracking/localization lost mid-action

            if (handsFreeMode)
            {
                TickHandsFree(now, dt, gated);
            }
            else
            {
                if (_holdDeliver)
                {
                    string ch = _view != null ? _view.channelId : null;
                    if (!string.IsNullOrEmpty(ch))
                    {
                        _channelSeen = true;
                        if (now >= _nextAckAt) { client.HoldAck(ch); _nextAckAt = now + holdAckIntervalSeconds; }
                        if (!_finishSent && now >= _finishRetryAfter && _view.channelProgress >= 1f) { _finishSent = client.FinishDelivery(ch); }
                        SetBar(_deliverBar, _view.channelProgress);
                    }
                    else if (_channelSeen || now - _holdStartedAt > holdStartTimeoutSeconds)
                    {
                        ClearDeliverState(); // delivered, cancelled by server, or never started
                    }
                }

                if (_reviveInProgress)
                {
                    float duration = Mathf.Max(0.1f, reviveDurationSeconds);
                    float elapsed = now - _reviveStartedAt;
                    float remaining = Mathf.Max(0f, duration - elapsed);
                    SetBar(_reviveBar, elapsed / duration);
                    int tenths = Mathf.Max(0, Mathf.CeilToInt(remaining * 10f));
                    if (_reviveLabel != null && tenths != _lastReviveTenths)
                    {
                        _lastReviveTenths = tenths;
                        _reviveLabel.text = "REVIVING... " + (tenths / 10) + "." + (tenths % 10) + "s";
                    }
                    if (elapsed >= duration)
                    {
                        ClearReviveState();
                        _uiDirty = true;
                    }
                }
            }

            bool strikeCooldown = now < _strikeReadyAt;
            if (strikeCooldown != _lastStrikeCooldown) { _lastStrikeCooldown = strikeCooldown; _uiDirty = true; }
            bool hasStrikeTarget = !string.IsNullOrEmpty(ResolveStrikeTargetId());
            if (hasStrikeTarget != _lastHadStrikeTarget) { _lastHadStrikeTarget = hasStrikeTarget; _uiDirty = true; }

            if (!handsFreeMode && _chargeAimed && _sidestepLabel != null && sidestepButton != null && sidestepButton.gameObject.activeSelf)
            {
                int tenths = Mathf.Max(0, Mathf.CeilToInt((_chargeHitAt - now) * 10f));
                if (tenths != _lastTenths) { _lastTenths = tenths; _sidestepLabel.text = "SIDESTEP! " + (tenths / 10) + "." + (tenths % 10) + "s"; }
            }

            if (_uiDirty) RefreshUi();
        }

        void TickHandsFree(float now, float dt, bool gated)
        {
            bool active = IsMinotaurActive();
            bool reviveActive = IsReviveActive();
            string curNode = _view != null ? _view.myNodeId : null;
            if ((!active && !reviveActive) || gated || string.IsNullOrEmpty(curNode) || !string.Equals(curNode, _lastStillNodeId, StringComparison.Ordinal))
            {
                _lastStillNodeId = curNode;
                _fallbackStillSeconds = 0f;
            }
            else
            {
                _fallbackStillSeconds += dt;
            }

            bool isStill;
            float stillnessSeconds;
            if (handsFreeController != null)
            {
                SpatialMotionSnapshot motion = handsFreeController.LastMotion;
                isStill = motion.IsStill;
                stillnessSeconds = motion.StillnessSeconds;
            }
            else
            {
                isStill = true;
                stillnessSeconds = _fallbackStillSeconds;
            }

            string ch = _view != null ? _view.channelId : null;
            float chProg = _view != null ? _view.channelProgress : 0f;
            if (_holdDeliver && !string.IsNullOrEmpty(ch)) _channelSeen = true;
            if (_holdDeliver && string.IsNullOrEmpty(ch) && (_channelSeen || now - _holdStartedAt > holdStartTimeoutSeconds))
            {
                ClearDeliverState();
                _uiDirty = true;
            }

            float deliverElapsed = _holdDeliver ? Mathf.Max(0f, now - _holdStartedAt) : 0f;
            float reviveElapsed = _reviveInProgress ? Mathf.Max(0f, now - _reviveStartedAt) : 0f;

            MinotaurHandsFreeDecision step = MinotaurHandsFreeLogic.EvaluateMinotaurHandsFreeStep(
                active,
                gated,
                client.Stopped,
                _meDowned,
                isStill || (_reviveInProgress && _reviveViaTouch),
                stillnessSeconds,
                _nearOfferingId,
                _carryingId,
                _atDoor,
                _requireWitness,
                _witnesses,
                reviveActive ? _downedMateId : null,
                _holdDeliver,
                ch,
                chProg,
                deliverElapsed,
                _nextAckAt,
                _finishSent,
                _finishRetryAfter,
                _reviveInProgress,
                _reviveTarget,
                reviveElapsed,
                now,
                _nextPickupRetryAt,
                _nextDeliverRetryAt,
                _nextReviveRetryAt,
                handsFreeStillnessSeconds,
                deliverDurationSeconds,
                reviveDurationSeconds,
                reviveActive: reviveActive,
                meBusyWithServerChannel: MinotaurHandsFreeLogic.IsBusyWithServerChannel(_view != null ? _view.raw : null, _myId));

            float backoff = Mathf.Max(0.25f, handsFreeRetryBackoffSeconds);
            switch (step.action)
            {
                case MinotaurHandsFreeAction.PickupOffering:
                    _nextPickupRetryAt = now + backoff;
                    if (client.PickupOffering(step.offeringId)) _uiDirty = true;
                    break;

                case MinotaurHandsFreeAction.BeginDeliver:
                    _nextDeliverRetryAt = now + backoff;
                    if (client.DeliverOffering(step.offeringId))
                    {
                        _holdDeliver = true;
                        _holdDeliverViaTouch = false;
                        _finishSent = false;
                        _channelSeen = false;
                        _finishRetryAfter = 0f;
                        _holdStartedAt = now;
                        _nextAckAt = 0f;
                        _uiDirty = true;
                    }
                    break;

                case MinotaurHandsFreeAction.SendHoldAck:
                    if (client.HoldAck(step.channelId))
                    {
                        _nextAckAt = now + holdAckIntervalSeconds;
                    }
                    break;

                case MinotaurHandsFreeAction.FinishDelivery:
                    _finishSent = client.FinishDelivery(step.channelId);
                    _uiDirty = true;
                    break;

                case MinotaurHandsFreeAction.CancelDelivery:
                    if (step.sendServerCancel && !client.Stopped && !string.IsNullOrEmpty(step.channelId))
                    {
                        _lastCancelledChannelId = step.channelId;
                        client.Cancel(step.channelId);
                    }
                    ClearDeliverState();
                    _nextDeliverRetryAt = now + backoff;
                    _uiDirty = true;
                    break;

                case MinotaurHandsFreeAction.BeginRevive:
                    _nextReviveRetryAt = now + backoff;
                    if (client.Revive(step.reviveTargetId))
                    {
                        _reviveInProgress = true;
                        _reviveViaTouch = false;
                        _reviveServerSeen = false;
                        _reviveTarget = step.reviveTargetId;
                        _reviveStartedAt = now;
                        _lastReviveTenths = -1;
                        _uiDirty = true;
                    }
                    break;

                case MinotaurHandsFreeAction.CancelRevive:
                    if (step.sendServerCancel && !client.Stopped)
                    {
                        client.SendCancelRevive();
                    }
                    ClearReviveState();
                    _nextReviveRetryAt = now + backoff;
                    _uiDirty = true;
                    break;
            }

            if (_holdDeliver)
            {
                float dur = Mathf.Max(0.25f, deliverDurationSeconds);
                int tenths = Mathf.Max(0, Mathf.CeilToInt(dur * (1f - step.progress01) * 10f));
                if (tenths != _lastDeliverBannerTenths)
                {
                    _lastDeliverBannerTenths = tenths;
                    _uiDirty = true;
                }
            }

            if (_reviveInProgress)
            {
                float dur = Mathf.Max(0.1f, reviveDurationSeconds);
                float elapsed = now - _reviveStartedAt;
                int tenths = Mathf.Max(0, Mathf.CeilToInt(Mathf.Max(0f, dur - elapsed) * 10f));
                if (tenths != _lastReviveTenths)
                {
                    _lastReviveTenths = tenths;
                    _uiDirty = true;
                }
                if (elapsed >= dur)
                {
                    ClearReviveState();
                    _uiDirty = true;
                }
            }
        }

        // =================================================================== ui state

        /// <summary>The bag's papers make room for REVIVE.</summary>
        internal bool ReviveShown => reviveButton != null && reviveButton.gameObject.activeInHierarchy;

        void RefreshUi()
        {
            _uiDirty = false;
            bool joined = client != null && client.IsJoined;
            bool hasView = HasCurrentView();
            bool showRevive = hasView && SharedSessionControls.OwnsRevive(_view);
            bool gated = Gated();

            if (handsFreeMode)
            {
                // Minimal-touch hands-free HUD: hide clutter action buttons, leaving status readout
                // plus compact revive fallback in non-Minotaur haunts whenever a downed teammate is at this node.
                SetActive(pickupButton, false, false, null);
                SetActive(deliverButton, false, false, null);
                bool showNonMinotaurReviveFallback = showRevive && _view.IsNonMinotaurHaunt &&
                                                     (!string.IsNullOrEmpty(_downedMateId) || _reviveInProgress);
                SetActive(reviveButton, showNonMinotaurReviveFallback, !gated, _reviveInProgress ? (_lastReviveTenths < 0 ? "REVIVING..." : null) : "HOLD 3s: REVIVE");
                SetActive(sidestepButton, false, false, null);
                SetActive(strikeButton, false, false, null);
                SetActive(cancelButton, false, false, null);
            }
            else
            {
                SetActive(pickupButton, hasView && !string.IsNullOrEmpty(_nearOfferingId), !gated, "PICK UP " + (_nearOfferingLabel ?? ""));
                SetActive(deliverButton, hasView && !string.IsNullOrEmpty(_carryingId), !gated, _atDoor ? "HOLD 3s: DELIVER" : "GO TO TRIBUTE DOOR");
                SetActive(reviveButton, showRevive && !string.IsNullOrEmpty(_downedMateId), !gated, _reviveInProgress ? (_lastReviveTenths < 0 ? "REVIVING..." : null) : "HOLD 3s: REVIVE");
                SetActive(sidestepButton, hasView && _chargeAimed, !gated, null);
                string strikeTarget = ResolveStrikeTargetId();
                bool strikeReady = Time.realtimeSinceStartup >= _strikeReadyAt;
                SetActive(strikeButton, hasView && !string.IsNullOrEmpty(strikeTarget), !gated && strikeReady, "STRIKE");
                SetActive(cancelButton, hasView && !string.IsNullOrEmpty(_view.channelId), hasView, "CANCEL");
            }
            bool stopped = client != null && client.Stopped;
            SetActive(allStopButton, showSafetyButtons && joined, true, "ALL-STOP");
            SetActive(resumeButton, showSafetyButtons && joined && stopped, client != null && client.IsHost, client != null && client.IsHost ? "HOST: RESUME" : "WAITING FOR HOST");
            if (!_chargeAimed) _lastTenths = -1;

            string banner = "";
            if (!joined) banner = "";
            else if (client.PauseReason.Length > 0) banner = client.PauseReason;
            else if (!hasView) banner = "";
            else if (LocalizationLost()) banner = "LOCALIZING... ACTIONS PAUSED";
            else if (_meStone) banner = "PETRIFIED \u2014 WAIT FOR A BLESS";
            else if (_meDowned) banner = "YOU ARE DOWN";
            else if (handsFreeMode && _holdDeliver)
            {
                int tenths = _lastDeliverBannerTenths >= 0 ? _lastDeliverBannerTenths : Mathf.CeilToInt(Mathf.Max(0.25f, deliverDurationSeconds) * 10f);
                banner = _finishSent ? "DELIVERING..." : "AUTO-DELIVERING... " + (tenths / 10) + "." + (tenths % 10) + "s";
            }
            else if (handsFreeMode && _reviveInProgress)
            {
                int tenths = _lastReviveTenths >= 0 ? _lastReviveTenths : Mathf.CeilToInt(Mathf.Max(0.1f, reviveDurationSeconds) * 10f);
                banner = "AUTO-REVIVING... " + (tenths / 10) + "." + (tenths % 10) + "s";
            }
            else if (!string.IsNullOrEmpty(_carryingId) && _atDoor && _requireWitness) banner = _witnesses > 0 ? "WITNESS AT DOOR: " + _witnesses : "NEED A WITNESS AT THE DOOR";
            else if (handsFreeMode && _chargeAimed) banner = "CHARGE INCOMING — SIDESTEP!";
            else if (handsFreeMode && !string.IsNullOrEmpty(_nearOfferingId)) banner = "HOLD STILL TO PICK UP " + (_nearOfferingLabel ?? "OFFERING").ToUpperInvariant();
            SetBanner(banner);
        }

        void SetBanner(string s)
        {
            if (s == _lastBanner) return;
            _lastBanner = s;
            if (statusText != null) { statusText.text = s; statusText.gameObject.SetActive(s.Length > 0); }
        }

        static void SetActive(Button b, bool visible, bool interactable, string label)
        {
            if (b == null) return;
            if (b.gameObject.activeSelf != visible) b.gameObject.SetActive(visible); // hiding fires B4HoldButton.OnDisable -> release
            if (!visible) return;
            b.interactable = interactable;
            if (label != null)
            {
                var t = b.GetComponentInChildren<Text>(true);
                if (t != null) t.text = label;
            }
        }

        static void SetBar(RectTransform bar, float t)
        {
            if (bar == null) return;
            bar.anchorMax = new Vector2(Mathf.Clamp01(t), 1f);
        }

        // =================================================================== programmatic UI

        void BuildUiIfNeeded()
        {
            bool needAny = pickupButton == null || cancelButton == null || deliverButton == null || reviveButton == null || sidestepButton == null ||
                           strikeButton == null || statusText == null || (showSafetyButtons && (allStopButton == null || resumeButton == null));
            if (needAny)
            {
                B4Ui.EnsureEventSystem();
                _canvas = B4Ui.MakeCanvas("HauntActionsCanvas", sortingOrder, transform);
                var root = _canvas.transform;
                if (statusText == null)
                {
                    statusText = B4Ui.MakeText(root, "Status", "", 40, _font, TextAnchor.MiddleCenter, Color.white);
                    B4Ui.Anchor(statusText.rectTransform, 0.05f, 0.80f, 0.95f, 0.85f);
                    statusText.gameObject.AddComponent<Outline>();
                    statusText.raycastTarget = false;
                    statusText.gameObject.SetActive(false);
                }
                // row A (context, 1/3 width each) y 0.17..0.25, row B y 0.09..0.16, row C (optional safety) y 0.015..0.085
                if (pickupButton == null) pickupButton = B4Ui.MakeButton(root, "Pickup", "PICK UP", _font, new Color(0.15f, 0.45f, 0.75f, 0.92f), 0.03f, 0.17f, 0.34f, 0.25f);
                if (deliverButton == null) deliverButton = B4Ui.MakeButton(root, "Deliver", "HOLD 3s: DELIVER", _font, new Color(0.75f, 0.55f, 0.1f, 0.92f), 0.35f, 0.17f, 0.66f, 0.25f);
                if (reviveButton == null) reviveButton = B4Ui.MakeButton(root, "Revive", "HOLD 3s: REVIVE", _font, new Color(0.15f, 0.6f, 0.3f, 0.92f), 0.67f, 0.17f, 0.97f, 0.25f);
                if (cancelButton == null) cancelButton = B4Ui.MakeButton(root, "CancelChannel", "CANCEL", _font, new Color(0.35f, 0.35f, 0.4f, 0.92f), 0.03f, 0.26f, 0.34f, 0.31f);
                if (sidestepButton == null) sidestepButton = B4Ui.MakeButton(root, "Sidestep", "SIDESTEP!", _font, new Color(0.9f, 0.3f, 0.1f, 0.95f), 0.03f, 0.09f, 0.62f, 0.16f);
                if (strikeButton == null) strikeButton = B4Ui.MakeButton(root, "Strike", "STRIKE", _font, new Color(0.6f, 0.2f, 0.6f, 0.92f), 0.64f, 0.09f, 0.97f, 0.16f);
                if (showSafetyButtons) EnsureSafetyButtonsBuilt();
            }
            if (deliverButton != null) { _deliverBar = B4Ui.AddHoldBar(deliverButton); AttachHold(deliverButton, OnDeliverDown, OnDeliverUp); }
            if (reviveButton != null)
            {
                _reviveBar = B4Ui.AddHoldBar(reviveButton);
                _reviveLabel = reviveButton.GetComponentInChildren<Text>(true);
                AttachHold(reviveButton, OnReviveDown, OnReviveUp);
            }
            if (sidestepButton != null) _sidestepLabel = sidestepButton.GetComponentInChildren<Text>(true);

            if (pickupButton != null) { pickupButton.onClick.RemoveListener(OnPickup); pickupButton.onClick.AddListener(OnPickup); }
            if (cancelButton != null) { cancelButton.onClick.RemoveListener(OnCancelChannel); cancelButton.onClick.AddListener(OnCancelChannel); }
            if (sidestepButton != null) { sidestepButton.onClick.RemoveListener(OnSidestep); sidestepButton.onClick.AddListener(OnSidestep); }
            if (strikeButton != null) { strikeButton.onClick.RemoveListener(OnStrike); strikeButton.onClick.AddListener(OnStrike); }
            WireSafetyButtons();

            // start hidden until a snapshot says what is relevant
            foreach (var b in new[] { pickupButton, cancelButton, deliverButton, reviveButton, sidestepButton, strikeButton, resumeButton, allStopButton })
                if (b != null) b.gameObject.SetActive(false);
        }

        void EnsureSafetyButtonsBuilt()
        {
            if (_canvas == null)
            {
                B4Ui.EnsureEventSystem();
                _canvas = B4Ui.MakeCanvas("HauntActionsCanvas", sortingOrder, transform);
            }
            var root = _canvas.transform;
            if (allStopButton == null)
            {
                allStopButton = B4Ui.MakeButton(root, "AllStop", "ALL-STOP", _font, new Color(0.85f, 0.08f, 0.08f, 0.97f), 0.03f, 0.015f, 0.62f, 0.085f);
                allStopButton.gameObject.SetActive(false);
            }
            if (resumeButton == null)
            {
                resumeButton = B4Ui.MakeButton(root, "Resume", "HOST: RESUME", _font, new Color(0.1f, 0.5f, 0.2f, 0.97f), 0.64f, 0.015f, 0.97f, 0.085f);
                resumeButton.gameObject.SetActive(false);
            }
            WireSafetyButtons();
        }

        void WireSafetyButtons()
        {
            if (allStopButton != null) { allStopButton.onClick.RemoveListener(OnAllStopPressed); allStopButton.onClick.AddListener(OnAllStopPressed); }
            if (resumeButton != null) { resumeButton.onClick.RemoveListener(OnResumePressed); resumeButton.onClick.AddListener(OnResumePressed); }
        }

        static void AttachHold(Button b, Action down, Action up)
        {
            var h = b.GetComponent<B4HoldButton>();
            if (h == null) h = b.gameObject.AddComponent<B4HoldButton>();
            h.Pressed -= down; h.Pressed += down;
            h.Released -= up; h.Released += up;
        }
    }

    internal static class SharedSessionControls
    {
        internal static bool IsCurrent(MinotaurClient client, MinotaurView view)
        {
            if (client == null || !client.IsCurrentSession(view) || string.IsNullOrEmpty(client.PlayerId))
                return false;

            JToken id = (view.raw?["you"] as JObject)?["id"];
            return id?.Type == JTokenType.String &&
                   string.Equals((string)id, client.PlayerId, StringComparison.Ordinal);
        }

        // Wave 13 presenters own revive input, including cancellation.
        internal static bool OwnsRevive(MinotaurView view) => view != null && !view.IsWave13Haunt;
    }

    /// <summary>Tracks one primary pointer through hold, release and click.</summary>
    internal sealed class B4HoldButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler,
        IPointerClickHandler, ISubmitHandler, ICancelHandler
    {
        public event Action Pressed;
        public event Action Released;
        /// <summary>Pointer-identity variants for the owning finger or mouse.</summary>
        public event Action<int> PointerPressed;
        public event Action<int> PointerClicked;
        /// <summary>Keyboard / controller Submit on the selected button (no pointer involved).</summary>
        public event Action Submitted;
        PointerEventData _owner;
        PointerEventData _releasedPointer;

        public void OnPointerDown(PointerEventData e)
        {
            if (e.button != PointerEventData.InputButton.Left) return;
            if (_owner != null)
            {
                if (_owner.pointerId != e.pointerId) e.eligibleForClick = false;
                return;
            }

            _releasedPointer = null;
            _owner = e;
            Pressed?.Invoke();
            if (_owner == e) PointerPressed?.Invoke(e.pointerId);
        }

        public void OnPointerUp(PointerEventData e)
        {
            if (_owner?.pointerId != e.pointerId || e.button != PointerEventData.InputButton.Left) return;

            if (e.eligibleForClick) _releasedPointer = e;
            Release();
        }

        public void OnPointerExit(PointerEventData e)
        {
            if (_owner?.pointerId == e.pointerId || _releasedPointer?.pointerId == e.pointerId) CancelHold();
        }

        public void OnPointerClick(PointerEventData e)
        {
            if (_releasedPointer?.pointerId != e.pointerId || e.button != PointerEventData.InputButton.Left) return;

            _releasedPointer = null;
            PointerClicked?.Invoke(e.pointerId);
        }

        public void OnSubmit(BaseEventData e) { Submitted?.Invoke(); }
        public void OnCancel(BaseEventData e) { CancelHold(); }
        void OnDisable() { CancelHold(); }

        void CancelHold()
        {
            if (_releasedPointer != null) _releasedPointer.eligibleForClick = false;
            _releasedPointer = null;
            if (_owner != null) _owner.eligibleForClick = false;
            Release();
        }

        void Release()
        {
            if (_owner == null) return;

            _owner = null;
            Released?.Invoke();
        }
    }

    /// <summary>Tiny code-built uGUI helpers shared by the Lane B4 controllers (same assembly; no prefabs, legacy font).</summary>
    internal static class B4Ui
    {
        public static void EnsureEventSystem()
        {
            if (UnityEngine.Object.FindObjectOfType<EventSystem>() != null) return;
            var go = new GameObject("EventSystem");
            go.AddComponent<EventSystem>();
            go.AddComponent<StandaloneInputModule>();
        }

        public static Canvas MakeCanvas(string name, int order, Transform parent)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var c = go.AddComponent<Canvas>();
            c.renderMode = RenderMode.ScreenSpaceOverlay;
            c.sortingOrder = order;
            var s = go.AddComponent<CanvasScaler>();
            s.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            s.referenceResolution = new Vector2(1080f, 1920f);
            s.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
            s.matchWidthOrHeight = 0.5f;
            go.AddComponent<GraphicRaycaster>();
            return c;
        }

        public static void Anchor(RectTransform rt, float x0, float y0, float x1, float y1)
        {
            rt.anchorMin = new Vector2(x0, y0);
            rt.anchorMax = new Vector2(x1, y1);
            rt.offsetMin = rt.offsetMax = Vector2.zero;
        }

        public static Text MakeText(Transform parent, string name, string text, int size, Font font, TextAnchor anchor, Color color)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var t = go.AddComponent<Text>();
            t.font = font; t.text = text; t.fontSize = size; t.alignment = anchor; t.color = color;
            t.horizontalOverflow = HorizontalWrapMode.Wrap; t.verticalOverflow = VerticalWrapMode.Overflow;
            t.raycastTarget = false;
            return t;
        }

        public static Button MakeButton(Transform parent, string name, string label, Font font, Color bg, float x0, float y0, float x1, float y1)
        {
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var img = go.AddComponent<Image>();
            img.color = bg;
            var btn = go.AddComponent<Button>();
            btn.targetGraphic = img;
            var colors = btn.colors;
            colors.disabledColor = new Color(0.5f, 0.5f, 0.5f, 0.55f);
            btn.colors = colors;
            Anchor((RectTransform)go.transform, x0, y0, x1, y1);
            var t = MakeText(go.transform, "Label", label, 38, font, TextAnchor.MiddleCenter, Color.white);
            Anchor(t.rectTransform, 0.02f, 0f, 0.98f, 1f);
            return btn;
        }

        /// <summary>Left-anchored fill strip along the bottom of a hold button (width driven via anchorMax.x).</summary>
        public static RectTransform AddHoldBar(Button b)
        {
            var existing = b.transform.Find("HoldBar");
            if (existing != null) return (RectTransform)existing;
            var go = new GameObject("HoldBar");
            go.transform.SetParent(b.transform, false);
            var img = go.AddComponent<Image>();
            img.color = new Color(1f, 1f, 1f, 0.45f);
            img.raycastTarget = false;
            var rt = (RectTransform)go.transform;
            rt.anchorMin = Vector2.zero; rt.anchorMax = new Vector2(0f, 1f);
            rt.offsetMin = rt.offsetMax = Vector2.zero;
            return rt;
        }
    }
}
