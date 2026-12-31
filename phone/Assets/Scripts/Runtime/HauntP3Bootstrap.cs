using System;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;
using UnityEngine;

namespace ARPartyHorror
{
    /// <summary>
    /// Unified runtime bootstrap for Haunt P3 (URP + Markerless Spatial v2 + Lane B3 Minotaur).
    /// Auto-boots when scripting define HAUNT_P3 is set (without colliding with Phase1Bootstrap or RoomMapperBootstrap),
    /// and can also be placed directly onto a scene GameObject as a regular runtime component.
    ///
    /// Wires LanBeaconDiscovery, MinotaurClient, RoomLocationTracker, RoomLocationPoseSource,
    /// RoomOcclusionMeshLoader, RecHudOverlay, AmbientLaneMixer, LandmarkEditorController,
    /// PreHauntSweepCoach, SpatialArHandsFreeController, GameTypeArOverlayPresenter,
    /// MinotaurArWorldPresenter, SupportCreatureArPresenter, DraculaMirrorArPresenter,
    /// QueenVentSealArPresenter, TalosDefuseArPresenter, GolemWipeArPresenter, DrownedSealArPresenter,
    /// ClownStrikeArPresenter, WerewolfRestraintArPresenter, CerberusGateArPresenter,
    /// FairyVoteArPresenter, DemonBanishArPresenter, TrollTollArPresenter, GuardianWakesArPresenter,
    /// FloodArPresenter, BruteArPresenter, SageArPresenter, LloronaArPresenter, LeviathanArPresenter,
    /// HunterArPresenter, DarknessArPresenter, PharaohArPresenter, MechArPresenter, HangedArPresenter, KrakenArPresenter, ShoggothArPresenter, MoultArPresenter, CamazotzArPresenter, StarSpawnArPresenter, LampArPresenter, DeepOneArPresenter, MimicArPresenter, SpitterArPresenter, CrimsonJackArPresenter, ScarecrowArPresenter, OfferingInteractionController and BreatherShopController.
    /// </summary>
    public sealed class HauntP3Bootstrap : MonoBehaviour
    {
#if HAUNT_P3
        public const bool Enabled = true;
#else
        public const bool Enabled = false;
#endif

        [Header("Behavior")]
        [SerializeField] private bool autoConnectFirstDiscoveredServer = true;
        [SerializeField] private bool autoStartLocationTracking = true;
        [SerializeField] private int targetFrameRate = 30;

        [Header("Room Location Tracking Pairing (Optional Pre-Configured / Runtime)")]
        [SerializeField] private string trackingOrigin = "";
        [SerializeField] private string trackingSetId = "";
        [SerializeField] private string trackingJobId = "";
        [SerializeField] private string trackingCapability = "";

        private const string PrefTrackingOrigin = "HauntP3.TrackingOrigin";
        private const string PrefTrackingSetId = "HauntP3.TrackingSetId";
        private const string PrefTrackingJobId = "HauntP3.TrackingJobId";
        private const string PrefTrackingCapability = "HauntP3.TrackingCapability";

        [Header("Optional Pre-Assigned Components (auto-created if null)")]
        [SerializeField] private LanBeaconDiscovery discovery;
        [SerializeField] private MinotaurClient minotaurClient;
        [SerializeField] private RoomLocationTracker locationTracker;
        [SerializeField] private RoomLocationPoseSource poseSource;
        [SerializeField] private HouseWorldRenderer houseWorldRenderer;
        [SerializeField] private HiveTelemetryReporter hiveTelemetryReporter;
        [SerializeField] private RecHudOverlay recHud;
        [SerializeField] private AmbientLaneMixer ambientMixer;
        [SerializeField] private LandmarkEditorController landmarkEditor;
        [SerializeField] private PreHauntSweepCoach sweepCoach;
        [SerializeField] private SpatialArHandsFreeController handsFreeController;
        [SerializeField] private GameTypeArOverlayPresenter gameTypePresenter;
        [SerializeField] private MinotaurArWorldPresenter worldPresenter;
        [SerializeField] private SupportCreatureArPresenter supportCreaturePresenter;
        [SerializeField] private DraculaMirrorArPresenter draculaPresenter;
        [SerializeField] private QueenVentSealArPresenter queenPresenter;
        [SerializeField] private TalosDefuseArPresenter talosPresenter;
        [SerializeField] private GolemWipeArPresenter golemPresenter;
        [SerializeField] private DrownedSealArPresenter drownedPresenter;
        [SerializeField] private ClownStrikeArPresenter clownPresenter;
        [SerializeField] private WerewolfRestraintArPresenter werewolfPresenter;
        [SerializeField] private CerberusGateArPresenter cerberusPresenter;
        [SerializeField] private FairyVoteArPresenter fairyPresenter;
        [SerializeField] private DemonBanishArPresenter demonPresenter;
        [SerializeField] private TrollTollArPresenter trollPresenter;
        [SerializeField] private GuardianWakesArPresenter guardianPresenter;
        [SerializeField] private FloodArPresenter floodPresenter;
        [SerializeField] private BruteArPresenter brutePresenter;
        [SerializeField] private SageArPresenter sagePresenter;
        [SerializeField] private LloronaArPresenter lloronaPresenter;
        [SerializeField] private LeviathanArPresenter leviathanPresenter;
        [SerializeField] private HunterArPresenter hunterPresenter;
        [SerializeField] private DarknessArPresenter darknessPresenter;
        [SerializeField] private PharaohArPresenter pharaohPresenter;
        [SerializeField] private MechArPresenter mechPresenter;
        [SerializeField] private HangedArPresenter hangedPresenter;
        [SerializeField] private KrakenArPresenter krakenPresenter;
        [SerializeField] private ShoggothArPresenter shoggothPresenter;
        [SerializeField] private MoultArPresenter moultPresenter;
        [SerializeField] private CamazotzArPresenter camazotzPresenter;
        [SerializeField] private StarSpawnArPresenter starSpawnPresenter;
        [SerializeField] private LampArPresenter lampPresenter;
        [SerializeField] private DeepOneArPresenter deepOnePresenter;
        [SerializeField] private MimicArPresenter mimicPresenter;
        [SerializeField] private SpitterArPresenter spitterPresenter;
        [SerializeField] private CrimsonJackArPresenter crimsonJackPresenter;
        [SerializeField] private ScarecrowArPresenter scarecrowPresenter;
        [SerializeField] private RoomLight roomLight;
        [SerializeField] private RoomHauntEffects roomEffects;
        [SerializeField] private RoomScares roomScares;
        [SerializeField] private RoomLabels roomLabels;
        [SerializeField] private WallLife wallLife;
        [SerializeField] private AcousticWalls acousticWalls;
        [SerializeField] private MirrorSelfHead mirrorSelfHead;
        [SerializeField] private OpticalIllusionsController opticalIllusions;
        [SerializeField] private PeerHeads peerHeads;
        [SerializeField] private PeripheralStalker peripheralStalker;
        [SerializeField] private RoomScars roomScars;
        [SerializeField] private DreadDirector dreadDirector;
        [SerializeField] private HauntSounds sounds;
        [SerializeField] private HauntCapture capture;
        [SerializeField] private TutorialStateMachine tutorial;
        [SerializeField] private CommitteeHud committeeHud;
        [SerializeField] private RoomSetup roomSetup;
        [SerializeField] private HauntMonsters monsters;
        [SerializeField] private RoomOcclusionMeshLoader occlusionMeshLoader;
        [SerializeField] private OfferingInteractionController interactionController;
        [SerializeField] private BreatherShopController breatherShop;
        [SerializeField] private PlayerCard playerCard;
        [SerializeField] private BagController bagController;
        [SerializeField] private NightController nightController;
        [SerializeField] private HostRoundControls hostRoundControls;
        [SerializeField] private P3JoinFallbackController joinFallback;

