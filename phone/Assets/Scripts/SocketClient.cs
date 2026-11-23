using UnityEngine;
using System;
using System.Collections.Generic;
using SocketIOClient;
using SocketIOClient.Newtonsoft.Json;
using SocketIOClient.Transport;
using Newtonsoft.Json;
using System.Threading.Tasks;

public class SocketClient : MonoBehaviour
{
    private SocketIOUnity socket;
    private string serverUrl = "http://192.168.1.100:3000";
    private string partyId;
    private string playerId;
    private string playerToken;
    private bool isConnected = false;
    private bool isConnecting = false;
    private int socketGeneration = 0;
    private float connectStartedAt = 0f;
    private const float ConnectTimeoutSeconds = 12f;

    public delegate void OnRoomCreatedHandler(bool success, string error, string playerId, string token, RoomData room, string joinUrl, string qrSvg);
    public event OnRoomCreatedHandler OnRoomCreated;

    public delegate void OnJoinedHandler(bool success, string error, string playerId, string token, RoomData room);
    public event OnJoinedHandler OnJoined;

    public delegate void OnReconnectedHandler(bool success, string error, string playerId, RoomData room, PrivateViewData privateView);
    public event OnReconnectedHandler OnReconnected;

    public delegate void OnPlayerJoinedHandler(PlayerData player);
    public event OnPlayerJoinedHandler OnPlayerJoined;

    public delegate void OnPlayerLeftHandler(string playerId);
    public event OnPlayerLeftHandler OnPlayerLeft;

    public delegate void OnPhaseChangedHandler(string from, string to);
    public event OnPhaseChangedHandler OnPhaseChanged;

    public delegate void OnAnchorMapUpdateHandler(AnchorMapData anchorMap);
    public event OnAnchorMapUpdateHandler OnAnchorMapUpdate;

    public delegate void OnAllStopHandler(string reason, string triggeredBy);
    public event OnAllStopHandler OnAllStop;

    public delegate void OnErrorHandler(string code, string message);
    public event OnErrorHandler OnError;

    public delegate void OnPrivateViewHandler(PrivateViewData view);
    public event OnPrivateViewHandler OnPrivateView;

    public delegate void OnReadyUpdateHandler(string playerId, bool ready, bool allReady);
    public event OnReadyUpdateHandler OnReadyUpdate;

    public event Action Connected;
    public event Action<string> Disconnected;

    private void EnsureSocket()
    {
        if (socket != null) return;
        if (!TryGetServerUri(out var uri))
        {
            Debug.LogError("[SocketClient] Invalid server URL: " + serverUrl);
            return;
        }

        socketGeneration++;
        var generation = socketGeneration;

        socket = new SocketIOUnity(uri, new SocketIOOptions
        {
            Transport = TransportProtocol.WebSocket,
            Reconnection = true,
            ReconnectionAttempts = 5,
            ReconnectionDelay = 1000
        });
        socket.JsonSerializer = new NewtonsoftJsonSerializer();

        socket.OnConnected += (sender, e) => UnityThread.executeInUpdate(() => HandleConnected(generation));
        socket.OnDisconnected += (sender, reason) => UnityThread.executeInUpdate(() => HandleDisconnected(generation, reason));
        socket.OnError += (sender, error) => UnityThread.executeInUpdate(() => HandleError(generation, error));

        socket.OnUnityThread("roomCreated", response => { if (generation == socketGeneration) OnRoomCreatedReceived(response); });
        socket.OnUnityThread("joined", response => { if (generation == socketGeneration) OnJoinedReceived(response); });
        socket.OnUnityThread("reconnected", response => { if (generation == socketGeneration) OnReconnectedReceived(response); });
        socket.OnUnityThread("playerJoined", response => { if (generation == socketGeneration) OnPlayerJoinedReceived(response); });
        socket.OnUnityThread("playerLeft", response => { if (generation == socketGeneration) OnPlayerLeftReceived(response); });
        socket.OnUnityThread("phaseChanged", response => { if (generation == socketGeneration) OnPhaseChangedReceived(response); });
        socket.OnUnityThread("anchorMapUpdate", response => { if (generation == socketGeneration) OnAnchorMapUpdateReceived(response); });
        socket.OnUnityThread("allStop", response => { if (generation == socketGeneration) OnAllStopReceived(response); });
        socket.OnUnityThread("error", response => { if (generation == socketGeneration) OnErrorReceived(response); });
        socket.OnUnityThread("privateView", response => { if (generation == socketGeneration) OnPrivateViewReceived(response); });
        socket.OnUnityThread("readyUpdate", response => { if (generation == socketGeneration) OnReadyUpdateReceived(response); });
    }

