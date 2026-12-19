using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using Newtonsoft.Json;
using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>One discovered (or manually entered) Haunt LAN server.</summary>
    public sealed class HauntServerInfo
    {
        public string Key;            // "ip:port"
        public string LanIp;
        public int HttpPort;
        public string WsPath = "/socket.io/";
        public int ProtocolVersion;
        public string Service;
        public string RoomId;
        public string FrameId;
        public int MapRevision;
        public string Phase;
        public bool IsManual;
        public float LastSeenRealtime; // Time.realtimeSinceStartup, main thread only

        public string BaseUrl => "http://" + LanIp + ":" + HttpPort;
        public override string ToString() => BaseUrl + " room=" + RoomId + " phase=" + Phase;
    }

    /// <summary>
    /// Wire contract: host/src/lan-discovery.ts. Probe "HAUNT_DISCOVER_V1" (plain text accepted) to UDP 41234 on
    /// multicast 239.255.77.77 and 255.255.255.255; servers unicast back a HAUNT_SERVER_ANNOUNCE_V1 JSON datagram to
    /// the probe's source port (so the probe socket is also the receive socket). A second socket bound to 41234 with
    /// multicast membership hears periodic beacons when the server runs beaconIntervalMs > 0.
    /// Zero hardcoded LAN IPs: addresses come from the announcement (or the datagram's sender when it announces loopback).
    /// Background threads only touch sockets + a ConcurrentQueue; every callback fires on the main thread.
    /// </summary>
    public sealed class LanBeaconDiscovery : MonoBehaviour
    {
        public const int DiscoveryPort = 41234;
        public const string MulticastGroup = "239.255.77.77";
        public const string ProbeType = "HAUNT_DISCOVER_V1";
        public const string AnnounceType = "HAUNT_SERVER_ANNOUNCE_V1";
        const int MaxDatagramBytes = 4096;

        [SerializeField] bool autoStart = true;
        [SerializeField, Tooltip("Probe cadence while nothing is known yet.")] float searchProbeSeconds = 1f;
        [SerializeField, Tooltip("Probe cadence once a server is known (keeps entries fresh).")] float idleProbeSeconds = 3f;
        [SerializeField, Tooltip("Entry expires if not heard for this long.")] float staleAfterSeconds = 9f;

        /// <summary>Main thread. First time a server is seen.</summary>
        public event Action<HauntServerInfo> ServerFound;
        /// <summary>Main thread. Same server, changed phase / room / revision.</summary>
        public event Action<HauntServerInfo> ServerUpdated;
        /// <summary>Main thread. Entry expired (manual entries never expire).</summary>
        public event Action<HauntServerInfo> ServerLost;

        readonly Dictionary<string, HauntServerInfo> _servers = new Dictionary<string, HauntServerInfo>();
        readonly ConcurrentQueue<HauntServerInfo> _inbox = new ConcurrentQueue<HauntServerInfo>();
        readonly List<string> _expireScratch = new List<string>(4);

        Thread _probeThread;
        Thread _beaconThread;
        Socket _probeSocket;
        Socket _beaconSocket;
        volatile bool _running;
        volatile bool _knowsServer;
        int _generation;
#if UNITY_ANDROID && !UNITY_EDITOR
        AndroidJavaObject _multicastLock;
#endif

        public bool IsRunning => _running;
        public IReadOnlyCollection<HauntServerInfo> Servers => _servers.Values;

        void OnEnable() { if (autoStart) StartDiscovery(); }
        void OnDisable() { StopDiscovery(); }

        void OnApplicationPause(bool paused)
        {
            // Sockets die in the background; rebuild on resume.
            if (paused) StopDiscovery();
            else if (isActiveAndEnabled && autoStart) StartDiscovery();
        }

        public void StartDiscovery()
        {
            if (_running) return;
            _running = true;
            int gen = ++_generation;
            AcquireMulticastLock();
            _probeThread = new Thread(() => ProbeLoop(gen)) { IsBackground = true, Name = "HauntLanProbe" };
            _probeThread.Start();
            _beaconThread = new Thread(() => BeaconLoop(gen)) { IsBackground = true, Name = "HauntLanBeacon" };
            _beaconThread.Start();
        }

        public void StopDiscovery()
        {
            if (!_running) return;
            _running = false;
            _generation++;
            CloseQuietly(ref _probeSocket);
            CloseQuietly(ref _beaconSocket);
            ReleaseMulticastLock();
        }

        /// <summary>
        /// Manual / QR fallback. Accepts "http://ip:port", "ip:port", or any text containing an http(s) URL
        /// (the QR payload from the lobby). Returns false when nothing usable was found.
        /// </summary>
        public bool TryAddManual(string urlOrHostPort, out HauntServerInfo info)
        {
            info = null;
            if (string.IsNullOrWhiteSpace(urlOrHostPort)) return false;
            string text = urlOrHostPort.Trim();
            int http = text.IndexOf("http", StringComparison.OrdinalIgnoreCase);
            if (http > 0) text = text.Substring(http);
            if (!text.Contains("://")) text = "http://" + text;
            if (!Uri.TryCreate(text, UriKind.Absolute, out var uri)) return false;
            if ((uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps) || string.IsNullOrEmpty(uri.Host)) return false;
            info = new HauntServerInfo
            {
                LanIp = uri.Host,
                HttpPort = uri.IsDefaultPort ? 80 : uri.Port,
                IsManual = true,
                ProtocolVersion = 2,
            };
            info.Key = info.LanIp + ":" + info.HttpPort;
            Merge(info);
            return true;
        }

        void Update()
        {
            while (_inbox.TryDequeue(out var seen)) Merge(seen);
            if (_servers.Count == 0) return;
            float now = Time.realtimeSinceStartup;
            _expireScratch.Clear();
            foreach (var kv in _servers)
                if (!kv.Value.IsManual && now - kv.Value.LastSeenRealtime > staleAfterSeconds) _expireScratch.Add(kv.Key);
            for (int i = 0; i < _expireScratch.Count; i++)
            {
                var gone = _servers[_expireScratch[i]];
                _servers.Remove(_expireScratch[i]);
                _knowsServer = _servers.Count > 0;
                ServerLost?.Invoke(gone);
            }
        }

        void Merge(HauntServerInfo seen)
        {
            seen.LastSeenRealtime = Time.realtimeSinceStartup;
            if (_servers.TryGetValue(seen.Key, out var known))
            {
                bool changed = known.Phase != seen.Phase || known.RoomId != seen.RoomId || known.FrameId != seen.FrameId
                               || known.MapRevision != seen.MapRevision || (known.IsManual && !seen.IsManual);
                known.LastSeenRealtime = seen.LastSeenRealtime;
                if (!changed) return;
                known.Phase = seen.Phase; known.RoomId = seen.RoomId; known.FrameId = seen.FrameId;
                known.MapRevision = seen.MapRevision; known.WsPath = seen.WsPath; known.ProtocolVersion = seen.ProtocolVersion;
                known.Service = seen.Service; known.IsManual = known.IsManual && seen.IsManual;
                ServerUpdated?.Invoke(known);
                return;
            }
            _servers[seen.Key] = seen;
            _knowsServer = true;
            ServerFound?.Invoke(seen);
        }

        // ------------------------------------------------------------------ threads

        sealed class Announce
        {
            [JsonProperty("type")] public string Type;
            [JsonProperty("service")] public string Service;
            [JsonProperty("protocolVersion")] public int ProtocolVersion;
            [JsonProperty("lanIp")] public string LanIp;
            [JsonProperty("httpPort")] public int HttpPort;
            [JsonProperty("wsPath")] public string WsPath;
            [JsonProperty("roomId")] public string RoomId;
            [JsonProperty("frameId")] public string FrameId;
            [JsonProperty("mapRevision")] public int MapRevision;
            [JsonProperty("phase")] public string Phase;
        }

        void ProbeLoop(int gen)
        {
            Socket sock = null;
            try
            {
                sock = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
                sock.EnableBroadcast = true;
                sock.ReceiveTimeout = 400;
                sock.Bind(new IPEndPoint(IPAddress.Any, 0)); // ephemeral: replies come back to our source port
                _probeSocket = sock;
                if (!_running || gen != _generation) return;
                try { sock.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.MulticastTimeToLive, 1); } catch { /* optional */ }

                var probe = Encoding.UTF8.GetBytes(ProbeType);
                var multicast = new IPEndPoint(IPAddress.Parse(MulticastGroup), DiscoveryPort);
                var broadcast = new IPEndPoint(IPAddress.Broadcast, DiscoveryPort);
                var buf = new byte[MaxDatagramBytes];
                double nextProbe = 0;
                var clock = System.Diagnostics.Stopwatch.StartNew();

                while (_running && gen == _generation)
                {
                    if (clock.Elapsed.TotalSeconds >= nextProbe)
                    {
                        try { sock.SendTo(probe, multicast); } catch { /* multicast may be blocked */ }
                        try { sock.SendTo(probe, broadcast); } catch { /* broadcast may be blocked */ }
                        nextProbe = clock.Elapsed.TotalSeconds + (_knowsServer ? idleProbeSeconds : searchProbeSeconds);
                    }
                    ReceiveOne(sock, buf);
                }
            }
            catch (Exception e)
            {
                if (_running && gen == _generation) Debug.LogWarning("[LanBeaconDiscovery] probe loop ended: " + e.Message);
            }
            finally
            {
                if (sock != null)
                {
                    Interlocked.CompareExchange(ref _probeSocket, null, sock);
                    try { sock.Close(); } catch { /* already closed */ }
                }
            }
        }

        void BeaconLoop(int gen)
        {
            Socket sock = null;
            try
            {
                sock = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
                sock.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
                sock.ReceiveTimeout = 500;
                sock.Bind(new IPEndPoint(IPAddress.Any, DiscoveryPort));
                _beaconSocket = sock;
                if (!_running || gen != _generation) return;
                try
                {
                    sock.SetSocketOption(SocketOptionLevel.IP, SocketOptionName.AddMembership,
                        new MulticastOption(IPAddress.Parse(MulticastGroup), IPAddress.Any));
                }
                catch { /* no multicast: beacon listening off, probe replies still work */ }

                var buf = new byte[MaxDatagramBytes];
                while (_running && gen == _generation) ReceiveOne(sock, buf);
            }
            catch (Exception e)
            {
                // Port 41234 may be taken (e.g. host app on same device): not fatal, probes still work.
                if (_running && gen == _generation) Debug.Log("[LanBeaconDiscovery] beacon listener unavailable: " + e.Message);
            }
            finally
            {
                if (sock != null)
                {
                    Interlocked.CompareExchange(ref _beaconSocket, null, sock);
                    try { sock.Close(); } catch { /* already closed */ }
                }
            }
        }

        void ReceiveOne(Socket sock, byte[] buf)
        {
            EndPoint remote = new IPEndPoint(IPAddress.Any, 0);
            int n;
            try { n = sock.ReceiveFrom(buf, ref remote); }
            catch (SocketException se)
            {
                if (se.SocketErrorCode == SocketError.TimedOut || se.SocketErrorCode == SocketError.WouldBlock) return;
                if (!_running) return;
                Thread.Sleep(250);
                return;
            }
            catch (ObjectDisposedException) { return; }
            if (n <= 0 || n >= MaxDatagramBytes) return;

            Announce a;
            try { a = JsonConvert.DeserializeObject<Announce>(Encoding.UTF8.GetString(buf, 0, n)); }
            catch { return; }
            if (a == null || a.Type != AnnounceType || a.HttpPort <= 0 || a.HttpPort > 65535) return;

            string ip = a.LanIp;
            // A server bound to loopback/any announces an unusable address: use who actually sent it.
            if (string.IsNullOrEmpty(ip) || ip == "127.0.0.1" || ip == "0.0.0.0" || ip == "localhost")
                ip = ((IPEndPoint)remote).Address.ToString();

            _inbox.Enqueue(new HauntServerInfo
            {
                Key = ip + ":" + a.HttpPort,
                LanIp = ip,
                HttpPort = a.HttpPort,
                WsPath = string.IsNullOrEmpty(a.WsPath) ? "/socket.io/" : a.WsPath,
                ProtocolVersion = a.ProtocolVersion,
                Service = a.Service,
                RoomId = a.RoomId,
                FrameId = a.FrameId,
                MapRevision = a.MapRevision,
                Phase = a.Phase,
            });
        }

        // ------------------------------------------------------------------ platform

        static void CloseQuietly(ref Socket s)
        {
            var old = Interlocked.Exchange(ref s, null);
            if (old == null) return;
            try { old.Close(); } catch { /* already closed */ }
        }

        // Android drops inbound multicast unless a WifiManager.MulticastLock is held. Needs the
        // CHANGE_WIFI_MULTICAST_STATE permission in the manifest (Lane B1+B2 owns it); without it this is a no-op
        // and discovery still works through unicast probe replies.
        void AcquireMulticastLock()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try
            {
                using (var player = new AndroidJavaClass("com.unity3d.player.UnityPlayer"))
                using (var activity = player.GetStatic<AndroidJavaObject>("currentActivity"))
                using (var wifi = activity.Call<AndroidJavaObject>("getSystemService", "wifi"))
                {
                    _multicastLock = wifi.Call<AndroidJavaObject>("createMulticastLock", "haunt-lan");
                    _multicastLock.Call("setReferenceCounted", false);
                    _multicastLock.Call("acquire");
                }
            }
            catch (Exception e) { Debug.Log("[LanBeaconDiscovery] multicast lock unavailable: " + e.Message); _multicastLock = null; }
#endif
        }

        void ReleaseMulticastLock()
        {
#if UNITY_ANDROID && !UNITY_EDITOR
            try { if (_multicastLock != null && _multicastLock.Call<bool>("isHeld")) _multicastLock.Call("release"); } catch { }
            _multicastLock?.Dispose();
            _multicastLock = null;
#endif
        }
    }
}