        public LanBeaconDiscovery Discovery => discovery;
        public MinotaurClient Client => minotaurClient;
        public RoomLocationTracker LocationTracker => locationTracker;
        public RoomLocationPoseSource PoseSource => poseSource;
        public RecHudOverlay RecHud => recHud;
        public AmbientLaneMixer AmbientMixer => ambientMixer;
        public LandmarkEditorController LandmarkEditor => landmarkEditor;
        public PreHauntSweepCoach SweepCoach => sweepCoach;
        public SpatialArHandsFreeController HandsFreeController => handsFreeController;
        public GameTypeArOverlayPresenter GameTypePresenter => gameTypePresenter;
        public MinotaurArWorldPresenter WorldPresenter => worldPresenter;
        public SupportCreatureArPresenter SupportCreaturePresenter => supportCreaturePresenter;
        public DraculaMirrorArPresenter DraculaPresenter { get; private set; }
        public QueenVentSealArPresenter QueenPresenter { get; private set; }
        public TalosDefuseArPresenter TalosPresenter { get; private set; }
        public GolemWipeArPresenter GolemPresenter { get; private set; }
        public DrownedSealArPresenter DrownedPresenter { get; private set; }
        public ClownStrikeArPresenter ClownPresenter { get; private set; }
        public WerewolfRestraintArPresenter WerewolfPresenter { get; private set; }
        public CerberusGateArPresenter CerberusPresenter { get; private set; }
        public FairyVoteArPresenter FairyPresenter { get; private set; }
        public DemonBanishArPresenter DemonPresenter { get; private set; }
        public TrollTollArPresenter TrollPresenter { get; private set; }
        public GuardianWakesArPresenter GuardianPresenter => guardianPresenter;
        public FloodArPresenter FloodPresenter => floodPresenter;
        public BruteArPresenter BrutePresenter => brutePresenter;
        public SageArPresenter SagePresenter => sagePresenter;
        public LloronaArPresenter LloronaPresenter => lloronaPresenter;
        public LeviathanArPresenter LeviathanPresenter => leviathanPresenter;
        public HunterArPresenter HunterPresenter => hunterPresenter;
        public DarknessArPresenter DarknessPresenter => darknessPresenter;
        public PharaohArPresenter PharaohPresenter => pharaohPresenter;
        public MechArPresenter MechPresenter => mechPresenter;
        public HangedArPresenter HangedPresenter => hangedPresenter;
        public KrakenArPresenter KrakenPresenter => krakenPresenter;
        public ShoggothArPresenter ShoggothPresenter => shoggothPresenter;
        public MoultArPresenter MoultPresenter => moultPresenter;
        public CamazotzArPresenter CamazotzPresenter => camazotzPresenter;
        public StarSpawnArPresenter StarSpawnPresenter => starSpawnPresenter;
        public LampArPresenter LampPresenter => lampPresenter;
        public DeepOneArPresenter DeepOnePresenter => deepOnePresenter;
        public MimicArPresenter MimicPresenter => mimicPresenter;
        public SpitterArPresenter SpitterPresenter => spitterPresenter;
        public CrimsonJackArPresenter CrimsonJackPresenter => crimsonJackPresenter;
        public ScarecrowArPresenter ScarecrowPresenter => scarecrowPresenter;
        public RoomOcclusionMeshLoader OcclusionMeshLoader => occlusionMeshLoader;
        public HouseWorldRenderer HouseWorldRenderer => houseWorldRenderer;
        public HiveTelemetryReporter HiveTelemetryReporter => hiveTelemetryReporter;
        public OfferingInteractionController InteractionController => interactionController;
        public BreatherShopController ShopController => breatherShop;
        public P3JoinFallbackController JoinFallback => joinFallback;

        private string activeServerBaseUrl;
        private string configuredEditorOrigin;
        private string configuredEditorRoomId;
        private string configuredEditorSecret;
        private bool wired;
        private int pairingAttempt;
        private bool applicationPaused;
        private bool blockAutomaticTracking;
        private string resumeOrigin, resumeRoom, resumePlayer, resumeFrame;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void AutoBoot()
        {
            if (!Enabled || RoomMapperBootstrap.Enabled) return;
            if (FindObjectOfType<HauntP3Bootstrap>() != null) return;

            var root = new GameObject("HauntP3Root");
            DontDestroyOnLoad(root);
            root.AddComponent<HauntP3Bootstrap>();
        }

        private void Awake()
        {
            Application.targetFrameRate = Mathf.Clamp(targetFrameRate, 15, 60);
            Screen.orientation = ScreenOrientation.Portrait;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;

            EnsureComponents();
            WireStaticBindings();
            if (GetComponent<ScreenWipe>() == null) gameObject.AddComponent<ScreenWipe>();
        }

        private void OnEnable()
        {
            EnsureComponents();
            WireStaticBindings();
            locationTracker.BootstrapOwnsPause = true;
            SubscribeEvents(true);
            SyncLandmarkEditorCredentials();
            TryRestoreSavedTrackingPairing();
            if (autoStartLocationTracking && !blockAutomaticTracking && !applicationPaused)
            {
                TryStartLocationTracking();
            }
        }

        private void OnDisable()
        {
            pairingAttempt++;
            SubscribeEvents(false);
            if (locationTracker != null)
            {
                locationTracker.BootstrapOwnsPause = false;
                locationTracker.CancelForegroundResume();
            }
        }

        private void OnApplicationPause(bool paused)
        {
            applicationPaused = paused;
            // The onboarding session has no PC to lose; ARCore pauses and resumes it by itself.
            if (!paused || locationTracker == null || !locationTracker.IsActive || locationTracker.Solo) return;

            blockAutomaticTracking = true;
            minotaurClient?.ReportTracking(HauntTracking.Lost);
            if (!autoStartLocationTracking || minotaurClient == null || !minotaurClient.IsJoined)
            {
                locationTracker.EndTracking();
                return;
            }

            resumeOrigin = minotaurClient.ServerBaseUrl;
            resumeRoom = minotaurClient.RoomId;
            resumePlayer = minotaurClient.PlayerId;
            resumeFrame = locationTracker.ActiveFrameId ?? minotaurClient.Package?.frameId;
            locationTracker.SuspendForForegroundResume();
        }