    public void SetServerUrl(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return;
        url = url.Trim();
        if (!IsAbsoluteHttpUrl(url))
        {
            Debug.LogWarning("[SocketClient] Rejected invalid URL: " + url);
            return;
        }
        if (url == serverUrl) return;
        if (socket != null) DisposeSocket();
        serverUrl = url;
    }

    public void Connect()
    {
        if (isConnected || isConnecting) return;
        EnsureSocket();
        if (socket == null) return;
        isConnecting = true;
        connectStartedAt = Time.realtimeSinceStartup;
        socket.Connect();
    }

    public void CreateParty(string hostName, bool frontCameraOptIn)
    {
        if (!CanEmit("createRoom")) return;
        var request = new CreateRoomRequest
        {
            hostName = hostName,
            frontCameraOptIn = frontCameraOptIn
        };
        socket.Emit("createRoom", request);
    }

    public void JoinParty(string partyId, string playerName, bool frontCameraOptIn, string token = null)
    {
        if (!CanEmit("join")) return;
        this.partyId = partyId;
        if (string.IsNullOrEmpty(token))
        {
            socket.Emit("join", new { partyId, playerName, frontCameraOptIn });
            return;
        }
        var request = new JoinRequest
        {
            partyId = partyId,
            playerName = playerName,
            frontCameraOptIn = frontCameraOptIn,
            token = token
        };
        socket.Emit("join", request);
    }

    public void ReconnectParty(string partyId, string token)
    {
        if (!CanEmit("reconnect")) return;
        this.partyId = partyId;
        var request = new ReconnectRequest
        {
            partyId = partyId,
            token = token
        };
        socket.Emit("reconnect", request);
    }

    public void LeaveParty()
    {
        if (!CanEmit("leave")) return;
        if (!string.IsNullOrEmpty(playerId) && !string.IsNullOrEmpty(playerToken))
        {
            socket.Emit("leave", new { playerId, token = playerToken });
        }
    }

    public void SendReady(bool ready)
    {
        if (!CanEmit("ready")) return;
        if (!string.IsNullOrEmpty(playerId) && !string.IsNullOrEmpty(playerToken))
        {
            socket.Emit("ready", new { playerId, token = playerToken, ready });
        }
    }

