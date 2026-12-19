using System;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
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
        bool _atDoor, _meDowned, _requireWitness = true, _chargeAimed;
        int _witnesses;
        float _chargeHitAt;

        // ---- hold / channel / revive state ----
        bool _holdDeliver, _reviveInProgress, _reviveServerSeen, _finishSent, _channelSeen;
        float _holdStartedAt, _nextAckAt, _finishRetryAfter, _reviveStartedAt, _strikeReadyAt;
        string _reviveTarget;

        // ---- ui ----
        Canvas _canvas;
        Font _font;
        RectTransform _deliverBar, _reviveBar;
        Text _reviveLabel, _sidestepLabel;
        bool _uiDirty = true, _lastGated = true, _lastStrikeCooldown, _lastHadStrikeTarget;
        string _lastBanner = "";
        int _lastTenths = -1, _lastReviveTenths = -1;
        bool _wired;

        public bool ActionsGated => Gated();
        public string StatusText => _lastBanner;

        public void Bind(MinotaurClient c, RoomLocationTracker t)
        {
            Bind(c, t, creaturePresenter);
        }

        public void Bind(MinotaurClient c, RoomLocationTracker t, SupportCreatureArPresenter creatures)
        {
            Unwire();
            client = c; locationTracker = t; creaturePresenter = creatures;
            Wire();
            _uiDirty = true;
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
            Wire();
            _uiDirty = true;
        }

        void OnDisable() { CancelHolds(); Unwire(); }
        void OnDestroy() { Unwire(); }

        void Wire()
        {
            if (_wired || client == null) return;
            client.SnapshotReceived += OnSnapshot;
            client.ActionsPausedChanged += OnPausedChanged;
            client.AllStopped += OnAllStop;
            client.Resumed += OnResumed;
            client.LinkStateChanged += OnLinkChanged;
            client.HostChanged += OnHostChanged;
            client.ServerError += OnServerError;
            _wired = true;
        }

        void Unwire()
        {
            if (!_wired || client == null) { _wired = false; return; }
            client.SnapshotReceived -= OnSnapshot;
            client.ActionsPausedChanged -= OnPausedChanged;
            client.AllStopped -= OnAllStop;
            client.Resumed -= OnResumed;
            client.LinkStateChanged -= OnLinkChanged;
            client.HostChanged -= OnHostChanged;
            client.ServerError -= OnServerError;
            _wired = false;
        }

        void OnPausedChanged(bool paused, string reason) { if (paused) CancelHolds(); _uiDirty = true; }
        void OnAllStop(MinotaurAllStopEvent e) { CancelHolds(); _uiDirty = true; }
        void OnResumed(MinotaurResumedEvent e) { _uiDirty = true; }
        void OnLinkChanged(HauntLinkState s) { if (s != HauntLinkState.Joined) CancelHolds(); _uiDirty = true; }
        void OnHostChanged(MinotaurHostChangedEvent e) { _uiDirty = true; }

        void OnServerError(string code, string message)
        {
            if (_holdDeliver && _finishSent && string.Equals(code, "HOLD_TOO_SHORT", StringComparison.Ordinal))
            {
                _finishSent = false;
                _finishRetryAfter = Time.realtimeSinceStartup + 0.15f;
            }
            if (_reviveInProgress && Time.realtimeSinceStartup - _reviveStartedAt < 0.5f &&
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
                _uiDirty = true;
            }
        }

        // =================================================================== snapshot -> context

        static string Str(JToken t) { return t is JValue ? (string)t : null; }

        void OnSnapshot(MinotaurView v)
        {
            _view = v;
            var raw = v.raw;
            _myId = Str((raw?["you"] as JObject)?["id"]);
            if (string.IsNullOrEmpty(_myId) && client != null) _myId = client.PlayerId;
            string myNode = v.myNodeId;
            string doorNode = client != null ? client.TributeDoorNodeId : MinotaurClient.DefaultTributeDoorNodeId;
            _meDowned = v.downed;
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
                    if (downed && !string.IsNullOrEmpty(myNode) && node == myNode)
                    {
                        if (_downedMateId == null) _downedMateId = id;
                        if (id == _reviveTarget) reviveTargetStillDowned = true;
                    }
                }
            }
            _requireWitness = (bool?)(raw?["round"] as JObject)?["requireWitness"] ?? true;

            _chargeAimed = false;
            var hauntObj = raw?["haunt"] as JObject;
            if (hauntObj?["attacks"] is JArray attacks)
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
            _uiDirty = true;
        }

        // =================================================================== gating

        bool LocalizationLost()
        {
            if (!requireRoomLocalization || locationTracker == null || !locationTracker.IsActive) return false;
            var loc = locationTracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        /// <summary>True when ordinary gameplay actions must not be sent (tracking lost, localization lost, ALL-STOP, host pause, down, unjoined).</summary>
        bool Gated()
        {
            return client == null || !client.IsJoined || client.ActionsPaused || LocalizationLost() || _meDowned;
        }

        void CancelHolds()
        {
            if (_holdDeliver)
            {
                string ch = _view != null ? _view.channelId : null;
                if (!string.IsNullOrEmpty(ch) && !_finishSent && client != null) client.Cancel(ch); // allowed under every pause set
            }
            if (_reviveInProgress && client != null && !client.Stopped)
            {
                client.SendCancelRevive(); // allowed under tracking loss and host pause; ALL-STOP clears revives server-side
            }
            _holdDeliver = false; _finishSent = false; _channelSeen = false; _finishRetryAfter = 0f;
            ClearReviveState();
            SetBar(_deliverBar, 0f);
        }

        void ClearReviveState()
        {
            _reviveInProgress = false; _reviveServerSeen = false; _reviveStartedAt = 0f; _reviveTarget = null; _lastReviveTenths = -1;
            SetBar(_reviveBar, 0f);
        }

        string ResolveStrikeTargetId()
        {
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
            if (client == null || _view == null || string.IsNullOrEmpty(_view.channelId)) return;
            client.Cancel(_view.channelId); // allowed even while paused
            _holdDeliver = false; _finishSent = false; _channelSeen = false; _finishRetryAfter = 0f;
        }

        void OnDeliverDown()
        {
            if (Gated() || string.IsNullOrEmpty(_carryingId)) return;
            if (!_atDoor) { client.InteractTributeDoor(); return; } // not at the door yet: walk there first
            _holdDeliver = true; _finishSent = false; _channelSeen = false; _finishRetryAfter = 0f;
            _holdStartedAt = Time.realtimeSinceStartup;
            _nextAckAt = 0f;
            if (!client.DeliverOffering(_carryingId)) _holdDeliver = false;
        }

        void OnDeliverUp()
        {
            if (!_holdDeliver) return;
            string ch = _view != null ? _view.channelId : null;
            if (!_finishSent && !string.IsNullOrEmpty(ch) && client != null) client.Cancel(ch);
            _holdDeliver = false; _finishSent = false; _channelSeen = false; _finishRetryAfter = 0f;
            SetBar(_deliverBar, 0f);
        }

        void OnReviveDown()
        {
            if (Gated() || _reviveInProgress || string.IsNullOrEmpty(_downedMateId)) return;
            if (client.Revive(_downedMateId))
            {
                _reviveInProgress = true;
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
            if (!_reviveInProgress) return;
            if (client != null && !client.Stopped)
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
            float now = Time.realtimeSinceStartup;

            bool gated = Gated();
            if (gated != _lastGated) { _lastGated = gated; _uiDirty = true; }
            if (gated && (_holdDeliver || _reviveInProgress)) CancelHolds(); // tracking/localization lost mid-action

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
                    _holdDeliver = false; _finishSent = false; _channelSeen = false; _finishRetryAfter = 0f; // delivered, cancelled by server, or never started
                    SetBar(_deliverBar, 0f);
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

            bool strikeCooldown = now < _strikeReadyAt;
            if (strikeCooldown != _lastStrikeCooldown) { _lastStrikeCooldown = strikeCooldown; _uiDirty = true; }
            bool hasStrikeTarget = !string.IsNullOrEmpty(ResolveStrikeTargetId());
            if (hasStrikeTarget != _lastHadStrikeTarget) { _lastHadStrikeTarget = hasStrikeTarget; _uiDirty = true; }

            if (_chargeAimed && _sidestepLabel != null && sidestepButton != null && sidestepButton.gameObject.activeSelf)
            {
                int tenths = Mathf.Max(0, Mathf.CeilToInt((_chargeHitAt - now) * 10f));
                if (tenths != _lastTenths) { _lastTenths = tenths; _sidestepLabel.text = "SIDESTEP! " + (tenths / 10) + "." + (tenths % 10) + "s"; }
            }

            if (_uiDirty) RefreshUi();
        }

        // =================================================================== ui state

        void RefreshUi()
        {
            _uiDirty = false;
            bool joined = client != null && client.IsJoined;
            bool gated = Gated();

            SetActive(pickupButton, joined && !string.IsNullOrEmpty(_nearOfferingId), !gated, "PICK UP " + (_nearOfferingLabel ?? ""));
            SetActive(deliverButton, joined && !string.IsNullOrEmpty(_carryingId), !gated, _atDoor ? "HOLD 3s: DELIVER" : "GO TO TRIBUTE DOOR");
            SetActive(reviveButton, joined && !string.IsNullOrEmpty(_downedMateId), !gated, _reviveInProgress ? (_lastReviveTenths < 0 ? "REVIVING..." : null) : "HOLD 3s: REVIVE");
            SetActive(sidestepButton, joined && _chargeAimed, !gated, null);
            string strikeTarget = ResolveStrikeTargetId();
            bool strikeReady = Time.realtimeSinceStartup >= _strikeReadyAt;
            SetActive(strikeButton, joined && !string.IsNullOrEmpty(strikeTarget), !gated && strikeReady, "STRIKE");
            SetActive(cancelButton, joined && _view != null && !string.IsNullOrEmpty(_view.channelId), joined, "CANCEL");
            bool stopped = client != null && client.Stopped;
            SetActive(allStopButton, showSafetyButtons && joined, true, "ALL-STOP");
            SetActive(resumeButton, showSafetyButtons && joined && stopped, client != null && client.IsHost, client != null && client.IsHost ? "HOST: RESUME" : "WAITING FOR HOST");
            if (!_chargeAimed) _lastTenths = -1;

            string banner = "";
            if (!joined) banner = "";
            else if (client.PauseReason.Length > 0) banner = client.PauseReason;
            else if (LocalizationLost()) banner = "LOCALIZING... ACTIONS PAUSED";
            else if (_meDowned) banner = "YOU ARE DOWN";
            else if (!string.IsNullOrEmpty(_carryingId) && _atDoor && _requireWitness) banner = _witnesses > 0 ? "WITNESS AT DOOR: " + _witnesses : "NEED A WITNESS AT THE DOOR";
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

    /// <summary>Pointer hold detector. Releases on pointer-up, finger sliding off the button, or the button being hidden.</summary>
    internal sealed class B4HoldButton : MonoBehaviour, IPointerDownHandler, IPointerUpHandler, IPointerExitHandler
    {
        public event Action Pressed;
        public event Action Released;
        bool _down;

        public void OnPointerDown(PointerEventData e) { if (_down) return; _down = true; Pressed?.Invoke(); }
        public void OnPointerUp(PointerEventData e) { Release(); }
        public void OnPointerExit(PointerEventData e) { Release(); }
        void OnDisable() { Release(); }
        void Release() { if (!_down) return; _down = false; Released?.Invoke(); }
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