        private void LateUpdate()
        {
            if (applicationPaused || locationTracker == null || !locationTracker.ResumePending) return;
            if (!autoStartLocationTracking || minotaurClient == null ||
                !SameResumeSeat(resumeOrigin, resumeRoom, resumePlayer,
                    minotaurClient.ServerBaseUrl, minotaurClient.RoomId, minotaurClient.PlayerId))
            {
                locationTracker.CancelForegroundResume();
                return;
            }

            if (!minotaurClient.IsJoined) return;
            if (!string.IsNullOrEmpty(resumeFrame) && minotaurClient.Package == null) return;
            if (!string.IsNullOrEmpty(resumeFrame) && resumeFrame != minotaurClient.Package.frameId)
            {
                locationTracker.CancelForegroundResume();
                return;
            }

            locationTracker.BeginTracking();
        }

        private static bool SameResumeSeat(string origin, string room, string player,
            string currentOrigin, string currentRoom, string currentPlayer)
        {
            return !string.IsNullOrEmpty(origin) && !string.IsNullOrEmpty(room) &&
                !string.IsNullOrEmpty(player) &&
                string.Equals(origin, currentOrigin, StringComparison.OrdinalIgnoreCase) &&
                room == currentRoom && player == currentPlayer;
        }

        private void OnDestroy()
        {
            SubscribeEvents(false);
            if (locationTracker != null && joinFallback != null)
                locationTracker.BeforeTrackingStarts -= joinFallback.StopQrScan;
        }

        public void ConnectToServer(HauntServerInfo server)
        {
            if (server == null || minotaurClient == null) return;
            activeServerBaseUrl = server.BaseUrl;
            minotaurClient.Connect(server);
            SyncLandmarkEditorCredentials();
            if (autoStartLocationTracking && !blockAutomaticTracking && !applicationPaused) TryStartLocationTracking();
        }

        public void ConnectToUrl(string baseUrl, string wsPath = "/socket.io")
        {
            if (string.IsNullOrWhiteSpace(baseUrl) || minotaurClient == null) return;
            activeServerBaseUrl = baseUrl.Trim().TrimEnd('/');
            minotaurClient.Connect(baseUrl, wsPath);
            SyncLandmarkEditorCredentials();
            if (autoStartLocationTracking && !blockAutomaticTracking && !applicationPaused) TryStartLocationTracking();
        }

        /// <summary>
        /// Configures and optionally starts markerless room localization tracking for Haunt P3.
        /// </summary>
        public bool ConfigureLocationTracking(string origin, string setId, string jobId, string capability, bool startImmediately = true, bool persistPairing = false)
        {
            EnsureComponents();
            WireStaticBindings();

            string resolvedOrigin = !string.IsNullOrWhiteSpace(origin)
                ? origin.Trim().TrimEnd('/')
                : (!string.IsNullOrWhiteSpace(minotaurClient?.ServerBaseUrl)
                    ? minotaurClient.ServerBaseUrl
                    : activeServerBaseUrl);

            if (string.IsNullOrWhiteSpace(resolvedOrigin) ||
                string.IsNullOrWhiteSpace(setId) ||
                string.IsNullOrWhiteSpace(jobId) ||
                string.IsNullOrWhiteSpace(capability))
            {
                return false;
            }

            if (locationTracker == null) return false;
            try
            {
                locationTracker.Configure(resolvedOrigin, setId.Trim(), jobId.Trim(), capability.Trim());
            }
            catch (ArgumentException ex)
            {
                Debug.LogWarning("[HauntP3Bootstrap] RoomLocationTracker.Configure failed: " + ex.Message);
                return false;
            }

            pairingAttempt++;
            StoreTrackingPairing(resolvedOrigin, setId.Trim(), jobId.Trim(), capability.Trim(), persistPairing);

            locationTracker.CancelForegroundResume();
            blockAutomaticTracking = !startImmediately;
            if (startImmediately && !applicationPaused)
            {
                if (!locationTracker.IsActive) minotaurClient?.ReportTracking(HauntTracking.Lost);
                locationTracker.BeginTracking();
            }
            return true;
        }

        private void StoreTrackingPairing(string origin, string setId, string jobId, string capability, bool persistPairing)
        {
            trackingOrigin = origin;
            trackingSetId = setId;
            trackingJobId = jobId;
            trackingCapability = capability;

            if (persistPairing)
            {
                PlayerPrefs.SetString(PrefTrackingOrigin, trackingOrigin);
                PlayerPrefs.SetString(PrefTrackingSetId, trackingSetId);
                PlayerPrefs.SetString(PrefTrackingJobId, trackingJobId);
                PlayerPrefs.SetString(PrefTrackingCapability, trackingCapability);
                PlayerPrefs.Save();
            }
        }

        /// <summary>
        /// Starts room tracking if pairing credentials are configured on the tracker or bootstrap.
        /// </summary>
        public bool TryStartLocationTracking()
        {
            if (applicationPaused || locationTracker == null) return false;
            if (locationTracker.IsActive) return true;

            if (!locationTracker.IsConfigured)
            {
                string resolvedOrigin = !string.IsNullOrWhiteSpace(trackingOrigin)
                    ? trackingOrigin
                    : (!string.IsNullOrWhiteSpace(minotaurClient?.ServerBaseUrl)
                        ? minotaurClient.ServerBaseUrl
                        : activeServerBaseUrl);
                if (!string.IsNullOrWhiteSpace(resolvedOrigin) &&
                    !string.IsNullOrWhiteSpace(trackingSetId) &&
                    !string.IsNullOrWhiteSpace(trackingJobId) &&
                    !string.IsNullOrWhiteSpace(trackingCapability))
                {
                    try
                    {
                        locationTracker.Configure(resolvedOrigin, trackingSetId, trackingJobId, trackingCapability);
                    }
                    catch (Exception ex)
                    {
                        Debug.LogWarning("[HauntP3Bootstrap] RoomLocationTracker.Configure failed: " + ex.Message);
                        return false;
                    }
                }
            }

            if (!locationTracker.IsConfigured) return false;
            locationTracker.BeginTracking();
            return locationTracker.IsActive;
        }

        private void TryRestoreSavedTrackingPairing()
        {
            if (string.IsNullOrWhiteSpace(trackingOrigin))
                trackingOrigin = PlayerPrefs.GetString(PrefTrackingOrigin, "");
            if (string.IsNullOrWhiteSpace(trackingSetId))
                trackingSetId = PlayerPrefs.GetString(PrefTrackingSetId, "");
            if (string.IsNullOrWhiteSpace(trackingJobId))
                trackingJobId = PlayerPrefs.GetString(PrefTrackingJobId, "");
            if (string.IsNullOrWhiteSpace(trackingCapability))
                trackingCapability = PlayerPrefs.GetString(PrefTrackingCapability, "");
        }