    public void SendAnchorTagged(AnchorData anchor)
    {
        if (!CanEmit("anchorTagged")) return;
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("anchorTagged", new { anchor, taggedBy = playerId });
        }
    }

    public void SendAllStop(string reason)
    {
        if (!CanEmit("allStop")) return;
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("allStop", new { reason, triggeredBy = playerId, timestamp = System.DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
        }
    }

    public void RequestPhase(string targetPhase)
    {
        if (!CanEmit("phaseRequest")) return;
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("phaseRequest", new { targetPhase, requestedBy = playerId });
        }
    }

    private void Update()
    {
        if (!isConnecting || socket == null) return;
        if (Time.realtimeSinceStartup - connectStartedAt < ConnectTimeoutSeconds) return;
        Debug.LogWarning("[SocketClient] Connect timed out");
        DisposeSocket();
        Disconnected?.Invoke("Connection timed out after " + ConnectTimeoutSeconds + "s.");
    }

    private bool CanEmit(string action)
    {
        if (socket != null && isConnected) return true;
        Debug.LogWarning("[SocketClient] Not connected; dropped " + action);
        return false;
    }

    public static bool IsAbsoluteHttpUrl(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return false;
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)) return false;
        return (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps) && !string.IsNullOrEmpty(uri.Host);
    }

    private bool TryGetServerUri(out Uri uri)
    {
        if (IsAbsoluteHttpUrl(serverUrl))
        {
            uri = new Uri(serverUrl);
            return true;
        }
        uri = null;
        return false;
    }

    private void HandleConnected(int generation)
    {
        if (generation != socketGeneration) return;
        isConnected = true;
        isConnecting = false;
        Debug.Log("[SocketClient] Connected to host");
        Connected?.Invoke();
    }

    private void HandleDisconnected(int generation, string reason)
    {
        if (generation != socketGeneration) return;
        isConnected = false;
        isConnecting = false;
        Debug.Log($"[SocketClient] Disconnected: {reason}");
        Disconnected?.Invoke(reason);
    }

    private void HandleError(int generation, string error)
    {
        if (generation != socketGeneration) return;
        Debug.LogError($"[SocketClient] Error: {error}");
        if (!isConnecting) return;
        isConnecting = false;
        Disconnected?.Invoke("Connection error: " + error);
    }

    private void DisposeSocket()
    {
        socketGeneration++;
        isConnected = false;
        isConnecting = false;
        var oldSocket = socket;
        socket = null;
        if (oldSocket == null) return;
        try
        {
            oldSocket.Disconnect();
        }
        catch (Exception e)
        {
            Debug.LogWarning("[SocketClient] Disconnect failed: " + e.Message);
        }
        try
        {
            oldSocket.Dispose();
        }
        catch (Exception e)
        {
            Debug.LogWarning("[SocketClient] Dispose failed: " + e.Message);
        }
    }

    private void OnRoomCreatedReceived(SocketIOResponse response)
    {
        var data = response.GetValue<CreateRoomResponse>();
        if (data == null)
        {
            OnRoomCreated?.Invoke(false, "Malformed roomCreated response", null, null, null, null, null);
            return;
        }
        if (data.ok)
        {
            if (data.hostPlayer != null)
            {
                playerId = data.hostPlayer.id;
                playerToken = data.hostPlayer.token;
            }
            if (!string.IsNullOrEmpty(data.partyId)) partyId = data.partyId;
            else if (data.room != null) partyId = data.room.id;
        }
        OnRoomCreated?.Invoke(data.ok, data.error, data.hostPlayer?.id, data.hostPlayer?.token, data.room, data.joinUrl, data.qrSvg);
    }

    private void OnJoinedReceived(SocketIOResponse response)
    {
        var data = response.GetValue<JoinResponse>();
        if (data.ok)
        {
            playerId = data.playerId;
            playerToken = data.token;
            if (string.IsNullOrEmpty(partyId) && data.room != null) partyId = data.room.id;
        }
        OnJoined?.Invoke(data.ok, data.error, data.playerId, data.token, data.room);
    }

    private void OnReconnectedReceived(SocketIOResponse response)
    {
        var data = response.GetValue<ReconnectResponse>();
        if (data.ok)
        {
            playerId = data.playerId;
        }
        OnReconnected?.Invoke(data.ok, data.error, data.playerId, data.room, data.privateView);
    }

    private void OnPlayerJoinedReceived(SocketIOResponse response)
    {
        var player = response.GetValue<PlayerData>();
        OnPlayerJoined?.Invoke(player);
    }

    private void OnPlayerLeftReceived(SocketIOResponse response)
    {
        var data = response.GetValue<PlayerLeftData>();
        OnPlayerLeft?.Invoke(data.playerId);
    }

    private void OnPhaseChangedReceived(SocketIOResponse response)
    {
        var data = response.GetValue<PhaseChangeData>();
        OnPhaseChanged?.Invoke(data.from, data.to);
    }

    private void OnAnchorMapUpdateReceived(SocketIOResponse response)
    {
        var data = response.GetValue<AnchorMapData>();
        OnAnchorMapUpdate?.Invoke(data);
    }

    private void OnAllStopReceived(SocketIOResponse response)
    {
        var data = response.GetValue<AllStopData>();
        OnAllStop?.Invoke(data.reason, data.triggeredBy);
    }

    private void OnErrorReceived(SocketIOResponse response)
    {
        var data = response.GetValue<ErrorData>();
        OnError?.Invoke(data.code, data.message);
    }

    private void OnPrivateViewReceived(SocketIOResponse response)
    {
        var data = response.GetValue<PrivateViewData>();
        OnPrivateView?.Invoke(data);
    }

    private void OnReadyUpdateReceived(SocketIOResponse response)
    {
        var data = response.GetValue<ReadyUpdateData>();
        OnReadyUpdate?.Invoke(data.playerId, data.ready, data.allReady);
    }

    private void OnDestroy()
    {
        DisposeSocket();
    }

    public bool IsConnected => isConnected;
    public bool IsConnecting => isConnecting;
    public string PlayerId => playerId;
    public string PlayerToken => playerToken;
    public string PartyId => partyId;
}

