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
        /// <summary>This host has the one bag (BagController): no quick-use bar here.</summary>
        public bool oneBag;
        /// <summary>That bag, for the places left; null on an old host.</summary>
        public BagState bag;
        /// <summary>Null without a night (hosts with night.version 1) or a merchant.</summary>
        public string merchant, merchantLine;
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

            view.oneBag = BagState.VersionOf(rawSnapshot) >= 1;
            view.bag = BagState.Read(rawSnapshot);
            NightState night = NightState.Read(rawSnapshot);
            view.merchant = night?.merchant;
            view.merchantLine = night?.merchantLine;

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
                if (shopObj != null)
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

                if (view.isEncounterInventory) ParseEncounterInventory(youObj, scenario, view.encounterItems);
                // Haunts with their own pickups keep those in you.items; the shop's bag has its own key there.
                var bag = youObj["shopItems"] as JArray ?? (view.isEncounterInventory ? null : youObj["items"] as JArray);
                ParseOwnedItems(bag, view.ownedItems);
                if (view.strikeTargets.Count == 0) ParseStrikeTargetList(youObj["strikeTargets"] as JArray, view.strikeTargets);
            }

            return view;
        }

        /// <summary>
        /// Bottom of the quick-use row: 0.325 is kept free for it, except in the nine haunts whose own HUD fills 0.33..0.42.
        /// </summary>
        public static float QuickUseMinY(MinotaurView view) =>
            view != null && view.IsNonMinotaurHaunt && !view.IsWave13Haunt && !view.IsDemonHaunt && !view.IsTrollHaunt ? 0.43f : 0.325f;

        /// <summary>Things of the bag: the only goods a hacked or lance-opened shop has in a round, and the only ones a hack makes cheaper.</summary>
        public static bool IsBagGood(string itemId) => itemId != null && itemId.StartsWith("bag:", StringComparison.Ordinal);

        /// <summary>What it costs now, by the host's own sum.</summary>
        public static int PriceOf(BreatherShopView state, ShopCatalogEntry entry) => state?.bag?.hack != null && IsBagGood(entry.id)
            ? (int)Math.Ceiling(entry.cost * (1 - state.bag.hack.percent / 100.0)) : entry.cost;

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
            if (!state.shopOpen && !(state.bag != null && state.bag.shopOpen && IsBagGood(itemId)))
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

            if (entry.cost < 0 || state.coins < PriceOf(state, entry))
            {
                reason = "INSUFFICIENT_COINS";
                return false;
            }

            int capacity = state.bag != null ? state.bag.slots : ResolveCapacity(state.professionId, state.professions);
            int ownedCount = state.bag != null ? state.bag.items.Count : state.ownedItems != null ? state.ownedItems.Count : 0;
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

        internal static string SafeString(JToken token)
        {
            if (!(token is JValue val) || val.Value == null) return null;
            if (val.Type == JTokenType.String) return (string)val.Value;
            return null;
        }

        internal static int SafeInt(JToken token, int fallback)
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

        internal static bool SafeBool(JToken token, bool fallback)
        {
            if (!(token is JValue val) || val.Value == null) return fallback;
            if (val.Type == JTokenType.Boolean) return (bool)val.Value;
            return fallback;
        }
    }

    /// <summary>One pending purchase across paper and AR. A timeout permits a new tap, never an automatic resend.</summary>
    public sealed class ShopPurchaseGuard
    {
        string pending;
        float nextTap, expires;
        int coins, slots;

        public bool Busy(float now) => now < nextTap || pending != null && now < expires;
        static int Held(BreatherShopView view) => view.bag?.items.Count ?? view.ownedItems.Count;

        public void Sent(string command, BreatherShopView view, float now)
        {
            pending = command;
            nextTap = now + .65f;
            expires = now + 3f;
            coins = view.coins;
            slots = Held(view);
        }

        public void Observe(BreatherShopView view)
        {
            if (pending != null && (coins != view.coins || slots != Held(view))) pending = null;
        }

        public void Reject(string id) { if (id == pending) pending = null; }
        public void LinkChanged() { pending = null; }
    }

    /// <summary>
    /// Minimal uGUI controller for breather shop purchases and the round quick-use bag. Professions are chosen on the PlayerCard.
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
            public RawImage icon;
            public string actionId;
        }

        [Header("Wiring (auto-found when empty)")]
        [SerializeField] private MinotaurClient client;
        [SerializeField] private RoomLocationTracker locationTracker;

        [Header("UI")]
        [SerializeField] private int sortingOrder = 460;
        [SerializeField] private bool requireRoomLocalization = false;

        private static readonly Color SlotIdleColor = new Color(0.18f, 0.22f, 0.30f, 0.94f);
        private static readonly Color ShopBuyDisabledColor = new Color(0.24f, 0.24f, 0.28f, 0.78f);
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

        // Breather shop UI
        private GameObject _breatherPanel;
        private InvestigationPanel _casePanel;
        private GrimoirePanel _grimoirePanel;
        private HouseWorldRenderer _houseRenderer;
        private TvShopPanel _tv;
        public bool SpatialShopOpen => isActiveAndEnabled && _canvas != null && _canvas.enabled && _tv != null && _tv.Open;
        private bool _tvAvailable;
        private readonly ShopPurchaseGuard _orders = new ShopPurchaseGuard();
        private bool _busy;
        private bool _readingCase;
        private Text _breatherTimerText;
        private Text _breatherStatsText;
        private Text _breatherEmptyText;
        private Text _breatherTitleText;
        private RectTransform _breatherListRoot;
        private Button _skipBreatherButton, _closeButton;
        private GameObject _merchant;
        private RawImage _merchantFace;
        private Text _merchantLine;
        private readonly HashSet<string> _attacks = new HashSet<string>();
        private bool _midRound; // the paper is up although a round runs
        private readonly List<ActionSlot> _catalogSlots = new List<ActionSlot>();

        // Round quick-use UI
        private GameObject _quickUseBar;
        private RectTransform _quickUseListRoot;
        private readonly List<ActionSlot> _quickUseSlots = new List<ActionSlot>();
        private GameObject _spotterBadge;

        public BreatherShopView CurrentView => _shopView;

        public void Bind(MinotaurClient c, RoomLocationTracker tracker = null)
        {
            _tv?.Close();
            Unwire();
            client = c;
            locationTracker = tracker;
            Wire();
            OnSnapshot(client?.View);
        }

        public void BindHouseRenderer(HouseWorldRenderer renderer)
        {
            _houseRenderer = renderer;
            _grimoirePanel?.Bind(client, _houseRenderer);
        }

        /// <summary>The counter of a hacked or lance-opened shop. Shuts by itself on a hit, an attack, or when the host shuts it.</summary>
        public void OpenMidRound()
        {
            _midRound = true;
            _uiDirty = true;
            HauntSounds.Play("page", 0.4f);
        }

        private void CloseMidRound() { _midRound = false; _uiDirty = true; }

        public void SetUiVisible(bool visible)
        {
            if (_canvas != null) _canvas.enabled = visible;
            if (!visible) _tv?.Close();
            _uiDirty = true;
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
            _tv?.Dispose();
            Unwire();
        }

        private void Wire()
        {
            if (_wired || client == null) return;
            client.SnapshotReceived += OnSnapshot;
            client.ServerErrorWithCommand += OnRejected;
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
            client.ServerErrorWithCommand -= OnRejected;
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
            _casePanel?.Reset();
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

            bool attacked = HauntSoundLogic.NewAttackOnMe(view.raw, client.PlayerId, _attacks);
            if (attacked || view.downed || _lastView != null && view.hp < _lastView.hp) _midRound = false;
            _lastView = view;
            _shopView = BreatherShopLogic.ParseShopState(view.raw);
            _orders.Observe(_shopView);
            _breatherSnapshotMs = _shopView.breatherRemainingMs;
            _breatherSnapshotAt = Time.realtimeSinceStartup;
            _lastCountdownSeconds = -1;
            _uiDirty = true;
        }

        private void OnRejected(string code, string message, string id) => _orders.Reject(id);
        private void OnPausedChanged(bool paused, string reason) { if (paused) _tv?.Close(); _uiDirty = true; }
        private void OnAllStop(MinotaurAllStopEvent evt) { _tv?.Close(); _uiDirty = true; }
        private void OnResumed(MinotaurResumedEvent evt) { _uiDirty = true; }
        private void OnLinkChanged(HauntLinkState state)
        {
            _orders.LinkChanged();
            _tv?.Close();
            _uiDirty = true;
            if (!SharedSessionControls.IsCurrent(client, _lastView)) ClearView();
        }

        private void OnJoined(string playerId, bool rejoined) => OnLinkChanged(HauntLinkState.Joined);
        private void OnHostChanged(MinotaurHostChangedEvent evt) { _uiDirty = true; }

        private void Update()
        {
            _casePanel?.Tick();
            bool gated = IsCombatGated();
            bool busy = _orders.Busy(Time.realtimeSinceStartup);
            if (_busy != busy)
            {
                _busy = busy;
                _uiDirty = true;
            }
            bool available = TryShopPose(out var target);
            if (available != _tvAvailable)
            {
                _tvAvailable = available;
                _uiDirty = true;
            }
            if (gated != _lastGated)
            {
                _lastGated = gated;
                _uiDirty = true;
            }

            if (_uiDirty)
            {
                RefreshUi();
            }
            if (available && _tv != null && _tv.Open) _tv.Place(target);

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

        private bool TryShopPose(out Matrix4x4 pose)
        {
            pose = Matrix4x4.identity;
            return _canvas != null && _canvas.enabled && !_midRound && !_readingCase &&
                BreatherShopLogic.IsBreatherPhase(_shopView.phase) && _shopView.catalog.Count > 0 &&
                (_shopView.shopOpen || _shopView.bag?.shopOpen == true) && !IsCombatGated() &&
                locationTracker != null && locationTracker.TryGetTvShopPose(client, out pose);
        }

        private void BuyAtTv(string itemId)
        {
            if (_tv.Matches(_shopView, itemId) && TryShopPose(out _)) OnBuyItemClicked(itemId);
        }

        private bool IsBuyGated()
        {
            if (_orders.Busy(Time.realtimeSinceStartup) || !_canvas.enabled || !isActiveAndEnabled) return true;
            if (_midRound || !BreatherShopLogic.IsBreatherPhase(_shopView.phase)) return IsCombatGated();
            // The paper shop only needs the host's inventory. AR separately requires a fresh pose.
            return !SharedSessionControls.IsCurrent(client, _lastView) || client.Stopped || client.HostPaused ||
                _shopView.downed || _lastView.downed;
        }

        private void OnBuyItemClicked(string itemId)
        {
            if (IsBuyGated() || string.IsNullOrEmpty(itemId)) return;
            if (!BreatherShopLogic.CanBuy(_shopView, itemId, out _)) return;
            if (client.ShopBuy(itemId, out string command)) _orders.Sent(command, _shopView, Time.realtimeSinceStartup);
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
            _tv?.Close();
            _grimoirePanel?.Hide();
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
                _casePanel?.Show(null, true);
                HideAllPanels();
                return;
            }

            bool breather = BreatherShopLogic.IsBreatherPhase(phase);
            if (!breather && _tv != null && _tv.Open) _tv.Close();
            if (breather) _midRound = false;
            var item = _midRound ? null : InvestigationLogic.Read(_lastView);
            if (item != null && _casePanel == null)
                _casePanel = new InvestigationPanel(_breatherPanel.transform, _canvas.transform,
                    Resources.Load<Font>("Form/Typewriter") ?? _font, () => _uiDirty = true,
                    (id, choice) => { if (isActiveAndEnabled && _canvas.enabled && client != null) client.AnswerCase(id, choice); });
            // A tracking banner covers the round receipt. Reading the 2D case needs no tracking.
            if (!breather && item != null) _casePanel.PlaceOutcome(_lastView);
            _readingCase = _casePanel != null && _casePanel.Show(item, breather ? client.HostPaused : client.ActionsPaused,
                _lastView?.raw?["caseDirector"] as JObject);
            _breatherTitleText.gameObject.SetActive(!breather || item == null);
            if (breather)
            {
                RefreshBreatherUi();
            }
            else if (BreatherShopLogic.IsRoundPhase(phase))
            {
                _midRound &= _shopView.bag != null && _shopView.bag.midRound && !_shopView.downed;
                if (_midRound) RefreshBreatherUi(); else RefreshRoundQuickUseUi();
            }
            else
            {
                _midRound = false;
                // LOBBY (PlayerCard owns it), PREP, COMPLETE, FAILED, STOPPED, or unknown phase
                HideAllPanels();
            }
        }

        private void RefreshBreatherUi()
        {
            if (_quickUseBar != null && _quickUseBar.activeSelf) _quickUseBar.SetActive(false);
            if (_spotterBadge != null && _spotterBadge.activeSelf) _spotterBadge.SetActive(false);
            if (_breatherPanel != null)
            {
                // Leave y 0.33..0.42 clear for non-shop haunt HUDs (Dracula/Queen/Talos/Golem/Drowned/Clown/Werewolf)
                // while keeping the host SKIP BREATHER button accessible above y = 0.44.
                float panelMinY = BreatherShopLogic.ResolveBreatherPanelMinY(_lastView, _shopView);
                if (_midRound) panelMinY = BreatherShopLogic.DefaultBreatherPanelMinY;
                _canvas.sortingOrder = _midRound ? 484 : sortingOrder; // over the haunt HUDs, which are not hidden in a round
                B4Ui.Anchor((RectTransform)_breatherPanel.transform, 0.05f, panelMinY, 0.95f, BreatherShopLogic.BreatherPanelMaxY);
                if (!_breatherPanel.activeSelf) _breatherPanel.SetActive(true);
            }

            int cap = _shopView.bag != null ? _shopView.bag.slots : BreatherShopLogic.ResolveCapacity(_shopView.professionId, _shopView.professions);
            int ownedCount = _shopView.bag != null ? _shopView.bag.items.Count : _shopView.ownedItems != null ? _shopView.ownedItems.Count : 0;
            var catalog = _midRound ? _shopView.catalog.FindAll(g => BreatherShopLogic.IsBagGood(g.id)) : _shopView.catalog;
            int count = catalog != null ? catalog.Count : 0;
            if (_tvAvailable && _tv == null)
                _tv = new TvShopPanel(_breatherPanel.transform, () => _uiDirty = true, BuyAtTv);
            bool offer = _tvAvailable && !_readingCase && !_midRound && _tv.Available;
            _tv?.Show(_shopView, offer, IsEffectiveHost(), _busy);
            bool spatial = _tv != null && _tv.Open;
            if (_grimoirePanel == null && _breatherPanel != null)
            {
                _grimoirePanel = new GrimoirePanel(_breatherPanel.transform, Resources.Load<Font>("Form/Typewriter") ?? _font, () => _uiDirty = true);
                _grimoirePanel.Bind(client, _houseRenderer);
            }
            _grimoirePanel?.Bind(client, _houseRenderer);
            bool showGrimoireToggle = !_readingCase && !_midRound && !spatial;
            _grimoirePanel?.Sync(showGrimoireToggle, _shopView.phase);
            bool readingGrimoire = showGrimoireToggle && _grimoirePanel != null && _grimoirePanel.IsOpen;
            _breatherStatsText.gameObject.SetActive(!_readingCase && !spatial && !readingGrimoire);
            _breatherListRoot.gameObject.SetActive(!_readingCase && !spatial && !readingGrimoire);
            if (_breatherTitleText != null)
                _breatherTitleText.text = _midRound ? "THE SHOP, IN SECRET" : count == 0 ? "BREATHER" : "BREATHER SHOP";
            bool sells = !_readingCase && !spatial && !readingGrimoire && !string.IsNullOrEmpty(_shopView.merchant);
            if (_tv != null)
                B4Ui.Anchor((RectTransform)_merchant.transform, .03f,.81f,offer ? .7f : .97f,.9f);
            if (_merchant.activeSelf != sells) _merchant.SetActive(sells);
            if (sells && _merchantFace.texture == null) _merchantFace.texture = MerchantFace();
            if (sells) _merchantLine.text = _shopView.merchant + ": \"" + _shopView.merchantLine + "\"";
            B4Ui.Anchor(_breatherStatsText.rectTransform, 0.04f, sells ? 0.765f : 0.84f, offer && !sells ? .70f : .96f, sells ? 0.81f : 0.90f);
            B4Ui.Anchor(_breatherListRoot, 0.03f, _midRound || IsEffectiveHost() || showGrimoireToggle ? 0.12f : 0.03f, 0.97f, sells ? 0.76f : offer ? .80f : .835f);
            if (_breatherStatsText != null)
            {
                string stats = _shopView.coins + (_shopView.coins == 1 ? " coin" : " coins") + ",  " + ownedCount + " of " + cap + " places full";
                if (_shopView.spotterArmed) stats += ",  spotter armed";
                if (_shopView.encounterItems.Count > 0) stats += ",  carrying: " + string.Join(", ", _shopView.encounterItems);
                _breatherStatsText.text = stats;
            }

            if (_breatherTimerText != null)
            {
                int elapsedMs = Mathf.Max(0, Mathf.RoundToInt((Time.realtimeSinceStartup - _breatherSnapshotAt) * 1000f));
                int remainingMs = Mathf.Max(0, _breatherSnapshotMs - elapsedMs);
                _lastCountdownSeconds = (remainingMs + 999) / 1000;
                _breatherTimerText.text = "TIME " + BreatherShopLogic.FormatCountdown(remainingMs);
                _breatherTimerText.gameObject.SetActive(!_midRound);
            }

            bool menuGated = IsMenuGated();
            bool buyGated = IsBuyGated();
            if (_breatherEmptyText != null)
            {
                _breatherEmptyText.text = _shopView.isEncounterInventory
                    ? (_shopView.encounterItems.Count == 0 ? "NO ITEMS CARRIED" : string.Join("\n", _shopView.encounterItems))
                    : "NO ITEMS AVAILABLE";
                _breatherEmptyText.gameObject.SetActive(count == 0);
            }

            if (_readingCase || spatial || readingGrimoire) count = 0;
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
                slot.label.color = canBuy ? BadgeEditor.Print : new Color(BadgeEditor.Print.r, BadgeEditor.Print.g, BadgeEditor.Print.b, 0.55f);
                slot.icon.color = canBuy ? Color.white : new Color(1f, 1f, 1f, 0.5f);
                slot.icon.texture = Things.Icon(Things.SlugOf(item.sourceId));
                slot.icon.enabled = slot.icon.texture != null;

                int price = BreatherShopLogic.PriceOf(_shopView, item);
                string title = "<color=#1a2f73><b>" + item.name + "</b></color>\n<color=#b2191f>" + (price != item.cost ? "was " + item.cost + ", now " : "") + price + " coins</color>";
                if (item.uses > 1) title += ", " + item.uses + " uses";
                slot.label.text = string.IsNullOrEmpty(item.effect) ? title : title + "\n" + item.effect;
            }

            if (_skipBreatherButton != null)
            {
                bool showSkip = IsEffectiveHost() && !_midRound;
                _closeButton.gameObject.SetActive(_midRound);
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
            if (_breatherPanel != null && _breatherPanel.activeSelf) _breatherPanel.SetActive(false);

            bool showSpotter = _shopView.spotterArmed && !_shopView.oneBag; // the one bag lists it with its effects
            if (_spotterBadge != null && _spotterBadge.activeSelf != showSpotter) _spotterBadge.SetActive(showSpotter);

            var owned = _shopView.ownedItems;
            int count = owned != null ? owned.Count : 0;
            bool showBar = count > 0 && !_shopView.oneBag;
            if (_quickUseBar != null && _quickUseBar.activeSelf != showBar)
            {
                _quickUseBar.SetActive(showBar);
            }
            if (!showBar) return;

            float y = BreatherShopLogic.QuickUseMinY(_lastView);
            B4Ui.Anchor((RectTransform)_quickUseBar.transform, 0.03f, y, 0.97f, y + 0.07f);
            B4Ui.Anchor((RectTransform)_spotterBadge.transform, 0.64f, y + 0.077f, 0.97f, y + 0.111f);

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
                slot.icon.texture = Things.Icon(Things.SlugOf(item.sourceId));
                slot.icon.enabled = slot.icon.texture != null;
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

            BuildBreatherPanel(root);
            BuildQuickUseBar(root);
            HideAllPanels();
        }

        private void BuildBreatherPanel(Transform root)
        {
            // Strictly above y = 0.33 so OfferingInteractionController (y 0.09..0.31: PICK UP/DELIVER/REVIVE/CANCEL/STRIKE)
            // and RecHudOverlay ALL-STOP (y <= 0.10) remain unobstructed during breathers.
            Font typed = Resources.Load<Font>("Form/Typewriter"), pen = Resources.Load<Font>("Form/Handwriting");
            Transform panel = BagController.Sheet(root, "BreatherShopPanel", 0.05f, 0.33f, 0.95f, 0.86f);
            _breatherPanel = panel.gameObject;

            _breatherTitleText = BagController.Left(BadgeEditor.Words(panel, "Title", "BREATHER SHOP", 46, typed, BadgeEditor.Print, 0.04f, 0.915f, 0.64f, 0.985f), TextAnchor.MiddleLeft);
            _breatherTimerText = BagController.Left(BadgeEditor.Words(panel, "Timer", "TIME 0:00", 40, typed, BadgeEditor.Red, 0.64f, 0.915f, 0.96f, 0.985f), TextAnchor.MiddleRight);
            BadgeEditor.Art(panel, "Rule", "rule", 0.04f, 0.902f, 0.96f, 0.914f).color = BadgeEditor.Print;
            _merchant = PlayerCard.Box(panel, "Merchant", BadgeEditor.Clear, 0.03f, 0.81f, 0.97f, 0.90f).gameObject;
            _merchantFace = PlayerCard.Picture(PlayerCard.Box(_merchant.transform, "Photo", new Color(0.10f, 0.13f, 0.12f), 0.01f, 0.02f, 0.12f, 1f), "Face", 0f, 0f, 1f, 1f);
            _merchantLine = BagController.Left(BadgeEditor.Words(_merchant.transform, "Line", "", 50, pen, BadgeEditor.Ink, 0.15f, 0f, 1f, 1f), TextAnchor.MiddleLeft);
            _breatherStatsText = BadgeEditor.Words(panel, "Stats", "", 30, typed, BadgeEditor.Print, 0.04f, 0.84f, 0.96f, 0.90f);

            _breatherListRoot = (RectTransform)PlayerCard.Box(panel, "CatalogList", BadgeEditor.Clear, 0.03f, 0.12f, 0.97f, 0.835f);
            _breatherEmptyText = BadgeEditor.Words(_breatherListRoot, "Empty", "NO ITEMS AVAILABLE", 34, typed, BadgeEditor.Print, 0.05f, 0.40f, 0.95f, 0.60f);

            _skipBreatherButton = BagController.Key(panel, "HOST: SKIP BREATHER", 0.33f, 0.02f, 0.96f, 0.105f, OnSkipBreatherClicked);
            _skipBreatherButton.targetGraphic.color = _skipBreatherButton.GetComponentInChildren<Text>().color = BadgeEditor.Red;
            _skipBreatherButton.gameObject.SetActive(false);
            _closeButton = BagController.Key(panel, "CLOSE", 0.30f, 0.02f, 0.70f, 0.105f, CloseMidRound);
        }

        private static Texture2D merchantFace;

        /// <summary>MyR5 is one of the greys, seen across his counter.</summary>
        private static Texture2D MerchantFace()
        {
            if (merchantFace != null) return merchantFace;
            return merchantFace = Things.Photo(stage =>
            {
                MonsterBody body = MonsterBody.Ensure(new GameObject("MyR5"), "m-grey");
                body.transform.SetParent(stage, false);
                body.Pose(stage.position + Vector3.back * 3f, stage.position, 0.4f);
                body.Advance(1f);
            }, new Vector3(0f, 1.1f, 0f), 0.42f, 192);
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
                bool paper = pool == _catalogSlots;
                var btn = paper ? BagController.Key(parent, " ", 0f, 0f, 1f, 1f, () => { }) : B4Ui.MakeButton(parent, prefix + "_" + idx, "", _font, SlotIdleColor, 0f, 0f, 1f, 1f);
                btn.name = prefix + "_" + idx;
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
                // The model stands on the left third, the words take the rest.
                float split = paper ? 0.21f : 0.34f;
                if (paper) { lbl.resizeTextMinSize = 14; lbl.alignment = TextAnchor.MiddleLeft; lbl.lineSpacing = 0.95f; }
                RawImage icon = PlayerCard.Picture(btn.transform, "Icon", 0.01f, 0.02f, split, 0.98f);
                B4Ui.Anchor(lbl.rectTransform, split + 0.01f, paper ? 0.05f : 0.02f, paper ? 0.975f : 0.99f, paper ? 0.95f : 0.98f);
                var slot = new ActionSlot { button = btn, background = img, label = lbl, icon = icon, actionId = null };
                btn.onClick.AddListener(() => onClick(slot.actionId));
                pool.Add(slot);
            }
        }

        private static void LayoutVerticalSlots(List<ActionSlot> pool, int count)
        {
            if (count <= 0) return;
            const float gap = 0.015f;
            int columns = count > 5 ? 2 : 1, rows = (count + columns - 1) / columns; // the four old goods and up to five of the bag
            float rowHeight = Mathf.Max(0.05f, (1f - gap * (rows - 1)) / rows), wide = (1f - gap * (columns - 1)) / columns;
            for (int i = 0; i < count && i < pool.Count; i++)
            {
                float x0 = i % columns * (wide + gap), y1 = 1f - i / columns * (rowHeight + gap);
                B4Ui.Anchor((RectTransform)pool[i].button.transform, x0, Mathf.Max(0f, y1 - rowHeight), x0 + wide, y1);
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