        private void EnsureComponents()
        {
            if (discovery == null) discovery = GetOrAddChildComponent<LanBeaconDiscovery>("LanBeaconDiscovery");
            if (minotaurClient == null) minotaurClient = GetOrAddChildComponent<MinotaurClient>("MinotaurClient");
            if (locationTracker == null) locationTracker = GetOrAddChildComponent<RoomLocationTracker>("RoomLocationTracker");
            if (poseSource == null) poseSource = GetOrAddChildComponent<RoomLocationPoseSource>("RoomLocationPoseSource");
            if (recHud == null) recHud = GetOrAddChildComponent<RecHudOverlay>("RecHudOverlay");
            if (ambientMixer == null) ambientMixer = GetOrAddChildComponent<AmbientLaneMixer>("AmbientLaneMixer");
            if (landmarkEditor == null) landmarkEditor = GetOrAddChildComponent<LandmarkEditorController>("LandmarkEditorController");
            if (sweepCoach == null) sweepCoach = GetOrAddChildComponent<PreHauntSweepCoach>("PreHauntSweepCoach");
            if (handsFreeController == null) handsFreeController = GetOrAddChildComponent<SpatialArHandsFreeController>("SpatialArHandsFreeController");
            if (gameTypePresenter == null) gameTypePresenter = GetOrAddChildComponent<GameTypeArOverlayPresenter>("GameTypeArOverlayPresenter");
            if (worldPresenter == null) worldPresenter = GetOrAddChildComponent<MinotaurArWorldPresenter>("MinotaurArWorldPresenter");
            if (supportCreaturePresenter == null) supportCreaturePresenter = GetOrAddChildComponent<SupportCreatureArPresenter>("SupportCreatureArPresenter");
            if (draculaPresenter == null) draculaPresenter = GetOrAddChildComponent<DraculaMirrorArPresenter>("DraculaMirrorArPresenter");
            DraculaPresenter = draculaPresenter;
            if (queenPresenter == null) queenPresenter = GetOrAddChildComponent<QueenVentSealArPresenter>("QueenVentSealArPresenter");
            QueenPresenter = queenPresenter;
            if (talosPresenter == null) talosPresenter = GetOrAddChildComponent<TalosDefuseArPresenter>("TalosDefuseArPresenter");
            TalosPresenter = talosPresenter;
            if (golemPresenter == null) golemPresenter = GetOrAddChildComponent<GolemWipeArPresenter>("GolemWipeArPresenter");
            GolemPresenter = golemPresenter;
            if (drownedPresenter == null) drownedPresenter = GetOrAddChildComponent<DrownedSealArPresenter>("DrownedSealArPresenter");
            DrownedPresenter = drownedPresenter;
            if (clownPresenter == null) clownPresenter = GetOrAddChildComponent<ClownStrikeArPresenter>("ClownStrikeArPresenter");
            ClownPresenter = clownPresenter;
            if (werewolfPresenter == null) werewolfPresenter = GetOrAddChildComponent<WerewolfRestraintArPresenter>("WerewolfRestraintArPresenter");
            WerewolfPresenter = werewolfPresenter;
            if (cerberusPresenter == null) cerberusPresenter = GetOrAddChildComponent<CerberusGateArPresenter>("CerberusGateArPresenter");
            CerberusPresenter = cerberusPresenter;
            if (fairyPresenter == null) fairyPresenter = GetOrAddChildComponent<FairyVoteArPresenter>("FairyVoteArPresenter");
            FairyPresenter = fairyPresenter;
            if (demonPresenter == null) demonPresenter = GetOrAddChildComponent<DemonBanishArPresenter>("DemonBanishArPresenter");
            DemonPresenter = demonPresenter;
            if (trollPresenter == null) trollPresenter = GetOrAddChildComponent<TrollTollArPresenter>("TrollTollArPresenter");
            TrollPresenter = trollPresenter;
            if (guardianPresenter == null) guardianPresenter = GetOrAddChildComponent<GuardianWakesArPresenter>(nameof(GuardianWakesArPresenter));
            if (floodPresenter == null) floodPresenter = GetOrAddChildComponent<FloodArPresenter>(nameof(FloodArPresenter));
            if (brutePresenter == null) brutePresenter = GetOrAddChildComponent<BruteArPresenter>(nameof(BruteArPresenter));
            if (sagePresenter == null) sagePresenter = GetOrAddChildComponent<SageArPresenter>(nameof(SageArPresenter));
            if (lloronaPresenter == null) lloronaPresenter = GetOrAddChildComponent<LloronaArPresenter>(nameof(LloronaArPresenter));
            if (leviathanPresenter == null) leviathanPresenter = GetOrAddChildComponent<LeviathanArPresenter>(nameof(LeviathanArPresenter));
            if (hunterPresenter == null) hunterPresenter = GetOrAddChildComponent<HunterArPresenter>(nameof(HunterArPresenter));
            if (darknessPresenter == null) darknessPresenter = GetOrAddChildComponent<DarknessArPresenter>(nameof(DarknessArPresenter));
            if (pharaohPresenter == null) pharaohPresenter = GetOrAddChildComponent<PharaohArPresenter>(nameof(PharaohArPresenter));
            if (mechPresenter == null) mechPresenter = GetOrAddChildComponent<MechArPresenter>(nameof(MechArPresenter));
            if (hangedPresenter == null) hangedPresenter = GetOrAddChildComponent<HangedArPresenter>(nameof(HangedArPresenter));
            if (krakenPresenter == null) krakenPresenter = GetOrAddChildComponent<KrakenArPresenter>(nameof(KrakenArPresenter));
            if (shoggothPresenter == null) shoggothPresenter = GetOrAddChildComponent<ShoggothArPresenter>(nameof(ShoggothArPresenter));
            if (moultPresenter == null) moultPresenter = GetOrAddChildComponent<MoultArPresenter>(nameof(MoultArPresenter));
            if (camazotzPresenter == null) camazotzPresenter = GetOrAddChildComponent<CamazotzArPresenter>(nameof(CamazotzArPresenter));
            if (starSpawnPresenter == null) starSpawnPresenter = GetOrAddChildComponent<StarSpawnArPresenter>(nameof(StarSpawnArPresenter));
            if (lampPresenter == null) lampPresenter = GetOrAddChildComponent<LampArPresenter>(nameof(LampArPresenter));
            if (deepOnePresenter == null) deepOnePresenter = GetOrAddChildComponent<DeepOneArPresenter>(nameof(DeepOneArPresenter));
            if (mimicPresenter == null) mimicPresenter = GetOrAddChildComponent<MimicArPresenter>(nameof(MimicArPresenter));
            if (spitterPresenter == null) spitterPresenter = GetOrAddChildComponent<SpitterArPresenter>(nameof(SpitterArPresenter));
            if (crimsonJackPresenter == null) crimsonJackPresenter = GetOrAddChildComponent<CrimsonJackArPresenter>(nameof(CrimsonJackArPresenter));
            if (scarecrowPresenter == null) scarecrowPresenter = GetOrAddChildComponent<ScarecrowArPresenter>(nameof(ScarecrowArPresenter));
            if (roomLight == null) roomLight = GetOrAddChildComponent<RoomLight>(nameof(RoomLight));
            if (roomEffects == null) roomEffects = GetOrAddChildComponent<RoomHauntEffects>(nameof(RoomHauntEffects));
            if (roomScares == null) roomScares = GetOrAddChildComponent<RoomScares>(nameof(RoomScares));
            if (roomLabels == null) roomLabels = GetOrAddChildComponent<RoomLabels>(nameof(RoomLabels));
            if (wallLife == null) wallLife = GetOrAddChildComponent<WallLife>(nameof(WallLife));
            if (acousticWalls == null) acousticWalls = GetOrAddChildComponent<AcousticWalls>(nameof(AcousticWalls));
            if (mirrorSelfHead == null) mirrorSelfHead = GetOrAddChildComponent<MirrorSelfHead>(nameof(MirrorSelfHead));
            if (opticalIllusions == null) opticalIllusions = GetOrAddChildComponent<OpticalIllusionsController>(nameof(OpticalIllusionsController));
            if (peerHeads == null) peerHeads = GetOrAddChildComponent<PeerHeads>(nameof(PeerHeads));
            if (peripheralStalker == null) peripheralStalker = GetOrAddChildComponent<PeripheralStalker>(nameof(PeripheralStalker));
            if (roomScars == null) roomScars = GetOrAddChildComponent<RoomScars>(nameof(RoomScars));
            if (dreadDirector == null) dreadDirector = GetOrAddChildComponent<DreadDirector>(nameof(DreadDirector));
            if (sounds == null) sounds = GetOrAddChildComponent<HauntSounds>(nameof(HauntSounds));
            if (capture == null) capture = GetOrAddChildComponent<HauntCapture>(nameof(HauntCapture));
            if (tutorial == null) tutorial = GetOrAddChildComponent<TutorialStateMachine>(nameof(TutorialStateMachine));
            if (committeeHud == null) committeeHud = GetOrAddChildComponent<CommitteeHud>(nameof(CommitteeHud));
            if (roomSetup == null) roomSetup = GetOrAddChildComponent<RoomSetup>(nameof(RoomSetup));
            if (monsters == null) monsters = GetOrAddChildComponent<HauntMonsters>(nameof(HauntMonsters));
            if (occlusionMeshLoader == null) occlusionMeshLoader = GetOrAddChildComponent<RoomOcclusionMeshLoader>("RoomOcclusionMeshLoader");
            if (houseWorldRenderer == null) houseWorldRenderer = GetOrAddChildComponent<HouseWorldRenderer>("HouseWorldRenderer");
            if (hiveTelemetryReporter == null) hiveTelemetryReporter = GetOrAddChildComponent<HiveTelemetryReporter>("HiveTelemetryReporter");
            if (interactionController == null) interactionController = GetOrAddChildComponent<OfferingInteractionController>("OfferingInteractionController");
            if (breatherShop == null) breatherShop = GetOrAddChildComponent<BreatherShopController>("BreatherShopController");
            if (playerCard == null) playerCard = GetOrAddChildComponent<PlayerCard>(nameof(PlayerCard));
            if (bagController == null) bagController = GetOrAddChildComponent<BagController>(nameof(BagController));
            if (nightController == null) nightController = GetOrAddChildComponent<NightController>(nameof(NightController));
            if (hostRoundControls == null) hostRoundControls = GetOrAddChildComponent<HostRoundControls>("HostRoundControls");
            if (joinFallback == null) joinFallback = GetOrAddChildComponent<P3JoinFallbackController>("P3JoinFallbackController");
        }