[System.Serializable]
public class CreateRoomRequest
{
    public string hostName;
    public bool frontCameraOptIn;
}

[System.Serializable]
public class CreateRoomResponse
{
    public bool ok;
    public RoomData room;
    public PlayerData hostPlayer;
    public string partyId;
    public string error;
    public string joinUrl;
    public string qrSvg;
}

[System.Serializable]
public class JoinRequest
{
    public string partyId;
    public string playerName;
    public bool frontCameraOptIn;
    public string token;
}

[System.Serializable]
public class JoinResponse
{
    public bool ok;
    public string playerId;
    public string token;
    public RoomData room;
    public string error;
}

[System.Serializable]
public class ReconnectRequest
{
    public string partyId;
    public string token;
}

[System.Serializable]
public class ReconnectResponse
{
    public bool ok;
    public string playerId;
    public RoomData room;
    public PrivateViewData privateView;
    public string error;
}

[System.Serializable]
public class RoomData
{
    public string id;
    public string hostId;
    public PlayerData[] players;
    public string phase;
    public long createdAt;
    public int anchorMapVersion;
}

[System.Serializable]
public class PlayerData
{
    public string id;
    public string name;
    public bool isHost;
    public long joinedAt;
    public bool frontCameraOptIn;
    public string token;
}

[System.Serializable]
public class PlayerLeftData
{
    public string playerId;
}

[System.Serializable]
public class PhaseChangeData
{
    public string from;
    public string to;
    public long timestamp;
}

[System.Serializable]
public class AnchorData
{
    public string id;
    public string type;
    public string name;
    public Vector3Data position;
    public QuaternionData rotation;
    public Vector3Data scale;
    public string trackableId;
}

[System.Serializable]
public class Vector3Data
{
    public float x;
    public float y;
    public float z;
}

[System.Serializable]
public class QuaternionData
{
    public float x;
    public float y;
    public float z;
    public float w;
}

[System.Serializable]
public class AnchorMapData
{
    public int version;
    public AnchorData[] anchors;
    public RoomDimensionsData roomDimensions;
}

[System.Serializable]
public class RoomDimensionsData
{
    public float width;
    public float height;
    public float depth;
}

[System.Serializable]
public class AllStopData
{
    public string reason;
    public string triggeredBy;
    public long timestamp;
}

[System.Serializable]
public class ErrorData
{
    public string code;
    public string message;
}

[System.Serializable]
public class PrivateViewData
{
    public string playerId;
    public AnchorData[] visibleAnchors;
    public PlayerData[] otherPlayers;
    public string phase;
    public bool isHost;
    public int anchorMapVersion;
    public Dictionary<string, object> personalState;
}

[System.Serializable]
public class ReadyUpdateData
{
    public string playerId;
    public bool ready;
    public bool allReady;
}
