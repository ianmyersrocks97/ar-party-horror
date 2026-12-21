using System;
using System.Collections.Generic;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt
{
    /// <summary>Catalog item entry parsed from <c>haunt.shop.catalog</c>.</summary>
    [Serializable]
    public sealed class ShopCatalogEntry
    {
        public string id;
        public string sourceId;
        public string name;
        public int cost;
        public int uses;
        public string target;
        public string effect;

        public ShopCatalogEntry() { }

        public ShopCatalogEntry(string id, string sourceId, string name, int cost, int uses, string target, string effect)
        {
            this.id = id;
            this.sourceId = sourceId;
            this.name = name;
            this.cost = cost;
            this.uses = uses;
            this.target = target;
            this.effect = effect;
        }
    }

    /// <summary>Selectable profession entry parsed from <c>haunt.professions</c>.</summary>
    [Serializable]
    public sealed class ProfessionEntry
    {
        public string id;
        public string sourceId;
        public string name;
        public int capacity;
        public string effect;

        public ProfessionEntry() { }

        public ProfessionEntry(string id, string sourceId, string name, int capacity, string effect)
        {
            this.id = id;
            this.sourceId = sourceId;
            this.name = name;
            this.capacity = capacity;
            this.effect = effect;
        }
    }

    /// <summary>Owned item instance parsed from <c>you.items</c>.</summary>
    [Serializable]
    public sealed class OwnedShopItem
    {
        public string instanceId;
        public string id;
        public string sourceId;
        public string name;
        public int uses;

        public OwnedShopItem() { }

        public OwnedShopItem(string instanceId, string id, string sourceId, string name, int uses)
        {
            this.instanceId = instanceId;
            this.id = id;
            this.sourceId = sourceId;
            this.name = name;
            this.uses = uses;
        }
    }

    /// <summary>Snapshot-derived view of profession loadout, breather shop, coins, and owned items.</summary>
    [Serializable]
    public sealed class BreatherShopView
    {
        public string phase = "";
        public bool isHost;
        public bool downed;
        public int hp = 100;
        public int coins;
        public string professionId;
        public bool spotterArmed;
        public bool shopOpen;
        public bool isEncounterInventory;
        public List<string> encounterItems = new List<string>();
        public int breatherRemainingMs;
        public List<ShopCatalogEntry> catalog = new List<ShopCatalogEntry>();
        public List<ProfessionEntry> professions = new List<ProfessionEntry>();
        public List<OwnedShopItem> ownedItems = new List<OwnedShopItem>();
        public List<string> strikeTargets = new List<string>();
    }

    /// <summary>
    /// Pure-C# parsing and purchase-validation logic for the breather shop and profession loadout
    /// (EditMode testable without AR hardware or Unity scene objects).
    /// </summary>
    public static class BreatherShopLogic
    {
        public const int DefaultItemCapacity = 2;
        public const float DefaultBreatherPanelMinY = 0.33f;
        public const float NonShopHauntBreatherPanelMinY = 0.44f;
        public const float BreatherPanelMaxY = 0.86f;

        /// <summary>
        /// Resolves the bottom Y anchor of the breather panel so non-shop haunts
        /// (Dracula, Queen, Talos, Golem, Drowned, Clown, Werewolf) or empty catalogs leave y 0.33..0.42 clear
        /// for haunt-specific HUDs while keeping the breather panel in y 0.44..0.86.
        /// </summary>
        public static float ResolveBreatherPanelMinY(MinotaurView clientView, BreatherShopView shopView)
        {
            bool leaveHudBandClear = (clientView != null && clientView.IsNonMinotaurHaunt) ||
                                     (shopView == null || shopView.catalog == null || shopView.catalog.Count == 0);
            return leaveHudBandClear ? NonShopHauntBreatherPanelMinY : DefaultBreatherPanelMinY;
        }

        /// <summary>
        /// Safely parses breather shop, profession, coin, and owned-item fields from a raw server snapshot.
        /// Handles null snapshots, null <c>you</c>, missing <c>haunt.shop</c>, and malformed tokens without throwing.
        /// </summary>
        public static BreatherShopView ParseShopState(JObject rawSnapshot)
        {
            var view = new BreatherShopView();
            if (rawSnapshot == null) return view;

            var hauntObj = rawSnapshot["haunt"] as JObject;
            var youObj = rawSnapshot["you"] as JObject;

            string scenarioId = SafeString(rawSnapshot["scenarioId"]);
            if (string.IsNullOrEmpty(scenarioId)) scenarioId = SafeString(hauntObj?["scenarioId"]);
            if (string.IsNullOrEmpty(scenarioId)) scenarioId = SafeString((rawSnapshot["round"] as JObject)?["scenarioId"]);
            var scenario = new MinotaurView { scenarioId = scenarioId };
            view.isEncounterInventory = scenario.IsWave13Haunt;

            string hostId = null;
            if (hauntObj != null)
            {
                view.phase = SafeString(hauntObj["phase"]) ?? "";
                hostId = SafeString(hauntObj["host"]);

                var shopObj = hauntObj["shop"] as JObject;
                if (shopObj != null && !view.isEncounterInventory)
                {
                    view.shopOpen = SafeBool(shopObj["open"], false);
                    ParseCatalog(shopObj["catalog"] as JArray, view.catalog);
                }

                ParseProfessions(hauntObj["professions"] as JArray, view.professions);

                var breatherObj = hauntObj["breather"] as JObject;
                if (breatherObj != null)
                {
                    view.breatherRemainingMs = Math.Max(0, SafeInt(breatherObj["remainingMs"], 0));
                }

                ParseStrikeTargetList(hauntObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            if (youObj != null)
            {
                string myId = SafeString(youObj["id"]);
                bool isHostFlag = SafeBool(youObj["isHost"], false);
                if (!isHostFlag && !string.IsNullOrEmpty(hostId) && !string.IsNullOrEmpty(myId))
                {
                    isHostFlag = string.Equals(hostId, myId, StringComparison.Ordinal);
                }
                view.isHost = isHostFlag;
                view.downed = SafeBool(youObj["downed"], false);
                view.hp = Math.Max(0, SafeInt(youObj["hp"], 100));
                view.coins = SafeInt(youObj["coins"], 0);

                string prof = SafeString(youObj["professionId"]);
                view.professionId = string.IsNullOrWhiteSpace(prof) ? null : prof.Trim();
                view.spotterArmed = SafeBool(youObj["spotterArmed"], false);

                if (view.isEncounterInventory)
                {
                    ParseEncounterInventory(youObj, scenario, view.encounterItems);
                }
                else
                {
                    ParseOwnedItems(youObj["items"] as JArray, view.ownedItems);
                }
            }

            return view;
        }

        /// <summary>Returns true when <paramref name="entry"/> is valid and <paramref name="coins"/> covers its cost.</summary>
        public static bool CanAfford(int coins, ShopCatalogEntry entry)
        {
            return entry != null && entry.cost >= 0 && coins >= entry.cost;
        }

        /// <summary>
        /// Resolves item bag capacity for <paramref name="professionId"/> from <paramref name="professions"/>.
        /// Defaults to <see cref="DefaultItemCapacity"/> (2) when unset or unmatched.
        /// </summary>
        public static int ResolveCapacity(string professionId, IReadOnlyList<ProfessionEntry> professions)
        {
            if (string.IsNullOrEmpty(professionId) || professions == null || professions.Count == 0)
            {
                return DefaultItemCapacity;
            }

            for (int i = 0; i < professions.Count; i++)
            {
                var p = professions[i];
                if (p == null || string.IsNullOrEmpty(p.id)) continue;
                if (string.Equals(p.id, professionId, StringComparison.OrdinalIgnoreCase))
                {
                    return p.capacity > 0 ? p.capacity : DefaultItemCapacity;
                }
            }

            return DefaultItemCapacity;
        }

        /// <summary>
        /// Validates whether the player can purchase <paramref name="itemId"/> in the current <paramref name="state"/>:
        /// checks <c>shopOpen</c>, item exists in catalog, <c>coins &gt;= cost</c>, and <c>ownedItems.Count &lt; capacity</c>.
        /// </summary>
        public static bool CanBuy(BreatherShopView state, string itemId, out string reason)
        {
            if (state == null)
            {
                reason = "NO_STATE";
                return false;
            }
            if (state.downed)
            {
                reason = "PLAYER_DOWNED";
                return false;
            }
            if (!state.shopOpen)
            {
                reason = "SHOP_CLOSED";
                return false;
            }
            if (string.IsNullOrEmpty(itemId) || state.catalog == null)
            {
                reason = "UNKNOWN_ITEM";
                return false;
            }

            ShopCatalogEntry entry = null;
            for (int i = 0; i < state.catalog.Count; i++)
            {
                var candidate = state.catalog[i];
                if (candidate != null && string.Equals(candidate.id, itemId, StringComparison.Ordinal))
                {
                    entry = candidate;
                    break;
                }
            }

            if (entry == null)
            {
                reason = "UNKNOWN_ITEM";
                return false;
            }

            if (!CanAfford(state.coins, entry))
            {
                reason = "INSUFFICIENT_COINS";
                return false;
            }

            int capacity = ResolveCapacity(state.professionId, state.professions);
            int ownedCount = state.ownedItems != null ? state.ownedItems.Count : 0;
            if (ownedCount >= capacity)
            {
                reason = "BAG_FULL";
                return false;
            }

            reason = null;
            return true;
        }

        /// <summary>
        /// Resolves whether an owned item can be used right now and what optional <paramref name="targetId"/>
        /// should be sent to <c>useItem</c>. For enemy-targeted items (e.g. Brick), picks the first in-range
        /// <c>strikeTargets</c> entry when present; otherwise allows an omitted target only in R2/R3 (Minotaur).
        /// </summary>
        public static bool ResolveUseItemTarget(BreatherShopView state, OwnedShopItem owned, out string targetId)
        {
            targetId = null;
            if (state == null || owned == null || state.downed || owned.uses <= 0) return false;
            if (!IsRoundPhase(state.phase)) return false;

            ShopCatalogEntry entry = FindCatalogEntry(state.catalog, owned.id);
            string targetKind = entry != null ? entry.target : "";

            if (string.Equals(targetKind, "enemy", StringComparison.OrdinalIgnoreCase))
            {
                if (state.strikeTargets != null && state.strikeTargets.Count > 0 && !string.IsNullOrEmpty(state.strikeTargets[0]))
                {
                    targetId = state.strikeTargets[0];
                    return true;
                }
                // R1 has no Minotaur target; R2/R3 omit targetId to strike the Minotaur when in range.
                return !string.Equals(state.phase, "R1", StringComparison.OrdinalIgnoreCase);
            }

            if (string.Equals(owned.id, "medkit", StringComparison.OrdinalIgnoreCase) && state.hp >= 100)
            {
                return false;
            }

            if (string.Equals(owned.id, "snack", StringComparison.OrdinalIgnoreCase) && state.hp >= 100)
            {
                return false;
            }

            if (string.Equals(owned.id, "shield", StringComparison.OrdinalIgnoreCase) && state.spotterArmed)
            {
                return false;
            }

            return true;
        }

        private static ShopCatalogEntry FindCatalogEntry(List<ShopCatalogEntry> catalog, string itemId)
        {
            if (catalog == null || string.IsNullOrEmpty(itemId)) return null;
            for (int i = 0; i < catalog.Count; i++)
            {
                var c = catalog[i];
                if (c != null && string.Equals(c.id, itemId, StringComparison.OrdinalIgnoreCase)) return c;
            }
            return null;
        }

        private static void ParseStrikeTargetList(JArray arr, List<string> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                string id = SafeString(arr[i]);
                if (!string.IsNullOrEmpty(id) && seen.Add(id))
                {
                    dest.Add(id);
                }
            }
        }

        public static bool IsLobbyPhase(string phase)
        {
            return string.Equals(phase, "LOBBY", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsBreatherPhase(string phase)
        {
            return string.Equals(phase, "BREATHER_1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "BREATHER_2", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsRoundPhase(string phase)
        {
            return string.Equals(phase, "R1", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R2", StringComparison.OrdinalIgnoreCase) ||
                   string.Equals(phase, "R3", StringComparison.OrdinalIgnoreCase);
        }

        public static string FormatCountdown(int remainingMs)
        {
            int totalSeconds = Math.Max(0, (remainingMs + 999) / 1000);
            int minutes = totalSeconds / 60;
            int seconds = totalSeconds % 60;
            return string.Format("{0}:{1:00}", minutes, seconds);
        }

        private static void ParseCatalog(JArray arr, List<ShopCatalogEntry> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string sourceId = SafeString(obj["sourceId"]) ?? "";
                string name = SafeString(obj["name"]);
                if (string.IsNullOrWhiteSpace(name)) name = id;
                int cost = SafeInt(obj["cost"], 0);
                int uses = SafeInt(obj["uses"], 0);
                string target = SafeString(obj["target"]) ?? "";
                string effect = SafeString(obj["effect"]) ?? "";

                dest.Add(new ShopCatalogEntry(id, sourceId, name, cost, uses, target, effect));
            }
        }

        private static void ParseProfessions(JArray arr, List<ProfessionEntry> dest)
        {
            if (arr == null || arr.Count == 0) return;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(id) || !seen.Add(id)) continue;

                string sourceId = SafeString(obj["sourceId"]) ?? "";
                string name = SafeString(obj["name"]);
                if (string.IsNullOrWhiteSpace(name)) name = id;
                int rawCap = SafeInt(obj["capacity"], DefaultItemCapacity);
                int capacity = rawCap > 0 ? rawCap : DefaultItemCapacity;
                string effect = SafeString(obj["effect"]) ?? "";

                dest.Add(new ProfessionEntry(id, sourceId, name, capacity, effect));
            }
        }

        private static void ParseEncounterInventory(JObject you, MinotaurView scenario, List<string> items)
        {
            if (!(you["inventory"] is JArray inventory)) return;

            // Encounter inventories contain seat-private IDs. Each of these encounters has one carried item type.
            string label = scenario.IsGuardianHaunt ? "Athena's Shuttle" :
                           scenario.IsFloodHaunt ? "Sandbag" :
                           scenario.IsBruteHaunt || scenario.IsHunterHaunt ? "Spent Throwable" :
                           scenario.IsLloronaHaunt ? "Keepsake" : "Offering";
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var token in inventory)
            {
                string id = SafeString(token);
                if (!string.IsNullOrWhiteSpace(id) && seen.Add(id)) items.Add(label);
            }
        }

        private static void ParseOwnedItems(JArray arr, List<OwnedShopItem> dest)
        {
            if (arr == null || arr.Count == 0) return;
            for (int i = 0; i < arr.Count; i++)
            {
                if (!(arr[i] is JObject obj)) continue;
                string instanceId = SafeString(obj["instanceId"]);
                string id = SafeString(obj["id"]);
                if (string.IsNullOrEmpty(instanceId)) instanceId = id;
                if (string.IsNullOrEmpty(instanceId)) continue;

                string sourceId = SafeString(obj["sourceId"]) ?? "";
                string name = SafeString(obj["name"]);
                if (string.IsNullOrWhiteSpace(name)) name = !string.IsNullOrEmpty(id) ? id : instanceId;
                int uses = SafeInt(obj["uses"], 0);

                dest.Add(new OwnedShopItem(instanceId, id ?? instanceId, sourceId, name, uses));
            }
        }

        private static string SafeString(JToken token)
        {
            if (!(token is JValue val) || val.Value == null) return null;
            if (val.Type == JTokenType.String) return (string)val.Value;
            return null;
        }

        private static int SafeInt(JToken token, int fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            switch (val.Type)
            {
                case JTokenType.Integer:
                    try
                    {
                        long v = Convert.ToInt64(val.Value);
                        if (v < int.MinValue) return int.MinValue;
                        if (v > int.MaxValue) return int.MaxValue;
                        return (int)v;
                    }
                    catch
                    {
                        return fallback;
                    }
                case JTokenType.Float:
                    try
                    {
                        double d = Convert.ToDouble(val.Value);
                        if (double.IsNaN(d) || double.IsInfinity(d)) return fallback;
                        if (d < int.MinValue) return int.MinValue;
                        if (d > int.MaxValue) return int.MaxValue;
                        return (int)Math.Round(d);
                    }
                    catch
                    {
                        return fallback;
                    }
                default:
                    return fallback;
            }
        }

        private static bool SafeBool(JToken token, bool fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            if (val.Type == JTokenType.Boolean) return (bool)val.Value;
            return fallback;
        }
    }

    /// <summary>
    /// Minimal uGUI controller for lobby profession selection, breather shop purchases, and round quick-use item loadout.
    /// Uses Canvas sortingOrder 460 (strictly below RecHudOverlay's 500) and stays clear of the bottom ALL-STOP / RESUME bar
    /// and top REC HUD so safety controls are never obscured or blocked.
    /// </summary>
    public sealed class BreatherShopController : MonoBehaviour
    {
        private sealed class ActionSlot
        {
            public Button button;
            public Image background;
            public Text label;
            public string actionId;
        }

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker locationTracker;

        [Header("UI")]
        [SerializeField] private int sortingOrder = 460;
        [SerializeField] private bool requireRoomLocalization = false;

        private static readonly Color PanelBgColor = new Color(0.06f, 0.07f, 0.11f, 0.88f);
        private static readonly Color ProfessionIdleColor = new Color(0.18f, 0.22f, 0.30f, 0.94f);
        private static readonly Color ProfessionSelectedColor = new Color(0.16f, 0.56f, 0.44f, 0.98f);
        private static readonly Color ShopBuyEnabledColor = new Color(0.16f, 0.44f, 0.68f, 0.95f);
        private static readonly Color ShopBuyDisabledColor = new Color(0.24f, 0.24f, 0.28f, 0.78f);
        private static readonly Color SkipButtonColor = new Color(0.70f, 0.36f, 0.12f, 0.96f);
        private static readonly Color QuickUseBgColor = new Color(0.05f, 0.06f, 0.09f, 0.72f);
        private static readonly Color QuickUseItemColor = new Color(0.20f, 0.48f, 0.38f, 0.94f);
        private static readonly Color SpotterBadgeColor = new Color(0.18f, 0.52f, 0.64f, 0.86f);

        private BreatherShopView _shopView = new BreatherShopView();
        private MinotaurView _lastView;
        private float _breatherSnapshotAt;
        private int _breatherSnapshotMs;
        private int _lastCountdownSeconds = -1;
        private bool _wired;
        private bool _uiDirty = true;
        private bool _lastGated = true;

        private Canvas _canvas;
        private Font _font;

        // Lobby UI
        private GameObject _lobbyPanel;
        private Text _lobbySubtitle;
        private RectTransform _lobbyListRoot;
        private readonly List<ActionSlot> _professionSlots = new List<ActionSlot>();

        // Breather shop UI
        private GameObject _breatherPanel;
        private Text _breatherTimerText;
        private Text _breatherStatsText;
        private Text _breatherEmptyText;
        private Text _breatherTitleText;
        private RectTransform _breatherListRoot;
        private Button _skipBreatherButton;
        private readonly List<ActionSlot> _catalogSlots = new List<ActionSlot>();

        // Round quick-use UI
        private GameObject _quickUseBar;
        private RectTransform _quickUseListRoot;
        private readonly List<ActionSlot> _quickUseSlots = new List<ActionSlot>();
        private GameObject _spotterBadge;

        public BreatherShopView CurrentView => _shopView;

        public void Bind(MinotaurClient c, RoomLocationTracker tracker = null)
        {
            Unwire();
            client = c;
            locationTracker = tracker;
            Wire();
            OnSnapshot(client?.View);
        }

        public void SetUiVisible(bool visible)
        {
            if (_canvas != null) _canvas.enabled = visible;
        }

        private void Awake()
        {
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            BuildUi();
        }

        private void OnEnable()
        {
            if (client == null) client = FindObjectOfType<MinotaurClient>();
            if (locationTracker == null) locationTracker = FindObjectOfType<RoomLocationTracker>();
            Wire();
            OnSnapshot(client?.View);
        }

        private void OnDisable()
        {
            Unwire();
            ClearView();
        }

        private void OnDestroy()
        {
            Unwire();
        }

        private void Wire()
        {
            if (_wired || client == null) return;
            client.SnapshotReceived += OnSnapshot;
            client.ActionsPausedChanged += OnPausedChanged;
            client.AllStopped += OnAllStop;
            client.Resumed += OnResumed;
            client.LinkStateChanged += OnLinkChanged;
            client.Joined += OnJoined;
            client.HostChanged += OnHostChanged;
            _wired = true;
        }

        private void Unwire()
        {
            if (!_wired || client == null)
            {
                _wired = false;
                return;
            }
            client.SnapshotReceived -= OnSnapshot;
            client.ActionsPausedChanged -= OnPausedChanged;
            client.AllStopped -= OnAllStop;
            client.Resumed -= OnResumed;
            client.LinkStateChanged -= OnLinkChanged;
            client.Joined -= OnJoined;
            client.HostChanged -= OnHostChanged;
            _wired = false;
        }

        private void ClearView()
        {
            _lastView = null;
            _shopView = new BreatherShopView();
            _breatherSnapshotMs = 0;
            _breatherSnapshotAt = 0f;
            _lastCountdownSeconds = -1;
            HideAllPanels();
            _uiDirty = true;
        }

        private void OnSnapshot(MinotaurView view)
        {
            if (!SharedSessionControls.IsCurrent(client, view))
            {
                ClearView();
                return;
            }

            if (_lastView != null && !SharedSessionControls.IsCurrent(client, _lastView)) ClearView();

            _lastView = view;
            _shopView = BreatherShopLogic.ParseShopState(view.raw);
            _breatherSnapshotMs = _shopView.breatherRemainingMs;
            _breatherSnapshotAt = Time.realtimeSinceStartup;
            _lastCountdownSeconds = -1;
            _uiDirty = true;
        }

        private void OnPausedChanged(bool paused, string reason) { _uiDirty = true; }
        private void OnAllStop(MinotaurAllStopEvent evt) { _uiDirty = true; }
        private void OnResumed(MinotaurResumedEvent evt) { _uiDirty = true; }
        private void OnLinkChanged(HauntLinkState state)
        {
            if (!SharedSessionControls.IsCurrent(client, _lastView)) ClearView();
        }

        private void OnJoined(string playerId, bool rejoined) => OnLinkChanged(HauntLinkState.Joined);
        private void OnHostChanged(MinotaurHostChangedEvent evt) { _uiDirty = true; }

        private void Update()
        {
            bool gated = IsCombatGated();
            if (gated != _lastGated)
            {
                _lastGated = gated;
                _uiDirty = true;
            }

            if (_uiDirty)
            {
                RefreshUi();
            }

            if (_breatherPanel != null && _breatherPanel.activeSelf && _breatherTimerText != null && (client == null || !client.HostPaused))
            {
                int elapsedMs = Mathf.Max(0, Mathf.RoundToInt((Time.realtimeSinceStartup - _breatherSnapshotAt) * 1000f));
                int remainingMs = Mathf.Max(0, _breatherSnapshotMs - elapsedMs);
                int seconds = (remainingMs + 999) / 1000;
                if (seconds != _lastCountdownSeconds)
                {
                    _lastCountdownSeconds = seconds;
                    _breatherTimerText.text = "TIME " + BreatherShopLogic.FormatCountdown(remainingMs);
                }
            }
        }

        // =================================================================== gating & handlers

        private bool LocalizationLost()
        {
            if (!requireRoomLocalization || locationTracker == null || !locationTracker.IsActive) return false;
            var loc = locationTracker.GameLocation;
            return loc == null || !loc.IsRoomLocationValid;
        }

        private bool IsMenuGated()
        {
            return !SharedSessionControls.IsCurrent(client, _lastView) || client.ActionsPaused || LocalizationLost();
        }

        private bool IsCombatGated()
        {
            bool downed = _shopView.downed || (_lastView != null && _lastView.downed);
            return IsMenuGated() || downed;
        }

        private bool IsEffectiveHost()
        {
            return _shopView.isHost || (client != null && client.IsHost);
        }

        private void OnSelectProfessionClicked(string professionId)
        {
            if (IsMenuGated() || string.IsNullOrEmpty(professionId)) return;
            client.SelectProfession(professionId);
        }

        private void OnBuyItemClicked(string itemId)
        {
            if (IsCombatGated() || string.IsNullOrEmpty(itemId)) return;
            if (!BreatherShopLogic.CanBuy(_shopView, itemId, out _)) return;
            client.ShopBuy(itemId);
        }

        private void OnUseItemClicked(string instanceId)
        {
            if (IsCombatGated() || string.IsNullOrEmpty(instanceId)) return;
            OwnedShopItem owned = FindOwnedItem(instanceId);
            if (owned == null) return;
            if (!BreatherShopLogic.ResolveUseItemTarget(_shopView, owned, out string targetId)) return;
            client.UseItem(instanceId, targetId);
        }

        private OwnedShopItem FindOwnedItem(string useId)
        {
            var owned = _shopView != null ? _shopView.ownedItems : null;
            if (owned == null) return null;
            for (int i = 0; i < owned.Count; i++)
            {
                var item = owned[i];
                if (item == null) continue;
                string key = !string.IsNullOrEmpty(item.instanceId) ? item.instanceId : item.id;
                if (string.Equals(key, useId, StringComparison.Ordinal)) return item;
            }
            return null;
        }

        private void OnSkipBreatherClicked()
        {
            if (IsMenuGated() || !IsEffectiveHost()) return;
            client.SkipBreather();
        }

        // =================================================================== UI state refresh

        private void HideAllPanels()
        {
            if (_lobbyPanel != null && _lobbyPanel.activeSelf) _lobbyPanel.SetActive(false);
            if (_breatherPanel != null && _breatherPanel.activeSelf) _breatherPanel.SetActive(false);
            if (_quickUseBar != null && _quickUseBar.activeSelf) _quickUseBar.SetActive(false);
            if (_spotterBadge != null && _spotterBadge.activeSelf) _spotterBadge.SetActive(false);
        }

        private void RefreshUi()
        {
            _uiDirty = false;
            bool joined = SharedSessionControls.IsCurrent(client, _lastView);
            bool stopped = client != null && client.Stopped;
            string phase = _shopView != null ? _shopView.phase : "";

            if (!joined || stopped || string.IsNullOrEmpty(phase))
            {
                HideAllPanels();
                return;
            }

            if (BreatherShopLogic.IsLobbyPhase(phase))
            {
                RefreshLobbyUi();
            }
            else if (BreatherShopLogic.IsBreatherPhase(phase))
            {
                RefreshBreatherUi();
            }
            else if (BreatherShopLogic.IsRoundPhase(phase))
            {
                RefreshRoundQuickUseUi();
            }
            else
            {
                // PREP, COMPLETE, FAILED, STOPPED, or unknown phase
                HideAllPanels();
            }
        }

        private void RefreshLobbyUi()
        {
            if (_breatherPanel != null && _breatherPanel.activeSelf) _breatherPanel.SetActive(false);
            if (_quickUseBar != null && _quickUseBar.activeSelf) _quickUseBar.SetActive(false);
            if (_spotterBadge != null && _spotterBadge.activeSelf) _spotterBadge.SetActive(false);

            var professions = _shopView.professions;
            bool showLobby = professions != null && professions.Count > 0;
            if (_lobbyPanel != null && _lobbyPanel.activeSelf != showLobby)
            {
                _lobbyPanel.SetActive(showLobby);
            }
            if (!showLobby) return;

            int cap = BreatherShopLogic.ResolveCapacity(_shopView.professionId, professions);
            string selectedName = null;
            for (int i = 0; i < professions.Count; i++)
            {
                if (string.Equals(professions[i].id, _shopView.professionId, StringComparison.OrdinalIgnoreCase))
                {
                    selectedName = professions[i].name;
                    break;
                }
            }
            if (_lobbySubtitle != null)
            {
                _lobbySubtitle.text = !string.IsNullOrEmpty(selectedName)
                    ? "SELECTED: " + selectedName.ToUpperInvariant() + " (" + cap + " SLOTS)"
                    : "CHOOSE A ROLE (DEFAULT " + BreatherShopLogic.DefaultItemCapacity + " SLOTS)";
            }

            bool menuGated = IsMenuGated();
            EnsureSlotPool(_professionSlots, professions.Count, _lobbyListRoot, "ProfBtn", OnSelectProfessionClicked, 30);
            LayoutVerticalSlots(_professionSlots, professions.Count);

            for (int i = 0; i < _professionSlots.Count; i++)
            {
                var slot = _professionSlots[i];
                bool active = i < professions.Count;
                if (slot.button.gameObject.activeSelf != active) slot.button.gameObject.SetActive(active);
                if (!active) continue;

                var p = professions[i];
                bool isSelected = !string.IsNullOrEmpty(_shopView.professionId) &&
                                  string.Equals(p.id, _shopView.professionId, StringComparison.OrdinalIgnoreCase);

                slot.actionId = p.id;
                slot.background.color = isSelected ? ProfessionSelectedColor : ProfessionIdleColor;
                slot.button.interactable = !menuGated;

                string header = (isSelected ? "[ACTIVE] " : "") + p.name + "  (" + p.capacity + " slots)";
                slot.label.text = string.IsNullOrEmpty(p.effect) ? header : header + "\n" + p.effect;
            }
        }

        private void RefreshBreatherUi()
        {
            if (_lobbyPanel != null && _lobbyPanel.activeSelf) _lobbyPanel.SetActive(false);
            if (_quickUseBar != null && _quickUseBar.activeSelf) _quickUseBar.SetActive(false);
            if (_spotterBadge != null && _spotterBadge.activeSelf) _spotterBadge.SetActive(false);
            if (_breatherPanel != null)
            {
                // Leave y 0.33..0.42 clear for non-shop haunt HUDs (Dracula/Queen/Talos/Golem/Drowned/Clown/Werewolf)
                // while keeping the host SKIP BREATHER button accessible above y = 0.44.
                float panelMinY = BreatherShopLogic.ResolveBreatherPanelMinY(_lastView, _shopView);
                B4Ui.Anchor((RectTransform)_breatherPanel.transform, 0.05f, panelMinY, 0.95f, BreatherShopLogic.BreatherPanelMaxY);
                if (!_breatherPanel.activeSelf) _breatherPanel.SetActive(true);
            }

            int cap = BreatherShopLogic.ResolveCapacity(_shopView.professionId, _shopView.professions);
            int ownedCount = _shopView.ownedItems != null ? _shopView.ownedItems.Count : 0;
            if (_breatherTitleText != null)
                _breatherTitleText.text = _shopView.isEncounterInventory ? "BREATHER" : "BREATHER SHOP";
            if (_breatherStatsText != null)
            {
                string stats = "COINS: " + _shopView.coins + "   |   BAG: " + ownedCount + "/" + cap;
                if (_shopView.spotterArmed) stats += "   |   SPOTTER";
                _breatherStatsText.text = _shopView.isEncounterInventory
                    ? "CARRIED ITEMS: " + _shopView.encounterItems.Count
                    : stats;
            }

            if (_breatherTimerText != null)
            {
                int elapsedMs = Mathf.Max(0, Mathf.RoundToInt((Time.realtimeSinceStartup - _breatherSnapshotAt) * 1000f));
                int remainingMs = Mathf.Max(0, _breatherSnapshotMs - elapsedMs);
                _lastCountdownSeconds = (remainingMs + 999) / 1000;
                _breatherTimerText.text = "TIME " + BreatherShopLogic.FormatCountdown(remainingMs);
            }

            bool menuGated = IsMenuGated();
            bool buyGated = IsCombatGated();
            var catalog = _shopView.catalog;
            int count = catalog != null ? catalog.Count : 0;
            if (_breatherEmptyText != null)
            {
                _breatherEmptyText.text = _shopView.isEncounterInventory
                    ? (_shopView.encounterItems.Count == 0 ? "NO ITEMS CARRIED" : string.Join("\n", _shopView.encounterItems))
                    : "NO ITEMS AVAILABLE";
                _breatherEmptyText.gameObject.SetActive(count == 0);
            }

            EnsureSlotPool(_catalogSlots, count, _breatherListRoot, "ShopBtn", OnBuyItemClicked, 28);
            LayoutVerticalSlots(_catalogSlots, count);

            for (int i = 0; i < _catalogSlots.Count; i++)
            {
                var slot = _catalogSlots[i];
                bool active = i < count;
                if (slot.button.gameObject.activeSelf != active) slot.button.gameObject.SetActive(active);
                if (!active) continue;

                var item = catalog[i];
                bool canBuy = !buyGated && BreatherShopLogic.CanBuy(_shopView, item.id, out _);

                slot.actionId = item.id;
                slot.button.interactable = canBuy;
                slot.background.color = canBuy ? ShopBuyEnabledColor : ShopBuyDisabledColor;

                string title = item.name + "  -  " + item.cost + "c";
                if (item.uses > 1) title += " (" + item.uses + " uses)";
                slot.label.text = string.IsNullOrEmpty(item.effect) ? title : title + "\n" + item.effect;
            }

            if (_skipBreatherButton != null)
            {
                bool showSkip = IsEffectiveHost();
                if (_skipBreatherButton.gameObject.activeSelf != showSkip)
                {
                    _skipBreatherButton.gameObject.SetActive(showSkip);
                }
                if (showSkip)
                {
                    _skipBreatherButton.interactable = !menuGated;
                }
            }
        }

        private void RefreshRoundQuickUseUi()
        {
            if (_lobbyPanel != null && _lobbyPanel.activeSelf) _lobbyPanel.SetActive(false);
            if (_breatherPanel != null && _breatherPanel.activeSelf) _breatherPanel.SetActive(false);

            if (_spotterBadge != null && _spotterBadge.activeSelf != _shopView.spotterArmed)
            {
                _spotterBadge.SetActive(_shopView.spotterArmed);
            }

            var owned = _shopView.ownedItems;
            int count = owned != null ? owned.Count : 0;
            bool showBar = count > 0;
            if (_quickUseBar != null && _quickUseBar.activeSelf != showBar)
            {
                _quickUseBar.SetActive(showBar);
            }
            if (!showBar) return;

            bool combatGated = IsCombatGated();
            EnsureSlotPool(_quickUseSlots, count, _quickUseListRoot, "QuickUseBtn", OnUseItemClicked, 30);
            LayoutHorizontalSlots(_quickUseSlots, count);

            for (int i = 0; i < _quickUseSlots.Count; i++)
            {
                var slot = _quickUseSlots[i];
                bool active = i < count;
                if (slot.button.gameObject.activeSelf != active) slot.button.gameObject.SetActive(active);
                if (!active) continue;

                var item = owned[i];
                string useId = !string.IsNullOrEmpty(item.instanceId) ? item.instanceId : item.id;
                bool canUse = !combatGated && !string.IsNullOrEmpty(useId) && BreatherShopLogic.ResolveUseItemTarget(_shopView, item, out _);
                slot.actionId = useId;
                slot.button.interactable = canUse;
                slot.background.color = canUse ? QuickUseItemColor : ShopBuyDisabledColor;
                slot.label.text = item.uses > 1 ? item.name + " x" + item.uses : item.name;
            }
        }

        // =================================================================== programmatic uGUI construction

        private void BuildUi()
        {
            if (_canvas != null) return;
            B4Ui.EnsureEventSystem();
            _canvas = B4Ui.MakeCanvas("BreatherShopCanvas", sortingOrder, transform);
            var root = _canvas.transform;

            BuildLobbyPanel(root);
            BuildBreatherPanel(root);
            BuildQuickUseBar(root);
            HideAllPanels();
        }

        private void BuildLobbyPanel(Transform root)
        {
            // Strictly between y 0.16..0.84 so RecHudOverlay top HUD (y > 0.90) and bottom ALL-STOP/RESUME (y < 0.11) stay unobstructed.
            var panelGo = new GameObject("LobbyProfessionPanel");
            panelGo.transform.SetParent(root, false);
            var img = panelGo.AddComponent<Image>();
            img.color = PanelBgColor;
            B4Ui.Anchor((RectTransform)panelGo.transform, 0.05f, 0.16f, 0.95f, 0.84f);
            _lobbyPanel = panelGo;

            var title = B4Ui.MakeText(panelGo.transform, "Title", "SELECT PROFESSION", 44, _font, TextAnchor.MiddleCenter, Color.white);
            B4Ui.Anchor(title.rectTransform, 0.04f, 0.90f, 0.96f, 0.98f);

            _lobbySubtitle = B4Ui.MakeText(panelGo.transform, "Subtitle", "", 28, _font, TextAnchor.MiddleCenter, new Color(0.80f, 0.92f, 0.88f, 1f));
            B4Ui.Anchor(_lobbySubtitle.rectTransform, 0.04f, 0.83f, 0.96f, 0.90f);

            var listGo = new GameObject("ProfessionList", typeof(RectTransform));
            listGo.transform.SetParent(panelGo.transform, false);
            _lobbyListRoot = (RectTransform)listGo.transform;
            B4Ui.Anchor(_lobbyListRoot, 0.04f, 0.04f, 0.96f, 0.81f);
        }

        private void BuildBreatherPanel(Transform root)
        {
            // Strictly above y = 0.33 so OfferingInteractionController (y 0.09..0.31: PICK UP/DELIVER/REVIVE/CANCEL/STRIKE)
            // and RecHudOverlay ALL-STOP (y <= 0.10) remain unobstructed during breathers.
            var panelGo = new GameObject("BreatherShopPanel");
            panelGo.transform.SetParent(root, false);
            var img = panelGo.AddComponent<Image>();
            img.color = PanelBgColor;
            B4Ui.Anchor((RectTransform)panelGo.transform, 0.05f, 0.33f, 0.95f, 0.86f);
            _breatherPanel = panelGo;

            _breatherTitleText = B4Ui.MakeText(panelGo.transform, "Title", "BREATHER SHOP", 42, _font, TextAnchor.MiddleLeft, Color.white);
            B4Ui.Anchor(_breatherTitleText.rectTransform, 0.04f, 0.91f, 0.62f, 0.98f);

            _breatherTimerText = B4Ui.MakeText(panelGo.transform, "Timer", "TIME 0:00", 38, _font, TextAnchor.MiddleRight, new Color(1f, 0.86f, 0.35f, 1f));
            B4Ui.Anchor(_breatherTimerText.rectTransform, 0.62f, 0.91f, 0.96f, 0.98f);

            _breatherStatsText = B4Ui.MakeText(panelGo.transform, "Stats", "COINS: 0   |   BAG: 0/2", 30, _font, TextAnchor.MiddleCenter, new Color(0.82f, 0.92f, 1f, 1f));
            B4Ui.Anchor(_breatherStatsText.rectTransform, 0.04f, 0.84f, 0.96f, 0.91f);

            var listGo = new GameObject("CatalogList", typeof(RectTransform));
            listGo.transform.SetParent(panelGo.transform, false);
            _breatherListRoot = (RectTransform)listGo.transform;
            B4Ui.Anchor(_breatherListRoot, 0.04f, 0.14f, 0.96f, 0.82f);

            _breatherEmptyText = B4Ui.MakeText(_breatherListRoot, "Empty", "NO ITEMS AVAILABLE", 32, _font, TextAnchor.MiddleCenter, new Color(0.7f, 0.7f, 0.75f, 1f));
            B4Ui.Anchor(_breatherEmptyText.rectTransform, 0.05f, 0.40f, 0.95f, 0.60f);

            _skipBreatherButton = B4Ui.MakeButton(panelGo.transform, "SkipBreather", "HOST: SKIP BREATHER", _font, SkipButtonColor, 0.14f, 0.03f, 0.86f, 0.12f);
            _skipBreatherButton.onClick.AddListener(OnSkipBreatherClicked);
            _skipBreatherButton.gameObject.SetActive(false);
        }

        private void BuildQuickUseBar(Transform root)
        {
            // Sits at y 0.325..0.395: strictly above OfferingInteractionController (y 0.09..0.31) and RecHudOverlay ALL-STOP (y 0.02..0.085).
            var barGo = new GameObject("QuickUseBar");
            barGo.transform.SetParent(root, false);
            var bg = barGo.AddComponent<Image>();
            bg.color = QuickUseBgColor;
            bg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)barGo.transform, 0.03f, 0.325f, 0.97f, 0.395f);
            _quickUseBar = barGo;

            var listGo = new GameObject("QuickUseList", typeof(RectTransform));
            listGo.transform.SetParent(barGo.transform, false);
            _quickUseListRoot = (RectTransform)listGo.transform;
            B4Ui.Anchor(_quickUseListRoot, 0.01f, 0.08f, 0.99f, 0.92f);

            var badgeGo = new GameObject("SpotterBadge");
            badgeGo.transform.SetParent(root, false);
            var badgeBg = badgeGo.AddComponent<Image>();
            badgeBg.color = SpotterBadgeColor;
            badgeBg.raycastTarget = false;
            B4Ui.Anchor((RectTransform)badgeGo.transform, 0.64f, 0.402f, 0.97f, 0.436f);
            var badgeLabel = B4Ui.MakeText(badgeGo.transform, "Label", "SPOTTER ARMED", 24, _font, TextAnchor.MiddleCenter, Color.white);
            B4Ui.Anchor(badgeLabel.rectTransform, 0.02f, 0f, 0.98f, 1f);
            _spotterBadge = badgeGo;
        }

        private void EnsureSlotPool(List<ActionSlot> pool, int needed, Transform parent, string prefix, Action<string> onClick, int fontSize)
        {
            while (pool.Count < needed)
            {
                int idx = pool.Count;
                var btn = B4Ui.MakeButton(parent, prefix + "_" + idx, "", _font, ProfessionIdleColor, 0f, 0f, 1f, 1f);
                var img = btn.GetComponent<Image>();
                var lbl = btn.GetComponentInChildren<Text>(true);
                if (lbl != null)
                {
                    lbl.fontSize = fontSize;
                    lbl.resizeTextForBestFit = true;
                    lbl.resizeTextMinSize = 18;
                    lbl.resizeTextMaxSize = fontSize;
                    lbl.verticalOverflow = VerticalWrapMode.Truncate;
                }
                var slot = new ActionSlot { button = btn, background = img, label = lbl, actionId = null };
                btn.onClick.AddListener(() => onClick(slot.actionId));
                pool.Add(slot);
            }
        }

        private static void LayoutVerticalSlots(List<ActionSlot> pool, int count)
        {
            if (count <= 0) return;
            const float gap = 0.015f;
            float totalGap = gap * Mathf.Max(0, count - 1);
            float rowHeight = Mathf.Max(0.05f, (1f - totalGap) / count);
            for (int i = 0; i < count && i < pool.Count; i++)
            {
                float y1 = 1f - i * (rowHeight + gap);
                float y0 = Mathf.Max(0f, y1 - rowHeight);
                B4Ui.Anchor((RectTransform)pool[i].button.transform, 0f, y0, 1f, y1);
            }
        }

        private static void LayoutHorizontalSlots(List<ActionSlot> pool, int count)
        {
            if (count <= 0) return;
            const float gap = 0.015f;
            float totalGap = gap * Mathf.Max(0, count - 1);
            float colWidth = Mathf.Max(0.05f, (1f - totalGap) / count);
            for (int i = 0; i < count && i < pool.Count; i++)
            {
                float x0 = i * (colWidth + gap);
                float x1 = Mathf.Min(1f, x0 + colWidth);
                B4Ui.Anchor((RectTransform)pool[i].button.transform, x0, 0f, x1, 1f);
            }
        }
    }
}