        private void WireStaticBindings()
        {
            if (poseSource != null && locationTracker != null)
            {
                poseSource.Configure(locationTracker, locationTracker.GameLocation);
            }
            if (minotaurClient != null && poseSource != null)
            {
                minotaurClient.SetPoseSource(poseSource);
            }
            if (recHud != null && minotaurClient != null)
            {
                recHud.Bind(minotaurClient);
            }
            if (ambientMixer != null && minotaurClient != null)
            {
                ambientMixer.BindClient(minotaurClient);
            }
            if (landmarkEditor != null && locationTracker != null)
            {
                landmarkEditor.LocationTracker = locationTracker;
            }
            if (sweepCoach != null && locationTracker != null)
            {
                sweepCoach.SetLocationTracker(locationTracker);
            }
            if (handsFreeController != null && minotaurClient != null)
            {
                handsFreeController.Bind(minotaurClient, locationTracker, poseSource);
            }
            if (gameTypePresenter != null && minotaurClient != null)
            {
                gameTypePresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (worldPresenter != null && minotaurClient != null && locationTracker != null && poseSource != null)
            {
                worldPresenter.Bind(minotaurClient, locationTracker, poseSource);
            }
            if (supportCreaturePresenter != null && minotaurClient != null && locationTracker != null && poseSource != null)
            {
                supportCreaturePresenter.Bind(minotaurClient, locationTracker, poseSource);
            }
            if (draculaPresenter != null && minotaurClient != null)
            {
                draculaPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (queenPresenter != null && minotaurClient != null)
            {
                queenPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (talosPresenter != null && minotaurClient != null)
            {
                talosPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (golemPresenter != null && minotaurClient != null)
            {
                golemPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (drownedPresenter != null && minotaurClient != null)
            {
                drownedPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (clownPresenter != null && minotaurClient != null)
            {
                clownPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (werewolfPresenter != null && minotaurClient != null)
            {
                werewolfPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (cerberusPresenter != null && minotaurClient != null)
            {
                cerberusPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (fairyPresenter != null && minotaurClient != null)
            {
                fairyPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (demonPresenter != null && minotaurClient != null)
            {
                demonPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (trollPresenter != null && minotaurClient != null)
            {
                trollPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (minotaurClient != null)
            {
                if (guardianPresenter != null) guardianPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (floodPresenter != null) floodPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (brutePresenter != null) brutePresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (sagePresenter != null) sagePresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (lloronaPresenter != null) lloronaPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (leviathanPresenter != null) leviathanPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (hunterPresenter != null) hunterPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (darknessPresenter != null) darknessPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (pharaohPresenter != null) pharaohPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (mechPresenter != null) mechPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (hangedPresenter != null) hangedPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (krakenPresenter != null) krakenPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (shoggothPresenter != null) shoggothPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (moultPresenter != null) moultPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (camazotzPresenter != null) camazotzPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (starSpawnPresenter != null) starSpawnPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (lampPresenter != null) lampPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (deepOnePresenter != null) deepOnePresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (mimicPresenter != null) mimicPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (spitterPresenter != null) spitterPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (crimsonJackPresenter != null) crimsonJackPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
                if (scarecrowPresenter != null) scarecrowPresenter.Bind(minotaurClient, locationTracker, poseSource, handsFreeController);
            }
            if (roomLight != null) roomLight.Bind(minotaurClient, locationTracker, ambientMixer);
            if (roomEffects != null) roomEffects.Bind(minotaurClient, locationTracker, ambientMixer);
            if (roomScares != null) roomScares.Bind(minotaurClient, locationTracker, ambientMixer, roomEffects);
            if (roomLabels != null) roomLabels.Bind(minotaurClient, locationTracker, poseSource, roomScares, breatherShop);
            if (wallLife != null) wallLife.Bind(minotaurClient, locationTracker, ambientMixer, roomEffects, roomScares);
            if (acousticWalls != null) acousticWalls.Bind(roomEffects, ambientMixer);
            if (mirrorSelfHead != null)
            {
                mirrorSelfHead.Bind(minotaurClient, locationTracker, roomEffects, ambientMixer, playerCard);
                if (playerCard != null) { playerCard.SelfieUpdated -= mirrorSelfHead.ReloadSelfie; playerCard.SelfieUpdated += mirrorSelfHead.ReloadSelfie; }
            }
            if (opticalIllusions != null) opticalIllusions.Bind(minotaurClient, locationTracker, roomEffects, ambientMixer);
            if (peerHeads != null) peerHeads.Bind(minotaurClient, locationTracker, poseSource);
            if (peripheralStalker != null) peripheralStalker.Bind(roomEffects);
            if (dreadDirector != null) dreadDirector.Bind(minotaurClient, locationTracker, poseSource, ambientMixer, roomLight, roomEffects, roomScares, wallLife, roomLabels, peerHeads, peripheralStalker, roomScars);
            if (sounds != null) sounds.Bind(minotaurClient, ambientMixer, roomScares);
            if (nightController != null) nightController.Bind(minotaurClient, ambientMixer, roomLight, playerCard, tutorial);
            if (capture != null) capture.Bind(minotaurClient, handsFreeController);
            WireTutorial();
            if (occlusionMeshLoader != null && locationTracker != null)
            {
                occlusionMeshLoader.Bind(locationTracker);
            }
            if (houseWorldRenderer != null && minotaurClient != null)
            {
                houseWorldRenderer.Bind(minotaurClient, locationTracker, roomScars, ambientMixer);
            }
            if (hiveTelemetryReporter != null && minotaurClient != null)
            {
                hiveTelemetryReporter.Bind(minotaurClient, locationTracker);
            }
            if (interactionController != null && minotaurClient != null && locationTracker != null)
            {
                interactionController.SetShowSafetyButtons(recHud == null);
                interactionController.Bind(minotaurClient, locationTracker, supportCreaturePresenter, handsFreeController);
            }
            if (breatherShop != null && minotaurClient != null)
            {
                breatherShop.Bind(minotaurClient, locationTracker);
                breatherShop.BindHouseRenderer(houseWorldRenderer);
            }
            if (hostRoundControls != null && minotaurClient != null)
            {
                hostRoundControls.Bind(minotaurClient, locationTracker);
            }
            if (joinFallback != null && minotaurClient != null)
            {
                joinFallback.Bind(minotaurClient, discovery);
                joinFallback.BindTracker(locationTracker);
                locationTracker.BeforeTrackingStarts -= joinFallback.StopQrScan;
                locationTracker.BeforeTrackingStarts += joinFallback.StopQrScan;
            }
            if (locationTracker != null && locationTracker.TrackedCamera != null)
            {
                BindTrackedCamera(locationTracker.TrackedCamera);
            }
            UpdateActiveHauntVisibility(minotaurClient != null ? minotaurClient.View : null);
        }

        private void WireTutorial()
        {
            if (tutorial.Provider != null) return;
            tutorial.Setup(new ArFoundationRoomProvider(locationTracker, roomEffects), Resources.LoadAll<CommitteePrankSO>("Tutorial/Pranks"));
            tutorial.onProfileReady.AddListener(_ =>
            {
                tutorial.Profile.Save(HIVEBaselineProfile.FilePath);
                RoomScares.Pace = tutorial.Profile.Pace;
            });
            // A saved room pairing had to wait while the onboarding used the camera.
            tutorial.onFinished.AddListener(() =>
            {
                if (this != null && isActiveAndEnabled && autoStartLocationTracking && !blockAutomaticTracking) TryStartLocationTracking();
            });
            if (HIVEBaselineProfile.TryLoad(HIVEBaselineProfile.FilePath, out var saved)) RoomScares.Pace = saved.Pace;
            roomSetup.Bind(minotaurClient, locationTracker, poseSource, roomEffects, tutorial, playerCard);
            joinFallback.MapExists = () => !string.IsNullOrEmpty(poseSource.ActivePackage?.jobId);
            committeeHud.Bind(tutorial, minotaurClient, ambientMixer, playerCard);
        }

        private void SubscribeEvents(bool subscribe)
        {
            if (subscribe && wired) return;
            if (!subscribe && !wired) return;

            if (discovery != null)
            {
                discovery.ServerFound -= OnServerFound;
                discovery.ServerUpdated -= OnServerUpdated;
                if (subscribe)
                {
                    discovery.ServerFound += OnServerFound;
                    discovery.ServerUpdated += OnServerUpdated;
                }
            }

            if (minotaurClient != null)
            {
                minotaurClient.Joined -= OnClientJoined;
                minotaurClient.LinkStateChanged -= OnLeaveCompleted;
                minotaurClient.HostChanged -= OnHostChanged;
                minotaurClient.SnapshotReceived -= OnSnapshotReceived;
                minotaurClient.RejoinDenied -= OnRejoinDenied;
                minotaurClient.RoomPackageInvalidated -= OnRoomPackageInvalidated;
                minotaurClient.RoomPackageReady -= OnRoomPackageReady;
                if (subscribe)
                {
                    minotaurClient.Joined += OnClientJoined;
                    minotaurClient.LinkStateChanged += OnLeaveCompleted;
                    minotaurClient.HostChanged += OnHostChanged;
                    minotaurClient.SnapshotReceived += OnSnapshotReceived;
                    minotaurClient.RejoinDenied += OnRejoinDenied;
                    minotaurClient.RoomPackageInvalidated += OnRoomPackageInvalidated;
                    minotaurClient.RoomPackageReady += OnRoomPackageReady;
                }
            }

            if (locationTracker != null)
            {
                locationTracker.RigBuilt -= OnTrackerRigBuilt;
                if (subscribe)
                {
                    locationTracker.RigBuilt += OnTrackerRigBuilt;
                }
            }

            if (joinFallback != null)
            {
                joinFallback.ConnectRequested -= OnFallbackConnectRequested;
                joinFallback.PairingRequested -= OnFallbackPairingRequested;
                if (subscribe)
                {
                    joinFallback.ConnectRequested += OnFallbackConnectRequested;
                    joinFallback.PairingRequested += OnFallbackPairingRequested;
                }
            }

            wired = subscribe;
        }

        private void OnFallbackConnectRequested(string baseUrl)
        {
            ConnectToUrl(baseUrl);
        }

        private void OnFallbackPairingRequested(string origin, string setId, string jobId, string capability)
        {
            if (!minotaurClient.IsJoined)
            {
                ConfigureLocationTracking(origin, setId, jobId, capability, startImmediately: true, persistPairing: true);
                return;
            }

            var client = minotaurClient;
            string server = client.ServerBaseUrl, room = client.RoomId, player = client.PlayerId;
            var header = client.Package;
            var package = poseSource?.ActivePackage;
            if (header == null || package == null || header.roomId != room || package.roomId != room ||
                !PairingMatchesPackage(setId, jobId, package.setId, package.jobId) ||
                !PairingFrameIsCurrent(header.frameId, package.frameId, header.frameId)) return;

            int attempt = ++pairingAttempt;
            int joinGeneration = client.JoinGeneration, packageGeneration = client.RoomPackageGeneration;
            bool AcceptsFrame(string frame)
            {
                return isActiveAndEnabled && !applicationPaused && attempt == pairingAttempt &&
                    PairingScopeIsCurrent(client.IsJoined, joinGeneration, client.JoinGeneration,
                        packageGeneration, client.RoomPackageGeneration) &&
                    SameResumeSeat(server, room, player, client.ServerBaseUrl, client.RoomId, client.PlayerId) &&
                    ReferenceEquals(header, client.Package) && ReferenceEquals(package, poseSource.ActivePackage) &&
                    PairingFrameIsCurrent(header.frameId, package.frameId, frame);
            }

            StartCoroutine(locationTracker.RegisterPairing(origin, setId, jobId, capability, AcceptsFrame, registration =>
            {
                locationTracker.Configure(origin, setId, jobId, capability, restart: true);
                blockAutomaticTracking = false;
                minotaurClient.ReportTracking(HauntTracking.Lost);
                locationTracker.BeginTracking(registration, AcceptsFrame,
                    () => StoreTrackingPairing(origin, setId, jobId, capability, persistPairing: true));
            }));
        }

        public static bool PairingScopeIsCurrent(bool joined, int joinGeneration, int currentJoinGeneration,
            int packageGeneration, int currentPackageGeneration)
        {
            return joined && joinGeneration == currentJoinGeneration &&
                packageGeneration == currentPackageGeneration;
        }

        public static bool PairingMatchesPackage(string setId, string jobId, string packageSetId, string packageJobId)
        {
            return !string.IsNullOrWhiteSpace(setId) && !string.IsNullOrWhiteSpace(jobId) &&
                (string.IsNullOrEmpty(packageSetId) || packageSetId == setId) &&
                (string.IsNullOrEmpty(packageJobId) || packageJobId == jobId);
        }

        public static bool PairingFrameIsCurrent(string headerFrame, string packageFrame, string registeredFrame)
        {
            return !string.IsNullOrWhiteSpace(registeredFrame) && registeredFrame.Length <= 100 &&
                registeredFrame == headerFrame && registeredFrame == packageFrame;
        }

        private void OnTrackerRigBuilt(Camera cam)
        {
            BindTrackedCamera(cam);
        }

        private void BindTrackedCamera(Camera cam)
        {
            if (cam == null) return;
            if (ambientMixer != null)
            {
                ambientMixer.SetListener(cam.transform);
            }
            if (sweepCoach != null)
            {
                sweepCoach.SetCamera(cam);
            }
        }

        private void OnLeaveCompleted(HauntLinkState state)
        {
            if (state != HauntLinkState.Disconnected || !minotaurClient.LeftRoom) return;
            pairingAttempt++;
            locationTracker?.CancelForegroundResume();
            if (locationTracker != null && locationTracker.IsActive) locationTracker.EndTracking();
            UpdateActiveHauntVisibility(null);
            joinFallback?.Show();
        }

        private void OnServerFound(HauntServerInfo server)
        {
            if (server == null) return;
            if (autoConnectFirstDiscoveredServer && minotaurClient != null && !minotaurClient.LeftRoom && minotaurClient.Link == HauntLinkState.Disconnected)
            {
                ConnectToServer(server);
            }
        }

        private void OnServerUpdated(HauntServerInfo server)
        {
            if (server == null) return;
            if (string.IsNullOrEmpty(activeServerBaseUrl) || string.Equals(activeServerBaseUrl, server.BaseUrl, StringComparison.OrdinalIgnoreCase))
            {
                activeServerBaseUrl = server.BaseUrl;
                SyncLandmarkEditorCredentials();
            }
        }

        private void OnClientJoined(string playerId, bool rejoined)
        {
            UpdateActiveHauntVisibility(null);
            SyncLandmarkEditorCredentials();
        }

        private void OnHostChanged(MinotaurHostChangedEvent evt)
        {
            SyncLandmarkEditorCredentials();
        }

        private void OnSnapshotReceived(MinotaurView view)
        {
            UpdateActiveHauntVisibility(view);
            SyncLandmarkEditorCredentials();
        }

        private void UpdateActiveHauntVisibility(MinotaurView view)
        {
            bool hasView = view != null;
            bool isDracula = hasView && view.IsDraculaHaunt;
            bool isQueen = hasView && view.IsQueenHaunt;
            bool isTalos = hasView && view.IsTalosHaunt;
            bool isGolem = hasView && view.IsGolemHaunt;
            bool isDrowned = hasView && view.IsDrownedHaunt;
            bool isClown = hasView && view.IsClownHaunt;
            bool isWerewolf = hasView && view.IsWerewolfHaunt;
            bool isCerberus = hasView && view.IsCerberusHaunt;
            bool isFairy = hasView && view.IsFairyHaunt;
            bool isDemon = hasView && view.IsDemonHaunt;
            bool isTroll = hasView && view.IsTrollHaunt;

            // Keep shared downed-teammate revive beacons visible in every haunt.
            if (worldPresenter != null && !worldPresenter.enabled)
            {
                worldPresenter.enabled = true;
            }
            if (draculaPresenter != null) draculaPresenter.SetUiVisible(isDracula);
            if (queenPresenter != null) queenPresenter.SetUiVisible(isQueen);
            if (talosPresenter != null) talosPresenter.SetUiVisible(isTalos);
            if (golemPresenter != null) golemPresenter.SetUiVisible(isGolem);
            if (drownedPresenter != null) drownedPresenter.SetUiVisible(isDrowned);
            if (clownPresenter != null) clownPresenter.SetUiVisible(isClown);
            if (werewolfPresenter != null) werewolfPresenter.SetUiVisible(isWerewolf);
            if (cerberusPresenter != null) cerberusPresenter.SetUiVisible(isCerberus);
            if (fairyPresenter != null) fairyPresenter.SetUiVisible(isFairy);
            if (demonPresenter != null) demonPresenter.SetUiVisible(isDemon);
            if (trollPresenter != null) trollPresenter.SetUiVisible(isTroll);
            if (guardianPresenter != null) guardianPresenter.SetUiVisible(hasView && view.IsGuardianHaunt);
            if (floodPresenter != null) floodPresenter.SetUiVisible(hasView && view.IsFloodHaunt);
            if (brutePresenter != null) brutePresenter.SetUiVisible(hasView && view.IsBruteHaunt);
            if (sagePresenter != null) sagePresenter.SetUiVisible(hasView && view.IsSageHaunt);
            if (lloronaPresenter != null) lloronaPresenter.SetUiVisible(hasView && view.IsLloronaHaunt);
            if (leviathanPresenter != null) leviathanPresenter.SetUiVisible(hasView && view.IsLeviathanHaunt);
            if (hunterPresenter != null) hunterPresenter.SetUiVisible(hasView && view.IsHunterHaunt);
            if (darknessPresenter != null) darknessPresenter.SetUiVisible(hasView && view.IsDarknessHaunt);
            if (pharaohPresenter != null) pharaohPresenter.SetUiVisible(hasView && view.IsPharaohHaunt);
            if (mechPresenter != null) mechPresenter.SetUiVisible(hasView && view.IsMechHaunt);
            if (hangedPresenter != null) hangedPresenter.SetUiVisible(hasView && view.IsHangedHaunt);
            if (krakenPresenter != null) krakenPresenter.SetUiVisible(hasView && view.IsKrakenHaunt);
            if (shoggothPresenter != null) shoggothPresenter.SetUiVisible(hasView && view.IsShoggothHaunt);
            if (moultPresenter != null) moultPresenter.SetUiVisible(hasView && view.IsMoultHaunt);
            if (camazotzPresenter != null) camazotzPresenter.SetUiVisible(hasView && view.IsCamazotzHaunt);
            if (starSpawnPresenter != null) starSpawnPresenter.SetUiVisible(hasView && view.IsStarSpawnHaunt);
            if (lampPresenter != null) lampPresenter.SetUiVisible(hasView && view.IsLampHaunt);
            if (deepOnePresenter != null) deepOnePresenter.SetUiVisible(hasView && view.IsDeepOneHaunt);
            if (mimicPresenter != null) mimicPresenter.SetUiVisible(hasView && view.IsMimicHaunt);
            if (spitterPresenter != null) spitterPresenter.SetUiVisible(hasView && view.IsSpitterHaunt);
            if (crimsonJackPresenter != null) crimsonJackPresenter.SetUiVisible(hasView && view.IsCrimsonJackHaunt);
            if (scarecrowPresenter != null) scarecrowPresenter.SetUiVisible(hasView && view.IsScarecrowHaunt);
            if (hostRoundControls != null) hostRoundControls.SetUiVisible(hasView);

            // Hands-free spatial input and the game-type overlay stay active across all haunts.
            if (handsFreeController != null && !handsFreeController.enabled)
            {
                handsFreeController.enabled = true;
            }
            if (gameTypePresenter != null)
            {
                if (!gameTypePresenter.enabled) gameTypePresenter.enabled = true;
                gameTypePresenter.SetUiVisible(true);
            }
        }

        private void OnRejoinDenied()
        {
            locationTracker?.CancelForegroundResume();
        }

        private void OnRoomPackageInvalidated()
        {
            poseSource?.ClearRoomPackage();
            occlusionMeshLoader?.ApplyRoomPackageOcclusion(null);
            houseWorldRenderer?.ClearHouse();
            landmarkEditor?.ClearExplicitAlignment();
            locationTracker?.InvalidateAlignment();
            if (locationTracker != null && locationTracker.IsConfigured)
                minotaurClient.ReportTracking(HauntTracking.Lost);
        }

        private void OnRoomPackageReady(string json, MinotaurPackageHeader header, bool fromCache)
        {
            string error = null;
            if (poseSource != null && poseSource.UpdateRoomPackageFromJson(json, out error))
            {
                if (occlusionMeshLoader != null && poseSource.ActivePackage != null)
                {
                    occlusionMeshLoader.ApplyRoomPackageOcclusion(poseSource.ActivePackage);
                }
                if (landmarkEditor != null && poseSource.ActivePackage != null && !landmarkEditor.IsDirty)
                {
                    landmarkEditor.LoadPackage(poseSource.ActivePackage, out _);
                }
                houseWorldRenderer?.OnRoomPackageReady(poseSource.ActivePackage?.frameId);
            }
            else
            {
                if (occlusionMeshLoader != null)
                {
                    occlusionMeshLoader.ApplyRoomPackageOcclusion(null);
                }
                if (!string.IsNullOrEmpty(error))
                {
                    Debug.LogWarning("[HauntP3Bootstrap] RoomPackage v2 rejected: " + error);
                }
            }

            SyncLandmarkEditorCredentials();
        }

        private void SyncLandmarkEditorCredentials()
        {
            if (landmarkEditor == null || minotaurClient == null) return;

            string baseUrl = !string.IsNullOrEmpty(minotaurClient.ServerBaseUrl)
                ? minotaurClient.ServerBaseUrl
                : activeServerBaseUrl;
            string roomId = !string.IsNullOrEmpty(minotaurClient.RoomId)
                ? minotaurClient.RoomId
                : (minotaurClient.Package != null && !string.IsNullOrEmpty(minotaurClient.Package.roomId)
                    ? minotaurClient.Package.roomId
                    : poseSource?.ActivePackage?.roomId);
            string hostSecret = minotaurClient.HostSecret;

            if (!minotaurClient.IsHost ||
                string.IsNullOrEmpty(baseUrl) ||
                string.IsNullOrEmpty(roomId) ||
                string.IsNullOrEmpty(hostSecret))
            {
                return;
            }

            if (string.Equals(configuredEditorOrigin, baseUrl, StringComparison.Ordinal) &&
                string.Equals(configuredEditorRoomId, roomId, StringComparison.Ordinal) &&
                string.Equals(configuredEditorSecret, hostSecret, StringComparison.Ordinal))
            {
                return;
            }

            try
            {
                landmarkEditor.Configure(baseUrl, roomId, hostSecret, LandmarkAuthHeaderMode.HostSecret);
                configuredEditorOrigin = baseUrl;
                configuredEditorRoomId = roomId;
                configuredEditorSecret = hostSecret;
            }
            catch (Exception ex)
            {
                Debug.LogWarning("[HauntP3Bootstrap] LandmarkEditorController.Configure failed: " + ex.Message);
            }
        }

        private T GetOrAddChildComponent<T>(string childName) where T : Component
        {
            T existing = GetComponentInChildren<T>(true);
            if (existing != null) return existing;
            var child = new GameObject(childName);
            child.transform.SetParent(transform, false);
            return child.AddComponent<T>();
        }
    }
}
