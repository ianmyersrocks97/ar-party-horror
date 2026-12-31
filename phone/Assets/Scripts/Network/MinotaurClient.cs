using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using SocketIOClient;
using SocketIOClient.Newtonsoft.Json;
using SocketIOClient.Transport;
using Unity.Collections;
using UnityEngine;
using UnityEngine.Networking;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror.Haunt
{
    public enum HauntLinkState { Disconnected, Connecting, Handshaking, Joined }
    public enum HauntTracking { Tracking, Limited, Lost }

    /// <summary>Supplies the player's pose in the RoomPackage v2 frame (metres). Implemented by Lane B1+B2's spatial layer.</summary>
    public interface IRoomPoseSource
    {
        bool TryGetRoomPose(out Vector3 position, out Quaternion rotation);
    }

    // ---- wire DTOs (names match JSON keys on purpose; prefixed to avoid clashing with SocketClient.cs globals) ----
    [Serializable] public sealed class MinotaurAllStopEvent { public string triggeredBy; public string reason; public int stopGeneration; public long timestamp; }
    [Serializable] public sealed class MinotaurResumedEvent { public string resumedBy; public int stopGeneration; public long timestamp; }
    [Serializable] public sealed class MinotaurHostChangedEvent { public string previousHost; public string hostId; public bool hostResumed; public long timestamp; }
    [Serializable] public sealed class MinotaurPackageAnnouncement { public string roomId; public string frameId; public int mapRevision; public int landmarkCount; public int nodeBindingCount; }
    /// <summary>One room-wide light change, in host time, so every phone plays it from the same instant (host/src/atmosphere.ts).</summary>
    [Serializable] public sealed class AtmosphereOverride { public int id; public string effect; public float flickerIntensity; public float blackoutFactor; public double startsAtMs; public double durationMs; public int seed; }
    [Serializable] public sealed class AtmosphereMessage { public double serverTimeMs; public float roomBaseline; public float roomColorTempK; public float fogDensity; [JsonProperty("override")] public AtmosphereOverride effect; }
    [Serializable] public sealed class MinotaurForbiddenZone { public string nodeId; public long timestamp; }
    [Serializable] public sealed class MinotaurPoseError { public string code; public string message; public string sampleFrameId; public string expectedFrameId; }
    [Serializable] public sealed class MinotaurPeerPose { public string playerId; public float[] position; public float[] rotation; public string trackingState; public double timestampMs; }
    [Serializable] public sealed class MinotaurPartyPoses { public string roomId; public string frameId; public int mapRevision; public MinotaurPeerPose[] poses; public double serverTimeMs; }
    [Serializable] public sealed class MinotaurPeerHead { public string playerId; public string name; public string nodeId; public float[] position; public float[] rotation; public string trackingState; public string facePhoto; public double timestampMs; }
    [Serializable] public sealed class MinotaurPeerHeads { public string roomId; public string frameId; public int mapRevision; public MinotaurPeerHead[] heads; public double serverTimeMs; }
    [Serializable] public sealed class MinotaurStreamedMonsterPose { public string id; public string key; public string style; public int seq; public string b64; }
    [Serializable] public sealed class MinotaurMonsterPoses { public string roomId; public double serverTimeMs; public string engine; public MinotaurStreamedMonsterPose[] monsters; }
    [Serializable]
    public sealed class CaseDirectorReady
    {
        [JsonProperty("echo", NullValueHandling = NullValueHandling.Ignore)] public bool? echo;
        [JsonProperty("revision")] public int revision;
        [JsonProperty("stopGeneration")] public int stopGeneration;
        [JsonProperty("budget")] public int budget;
    }

    [Serializable]
    public sealed class MinotaurPoseUpdatePayload
    {
        [JsonProperty("frameId")] public string frameId;
        [JsonProperty("position")] public float[] position;
        [JsonProperty("rotation")] public float[] rotation;
        [JsonProperty("trackingState")] public string trackingState;
        [JsonProperty("timestampMs")] public double timestampMs;
    }

    /// <summary>Only what the pose channel needs from RoomPackage v2. The full package stays opaque JSON for Lane B1+B2.</summary>
    public sealed class MinotaurPackageHeader { public string roomId; public string frameId; public int mapRevision; public string etag; }

    /// <summary>Only the current join, announcement and frame can authorize a package response.</summary>
    public sealed class RoomPackageScope
    {
        public int Generation { get; private set; }
        public string RoomId { get; private set; }
        string expectedFrame, rejectedFrame;
        int? expectedRevision;

        public void Reset(string roomId)
        {
            RoomId = roomId;
            expectedFrame = rejectedFrame = null;
            expectedRevision = null;
            Generation++;
        }

        public bool Announce(MinotaurPackageAnnouncement next, MinotaurPackageHeader current)
        {
            if (next == null || string.IsNullOrEmpty(next.roomId) || string.IsNullOrEmpty(next.frameId)) return false;
            if (RoomId == next.roomId && expectedFrame == next.frameId && expectedRevision == next.mapRevision)
                return false;
            RoomId = next.roomId;
            expectedFrame = next.frameId;
            expectedRevision = next.mapRevision;
            rejectedFrame = null;
            if (Accepts(Generation, current)) return false;
            Generation++;
            return true;
        }

        public bool RejectPose(MinotaurPackageHeader current, string sampleFrameId, string expectedFrameId)
        {
            // The event and frame can both arrive after a newer package has loaded.
            if (current == null || (!string.IsNullOrEmpty(sampleFrameId) && current.frameId != sampleFrameId) ||
                current.frameId == expectedFrameId) return false;
            rejectedFrame = current.frameId;
            expectedFrame = expectedFrameId;
            expectedRevision = null;
            Generation++;
            return true;
        }

        public bool Accepts(int generation, MinotaurPackageHeader header)
        {
            return generation == Generation && header != null && !string.IsNullOrEmpty(RoomId) &&
                header.roomId == RoomId && !string.IsNullOrEmpty(header.frameId) && header.frameId != rejectedFrame &&
                (string.IsNullOrEmpty(expectedFrame) || header.frameId == expectedFrame) &&
                (!expectedRevision.HasValue || header.mapRevision == expectedRevision.Value);
        }
    }

    public sealed class MinotaurOffering { public string id; public string label; public string nodeId; public string state; public string carriedBy; }

    /// <summary>Slim, already-parsed view of a server snapshot frame (haunt.getSnapshot).</summary>
    public sealed class MinotaurView
    {
        public string scenarioId = "minotaur";
        public int hauntRevision;
        public bool IsDraculaHaunt => string.Equals(scenarioId, "H6-01.dracula", StringComparison.OrdinalIgnoreCase);
        public bool IsQueenHaunt => string.Equals(scenarioId, "H3-01.the-queen", StringComparison.OrdinalIgnoreCase);
        public bool IsTalosHaunt => string.Equals(scenarioId, "H10-01.talos", StringComparison.OrdinalIgnoreCase);
        public bool IsGolemHaunt => string.Equals(scenarioId, "H8-01.golem-wipe", StringComparison.OrdinalIgnoreCase);
        public bool IsDrownedHaunt => string.Equals(scenarioId, "H4-03.drowned-seal", StringComparison.OrdinalIgnoreCase);
        public bool IsClownHaunt => string.Equals(scenarioId, "H0-03.humming-clown", StringComparison.OrdinalIgnoreCase);
        public bool IsWerewolfHaunt => string.Equals(scenarioId, "H6-03.werewolf-restraint", StringComparison.OrdinalIgnoreCase);
        public bool IsCerberusHaunt => string.Equals(scenarioId, "H5-03.cerberus-gate", StringComparison.OrdinalIgnoreCase);
        public bool IsFairyHaunt => string.Equals(scenarioId, "H9-02.fairy-vote", StringComparison.OrdinalIgnoreCase);
        public bool IsDemonHaunt => string.Equals(scenarioId, "H5-01.demon-banish", StringComparison.OrdinalIgnoreCase);
        public bool IsTrollHaunt => string.Equals(scenarioId, "H9-03.troll-toll", StringComparison.OrdinalIgnoreCase);
        public bool IsGuardianHaunt => string.Equals(scenarioId, "H7-03.guardian-wakes", StringComparison.OrdinalIgnoreCase);
        public bool IsFloodHaunt => string.Equals(scenarioId, "H8-03.high-water", StringComparison.OrdinalIgnoreCase);
        public bool IsBruteHaunt => string.Equals(scenarioId, "H1-02.lay-them-to-rest", StringComparison.OrdinalIgnoreCase);
        public bool IsSageHaunt => string.Equals(scenarioId, "H9-01.name-and-wards", StringComparison.OrdinalIgnoreCase);
        public bool IsLloronaHaunt => string.Equals(scenarioId, "H4-01.seance-banish", StringComparison.OrdinalIgnoreCase);
        public bool IsLeviathanHaunt => string.Equals(scenarioId, "H7-01.three-seals", StringComparison.OrdinalIgnoreCase);
        public bool IsHunterHaunt => string.Equals(scenarioId, "H3-02.no-more-hiding", StringComparison.OrdinalIgnoreCase);
        public bool IsDarknessHaunt => string.Equals(scenarioId, "H1-01.burn-the-darkness", StringComparison.OrdinalIgnoreCase);
        public bool IsPharaohHaunt => string.Equals(scenarioId, "H8-02.pharaoh-burn", StringComparison.OrdinalIgnoreCase);
        public bool IsMechHaunt => string.Equals(scenarioId, "finale:H10-03", StringComparison.OrdinalIgnoreCase);
        public bool IsHangedHaunt => string.Equals(scenarioId, "H4-02.noose-cut", StringComparison.OrdinalIgnoreCase);
        public bool IsKrakenHaunt => string.Equals(scenarioId, "H7-02.kraken-head", StringComparison.OrdinalIgnoreCase);
        public bool IsShoggothHaunt => string.Equals(scenarioId, "H2-02.shoggoth-banish", StringComparison.OrdinalIgnoreCase);
        public bool IsStarSpawnHaunt => string.Equals(scenarioId, "H2-03.star-spawn-clock", StringComparison.OrdinalIgnoreCase);
        public bool IsLampHaunt => string.Equals(scenarioId, "H5-02.lamp-wish", StringComparison.OrdinalIgnoreCase);
        public bool IsDeepOneHaunt => string.Equals(scenarioId, "H2-01.deep-one-name", StringComparison.OrdinalIgnoreCase);
        public bool IsMimicHaunt => string.Equals(scenarioId, "H10-02.third-call", StringComparison.OrdinalIgnoreCase);
        public bool IsSpitterHaunt => string.Equals(scenarioId, "H1-03.own-mess", StringComparison.OrdinalIgnoreCase);
        public bool IsCrimsonJackHaunt => string.Equals(scenarioId, "H0-02.lay-him-right", StringComparison.OrdinalIgnoreCase);
        public bool IsScarecrowHaunt => string.Equals(scenarioId, "H0-04.dont-look-away", StringComparison.OrdinalIgnoreCase);
        public bool IsMoultHaunt => string.Equals(scenarioId, "H3-03.the-moult", StringComparison.OrdinalIgnoreCase) || string.Equals(scenarioId, "H3-03.the-moult.solo-no-traitor", StringComparison.OrdinalIgnoreCase);
        public bool IsCamazotzHaunt => string.Equals(scenarioId, "H6-02.light-ritual", StringComparison.OrdinalIgnoreCase);
        /// <summary>The per-scenario wire family: Wave 13 plus La Llorona, Leviathan, Hunter and Darkness (Wave 14). The host owns revive and sidestep.</summary>
        public bool IsWave13Haunt => IsGuardianHaunt || IsFloodHaunt || IsBruteHaunt || IsSageHaunt || IsLloronaHaunt || IsLeviathanHaunt || IsHunterHaunt || IsDarknessHaunt || IsPharaohHaunt || IsMechHaunt || IsHangedHaunt || IsKrakenHaunt || IsShoggothHaunt || IsMoultHaunt || IsCamazotzHaunt || IsStarSpawnHaunt || IsLampHaunt || IsDeepOneHaunt || IsMimicHaunt || IsSpitterHaunt || IsCrimsonJackHaunt || IsScarecrowHaunt;
        public bool IsNonMinotaurHaunt => IsDraculaHaunt || IsQueenHaunt || IsTalosHaunt || IsGolemHaunt || IsDrownedHaunt ||
            IsClownHaunt || IsWerewolfHaunt || IsCerberusHaunt || IsFairyHaunt || IsDemonHaunt || IsTrollHaunt ||
            IsWave13Haunt;
        public string phase;
        public string hostId;
        public bool hostPaused;
        public bool stopped;
        public int stopGeneration;
        public string stoppedBy;
        public string myNodeId;
        public string carryingOfferingId;
        public string channelId;          // active delivery/pickup channel (for holdAck / finishDelivery / cancel)
        public float channelProgress;
        public string trackingState = "tracking";
        public bool trackingImmune;
        public int hp;
        public bool downed;
        /// <summary>Private <c>you.stone</c> in Troll and Sage. A petrified player is distinct from a downed player.</summary>
        public bool stone;
        /// <summary>Ids of every player whose public <c>players[].stone</c> is true.</summary>
        public List<string> stonePlayerIds = new List<string>();
        public int tributesDelivered;
        public int tributesTarget;
        public List<MinotaurOffering> offerings = new List<MinotaurOffering>();
        public JObject raw;               // full snapshot for anything not mapped here
        public double receivedAt;         // phone monotonic clock, never accepted from the wire
        /// <summary>The client's <see cref="MinotaurClient.JoinGeneration"/> when this snapshot arrived. Private per-viewer data (e.g. the Demon whisper) is only valid while this still equals the client's current generation.</summary>
        public int joinGeneration;
    }

    /// <summary>Generation and local safety latch for one joined connection. The host can replace the whole run in the lobby.</summary>
    public sealed class HauntStopState
    {
        public int Generation { get; private set; }
        public bool Confirmed { get; private set; }
        public bool Stopped => Confirmed || pendingId != null;
        string pendingId;

        public void Reset()
        {
            Generation = 0;
            Confirmed = false;
            pendingId = null;
        }

        public void Request(string commandId) { pendingId = commandId; }

        public bool Reject(string commandId)
        {
            if (pendingId == null || pendingId != commandId) return false;
            pendingId = null;
            return true;
        }

        public bool ApplyEvent(int generation, bool stopped)
        {
            if (generation < Generation) return false;
            Generation = generation;
            Confirmed = stopped;
            pendingId = null;
            return true;
        }

        public bool ApplySnapshot(MinotaurView prior, MinotaurView next, out bool replaced)
        {
            replaced = false;
            if (next == null || next.stopGeneration < 0) return false;
            if (prior != null)
            {
                if (next.hauntRevision < prior.hauntRevision) return false;
                // Older hosts have no revision. A different scenario still identifies a new engine.
                replaced = next.hauntRevision > prior.hauntRevision ||
                    (next.hauntRevision == 0 && !string.Equals(prior.scenarioId, next.scenarioId, StringComparison.OrdinalIgnoreCase));
            }
            if (!replaced && next.stopGeneration < Generation) return false;
            if (replaced || next.stopped || next.stopGeneration > Generation) pendingId = null;
            Generation = next.stopGeneration;
            Confirmed = next.stopped;
            return true;
        }
    }

    /// <summary>
    /// Native Minotaur client for the unified HAUNT LAN server (host/src/unified-haunt.ts).
    ///  - Socket.IO: ONE game event "frame" carrying a JSON string (&lt;= 4096 bytes), plus "poseUpdate" (object) for the
    ///    room-space pose channel. Server events: frame, unifiedAllStop, unifiedResumed, unifiedHostChanged,
    ///    roomPackageUpdated, partyPoses, poseError, forbiddenZoneWarning.
    ///  - The FIRST frame on every connection is {"type":"rejoin",playerId,secret} when a seat is saved (server enforces expiry),
    ///    else {"type":"join","name"}; nothing else is sent before the server answers {"type":"joined"}.
    ///  - RoomPackage v2 never rides the 4 KB frame: it is fetched via HTTP GET /api/rooms/:id/package with ETag.
    /// </summary>
    public sealed class MinotaurClient : MonoBehaviour
    {
        // Server constants (unified-haunt.ts)
        public const int MaxFrameBytes = 4096;
        public const long RejoinTtlMs = 10 * 60 * 1000;
        public const string DefaultTributeDoorNodeId = "tribute-door"; // gameplay-dev/minotaur/haunt.js round.doorNodeId

        static readonly HashSet<string> TrackingAllowed = new HashSet<string> { "caseAnswer", "nightReady", "nightKid", "nightSkip", "nightNext", "ghostAct", "setLook", "micStatus", "allStop", "cancel", "cancelRevive", "cancelThaw", "trackingState", "resume" };
        static readonly HashSet<string> HostPausedAllowed = new HashSet<string> { "allStop", "cancel", "cancelRevive", "cancelThaw", "trackingState" };
        static readonly HashSet<string> StoppedAllowed = new HashSet<string> { "allStop", "cancel", "trackingState", "resume" };

        [Header("Connection")]
        [SerializeField] string playerName = "Player";
        [SerializeField] string tributeDoorNodeId = DefaultTributeDoorNodeId;
        [SerializeField] float connectTimeoutSeconds = 12f;
        [SerializeField, Tooltip("After a denied rejoin (expired/unknown seat) join as a fresh player.")] bool joinFreshWhenRejoinDenied = true;

        [Header("Tracking")]
        [SerializeField, Tooltip("Read ARSession.state / notTrackingReason and report trackingState on every change.")] bool reportArTracking = true;
        [SerializeField] float trackingRecoverDebounceSeconds = 0.3f;

        [Header("Pose channel")]
        [SerializeField] float poseIntervalSeconds = 0.1f;
        [SerializeField] float poseHeartbeatSeconds = 1f;
        [SerializeField] float poseMinMoveMeters = 0.02f;
        [SerializeField] float poseMinTurnDegrees = 1f;

        [Header("Hands-free motion telemetry")]
        [SerializeField] float motionReportIntervalSeconds = 0.2f;

        // ---- events (main thread) ----
        public event Action<HauntLinkState> LinkStateChanged;
        public event Action<string, bool> Joined;                       // playerId, rejoined
        public event Action<MinotaurView> SnapshotReceived;
        internal event Action<string, string> ActionSent;
        public event Action<string, string> ServerError;                // code, message
        /// <summary>Same errors with the echoed <c>commandId</c> of the command that failed (null for pre-validation errors: BAD_COMMAND, BAD_MESSAGE, join errors). Lets a caller match an error to ITS outstanding command.</summary>
        public event Action<string, string, string> ServerErrorWithCommand; // code, message, commandId
        public event Action RejoinDenied;
        public event Action<MinotaurAllStopEvent> AllStopped;
        public event Action<MinotaurResumedEvent> Resumed;
        public event Action<MinotaurHostChangedEvent> HostChanged;
        public event Action<MinotaurForbiddenZone> ForbiddenZoneWarning;
        public event Action<MinotaurPartyPoses> PartyPosesReceived;
        public event Action<MinotaurPeerHeads> PeerHeadsReceived;
        public event Action<MinotaurMonsterPoses> MonsterPosesReceived;
        public event Action<HiveGorePacket> GoreReceived;
        internal void SendGore(HiveGorePacket packet)
        {
            if(_socket!=null && IsCurrentSession(_view) && !ActionsPaused)
                _socket.Emit("gore_trigger",packet);
        }
        public event Action<AtmosphereMessage> AtmosphereReceived;
        public event Action<string> HiveMutationReceived;
        public event Action<string, MinotaurPackageHeader, bool> RoomPackageReady; // json, header, fromCache(304)
        public event Action<string> RoomPackageFailed;
        /// <summary>The accepted package was cleared or its authoritative scope changed.</summary>
        public event Action RoomPackageInvalidated;
        public event Action<bool, string> ActionsPausedChanged;         // paused, reason

        // ---- state ----
        SocketIOUnity _socket;
        int _socketGeneration;
        string _baseUrl;
        string _wsPath = "/socket.io";
        bool _wantConnection;
        public bool LeftRoom { get; private set; }
        float _leaveDeadline;
        float _connectStartedAt;
        float _nextRetryAt;
        float _retryDelay = 1f;
        float _pausedAt = -1f;

        HauntLinkState _link = HauntLinkState.Disconnected;
        SeatStore.Seat _seat;       // persisted (roomId, playerId, secret, hostSecret)
        bool _seatDirty;
        float _nextSeatSave;

        string _playerId;
        string _roomId;
        bool _isHost;
        readonly HauntStopState _stop = new HauntStopState();
        long _cmdSeq;
        readonly string _cmdPrefix = Guid.NewGuid().ToString("N").Substring(0, 8);
        MinotaurView _view;
        int _joinGeneration;

        HauntTracking _localTracking = HauntTracking.Tracking;
        HauntTracking _reportedTracking = HauntTracking.Tracking;
        float _trackingLostAt = -1f;
        float _trackingRecoverCandidateAt = -1f;
        float _lastReconcileAt = -999f;
        bool _arSeen;

        IRoomPoseSource _poseSource;
        MinotaurPackageHeader _package;
        string _packageJson;
        bool _fetching;
        readonly RoomPackageScope _packageScope = new RoomPackageScope();
        UnityWebRequest _packageRequest;
        bool _requestFreshPackage;
        float _packageRetryAt = float.PositiveInfinity;
        const float PackageRetrySeconds = 5f;
        float _nextPoseAt;
        float _lastPoseSentAt = -999f;
        float _nextMotionReportAt;
        Vector3 _lastPosePos;
        Quaternion _lastPoseRot = Quaternion.identity;

        string _lastPausedReason = "";

        // ---- public surface ----
        public HauntLinkState Link => _link;
        public bool IsJoined => _link == HauntLinkState.Joined;
        public string PlayerId => _playerId;
        public string RoomId => _roomId;
        public string ServerBaseUrl => _baseUrl;
        public bool IsHost => _isHost;
        /// <summary>Same value the server sends as x-haunt-host-secret for host-only HTTP edits (empty if not host).</summary>
        public string HostSecret => _seat != null ? _seat.hostSecret : null;
        public bool HasSavedSeat => _seat != null && !string.IsNullOrEmpty(_seat.secret);
        public int StopGeneration => _stop.Generation;
        public bool Stopped => _stop.Stopped;
        public bool HostPaused => _view != null && _view.hostPaused;
        public MinotaurView View => _view;
        /// <summary>Bumped on connect, join, haunt replacement and disposal. A private view is trusted only in its joined session.</summary>
        public int JoinGeneration => _joinGeneration;
        /// <summary>True when <paramref name="v"/> came from the current joined session.</summary>
        public bool IsCurrentSession(MinotaurView v) { return v != null && _link == HauntLinkState.Joined && v.joinGeneration == _joinGeneration; }
        public MinotaurPackageHeader Package => _package;
        public string PackageJson => _packageJson;
        public int RoomPackageGeneration => _packageScope.Generation;
        public string TributeDoorNodeId => tributeDoorNodeId;

        bool RoomAligned => !(_poseSource is RoomLocationPoseSource source) ||
            (source != null && source.AllowsGameplay(_package));
        public HauntTracking LocalTracking => RoomAligned ? _localTracking : HauntTracking.Lost;
        /// <summary>Server anti-cheat: tracking is lost AND the immunity delay has elapsed (server-authoritative).</summary>
        public bool TrackingImmune => _view != null && _view.trackingImmune;
        /// <summary>Tracking lost locally but the server's immunity delay has not fired yet (you can still be hit).</summary>
        public bool TrackingImmunityPending => ActionsPausedForTracking && !TrackingImmune;
        public float SecondsSinceTrackingLost => _trackingLostAt < 0f ? 0f : Time.realtimeSinceStartup - _trackingLostAt;
        public bool ActionsPausedForTracking => LocalTracking != HauntTracking.Tracking;
        public bool ActionsPaused => ActionsPausedForTracking || HostPaused || Stopped;
        public string PauseReason => ActionsPausedForTracking ? "TRACKING PAUSED" : HostPaused ? "HOST PAUSED" : Stopped ? "ALL-STOP" : "";

        public void SetPoseSource(IRoomPoseSource source) { _poseSource = source; }
        public void SetPlayerName(string name) { if (!string.IsNullOrWhiteSpace(name)) playerName = name.Trim(); }

        /// <summary>For AR layers that already own tracking truth: pass it in instead of polling ARSession.</summary>
        public void ReportTracking(HauntTracking state) { ApplyLocalTracking(state, true); }

        // =================================================================== connection

        public void Connect(HauntServerInfo server)
        {
            if (server == null) return;
            string path = string.IsNullOrEmpty(server.WsPath) ? "/socket.io" : server.WsPath.TrimEnd('/');
            Connect(server.BaseUrl, path);
        }

        public void Connect(string baseUrl, string wsPath = "/socket.io")
        {
            if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) || (uri.Scheme != "http" && uri.Scheme != "https") || string.IsNullOrEmpty(uri.Host))
            {
                Debug.LogWarning("[MinotaurClient] rejected server url: " + baseUrl);
                return;
            }
            string normalized = uri.GetLeftPart(UriPartial.Authority);
            bool changed = normalized != _baseUrl || wsPath != _wsPath;
            _baseUrl = normalized;
            _wsPath = wsPath;
            LeftRoom = false;
            _leaveDeadline = 0f;
            _wantConnection = true;
            if (_seat == null) _seat = SeatStore.Load();
            if (_seat != null && SeatStore.Expired(_seat)) { SeatStore.Clear(); _seat = null; }
            if (changed && _socket != null) DisposeSocket();
            if (_link == HauntLinkState.Disconnected) OpenSocket();
        }

        // The server closes this socket once it has retired its seat. Give it a short
        // window to receive the event, then also allow leaving an unreachable host.
        public void LeaveRoom()
        {
            if (LeftRoom) return;
            LeftRoom = true;
            _wantConnection = false;
            if (_socket != null && IsJoined)
            {
                _leaveDeadline = Time.realtimeSinceStartup + 1.5f;
                try { _socket.Emit("unifiedLeave", new { }); return; }
                catch (Exception) { /* Already offline. Finish locally. */ }
            }
            Disconnect(true);
        }

        /// <summary>Drop the socket. forgetSeat=true also wipes the saved rejoin credentials (leave for good).</summary>
        public void Disconnect(bool forgetSeat = false)
        {
            _wantConnection = false;
            _leaveDeadline = 0f;
            bool alreadyOffline = _link == HauntLinkState.Disconnected;
            if (forgetSeat)
            {
                SeatStore.Clear();
                _seat = null;
                _isHost = false;
                _roomId = _playerId = null;
                _stop.Reset();
            }
            else PersistSeat();
            DisposeSocket();
            if (alreadyOffline && LeftRoom) LinkStateChanged?.Invoke(HauntLinkState.Disconnected);
        }

        void OpenSocket()
        {
            if (_socket != null || string.IsNullOrEmpty(_baseUrl)) return;
            int gen = ++_socketGeneration;
            _socket = new SocketIOUnity(new Uri(_baseUrl), new SocketIOOptions
            {
                Transport = TransportProtocol.WebSocket,
                Path = _wsPath,
                Reconnection = false, // single reconnection authority = Update() below, so every connect re-handshakes with rejoin
            });
            _socket.JsonSerializer = new NewtonsoftJsonSerializer();

            _socket.OnConnected += (s, e) => UnityThread.executeInUpdate(() => OnSocketConnected(gen));
            _socket.OnDisconnected += (s, reason) => UnityThread.executeInUpdate(() => OnSocketDisconnected(gen, reason));
            _socket.OnError += (s, err) => UnityThread.executeInUpdate(() => OnSocketError(gen, err));

            _socket.OnUnityThread("frame", r => { if (gen == _socketGeneration) HandleFrame(SafeString(r)); });
            _socket.OnUnityThread("unifiedAllStop", r => { if (gen == _socketGeneration) HandleAllStop(SafeGet<MinotaurAllStopEvent>(r)); });
            _socket.OnUnityThread("unifiedResumed", r => { if (gen == _socketGeneration) HandleResumed(SafeGet<MinotaurResumedEvent>(r)); });
            _socket.OnUnityThread("unifiedHostChanged", r => { if (gen == _socketGeneration) HandleHostChanged(SafeGet<MinotaurHostChangedEvent>(r)); });
            _socket.OnUnityThread("roomPackageUpdated", r => { if (gen == _socketGeneration) HandlePackageAnnounced(SafeGet<MinotaurPackageAnnouncement>(r)); });
            _socket.OnUnityThread("partyPoses", r => { if (gen == _socketGeneration) { var p = SafeGet<MinotaurPartyPoses>(r); if (p != null) PartyPosesReceived?.Invoke(p); } });
            _socket.OnUnityThread("peerHeads", r => { if (gen == _socketGeneration) { var h = SafeGet<MinotaurPeerHeads>(r); if (h != null) PeerHeadsReceived?.Invoke(h); } });
            _socket.OnUnityThread("monsterPoses", r => { if (gen == _socketGeneration) { var mp = SafeGet<MinotaurMonsterPoses>(r); if (mp != null) { MonsterPoseStream.Ingest(mp); MonsterPosesReceived?.Invoke(mp); } } });
            _socket.OnUnityThread("gore_trigger", r => { if(gen==_socketGeneration && !ActionsPaused)
                GoreReceived?.Invoke(SafeGet<HiveGorePacket>(r)); });
            _socket.OnUnityThread("atmosphere", r => { if (gen == _socketGeneration) { var a = SafeGet<AtmosphereMessage>(r); if (a != null) AtmosphereReceived?.Invoke(a); } });
            _socket.OnUnityThread("hiveMutationPatch", r =>
            {
                if (gen != _socketGeneration) return;
                string json = SafeString(r);
                if (string.IsNullOrEmpty(json))
                {
                    var tok = SafeGet<JToken>(r);
                    if (tok != null) json = tok.ToString(Formatting.None);
                }
                if (!string.IsNullOrEmpty(json)) HiveMutationReceived?.Invoke(json);
            });
            _socket.OnUnityThread("forbiddenZoneWarning", r => { if (gen == _socketGeneration) { var f = SafeGet<MinotaurForbiddenZone>(r); if (f != null) ForbiddenZoneWarning?.Invoke(f); } });
            _socket.OnUnityThread("poseError", r =>
            {
                if (gen != _socketGeneration) return;
                var e = SafeGet<MinotaurPoseError>(r);
                if (e == null) return;
                if (e.code == "FRAME_MISMATCH") HandlePackageFrameMismatch(e.sampleFrameId, e.expectedFrameId);
                ServerError?.Invoke(e.code, e.message);
            });

            SetLink(HauntLinkState.Connecting);
            _connectStartedAt = Time.realtimeSinceStartup;
            _socket.Connect();
        }

        void DisposeSocket()
        {
            _socketGeneration++;
            _joinGeneration++;
            _view = null; // a cached snapshot must never outlive its socket (restarted hosts reuse seat ids)
            MonsterPoseStream.Clear();
            var old = _socket;
            _socket = null;
            ResetPackageScope(null);
            SetLink(HauntLinkState.Disconnected);
            if (old == null) return;
            try { old.Disconnect(); } catch (Exception e) { Debug.LogWarning("[MinotaurClient] disconnect: " + e.Message); }
            try { old.Dispose(); } catch (Exception e) { Debug.LogWarning("[MinotaurClient] dispose: " + e.Message); }
        }

        void OnSocketConnected(int gen)
        {
            if (gen != _socketGeneration) return;
            _retryDelay = 1f;
            _joinGeneration++;
            _view = null;
            SetLink(HauntLinkState.Handshaking);

            // FIRST frame: rejoin if we hold a live seat, else join. Never anything else before "joined".
            if (HasSavedSeat && !SeatStore.Expired(_seat))
            {
                var f = new JObject { ["type"] = "rejoin", ["playerId"] = _seat.playerId, ["secret"] = _seat.secret };
                EmitRaw(f.ToString(Formatting.None));
            }
            else
            {
                var f = new JObject { ["type"] = "join" };
                string n = SanitizeName(playerName);
                if (n.Length > 0) f["name"] = n;
                EmitRaw(f.ToString(Formatting.None));
            }
        }

        void OnSocketDisconnected(int gen, string reason)
        {
            if (gen != _socketGeneration) return;
            if (LeftRoom) { Disconnect(true); return; }
            PersistSeat(force: true); // server's 10 min seat TTL starts now
            DisposeSocket();
            ScheduleRetry();
        }

        void OnSocketError(int gen, string error)
        {
            if (gen != _socketGeneration) return;
            Debug.LogWarning("[MinotaurClient] socket error: " + error);
            if (_link == HauntLinkState.Connecting) { DisposeSocket(); ScheduleRetry(); }
        }

        void ScheduleRetry()
        {
            if (!_wantConnection) return;
            _nextRetryAt = Time.realtimeSinceStartup + _retryDelay;
            _retryDelay = Mathf.Min(8f, _retryDelay * 2f);
        }

        void SetLink(HauntLinkState s)
        {
            if (_link == s) return;
            _link = s;
            LinkStateChanged?.Invoke(s);
            NotifyPausedIfChanged();
        }

        // =================================================================== receive

        void HandleFrame(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            JObject o;
            try { o = JObject.Parse(text); }
            catch { return; }
            string type = (string)o["type"];
            switch (type)
            {
                case "snapshot": HandleSnapshot(o); break;
                case "joined": HandleJoinedFrame(o); break;
                case "error": HandleErrorFrame(o); break;
                case "command-replayed": break; // idempotent duplicate; nothing to do
            }
        }

        void HandleJoinedFrame(JObject o)
        {
            string pid = (string)o["playerId"];
            string secret = (string)o["secret"];
            bool isHost = o.Value<bool?>("isHost") ?? false;
            bool rejoined = o.Value<bool?>("rejoined") ?? false;
            if (string.IsNullOrEmpty(pid) || string.IsNullOrEmpty(secret)) return;
            _roomId = (string)o["roomId"];
            _playerId = pid;
            _isHost = isHost;

            _seat = new SeatStore.Seat
            {
                roomId = _roomId, playerId = pid, secret = secret,
                hostSecret = isHost ? secret : "", // host HTTP edits authenticate with the host seat's secret
                serverUrl = _baseUrl, lastAliveMs = SeatStore.NowMs(),
            };
            PersistSeat(force: true);

            _joinGeneration++;
            _view = null;
            _stop.Reset();
            ResetPackageScope(_roomId);
            SetLink(HauntLinkState.Joined);
            // peerHeads carries every pose, so ask the host to stop sending partyPoses as well. Older hosts ignore this.
            // A JObject, not an anonymous type: IL2CPP stripping can empty those.
            _socket?.Emit("clientCaps", new JObject { ["peerHeadsOnly"] = true });
            Joined?.Invoke(pid, rejoined);
            QueuePackageFetch();
        }

        void HandleErrorFrame(JObject o)
        {
            string code = (string)o["code"] ?? "ERROR";
            string message = (string)o["message"] ?? "";
            if (code == "REJOIN_DENIED")
            {
                SeatStore.Clear();
                _seat = null;
                _isHost = false;
                RejoinDenied?.Invoke();
                // Server drops the socket after this; with no seat saved the next handshake is a fresh join.
                if (!joinFreshWhenRejoinDenied) _wantConnection = false;
                _retryDelay = 0.25f;
            }
            else if (code == "SERVER_FULL" || code == "BAD_JOIN")
            {
                _retryDelay = 5f;
            }
            else if (code == "FRAME_MISMATCH")
            {
                HandlePackageFrameMismatch(SafeStringToken(o["sampleFrameId"]), SafeStringToken(o["expectedFrameId"]));
            }
            string errCommandId = o["commandId"] != null && o["commandId"].Type == JTokenType.String ? (string)o["commandId"] : null;
            if (_stop.Reject(errCommandId)) NotifyPausedIfChanged();
            ServerError?.Invoke(code, message);
            ServerErrorWithCommand?.Invoke(code, message, string.IsNullOrEmpty(errCommandId) ? null : errCommandId);
        }

        static string SafeStringToken(JToken tok)
        {
            return tok != null && tok.Type == JTokenType.String ? (string)tok : null;
        }

        static bool IsBoolTrue(JToken t)
        {
            return t is JValue jv && jv.Type == JTokenType.Boolean && (bool)jv.Value;
        }

        public static MinotaurView ParseSnapshot(JObject o, int joinGeneration, int currentStopGeneration)
        {
            if (o == null) return null;
            var v = new MinotaurView { raw = o, joinGeneration = joinGeneration, hauntRevision = o.Value<int?>("hauntRevision") ?? 0 };
            string sid = SafeStringToken(o["scenarioId"]);
            if (string.IsNullOrEmpty(sid)) sid = SafeStringToken(o.SelectToken("haunt.scenarioId"));
            if (string.IsNullOrEmpty(sid)) sid = SafeStringToken(o.SelectToken("round.scenarioId"));
            v.scenarioId = string.IsNullOrEmpty(sid) ? "minotaur" : sid;
            v.stopped = o.SelectToken("stop.stopped")?.Value<bool>() ?? false;
            v.stopGeneration = o.SelectToken("stop.generation")?.Value<int>() ?? o.Value<int?>("stopGeneration") ?? currentStopGeneration;
            v.stoppedBy = (string)o.SelectToken("stop.stoppedBy");
            v.phase = (string)o.SelectToken("haunt.phase");
            v.hostId = (string)o.SelectToken("haunt.host");
            v.hostPaused = o.SelectToken("haunt.hostPaused")?.Value<bool>() ?? false;
            v.tributesDelivered = o.SelectToken("haunt.tributesDelivered")?.Value<int>() ?? 0;
            v.tributesTarget = o.SelectToken("haunt.tributesTarget")?.Value<int>() ?? 0;
            var you = o["you"] as JObject;
            if (you != null)
            {
                v.myNodeId = (string)you["nodeId"];
                v.carryingOfferingId = (string)you["carryingOfferingId"];
                v.trackingState = (string)you["trackingState"] ?? "tracking";
                v.trackingImmune = you.Value<bool?>("trackingImmune") ?? false;
                v.hp = you.Value<int?>("hp") ?? 0;
                v.downed = you.Value<bool?>("downed") ?? false;
                v.stone = IsBoolTrue(you["stone"]);
                var ch = you["channel"] as JObject;
                if (ch != null) { v.channelId = (string)ch["id"]; v.channelProgress = ch.Value<float?>("progress") ?? 0f; }
            }
            if (o["players"] is JArray stonePlayers)
            {
                foreach (var sp in stonePlayers)
                {
                    string spId = SafeStringToken(sp["id"]);
                    if (!string.IsNullOrEmpty(spId) && IsBoolTrue(sp["stone"]) && !v.stonePlayerIds.Contains(spId)) v.stonePlayerIds.Add(spId);
                }
            }
            if (o["offerings"] is JArray offs)
            {
                foreach (var t in offs)
                    v.offerings.Add(new MinotaurOffering
                    {
                        id = (string)t["id"], label = (string)t["label"], nodeId = (string)t["nodeId"],
                        state = (string)t["state"], carriedBy = (string)t["carriedBy"],
                    });
            }

            v.stopped |= v.phase == "STOPPED";
            return v;
        }

        void HandleSnapshot(JObject o)
        {
            if (!IsJoined) return;
            string viewer = SafeStringToken(o.SelectToken("you.id"));
            if (!string.IsNullOrEmpty(viewer) && viewer != _playerId) return;
            var v = ParseSnapshot(o, _joinGeneration, StopGeneration);
            if (!_stop.ApplySnapshot(_view, v, out bool replaced)) return;
            if (replaced)
            {
                v.joinGeneration = ++_joinGeneration;
                _lastPoseSentAt = -999f;
            }
            v.receivedAt = Time.realtimeSinceStartupAsDouble;
            _view = v;
            ReconcileTracking(v);
            if (!string.IsNullOrEmpty(v.hostId)) _isHost = v.hostId == _playerId;
            if (_isHost && _seat != null && !string.IsNullOrEmpty(_seat.secret) && _seat.hostSecret != _seat.secret) { _seat.hostSecret = _seat.secret; _seatDirty = true; }
            SnapshotReceived?.Invoke(v);
            NotifyPausedIfChanged();
        }

        void HandleAllStop(MinotaurAllStopEvent e)
        {
            if (e == null || !_stop.ApplyEvent(e.stopGeneration, true)) return;
            if (_view != null) _view.stopped = true;
            AllStopped?.Invoke(e);
            NotifyPausedIfChanged();
        }

        void HandleResumed(MinotaurResumedEvent e)
        {
            if (e == null || !_stop.ApplyEvent(e.stopGeneration, false)) return;
            if (_view != null) _view.stopped = false;
            Resumed?.Invoke(e);
            NotifyPausedIfChanged();
        }

        void HandleHostChanged(MinotaurHostChangedEvent e)
        {
            if (e == null) return;
            _isHost = e.hostId == _playerId;
            if (_isHost && _seat != null) { _seat.hostSecret = _seat.secret; _seatDirty = true; }
            HostChanged?.Invoke(e);
        }

        void HandlePackageAnnounced(MinotaurPackageAnnouncement a)
        {
            if (!IsJoined || a == null || string.IsNullOrEmpty(a.roomId) || string.IsNullOrEmpty(a.frameId)) return;
            if (!_packageScope.Announce(a, _package))
            {
                if (_package == null && !_fetching) QueuePackageFetch();
                return;
            }

            InvalidatePackage();
            QueuePackageFetch();
        }

        static string SafeString(SocketIOResponse r)
        {
            try { return r.GetValue<string>(); } catch { return null; }
        }

        static T SafeGet<T>(SocketIOResponse r) where T : class
        {
            try { return r.GetValue<T>(); } catch (Exception e) { Debug.LogWarning("[MinotaurClient] bad payload: " + e.Message); return null; }
        }

        // =================================================================== send

        void EmitRaw(string json)
        {
            if (_socket == null) return;
            if (System.Text.Encoding.UTF8.GetByteCount(json) > MaxFrameBytes) { Debug.LogError("[MinotaurClient] frame over 4096 bytes dropped"); return; }
            _socket.Emit("frame", json);
        }

        string NextCommandId() { return _cmdPrefix + "-" + (++_cmdSeq).ToString(); }

        /// <summary>
        /// Single outgoing gate for gameplay commands. Mirrors the server's TRACKING_ALLOWED / HOST_PAUSED_ALLOWED sets so a
        /// tracking-lost phone does not even try to move, but ALL-STOP / cancel / trackingState always go through.
        /// </summary>
        public static bool TrackingAllows(string type, HauntTracking tracking) =>
            tracking == HauntTracking.Tracking || TrackingAllowed.Contains(type);

        public bool TrySend(string type, out string blockedReason, Action<JObject> extra = null)
        {
            blockedReason = null;
            if (_link != HauntLinkState.Joined) { blockedReason = "NOT_JOINED"; return false; }
            bool counter = type == "shopBuy" && IsCurrentSession(_view) && BreatherShopLogic.IsBreatherPhase(_view.phase);
            if (!counter && !TrackingAllows(type, LocalTracking)) { blockedReason = "TRACKING_PAUSED"; return false; }
            if (HostPaused && !HostPausedAllowed.Contains(type)) { blockedReason = "HOST_PAUSED"; return false; }
            if (Stopped && !StoppedAllowed.Contains(type)) { blockedReason = "ALL_STOP"; return false; }
            var o = new JObject { ["type"] = type, ["commandId"] = NextCommandId(), ["stopGeneration"] = StopGeneration };
            extra?.Invoke(o);
            if (type == "trackingState" && !RoomAligned) o["state"] = "lost";
            EmitRaw(o.ToString(Formatting.None));
            ActionSent?.Invoke(type, o["targetId"]?.Type == JTokenType.String ? (string)o["targetId"] : null);
            return true;
        }

        bool Send(string type, Action<JObject> extra = null)
        {
            if (TrySend(type, out var why, extra)) return true;
            if (why != "NOT_JOINED") Debug.Log("[MinotaurClient] " + type + " blocked locally: " + why);
            return false;
        }

        // ---- movement / interaction ----
        public bool Move(string toNodeId) { return Send("move", o => o["toNodeId"] = toNodeId); }
        /// <summary>Interact with a node = walk the graph there (server resolves reachability).</summary>
        public bool InteractNode(string nodeId) { return Move(nodeId); }
        public bool Cancel(string channelId) { return Send("cancel", o => o["channelId"] = channelId); }
        public bool HoldAck(string channelId) { return Send("holdAck", o => o["channelId"] = channelId); }
        public bool FinishDelivery(string channelId) { return Send("finishDelivery", o => o["channelId"] = channelId); }

        // ---- offerings ----
        public bool PickupOffering(string offeringId) { return Send("pickup", o => o["offeringId"] = offeringId); }
        public bool DeliverOffering(string offeringId) { return Send("deliver", o => o["offeringId"] = offeringId); }

        /// <summary>Tribute door: walk to the door node first, then deliver the carried offering (needs a witness server-side).</summary>
        public bool InteractTributeDoor()
        {
            var v = _view;
            if (v == null) return false;
            if (v.myNodeId != tributeDoorNodeId) return Move(tributeDoorNodeId);
            if (string.IsNullOrEmpty(v.carryingOfferingId)) return false;
            return DeliverOffering(v.carryingOfferingId);
        }

        // ---- haunt flow ----
        public bool Begin() { return Send("begin"); }
        public bool StartRound() { return Send("start"); }
        public bool PickThread() { return Send("pickThread"); }
        public bool LayThread() { return Send("layThread"); }
        public bool Sidestep() { return Send("sidestep"); }
        public bool HitMinotaur(int amount) { return Send("hitMinotaur", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }
        public bool Strike(string targetId) { return Send("strike", o => o["targetId"] = targetId); }
        public bool Revive(string targetId) { return Send("revive", o => o["targetId"] = targetId); }

        /// <summary>Emits a server <c>cancelRevive</c> command (allowed under tracking loss and host pause; ALL-STOP clears revives server-side) and returns its commandId (or null if blocked).</summary>
        public string SendCancelRevive()
        {
            string cmdId = null;
            if (!Send("cancelRevive", o => { cmdId = (string)o["commandId"]; })) return null;
            return cmdId;
        }

        // ---- breather shop & loadout ----
        public bool SelectProfession(string professionId)
        {
            if (string.IsNullOrEmpty(professionId)) return false;
            return Send("selectProfession", o => o["professionId"] = professionId);
        }

        /// <summary>The player card everyone sees. head 1..67, belief-1..26, profession-1..105; skin and hair only for hosts that know them (lookVersion 2).</summary>
        public bool SetLook(int head, string beliefId, string professionId, int? tone = null, int? hair = null, int? hairColor = null, string starter = null) =>
            Send("setLook", o =>
            {
                o["head"] = head; o["belief"] = beliefId; o["profession"] = professionId;
                if (tone != null) o["tone"] = tone;
                if (hair != null) o["hair"] = hair;
                if (hairColor != null) o["hairColor"] = hairColor;
                if (starter != null) o["starter"] = starter;
            });

        // ---- the bag (hosts with bagVersion 1) ----
        /// <summary>type is bagHold ("none" puts away), bagUse, bagOpen (a box), bagTake or bagDrop; bagSay, bagJob and bagSos have no item. Returns why it was not sent, or null.</summary>
        public string Bag(string type, string itemId, string targetId = null, Action<string> sentAs = null)
        {
            TrySend(type, out string why, o =>
            {
                if (itemId != null) o["itemId"] = itemId;
                if (!string.IsNullOrEmpty(targetId)) o["targetId"] = targetId;
                sentAs?.Invoke((string)o["commandId"]);
            });
            return why;
        }

        /// <summary>A command of the night (hosts with night.version 1), sent with the fields given. Returns why it was not sent, or null.</summary>
        public string Night(string type, Action<string> sentAs, params (string name, JToken value)[] fields)
        {
            TrySend(type, out string why, o =>
            {
                foreach (var field in fields) if (field.value != null) o[field.name] = field.value;
                sentAs?.Invoke((string)o["commandId"]);
            });
            return why;
        }

        /// <summary>This phone's own picture of its card, for the TV. Fire and forget: the snapshot shows when the host has it.</summary>
        public void SendLookPhoto(byte[] png)
        {
            if (png != null && _seat != null && !string.IsNullOrEmpty(_seat.secret) && isActiveAndEnabled) StartCoroutine(PostLookPhoto(png));
        }

        /// <summary>Aligned selfie face JPEG for linked-phone 3D head painting (LAN-only, RAM-only on host).</summary>
        public void SendFacePhoto(byte[] jpg, Action<bool> done = null)
        {
            if (jpg != null && _seat != null && !string.IsNullOrEmpty(_seat.secret) && isActiveAndEnabled) StartCoroutine(PostFacePhoto(jpg, done));
            else done?.Invoke(false);
        }

        public void DeleteFacePhoto(Action<bool> done = null)
        {
            if (_seat != null && !string.IsNullOrEmpty(_seat.secret) && isActiveAndEnabled) StartCoroutine(DeleteFacePhotoRequest(done));
            else done?.Invoke(false);
        }

        public void FetchFacePhoto(string id, Action<Texture2D> done)
        {
            if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(_baseUrl) || _seat == null || string.IsNullOrEmpty(_seat.secret) || !isActiveAndEnabled) { done?.Invoke(null); return; }
            StartCoroutine(GetFacePhoto(id, done));
        }

        /// <summary>The floor this phone walked, in the room frame of the doorway, and what it saw there. Answers the new frame id, or null, the reason, and whether the room is just too small.</summary>
        public void SendRoomScan(Vector2 min, Vector2 max, IEnumerable<Vector2> path, JObject space, Action<string, string, bool> done) =>
            SendRoomScan(min, max, path, space, done, null);

        public void SendRoomScan(Vector2 min, Vector2 max, IEnumerable<Vector2> path, JObject space, Action<string, string, bool> done, JObject house)
        {
            if (!IsJoined || _seat == null || string.IsNullOrEmpty(_roomId)) { done(null, "Not connected to the PC.", false); return; }
            StartCoroutine(PutRoomScan(min, max, path, space, done, house));
        }

        IEnumerator PutRoomScan(Vector2 min, Vector2 max, IEnumerable<Vector2> path, JObject space, Action<string, string, bool> done, JObject house)
        {
            var body = new JObject { ["min"] = new JArray(min.x, min.y), ["max"] = new JArray(max.x, max.y) };
            var steps = new JArray();
            foreach (Vector2 step in path) steps.Add(new JArray(step.x, step.y));
            body["path"] = steps;
            if (space != null) body["space"] = space;
            if (house != null) body["house"] = house;
            using (var req = new UnityWebRequest(_baseUrl + "/api/rooms/" + UnityWebRequest.EscapeURL(_roomId) + "/scan", "PUT"))
            {
                req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(body.ToString(Formatting.None))) { contentType = "application/json" };
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("x-haunt-player-id", _seat.playerId);
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 10;
                yield return req.SendWebRequest();
                string frame = null, why = null;
                try
                {
                    var answer = JObject.Parse(req.downloadHandler.text);
                    if (req.result == UnityWebRequest.Result.Success) frame = (string)answer["frameId"];
                    else why = (string)answer["error"];
                }
                catch (Exception) { }
                done(frame, frame != null ? null : why ?? "The PC did not answer.", req.responseCode == 422);
            }
        }

        /// <summary>Where in the walked room monsters and cabinets have a place. 404: nobody measured it.</summary>
        public void GetPlaySpace(Action<long, string> done)
        {
            if (!string.IsNullOrEmpty(_roomId) && isActiveAndEnabled) StartCoroutine(FetchPlaySpace(done));
        }

        public void SendHiveTelemetry(JObject batch)
        {
            if (_link != HauntLinkState.Joined || _socket == null || batch == null) return;
            _socket.Emit("hiveTelemetry", batch);
        }

        public void FetchHousePlan(Action<long, string> done)
        {
            if (!string.IsNullOrEmpty(_roomId) && !string.IsNullOrEmpty(_baseUrl) && isActiveAndEnabled)
                StartCoroutine(GetAuthorizedText(_baseUrl + "/api/rooms/" + UnityWebRequest.EscapeURL(_roomId) + "/house", done));
        }

        public void FetchHiveGrimoire(Action<long, string> done)
        {
            if (!string.IsNullOrEmpty(_baseUrl) && isActiveAndEnabled)
                StartCoroutine(GetAuthorizedText(_baseUrl + "/api/hive/grimoire", done));
        }

        public void VoteHouseStyle(string styleId, Action<long, string> done)
        {
            if (!IsJoined || _seat == null || string.IsNullOrEmpty(_roomId) || string.IsNullOrEmpty(styleId) || !isActiveAndEnabled) return;
            StartCoroutine(PostHouseStyleVote(styleId, done));
        }

        IEnumerator GetAuthorizedText(string url, Action<long, string> done)
        {
            using (var req = UnityWebRequest.Get(url))
            {
                if (_seat != null)
                {
                    req.SetRequestHeader("x-haunt-player-id", _seat.playerId);
                    req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                }
                req.timeout = 8;
                yield return req.SendWebRequest();
                done?.Invoke(req.responseCode, req.downloadHandler.text);
            }
        }

        IEnumerator PostHouseStyleVote(string styleId, Action<long, string> done)
        {
            var payload = new JObject { ["styleId"] = styleId }.ToString(Formatting.None);
            using (var req = new UnityWebRequest(_baseUrl + "/api/rooms/" + UnityWebRequest.EscapeURL(_roomId) + "/house/vote-style", "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(payload)) { contentType = "application/json" };
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("x-haunt-player-id", _seat.playerId);
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 8;
                yield return req.SendWebRequest();
                done?.Invoke(req.responseCode, req.downloadHandler.text);
            }
        }

        IEnumerator FetchPlaySpace(Action<long, string> done)
        {
            using (var req = UnityWebRequest.Get(_baseUrl + "/api/rooms/" + UnityWebRequest.EscapeURL(_roomId) + "/space"))
            {
                req.timeout = 10;
                yield return req.SendWebRequest();
                done(req.responseCode, req.downloadHandler.text);
            }
        }

        /// <summary>This phone shows its mark and holds still: where that mark is in the room. Answers the PC's code; 409 when another phone is doing it.</summary>
        public void ShowMark(string frame, Vector3 at, Quaternion turn, Action<long> done) =>
            TalkAboutMark(new JObject { ["frameId"] = frame, ["at"] = new JArray(at.x, at.y, at.z), ["turn"] = new JArray(turn.x, turn.y, turn.z, turn.w) }, (code, _) => done(code));

        /// <summary>Where in the room the mark is that another phone shows right now. 404: nobody holds one still.</summary>
        public void AskMark(Action<long, string> done) => TalkAboutMark(null, done);

        public void AskTvMark(Action<long, string> done) => TalkAboutMark(null, done, "tv-mark");
        public void ReportTvReady(string frame, string revision, string connection, Action<long, string> done) =>
            TalkAboutMark(new JObject { ["frameId"] = frame, ["revision"] = revision, ["connection"] = connection }, done, "tv-ready");
        public void RegisterTvMark(string frame, string revision, string connection, Matrix4x4 at, Action<long, string> done)
        {
            Quaternion q = at.rotation;
            var body = new JObject
            {
                ["revision"] = revision, ["frameId"] = frame, ["at"] = new JArray(at.m03, at.m13, at.m23),
                ["turn"] = new JArray(q.x, q.y, q.z, q.w)
            };
            if (!string.IsNullOrEmpty(connection)) body["connection"] = connection;
            TalkAboutMark(body, done, "tv-mark");
        }

        void TalkAboutMark(JObject mine, Action<long, string> done, string route = "mark")
        {
            if (!IsJoined || _seat == null || string.IsNullOrEmpty(_roomId) || !isActiveAndEnabled) { done(0, null); return; }
            StartCoroutine(MarkRequest(mine, done, route));
        }

        IEnumerator MarkRequest(JObject mine, Action<long, string> done, string route)
        {
            string method = mine == null ? "GET" : route == "tv-ready" ? "POST" : "PUT";
            using (var req = new UnityWebRequest(_baseUrl + "/api/rooms/" + UnityWebRequest.EscapeURL(_roomId) + "/" + route, method))
            {
                if (mine != null) req.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(mine.ToString(Formatting.None))) { contentType = "application/json" };
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("x-haunt-player-id", _seat.playerId);
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 3;
                yield return req.SendWebRequest();
                done(req.responseCode, req.downloadHandler.text);
            }
        }

        /// <summary>Shows the PC one small camera picture; it answers what is in it and forgets the picture.</summary>
        public IEnumerator LookAtRoom(byte[] jpeg, Action<long, string> done)
        {
            if (!IsJoined || _seat == null || string.IsNullOrEmpty(_roomId)) { done(0, null); yield break; }
            using (var req = new UnityWebRequest(_baseUrl + "/api/rooms/" + UnityWebRequest.EscapeURL(_roomId) + "/look", "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(jpeg) { contentType = "image/jpeg" };
                req.downloadHandler = new DownloadHandlerBuffer();
                req.SetRequestHeader("x-haunt-player-id", _seat.playerId);
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 20;
                yield return req.SendWebRequest();
                done(req.responseCode, req.downloadHandler.text);
            }
        }

        IEnumerator PostLookPhoto(byte[] png)
        {
            using (var req = new UnityWebRequest(_baseUrl + "/api/unified/look-photo/" + UnityWebRequest.EscapeURL(_seat.playerId), "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(png) { contentType = "image/png" };
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 10;
                yield return req.SendWebRequest();
                if (req.result != UnityWebRequest.Result.Success) Debug.LogWarning("[MinotaurClient] card picture not taken: " + req.error);
            }
        }

        IEnumerator PostFacePhoto(byte[] jpg, Action<bool> done)
        {
            using (var req = new UnityWebRequest(_baseUrl + "/api/unified/face-photo/" + UnityWebRequest.EscapeURL(_seat.playerId), "POST"))
            {
                req.uploadHandler = new UploadHandlerRaw(jpg) { contentType = "image/jpeg" };
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 10;
                yield return req.SendWebRequest();
                bool ok = req.result == UnityWebRequest.Result.Success;
                if (!ok) Debug.LogWarning("[MinotaurClient] face photo not sent: " + req.error);
                done?.Invoke(ok);
            }
        }

        IEnumerator DeleteFacePhotoRequest(Action<bool> done)
        {
            using (var req = new UnityWebRequest(_baseUrl + "/api/unified/face-photo/" + UnityWebRequest.EscapeURL(_seat.playerId), "DELETE"))
            {
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 10;
                yield return req.SendWebRequest();
                done?.Invoke(req.result == UnityWebRequest.Result.Success);
            }
        }

        IEnumerator GetFacePhoto(string id, Action<Texture2D> done)
        {
            using (var req = UnityWebRequest.Get(_baseUrl + "/api/unified/face-photo/" + UnityWebRequest.EscapeURL(id)))
            {
                req.SetRequestHeader("x-haunt-player-secret", _seat.secret);
                req.timeout = 10;
                yield return req.SendWebRequest();
                if (req.result != UnityWebRequest.Result.Success) { done?.Invoke(null); yield break; }
                byte[] data = req.downloadHandler.data;
                if (data == null || data.Length < 100) { done?.Invoke(null); yield break; }
                var tex = new Texture2D(2, 2, TextureFormat.RGB24, false) { name = "PeerFace_" + id, wrapMode = TextureWrapMode.Clamp };
                if (tex.LoadImage(data)) done?.Invoke(tex);
                else { Things.Kill(tex); done?.Invoke(null); }
            }
        }

        public bool ShopBuy(string itemId) => ShopBuy(itemId, out _);
        public bool ShopBuy(string itemId, out string commandId)
        {
            commandId = null;
            if (string.IsNullOrEmpty(itemId)) return false;
            string sent = null;
            if (!Send("shopBuy", o => { o["itemId"] = itemId; sent = (string)o["commandId"]; })) return false;
            commandId = sent;
            return true;
        }

        public bool UseItem(string itemId, string targetId = null)
        {
            if (string.IsNullOrEmpty(itemId)) return false;
            return Send("useItem", o =>
            {
                o["itemId"] = itemId;
                if (!string.IsNullOrEmpty(targetId)) o["targetId"] = targetId;
            });
        }

        public bool AnswerCase(string caseId, string choice)
        {
            if (!SharedSessionControls.IsCurrent(this, _view) ||
                !InvestigationLogic.CanAnswer(_view, JoinGeneration, StopGeneration, caseId, choice)) return false;
            return Send("caseAnswer", o => { o["caseId"] = caseId; o["choice"] = choice; });
        }

        public bool SkipBreather() { return Send("skipBreather"); }

        // ---- Dracula H6-01 Mirror Banish commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool PickupItem(string itemId)
        {
            if (string.IsNullOrWhiteSpace(itemId)) return false;
            string trimmed = itemId.Trim();
            return Send("pickupItem", o => o["itemId"] = trimmed);
        }

        public bool DropItem(string itemId)
        {
            if (string.IsNullOrWhiteSpace(itemId)) return false;
            string trimmed = itemId.Trim();
            return Send("dropItem", o => o["itemId"] = trimmed);
        }

        public bool PlaceGarlic(string wardNodeId = null, string itemId = null)
        {
            return Send("placeGarlic", o =>
            {
                if (!string.IsNullOrWhiteSpace(wardNodeId)) o["wardNodeId"] = wardNodeId.Trim();
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishGarlic(string channelId = null)
        {
            return Send("finishGarlic", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool ApplyHolyWater(string itemId = null)
        {
            return Send("applyHolyWater", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool BeginCrucifixHold(string itemId = null)
        {
            return Send("beginCrucifixHold", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishCrucifixHold(string channelId = null)
        {
            return Send("finishCrucifixHold", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool HitDracula(int amount) { return Send("hitDracula", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        // ---- The Queen H3-01 Vent Seal commands (only cancelThaw is in Tracking/HostPaused allow-lists; never STOPPED) ----
        public bool BeginSeal(string anchorNodeId = null, string itemId = null)
        {
            return Send("beginSeal", o =>
            {
                if (!string.IsNullOrWhiteSpace(anchorNodeId)) o["anchorNodeId"] = anchorNodeId.Trim();
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishSeal(string channelId = null)
        {
            return Send("finishSeal", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool ThawTouch(string targetId)
        {
            if (string.IsNullOrWhiteSpace(targetId)) return false;
            string trimmed = targetId.Trim();
            return Send("thawTouch", o => o["targetId"] = trimmed);
        }

        public bool CancelThaw() { return Send("cancelThaw"); }

        public bool CutWeb(string itemId = null)
        {
            return Send("cutWeb", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool HitQueen(int amount) { return Send("hitQueen", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        // ---- Talos H10-01 Defuse commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool HitTalos(int amount) { return Send("hitTalos", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        public bool StrikeAnkle(string itemId = null)
        {
            return Send("strikeAnkle", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool UseEmp(string itemId = null)
        {
            return Send("useEmp", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool BeginDefuse(string itemId = null)
        {
            return Send("beginDefuse", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishDefuse(string channelId = null)
        {
            return Send("finishDefuse", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Golem H8-01 Wipe commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool HitGolem(int amount) { return Send("hitGolem", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        public bool UseMezuzah(string itemId = null)
        {
            return Send("useMezuzah", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool BeginWipe(string itemId = null)
        {
            return Send("beginWipe", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishWipe(string channelId = null)
        {
            return Send("finishWipe", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        /// <summary>
        /// Rate-limited hands-free pose/stillness/gaze telemetry frame.
        /// Respects ActionsPaused, Stopped, HostPaused, and LocalTracking != Tracking without advancing the rate limiter when gated.
        /// </summary>
        public bool ReportMotion(
            float speedMps,
            float lateralImpulse,
            float verticalDipM,
            bool isStill,
            int steadyMs,
            string gazeNodeId = null,
            bool gazeLocked = false,
            int gazeDwellMs = 0)
        {
            if (_link != HauntLinkState.Joined) return false;
            if (ActionsPaused || Stopped || HostPaused || _localTracking != HauntTracking.Tracking) return false;

            float now = Time.realtimeSinceStartup;
            if (now < _nextMotionReportAt) return false;

            float safeSpeed = SanitizeFiniteFloat(speedMps, 0f, 20f);
            float safeLateral = SanitizeFiniteFloat(lateralImpulse, 0f, 10f);
            float safeDip = SanitizeFiniteFloat(verticalDipM, 0f, 3f);
            int safeSteadyMs = Mathf.Clamp(steadyMs, 0, 600000);
            int safeGazeDwellMs = Mathf.Clamp(gazeDwellMs, 0, 600000);
            string trimmedNode = string.IsNullOrWhiteSpace(gazeNodeId) ? null : gazeNodeId.Trim();
            if (trimmedNode != null && trimmedNode.Length > 64)
            {
                trimmedNode = trimmedNode.Substring(0, 64);
            }

            bool sent = Send("reportMotion", o =>
            {
                o["speedMps"] = safeSpeed;
                o["lateralImpulse"] = safeLateral;
                o["verticalDipM"] = safeDip;
                o["isStill"] = isStill;
                o["steadyMs"] = safeSteadyMs;
                if (!string.IsNullOrEmpty(trimmedNode)) o["gazeNodeId"] = trimmedNode;
                o["gazeLocked"] = gazeLocked;
                o["gazeDwellMs"] = safeGazeDwellMs;
            });

            if (sent)
            {
                _nextMotionReportAt = now + Mathf.Max(0.05f, motionReportIntervalSeconds);
            }
            return sent;
        }

        // ---- Drowned H4-03 Seal commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool HitDrowned(int amount) { return Send("hitDrowned", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        public bool BeginSalt(string itemId = null)
        {
            return Send("beginSalt", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishSalt(string channelId = null)
        {
            return Send("finishSalt", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool BeginPour(string itemId = null)
        {
            return Send("beginPour", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishPour(string channelId = null)
        {
            return Send("finishPour", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool BeginPlace(string itemId = null)
        {
            return Send("beginPlace", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishPlace(string channelId = null)
        {
            return Send("finishPlace", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Humming Clown H0-03 Strike commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool DodgeThrow() { return Send("dodgeThrow"); }

        public bool HitClown(int amount) { return Send("hitClown", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        public bool UseFlashBulb(string itemId = null)
        {
            return Send("useFlashBulb", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool BeginClownStrike(string itemId = null)
        {
            return Send("beginClownStrike", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishClownStrike(string channelId = null)
        {
            return Send("finishClownStrike", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Werewolf H6-03 Restraint commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool HitWerewolf(int amount, bool silver = false)
        {
            return Send("hitWerewolf", o =>
            {
                o["amount"] = Mathf.Clamp(amount, 1, 200);
                o["silver"] = silver;
            });
        }

        public bool SilverStrike(string itemId = null)
        {
            return Send("silverStrike", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool CalmBowl(string itemId = null)
        {
            return Send("calmBowl", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool BeginRestraint() { return Send("beginRestraint"); }

        public bool FinishRestraint(string channelId = null)
        {
            return Send("finishRestraint", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Cerberus H5-03 Three-Headed Gate commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool HitCerberus(int amount) { return Send("hitCerberus", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        public bool SpeakTrueName() { return Send("speakTrueName"); }

        public bool BeginCerberusTribute(string itemId = null)
        {
            return Send("beginCerberusTribute", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishCerberusTribute(string channelId = null)
        {
            return Send("finishCerberusTribute", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool BeginGatePass() { return Send("beginGatePass"); }

        public bool FinishGatePass(string channelId = null)
        {
            return Send("finishGatePass", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool BeginMirrorBanish(string itemId = null)
        {
            return Send("beginMirrorBanish", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishMirrorBanish(string channelId = null)
        {
            return Send("finishMirrorBanish", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Sidhe Fairy Queen H9-02 Circle Vote & Banish commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool HitFairy(int amount) { return Send("hitFairy", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        public bool UseRowanCharm(string itemId = null)
        {
            return Send("useRowanCharm", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool VoteChangeling(string targetId)
        {
            if (string.IsNullOrWhiteSpace(targetId)) return false;
            string trimmed = targetId.Trim();
            return Send("voteChangeling", o => o["targetId"] = trimmed);
        }

        public bool BeginFairyWard() { return Send("beginFairyWard"); }

        public bool BeginFairyBanish() { return Send("beginFairyBanish"); }

        public bool FinishFairyBanish(string channelId = null)
        {
            return Send("finishFairyBanish", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Demon Lord H5-01 Loophole & Banish commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        // speakTrueName reuses SpeakTrueName() above (identical wire command).
        public bool HitDemon(int amount) { return Send("hitDemon", o => o["amount"] = Mathf.Clamp(amount, 1, 200)); }

        /// <summary>Private two-books bargain answers; the server only accepts them from the whispered recipient.</summary>
        /// <summary>The engine requires the <c>offerId</c> from <c>you.bargain.offer.offerId</c> of the offer being answered (stale / missing = OFFER_STALE).</summary>
        public bool SignBargain(string offerId) { return SignBargain(offerId, out _); }

        public bool RefuseBargain(string offerId) { return RefuseBargain(offerId, out _); }

        /// <summary>Overload that also returns the generated <c>commandId</c>, so an OFFER_STALE error can be matched to exactly this answer.</summary>
        public bool SignBargain(string offerId, out string commandId) { return SendBargainAnswer("signBargain", offerId, out commandId); }

        public bool RefuseBargain(string offerId, out string commandId) { return SendBargainAnswer("refuseBargain", offerId, out commandId); }

        bool SendBargainAnswer(string type, string offerId, out string commandId)
        {
            commandId = null;
            if (string.IsNullOrWhiteSpace(offerId)) return false;
            string id = offerId.Trim();
            string cmd = null;
            if (!Send(type, o => { o["offerId"] = id; cmd = (string)o["commandId"]; })) return false;
            commandId = cmd;
            return true;
        }

        public bool RaiseShield() { return Send("raiseShield"); }

        public bool BeginLoophole(string itemId = null)
        {
            return Send("beginLoophole", o =>
            {
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishLoophole(string channelId = null)
        {
            return Send("finishLoophole", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool BeginDemonCircle() { return Send("beginCircle"); }

        public bool BeginDemonBanish() { return Send("beginBanish"); }

        public bool FinishDemonBanish(string channelId = null)
        {
            return Send("finishBanish", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Jotunn Troll H9-03 Pay the Toll commands (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool HitTroll(int amount = 0)
        {
            return Send("hitTroll", o =>
            {
                if (amount > 0) o["amount"] = Mathf.Clamp(amount, 1, 200);
            });
        }

        public bool AnswerRiddle(int part, int choice)
        {
            if (choice < 0) return false;
            int clampedPart = Mathf.Clamp(part, 1, 3);
            return Send("answerRiddle", o =>
            {
                o["part"] = clampedPart;
                o["choice"] = choice;
            });
        }

        public bool BlessStone(string targetId, string itemId = null)
        {
            if (string.IsNullOrWhiteSpace(targetId)) return false;
            string trimmed = targetId.Trim();
            return Send("blessStone", o =>
            {
                o["targetId"] = trimmed;
                if (!string.IsNullOrWhiteSpace(itemId)) o["itemId"] = itemId.Trim();
            });
        }

        public bool FinishBlessStone(string channelId = null)
        {
            return Send("finishBlessStone", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool BeginTrollCircuit() { return Send("beginTrollCircuit"); }

        public bool FinishTrollCircuit(string channelId = null)
        {
            return Send("finishTrollCircuit", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        public bool BeginTrollCrossing() { return Send("beginTrollCrossing"); }

        public bool BeginTrollWard() { return Send("beginTrollWard"); }

        public bool FinishTrollCrossing(string channelId = null)
        {
            return Send("finishTrollCrossing", o =>
            {
                if (!string.IsNullOrWhiteSpace(channelId)) o["channelId"] = channelId.Trim();
            });
        }

        // ---- Game-type Mafia vote command (never added to Tracking/HostPaused/Stopped allow-lists) ----
        public bool CastGameVote(string targetId)
        {
            if (string.IsNullOrWhiteSpace(targetId)) return false;
            string trimmed = targetId.Trim();
            return Send("castGameVote", o => o["targetId"] = trimmed);
        }

        static float SanitizeFiniteFloat(float value, float min, float max)
        {
            if (float.IsNaN(value) || float.IsInfinity(value)) return min;
            return Mathf.Clamp(value, min, max);
        }

        // ---- unified ALL-STOP ----
        /// <summary>Always allowed (even tracking-lost / host-paused). Carries the current stopGeneration.</summary>
        public bool AllStop()
        {
            bool sent = Send("allStop", o => _stop.Request((string)o["commandId"]));
            NotifyPausedIfChanged();
            return sent;
        }

        /// <summary>Host only (server enforces too). Uses the post-stop generation.</summary>
        public bool ResumeAfterStop()
        {
            if (!_isHost) { Debug.Log("[MinotaurClient] resume is host-only"); return false; }
            return Send("resume");
        }

        // ---- tracking ----
        void SendTrackingState(HauntTracking state)
        {
            if (!RoomAligned) state = HauntTracking.Lost;
            string s = TrackingString(state);
            if (Send("trackingState", o => o["state"] = s)) _reportedTracking = state;
        }

        static string TrackingString(HauntTracking s) { return s == HauntTracking.Tracking ? "tracking" : s == HauntTracking.Limited ? "limited" : "lost"; }

        // After a rejoin the server may still hold the old tracking state: re-assert ours (at most once per second).
        void ReconcileTracking(MinotaurView v)
        {
            if (_link != HauntLinkState.Joined || v.trackingState == TrackingString(LocalTracking)) return;
            if (Time.realtimeSinceStartup - _lastReconcileAt < 1f) return;
            _lastReconcileAt = Time.realtimeSinceStartup;
            SendTrackingState(LocalTracking);
        }

        void ApplyLocalTracking(HauntTracking next, bool immediateRecovery)
        {
            if (!RoomAligned) next = HauntTracking.Lost;
            if (next == _localTracking) { _trackingRecoverCandidateAt = -1f; return; }
            if (next == HauntTracking.Tracking && !immediateRecovery)
            {
                // recovery is debounced so a flickering 'limited' does not spam the server
                if (_trackingRecoverCandidateAt < 0f) _trackingRecoverCandidateAt = Time.realtimeSinceStartup;
                if (Time.realtimeSinceStartup - _trackingRecoverCandidateAt < trackingRecoverDebounceSeconds) return;
            }
            _trackingRecoverCandidateAt = -1f;
            if (_localTracking == HauntTracking.Tracking) _trackingLostAt = Time.realtimeSinceStartup; // loss starts the immunity clock
            if (next == HauntTracking.Tracking) _trackingLostAt = -1f;
            _localTracking = next;
            NotifyPausedIfChanged(); // actions pause locally BEFORE the server hears about it
            if (_link == HauntLinkState.Joined) SendTrackingState(next);
        }

        // null = no AR session in play (editor, lobby): leave the local state alone so actions are never paused by "no AR".
        HauntTracking? ReadArSession()
        {
            // The camera was given back (onboarding over, room camera off): nothing is lost, the haunt goes on with buttons.
            // Without this a phone that had once run AR stayed "TRACKING PAUSED" for good.
            if (_poseSource is RoomLocationPoseSource source && source != null && source.LocationTracker != null && !source.LocationTracker.IsActive)
            {
                _arSeen = false;
                return HauntTracking.Tracking;
            }
            var st = ARSession.state;
            if (st == ARSessionState.SessionTracking)
            {
                _arSeen = true;
                return ARSession.notTrackingReason == NotTrackingReason.None ? HauntTracking.Tracking : HauntTracking.Limited;
            }
            if (st == ARSessionState.SessionInitializing) { _arSeen = true; return HauntTracking.Limited; }
            if (st == ARSessionState.Ready && _arSeen) return HauntTracking.Lost; // session was running and stopped/paused
            return null;
        }

        void NotifyPausedIfChanged()
        {
            string reason = _link == HauntLinkState.Joined ? PauseReason : "";
            if (reason == _lastPausedReason) return;
            _lastPausedReason = reason;
            ActionsPausedChanged?.Invoke(reason.Length > 0, reason);
        }

        // =================================================================== room package (HTTP + ETag)

        void ResetPackageScope(string roomId)
        {
            _packageScope.Reset(roomId);
            _packageRetryAt = float.PositiveInfinity;
            InvalidatePackage();
        }

        void InvalidatePackage()
        {
            _package = null;
            _packageJson = null;
            _requestFreshPackage = false;
            if (_packageRequest != null && !_packageRequest.isDone) _packageRequest.Abort();
            _lastPoseSentAt = -999f;
            RoomPackageInvalidated?.Invoke();
        }

        void HandlePackageFrameMismatch(string sampleFrameId, string expectedFrameId)
        {
            if (!IsJoined || !_packageScope.RejectPose(_package, sampleFrameId, expectedFrameId)) return;
            InvalidatePackage();
            _requestFreshPackage = true;
            QueuePackageFetch();
        }

        void QueuePackageFetch()
        {
            _packageRetryAt = Time.realtimeSinceStartup;
            PumpPackageFetch();
        }

        void PumpPackageFetch()
        {
            if (_fetching || !IsJoined || string.IsNullOrEmpty(_baseUrl) ||
                string.IsNullOrEmpty(_packageScope.RoomId) || Time.realtimeSinceStartup < _packageRetryAt) return;
            StartCoroutine(FetchPackage(RoomPackageGeneration, _packageScope.RoomId));
        }

        /// <summary>GET /api/rooms/:id/package with If-None-Match; 304 reuses the on-disk copy.</summary>
        IEnumerator FetchPackage(int generation, string roomId)
        {
            _fetching = true;
            _packageRetryAt = float.PositiveInfinity;
            string url = _baseUrl + "/api/rooms/" + UnityWebRequest.EscapeURL(roomId) + "/package";
            string cachedEtag = _requestFreshPackage ? null : PackageCache.ReadEtag(roomId);
            string cachedJson = cachedEtag != null ? PackageCache.ReadBody(roomId) : null;

            try
            {
                using (var req = UnityWebRequest.Get(url))
                {
                    _packageRequest = req;
                    req.timeout = 10;
                    if (!string.IsNullOrEmpty(cachedEtag) && !string.IsNullOrEmpty(cachedJson))
                        req.SetRequestHeader("If-None-Match", cachedEtag);
                    yield return req.SendWebRequest();

                    if (generation != RoomPackageGeneration) yield break;

                    long code = req.responseCode;
                    bool accepted = false;
                    if (code == 304 && cachedJson != null)
                    {
                        accepted = ApplyPackage(generation, cachedJson, cachedEtag, true);
                    }
                    else if (code == 200 && req.result == UnityWebRequest.Result.Success)
                    {
                        string body = req.downloadHandler.text;
                        string etag = req.GetResponseHeader("ETag");
                        accepted = ApplyPackage(generation, body, etag, false);
                        if (accepted && generation == RoomPackageGeneration && !string.IsNullOrEmpty(etag))
                            PackageCache.Write(roomId, etag, body);
                    }
                    else
                    {
                        RoomPackageFailed?.Invoke("HTTP " + code + " " + req.error);
                    }

                    if (!accepted && generation == RoomPackageGeneration)
                    {
                        // An invalid cached body must not trigger the same 304 forever.
                        _requestFreshPackage = true;
                        SchedulePackageRetry(generation, Time.realtimeSinceStartup);
                    }
                }
            }
            finally
            {
                _packageRequest = null;
                _fetching = false;
            }
        }

        void SchedulePackageRetry(int generation, float now)
        {
            if (generation == RoomPackageGeneration)
                _packageRetryAt = now + PackageRetrySeconds;
        }

        bool ApplyPackage(int generation, string json, string etag, bool fromCache)
        {
            if (!IsJoined || generation != RoomPackageGeneration) return false;
            MinotaurPackageHeader header;
            try
            {
                var o = JObject.Parse(json);
                header = new MinotaurPackageHeader
                {
                    roomId = (string)o["roomId"], frameId = (string)o["frameId"],
                    mapRevision = o.Value<int?>("mapRevision") ?? 0, etag = etag,
                };
            }
            catch (Exception e)
            {
                RoomPackageFailed?.Invoke("bad package JSON: " + e.Message);
                return false;
            }

            if (!_packageScope.Accepts(generation, header))
            {
                RoomPackageFailed?.Invoke("package does not match the current room and frame");
                return false;
            }

            _package = header;
            _packageJson = json;
            _requestFreshPackage = false;
            RoomPackageReady?.Invoke(json, header, fromCache);
            return true;
        }

        // =================================================================== pose channel (outside the 4 KB frame)

        // Stillness needs continuous, host-timed samples. Leave the other engines' idle cadence unchanged.
        public static float PoseHeartbeat(MinotaurView view, float configured)
        {
            return view != null && (view.IsBruteHaunt || view.IsSageHaunt || view.IsLloronaHaunt || view.IsHunterHaunt || view.IsShoggothHaunt || view.IsStarSpawnHaunt || view.IsDeepOneHaunt || view.IsMimicHaunt) ? Math.Min(0.25f, configured) : configured;
        }

        void PumpPose()
        {
            if (_link != HauntLinkState.Joined || _socket == null || _poseSource == null || _package == null) return;
            if (ActionsPausedForTracking) return; // lost/limited is carried by the trackingState command
            float now = Time.realtimeSinceStartup;
            if (now < _nextPoseAt) return;
            float heartbeat = PoseHeartbeat(_view, poseHeartbeatSeconds);
            _nextPoseAt = now + Math.Min(poseIntervalSeconds, heartbeat);
            if (!_poseSource.TryGetRoomPose(out var pos, out var rot)) return;
            if (!IsFinite(pos) || !IsFinite(rot)) return;

            bool moved = (pos - _lastPosePos).sqrMagnitude > poseMinMoveMeters * poseMinMoveMeters;
            bool turned = Quaternion.Angle(rot, _lastPoseRot) > poseMinTurnDegrees;
            if (!moved && !turned && now - _lastPoseSentAt < heartbeat)
            {
                _nextPoseAt = Math.Min(_nextPoseAt, _lastPoseSentAt + heartbeat);
                return;
            }

            _lastPosePos = pos; _lastPoseRot = rot; _lastPoseSentAt = now;
            // Exactly these keys: the server schema is .strict().
            _socket.Emit("poseUpdate", new MinotaurPoseUpdatePayload
            {
                frameId = _package.frameId,
                position = new[] { pos.x, pos.y, pos.z },
                rotation = new[] { rot.x, rot.y, rot.z, rot.w },
                trackingState = "tracking",
                timestampMs = (double)SeatStore.NowMs(),
            });
        }

        // Capabilities only. Never attach raw sensors, private evidence or device identifiers.
        internal void SendDirectorReady(MinotaurView view, int revision, int budget, bool echo = false)
        {
            if (_socket == null || view != _view || !IsCurrentSession(view) || Stopped || HostPaused ||
                view.stopGeneration != StopGeneration || revision <= 0 || budget < 0 || budget > 3) return;
            _socket.Emit("directorReady", new CaseDirectorReady
            {
                revision = revision, stopGeneration = StopGeneration, budget = budget, echo = echo ? true : (bool?)null
            });
        }

        /// <summary>What this phone's camera thinks of the room light. A separate event, so an older PC host just ignores it.</summary>
        public void SendLight(float level, float colorTempK)
        {
            if (_link != HauntLinkState.Joined || _socket == null) return;
            _socket.Emit("lightSample", new { level = Mathf.Clamp01(level), colorTempK = Mathf.Clamp(colorTempK, 1000f, 20000f) });
        }

        /// <summary>Live 4-axis fear sensitivity vector (numbers only) so the Host Director adapts to this player.</summary>
        public void SendFearProfile(float audio, float peripheral, float darkness, float gaze)
        {
            if (_link != HauntLinkState.Joined || _socket == null) return;
            _socket.Emit("fearProfile", new
            {
                audio = Mathf.Clamp01(audio),
                peripheral = Mathf.Clamp01(peripheral),
                darkness = Mathf.Clamp01(darkness),
                gaze = Mathf.Clamp01(gaze),
            });
        }

        static bool IsFinite(Vector3 v) { return !(float.IsNaN(v.x) || float.IsInfinity(v.x) || float.IsNaN(v.y) || float.IsInfinity(v.y) || float.IsNaN(v.z) || float.IsInfinity(v.z)); }
        static bool IsFinite(Quaternion q) { return !(float.IsNaN(q.x) || float.IsNaN(q.y) || float.IsNaN(q.z) || float.IsNaN(q.w) || float.IsInfinity(q.x) || float.IsInfinity(q.y) || float.IsInfinity(q.z) || float.IsInfinity(q.w)); }

        // =================================================================== unity lifecycle

        void Update()
        {
            float now = Time.realtimeSinceStartup;
            if (LeftRoom)
            {
                if (_leaveDeadline > 0f && now >= _leaveDeadline) Disconnect(true);
                return;
            }

            if (_link == HauntLinkState.Connecting && now - _connectStartedAt > connectTimeoutSeconds)
            {
                Debug.LogWarning("[MinotaurClient] connect timed out");
                DisposeSocket();
                ScheduleRetry();
            }
            else if (_wantConnection && _socket == null && _link == HauntLinkState.Disconnected && now >= _nextRetryAt)
            {
                OpenSocket();
            }

            if (!RoomAligned)
            {
                ApplyLocalTracking(HauntTracking.Lost, false);
            }
            else if (reportArTracking)
            {
                var ar = ReadArSession();
                if (ar.HasValue) ApplyLocalTracking(ar.Value, false);
            }
            PumpPackageFetch();
            PumpPose();

            if (_link == HauntLinkState.Joined && now >= _nextSeatSave) { _nextSeatSave = now + 30f; PersistSeat(force: true); }
        }

        void OnApplicationPause(bool paused)
        {
            if (paused)
            {
                _pausedAt = Time.realtimeSinceStartup;
                PersistSeat(force: true);
                return;
            }
            // Resumed. A phone that was away may hold a half-open socket: recycle it. The new connection's FIRST frame is
            // a rejoin with the saved seat, so the server swaps sockets instead of adding a duplicate player.
            float away = _pausedAt < 0f ? 0f : Time.realtimeSinceStartup - _pausedAt;
            _pausedAt = -1f;
            if (_wantConnection && (_socket == null || _link != HauntLinkState.Joined || away > 4f))
            {
                DisposeSocket();
                _retryDelay = 0.25f;
                _nextRetryAt = 0f;
            }
        }

        void OnApplicationQuit() { PersistSeat(force: true); }

        void OnDestroy()
        {
            PersistSeat(force: true);
            _wantConnection = false;
            DisposeSocket();
        }

        void PersistSeat(bool force = false)
        {
            if (_seat == null || string.IsNullOrEmpty(_seat.secret)) return;
            if (!force && !_seatDirty) return;
            _seat.lastAliveMs = SeatStore.NowMs();
            SeatStore.Save(_seat);
            _seatDirty = false;
        }

        static string SanitizeName(string v)
        {
            if (string.IsNullOrEmpty(v)) return "";
            v = Regex.Replace(v, @"[\u0000-\u001f\u007f]", "").Trim();
            return v.Length > 24 ? v.Substring(0, 24) : v;
        }

        // =================================================================== persistence

        /// <summary>(roomId, playerId, secret, hostSecret) survives backgrounding, app kill and reconnects for the 10 min seat TTL.</summary>
        static class SeatStore
        {
            const string Key = "haunt.seat.v1";

            [Serializable]
            public sealed class Seat
            {
                public string roomId; public string playerId; public string secret; public string hostSecret;
                public string serverUrl; public long lastAliveMs;
            }

            public static long NowMs() { return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(); }
            public static bool Expired(Seat s) { return s == null || NowMs() - s.lastAliveMs > RejoinTtlMs; }

            public static Seat Load()
            {
                try { return PlayerPrefs.HasKey(Key) ? JsonConvert.DeserializeObject<Seat>(PlayerPrefs.GetString(Key)) : null; }
                catch { return null; }
            }

            public static void Save(Seat s)
            {
                PlayerPrefs.SetString(Key, JsonConvert.SerializeObject(s));
                PlayerPrefs.Save();
            }

            public static void Clear()
            {
                PlayerPrefs.DeleteKey(Key);
                PlayerPrefs.Save();
            }
        }

        /// <summary>On-disk copy of the last RoomPackage + ETag per room so a 304 can be answered without the body.</summary>
        static class PackageCache
        {
            static string PathFor(string roomId, string ext) { return Path.Combine(Application.persistentDataPath, "haunt-room-" + Regex.Replace(roomId ?? "x", "[^A-Za-z0-9_-]", "_") + ext); }
            public static string ReadEtag(string roomId) { try { var p = PathFor(roomId, ".etag"); return File.Exists(p) ? File.ReadAllText(p) : null; } catch { return null; } }
            public static string ReadBody(string roomId) { try { var p = PathFor(roomId, ".json"); return File.Exists(p) ? File.ReadAllText(p) : null; } catch { return null; } }
            public static void Write(string roomId, string etag, string body)
            {
                try { File.WriteAllText(PathFor(roomId, ".json"), body); File.WriteAllText(PathFor(roomId, ".etag"), etag); }
                catch (Exception e) { Debug.LogWarning("[MinotaurClient] package cache write failed: " + e.Message); }
            }
        }
    }

    /// <summary>
    /// Offering visuals sit on the real floor: snap a point's Y to the horizontal-up ARCore plane under it.
    /// Pure plane maths (no ray cast), so it also works for points the camera is not looking at.
    /// </summary>
    public static class OfferingGroundSnap
    {
        public static bool TrySnapToHorizontalPlane(ARPlaneManager planes, Vector3 worldPoint, out Vector3 snapped, float maxVerticalDelta = 0.75f)
        {
            snapped = worldPoint;
            if (planes == null) return false;
            float best = float.MaxValue;
            bool found = false;
            foreach (var plane in planes.trackables)
            {
                if (plane.alignment != PlaneAlignment.HorizontalUp || plane.trackingState != TrackingState.Tracking || plane.subsumedBy != null) continue;
                var local = plane.transform.InverseTransformPoint(worldPoint);
                if (!PointInPolygon(new Vector2(local.x, local.z), plane.boundary)) continue;
                float planeY = plane.transform.TransformPoint(new Vector3(local.x, 0f, local.z)).y;
                float delta = Mathf.Abs(planeY - worldPoint.y);
                if (delta > maxVerticalDelta || delta >= best) continue;
                best = delta;
                snapped = new Vector3(worldPoint.x, planeY, worldPoint.z);
                found = true;
            }
            return found;
        }

        internal static bool PointInPolygon(Vector2 p, NativeArray<Vector2> poly)
        {
            int n = poly.Length;
            if (n < 3) return false;
            bool inside = false;
            for (int i = 0, j = n - 1; i < n; j = i++)
            {
                var a = poly[i]; var b = poly[j];
                if (((a.y > p.y) != (b.y > p.y)) && (p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x)) inside = !inside;
            }
            return inside;
        }
    }
}
