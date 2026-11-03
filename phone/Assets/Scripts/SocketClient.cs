using UnityEngine;
using System.Collections.Generic;
using SocketIOClient;
using SocketIOClient.NewtonsoftJson;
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

    private void Awake()
    {
        var uri = new System.Uri(serverUrl);
        socket = new SocketIOUnity(uri, new SocketIOOptions
        {
            Query = new Dictionary<string, string>
            {
                { "EIO", "4" },
                { "transport", "websocket" }
            },
            JsonSerializer = new NewtonsoftJsonSerializer(),
            Reconnection = true,
            ReconnectionAttempts = 5,
            ReconnectionDelay = 1000
        });

        socket.OnConnected += OnSocketConnected;
        socket.OnDisconnected += OnSocketDisconnected;
        socket.OnError += OnSocketError;

        socket.On("roomCreated", OnRoomCreatedReceived);
        socket.On("joined", OnJoinedReceived);
        socket.On("reconnected", OnReconnectedReceived);
        socket.On("playerJoined", OnPlayerJoinedReceived);
        socket.On("playerLeft", OnPlayerLeftReceived);
        socket.On("phaseChanged", OnPhaseChangedReceived);
        socket.On("anchorMapUpdate", OnAnchorMapUpdateReceived);
        socket.On("allStop", OnAllStopReceived);
        socket.On("error", OnErrorReceived);
        socket.On("privateView", OnPrivateViewReceived);
        socket.On("readyUpdate", OnReadyUpdateReceived);
    }

    public void SetServerUrl(string url)
    {
        serverUrl = url;
    }

    public void Connect()
    {
        if (!isConnected)
        {
            var uri = new System.Uri(serverUrl);
            socket = new SocketIOUnity(uri, new SocketIOOptions
            {
                Query = new Dictionary<string, string>
                {
                    { "EIO", "4" },
                    { "transport", "websocket" }
                },
                JsonSerializer = new NewtonsoftJsonSerializer(),
                Reconnection = true,
                ReconnectionAttempts = 5,
                ReconnectionDelay = 1000
            });

            socket.OnConnected += OnSocketConnected;
            socket.OnDisconnected += OnSocketDisconnected;
            socket.OnError += OnSocketError;

            socket.On("roomCreated", OnRoomCreatedReceived);
            socket.On("joined", OnJoinedReceived);
            socket.On("reconnected", OnReconnectedReceived);
            socket.On("playerJoined", OnPlayerJoinedReceived);
            socket.On("playerLeft", OnPlayerLeftReceived);
            socket.On("phaseChanged", OnPhaseChangedReceived);
            socket.On("anchorMapUpdate", OnAnchorMapUpdateReceived);
            socket.On("allStop", OnAllStopReceived);
            socket.On("error", OnErrorReceived);
            socket.On("privateView", OnPrivateViewReceived);
            socket.On("readyUpdate", OnReadyUpdateReceived);

            socket.Connect();
        }
    }

    public void CreateParty(string hostName, bool frontCameraOptIn)
    {
        var request = new CreateRoomRequest
        {
            hostName = hostName,
            frontCameraOptIn = frontCameraOptIn
        };
        socket.Emit("createRoom", request);
    }

    public void JoinParty(string partyId, string playerName, bool frontCameraOptIn, string token = null)
    {
        this.partyId = partyId;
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
        if (!string.IsNullOrEmpty(playerId) && !string.IsNullOrEmpty(playerToken))
        {
            socket.Emit("leave", new { playerId, token = playerToken });
        }
    }

    public void SendReady(bool ready)
    {
        if (!string.IsNullOrEmpty(playerId) && !string.IsNullOrEmpty(playerToken))
        {
            socket.Emit("ready", new { playerId, token = playerToken, ready });
        }
    }

    public void SendAnchorTagged(AnchorData anchor)
    {
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("anchorTagged", new { anchor, taggedBy = playerId });
        }
    }

    public void SendAllStop(string reason)
    {
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("allStop", new { reason, triggeredBy = playerId, timestamp = System.DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() });
        }
    }

    public void RequestPhase(string targetPhase)
    {
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("phaseRequest", new { targetPhase, requestedBy = playerId });
        }
    }

    private void OnSocketConnected(object sender, System.EventArgs e)
    {
        isConnected = true;
        Debug.Log("[SocketClient] Connected to host");
    }

    private void OnSocketDisconnected(object sender, string e)
    {
        isConnected = false;
        Debug.Log($"[SocketClient] Disconnected: {e}");
    }

    private void OnSocketError(object sender, string e)
    {
        Debug.LogError($"[SocketClient] Error: {e}");
    }

    private void OnRoomCreatedReceived(SocketIOResponse response)
    {
        var data = response.GetValue<CreateRoomResponse>();
        if (data.ok)
        {
            playerId = data.hostPlayer.id;
            playerToken = data.hostPlayer.token;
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
        if (socket != null)
        {
            socket.Disconnect();
            socket.Dispose();
        }
    }

    public bool IsConnected => isConnected;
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