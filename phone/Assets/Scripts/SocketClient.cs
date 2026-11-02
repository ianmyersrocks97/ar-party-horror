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
    private bool isConnected = false;

    public delegate void OnJoinedHandler(bool success, string error, string playerId, RoomData room);
    public event OnJoinedHandler OnJoined;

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

        socket.On("joined", OnJoinedReceived);
        socket.On("playerJoined", OnPlayerJoinedReceived);
        socket.On("playerLeft", OnPlayerLeftReceived);
        socket.On("phaseChanged", OnPhaseChangedReceived);
        socket.On("anchorMapUpdate", OnAnchorMapUpdateReceived);
        socket.On("allStop", OnAllStopReceived);
        socket.On("error", OnErrorReceived);
        socket.On("privateView", OnPrivateViewReceived);
    }

    public void Connect()
    {
        if (!isConnected)
        {
            socket.Connect();
        }
    }

    public void JoinParty(string partyId, string playerName, bool frontCameraOptIn)
    {
        this.partyId = partyId;
        var request = new JoinRequest
        {
            partyId = partyId,
            playerName = playerName,
            frontCameraOptIn = frontCameraOptIn
        };
        socket.Emit("join", request);
    }

    public void LeaveParty()
    {
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("leave", new { playerId });
        }
    }

    public void SendReady()
    {
        if (!string.IsNullOrEmpty(playerId))
        {
            socket.Emit("ready", new { playerId });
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

    private void OnJoinedReceived(SocketIOResponse response)
    {
        var data = response.GetValue<JoinResponse>();
        playerId = data.playerId;
        OnJoined?.Invoke(data.ok, data.error, data.playerId, data.room);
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
    public string PartyId => partyId;
}

[System.Serializable]
public class JoinRequest
{
    public string partyId;
    public string playerName;
    public bool frontCameraOptIn;
}

[System.Serializable]
public class JoinResponse
{
    public bool ok;
    public string playerId;
    public RoomData room;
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