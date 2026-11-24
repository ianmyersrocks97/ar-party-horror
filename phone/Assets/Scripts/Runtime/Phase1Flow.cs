using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;

namespace ARPartyHorror
{
    public class Phase1Flow : MonoBehaviour
    {
        private const string UrlPrefKey = "phase1.url";
        private const string NamePrefKey = "phase1.name";
        private const string DefaultUrl = "http://192.168.1.100:3000";
        private static readonly string[] AnchorTypes = { "door", "window", "mirror", "vent", "corner" };

        private Phase1Ui ui;
        private SocketClient socket;
        private AnchorMap anchorMap;
        private ARSession session;
        private ARPlaneManager planeManager;
        private ARRaycastManager raycastManager;
        private ARAnchorManager anchorManager;
        private ARCameraManager cameraManager;
        private EventSystem eventSystem;

        private readonly HashSet<string> acceptedTypes = new HashSet<string>();
        private readonly HashSet<string> pendingTypes = new HashSet<string>();
        private readonly Dictionary<string, GameObject> markers = new Dictionary<string, GameObject>();
        private readonly List<ARRaycastHit> raycastHits = new List<ARRaycastHit>();

        private bool subscribed;
        private bool isHost;
        private bool inRoom;
        private bool isStopped;
        private bool doneSent;
        private bool readySent;
        private string phase = "lobby";
        private string selectedType = AnchorTypes[0];
        private int lastAnchorVersion = -1;
        private float arCheckTimer;
        private ARSessionState lastArState = ARSessionState.None;

        public void Initialize(Phase1Ui phase1Ui, SocketClient socketClient, AnchorMap map, ARSession arSession,
            ARPlaneManager planes, ARRaycastManager raycasts, ARAnchorManager anchors, ARCameraManager camera,
            EventSystem eventSystemRef)
        {
            ui = phase1Ui;
            socket = socketClient;
            anchorMap = map;
            session = arSession;
            planeManager = planes;
            raycastManager = raycasts;
            anchorManager = anchors;
            cameraManager = camera;
            eventSystem = eventSystemRef;
        }

        private void Start()
        {
            Subscribe();
            ui.UrlField.text = PlayerPrefs.GetString(UrlPrefKey, DefaultUrl);
            ui.NameField.text = PlayerPrefs.GetString(NamePrefKey, "");
            SetStatus("Enter the host LAN URL and your name, then CONNECT.");
            RefreshUi();
        }

        private void OnDestroy()
        {
            if (!subscribed) return;
            subscribed = false;
            if (socket != null)
            {
                socket.Connected -= HandleSocketConnected;
                socket.Disconnected -= HandleSocketDisconnected;
                socket.OnRoomCreated -= HandleRoomCreated;
                socket.OnJoined -= HandleJoined;
                socket.OnPlayerJoined -= HandlePlayerJoined;
                socket.OnPlayerLeft -= HandlePlayerLeft;
                socket.OnPhaseChanged -= HandlePhaseChanged;
                socket.OnAnchorMapUpdate -= HandleAnchorMapUpdate;
                socket.OnAllStop -= HandleAllStop;
                socket.OnError -= HandleServerError;
                socket.OnPrivateView -= HandlePrivateView;
                socket.OnReadyUpdate -= HandleReadyUpdate;
            }
            ARSession.stateChanged -= HandleSessionStateChanged;
            if (ui != null)
            {
                ui.ConnectButton.onClick.RemoveAllListeners();
                ui.CreateButton.onClick.RemoveAllListeners();
                ui.JoinButton.onClick.RemoveAllListeners();
                ui.ReadyButton.onClick.RemoveAllListeners();
                ui.DoneButton.onClick.RemoveAllListeners();
                ui.AllStopButton.onClick.RemoveAllListeners();
                if (ui.TypeButtons != null)
                {
                    foreach (var button in ui.TypeButtons) button.onClick.RemoveAllListeners();
                }
            }
            ClearMarkers();
        }

        private void Subscribe()
        {
            if (subscribed || socket == null) return;
            subscribed = true;
            socket.Connected += HandleSocketConnected;
            socket.Disconnected += HandleSocketDisconnected;
            socket.OnRoomCreated += HandleRoomCreated;
            socket.OnJoined += HandleJoined;
            socket.OnPlayerJoined += HandlePlayerJoined;
            socket.OnPlayerLeft += HandlePlayerLeft;
            socket.OnPhaseChanged += HandlePhaseChanged;
            socket.OnAnchorMapUpdate += HandleAnchorMapUpdate;
            socket.OnAllStop += HandleAllStop;
            socket.OnError += HandleServerError;
            socket.OnPrivateView += HandlePrivateView;
            socket.OnReadyUpdate += HandleReadyUpdate;

            ARSession.stateChanged += HandleSessionStateChanged;

            ui.ConnectButton.onClick.AddListener(OnConnectClicked);
            ui.CreateButton.onClick.AddListener(OnCreateClicked);
            ui.JoinButton.onClick.AddListener(OnJoinClicked);
            ui.ReadyButton.onClick.AddListener(OnReadyClicked);
            ui.DoneButton.onClick.AddListener(OnDoneClicked);
            ui.AllStopButton.onClick.AddListener(OnAllStopClicked);
            for (int i = 0; i < ui.TypeButtons.Length && i < AnchorTypes.Length; i++)
            {
                var type = AnchorTypes[i];
                ui.TypeButtons[i].onClick.AddListener(() => SelectType(type));
            }
        }

        private void Update()
        {
            if (!subscribed) return;
            arCheckTimer -= Time.deltaTime;
            if (arCheckTimer <= 0f)
            {
                arCheckTimer = 1f;
                CheckArStatus();
            }
            if (!CanTag()) return;
            if (Input.touchCount > 0)
            {
                var touch = Input.GetTouch(0);
                if (touch.phase == TouchPhase.Began && !IsPointerOverUi(touch.fingerId)) TryTag(touch.position);
                return;
            }
#if UNITY_EDITOR
            if (Input.GetMouseButtonDown(0) && !IsPointerOverUi(-1)) TryTag(Input.mousePosition);
#endif
        }

        private void OnConnectClicked()
        {
            var url = (ui.UrlField.text ?? "").Trim();
            if (!SocketClient.IsAbsoluteHttpUrl(url))
            {
                SetStatus("Enter a valid http:// or https:// LAN URL (example http://192.168.1.100:3000).");
                return;
            }
            var name = NormalizeName(ui.NameField.text);
            if (name == null)
            {
                SetStatus("Enter a player name of 2-16 characters.");
                return;
            }
            PlayerPrefs.SetString(UrlPrefKey, url);
            PlayerPrefs.SetString(NamePrefKey, name);
            PlayerPrefs.Save();
            socket.SetServerUrl(url);
            socket.Connect();
            SetStatus("Connecting to " + url + " ...");
            RefreshUi();
        }

        private void OnCreateClicked()
        {
            if (!CanUseNetwork())
            {
                SetStatus("Connect to the host first.");
                return;
            }
            var name = NormalizeName(ui.NameField.text);
            if (name == null)
            {
                SetStatus("Enter a player name of 2-16 characters.");
                return;
            }
            PlayerPrefs.SetString(NamePrefKey, name);
            PlayerPrefs.Save();
            socket.CreateParty(name, false);
            SetStatus("Creating room...");
            RefreshUi();
        }

        private void OnJoinClicked()
        {
            if (!CanUseNetwork())
            {
                SetStatus("Connect to the host first.");
                return;
            }
            var name = NormalizeName(ui.NameField.text);
            if (name == null)
            {
                SetStatus("Enter a player name of 2-16 characters.");
                return;
            }
            var code = NormalizeCode(ui.CodeField.text);
            if (code == null)
            {
                SetStatus("Room code must be 6 letters or digits.");
                return;
            }
            PlayerPrefs.SetString(NamePrefKey, name);
            PlayerPrefs.Save();
            socket.JoinParty(code, name, false);
            SetStatus("Joining " + code + " ...");
            RefreshUi();
        }

        private void OnReadyClicked()
        {
            if (!CanUseNetwork() || !inRoom || readySent || phase == "play" || phase == "ended") return;
            socket.SendReady(true);
            readySent = true;
            SetStatus("Ready sent.");
            RefreshUi();
        }

        private void OnDoneClicked()
        {
            if (!inRoom || isStopped || phase != "scan") return;
            if (!isHost)
            {
                SetStatus("Only the host can request PLAY.");
                return;
            }
            if (!CanUseNetwork())
            {
                SetStatus("Connect to the host first.");
                return;
            }
            if (acceptedTypes.Count < AnchorTypes.Length)
            {
                SetStatus("Tag all 5 anchor types first (" + acceptedTypes.Count + "/5 accepted).");
                return;
            }
            if (doneSent) return;
            socket.RequestPhase("play");
            doneSent = true;
            SetStatus("Requested PLAY. Waiting for confirmation.");
            RefreshUi();
        }

        private void OnAllStopClicked()
        {
            if (!inRoom || isStopped) return;
            socket.SendAllStop("Player pressed ALL STOP");
            HandleStop("You pressed ALL STOP.");
        }

        private void SelectType(string type)
        {
            if (!CanTag())
            {
                SetStatus("Tagging is not active.");
                return;
            }
            selectedType = type;
            SetStatus("Selected " + type.ToUpperInvariant() + ". Tap a detected plane.");
            RefreshUi();
        }

        private void HandleSocketConnected()
        {
            SetStatus("Connected to the host.");
            RefreshUi();
        }

        private void HandleSocketDisconnected(string reason)
        {
            pendingTypes.Clear();
            SetStatus(inRoom
                ? "Disconnected: " + reason + ". Reconnect and join again to continue."
                : "Disconnected: " + reason);
            RefreshUi();
        }

        private void HandleRoomCreated(bool success, string error, string playerId, string token, RoomData room, string joinUrl, string qrSvg)
        {
            if (!success)
            {
                SetStatus("Create room failed: " + error);
                RefreshUi();
                return;
            }
            isHost = true;
            EnterRoom(room != null ? room.phase : "scan");
            SetStatus("Room " + socket.PartyId + " created. Tag 5 different anchor types.");
            RefreshUi();
        }

        private void HandleJoined(bool success, string error, string playerId, string token, RoomData room)
        {
            if (!success)
            {
                SetStatus("Join failed: " + error);
                RefreshUi();
                return;
            }
            isHost = false;
            EnterRoom(room != null ? room.phase : "scan");
            SetStatus("Joined room " + socket.PartyId + " as guest.");
            RefreshUi();
        }

        private void HandlePlayerJoined(PlayerData player)
        {
            if (!inRoom) return;
            SetStatus((player != null && !string.IsNullOrEmpty(player.name) ? player.name : "A player") + " joined.");
            RefreshUi();
        }

        private void HandlePlayerLeft(string leftPlayerId)
        {
            if (!inRoom) return;
            SetStatus("A player left the room.");
            RefreshUi();
        }

        private void HandlePhaseChanged(string from, string to)
        {
            if (string.IsNullOrEmpty(to)) return;
            if (to == "ended")
            {
                HandleStop("Phase ended by authority.");
                return;
            }
            phase = to;
            if (to == "play")
            {
                doneSent = true;
                SetStatus("PLAY phase started. Anchors are locked.");
            }
            else if (to == "scan")
            {
                SetStatus("SCAN phase.");
            }
            RefreshUi();
        }

        private void HandleAnchorMapUpdate(AnchorMapData data)
        {
            if (data == null || !inRoom || isStopped) return;
            ApplyAnchorMap(data);
            RefreshUi();
        }

        private void HandleAllStop(string reason, string triggeredBy)
        {
            HandleStop("ALL STOP from " + (string.IsNullOrEmpty(triggeredBy) ? "server" : triggeredBy) + ": " + reason);
        }

        private void HandleServerError(string code, string message)
        {
            SetStatus("Server error " + code + ": " + message);
            RefreshUi();
        }

        private void HandlePrivateView(PrivateViewData view)
        {
            if (view == null || !inRoom || isStopped) return;
            if (view.phase == "ended")
            {
                HandleStop("Phase ended.");
                return;
            }
            if (!string.IsNullOrEmpty(view.phase) && view.phase != phase)
            {
                phase = view.phase;
                if (phase == "play") doneSent = true;
            }
            RefreshUi();
        }

        private void HandleReadyUpdate(string playerId, bool ready, bool allReady)
        {
            if (!inRoom) return;
            SetStatus(allReady ? "All players ready." : (ready ? "A player is ready." : "A player is not ready."));
            RefreshUi();
        }

        private void HandleSessionStateChanged(ARSessionStateChangedEventArgs args)
        {
            arCheckTimer = 0f;
        }

        private void EnterRoom(string roomPhase)
        {
            inRoom = true;
            isStopped = roomPhase == "ended";
            doneSent = roomPhase == "play" || isStopped;
            readySent = false;
            phase = string.IsNullOrEmpty(roomPhase) ? "scan" : roomPhase;
            acceptedTypes.Clear();
            pendingTypes.Clear();
            lastAnchorVersion = -1;
            ClearMarkers();
        }

        private void ApplyAnchorMap(AnchorMapData data)
        {
            if (data.anchors != null && data.version != lastAnchorVersion)
            {
                lastAnchorVersion = data.version;
                anchorMap.LoadAnchorMap(data);
            }
            acceptedTypes.Clear();
            if (data.anchors != null)
            {
                foreach (var anchor in data.anchors)
                {
                    if (anchor != null && !string.IsNullOrEmpty(anchor.type)) acceptedTypes.Add(anchor.type);
                }
            }
            pendingTypes.RemoveWhere(t => acceptedTypes.Contains(t));
            RebuildMarkers(data.anchors);
        }

        private void HandleStop(string message)
        {
            if (!inRoom) return;
            isStopped = true;
            phase = "ended";
            pendingTypes.Clear();
            ClearMarkers();
            SetStatus(message + " Tagging disabled.");
            RefreshUi();
        }

        private void CheckArStatus()
        {
            if (session == null) return;
            var state = ARSession.state;
            if (state != lastArState)
            {
                lastArState = state;
                if (state == ARSessionState.Unsupported) SetStatus("AR is not supported on this device.");
                else if (state == ARSessionState.NeedsInstall) SetStatus("AR services need to be installed on this device.");
                else if (state == ARSessionState.SessionInitializing) SetStatus("AR is starting; move the phone slowly to find planes.");
                else if (state == ARSessionState.SessionTracking) SetStatus("AR tracking active. Tag anchors by tapping planes.");
            }
            if (ui != null && ui.CountersText != null)
            {
                var planeCount = planeManager != null ? planeManager.trackables.count : 0;
                var cameraNote = cameraManager != null && !cameraManager.permissionGranted ? " | camera permission pending" : "";
                ui.CountersText.text = "planes " + planeCount + " | anchors v" + Mathf.Max(0, lastAnchorVersion) +
                    " | types " + acceptedTypes.Count + "/5 | " + state + cameraNote;
            }
        }

        private void TryTag(Vector2 screenPosition)
        {
            raycastHits.Clear();
            if (!raycastManager.Raycast(screenPosition, raycastHits, TrackableType.PlaneWithinPolygon) || raycastHits.Count == 0)
            {
                SetStatus("No plane hit. Aim at a detected surface and tap again.");
                RefreshUi();
                return;
            }
            var hit = raycastHits[0];
            var plane = planeManager.GetPlane(hit.trackableId);
            if (plane == null)
            {
                SetStatus("Plane not ready. Move the phone slowly and tap again.");
                RefreshUi();
                return;
            }
            if (acceptedTypes.Contains(selectedType) || pendingTypes.Contains(selectedType))
            {
                SetStatus(selectedType.ToUpperInvariant() + " is already tagged.");
                RefreshUi();
                return;
            }
            var pose = hit.pose;
            var anchor = new AnchorData
            {
                id = Guid.NewGuid().ToString(),
                type = selectedType,
                name = selectedType + "_" + (acceptedTypes.Count + pendingTypes.Count + 1),
                position = new Vector3Data { x = pose.position.x, y = pose.position.y, z = pose.position.z },
                rotation = new QuaternionData { x = pose.rotation.x, y = pose.rotation.y, z = pose.rotation.z, w = pose.rotation.w },
                scale = new Vector3Data { x = 1f, y = 1f, z = 1f },
                trackableId = plane.trackableId.ToString()
            };
            socket.SendAnchorTagged(anchor);
            pendingTypes.Add(selectedType);
            SetStatus("Tagged " + anchor.name + ". Waiting for host confirmation.");
            RefreshUi();
        }

        private bool CanTag()
        {
            return inRoom && isHost && !isStopped && phase == "scan" && CanUseNetwork() && !Phase0Diagnostics.Paused
                && planeManager != null && raycastManager != null;
        }

        private bool CanUseNetwork()
        {
            return socket != null && socket.IsConnected;
        }

        private bool IsPointerOverUi(int fingerId)
        {
            if (eventSystem == null) return false;
            return fingerId >= 0 ? eventSystem.IsPointerOverGameObject(fingerId) : eventSystem.IsPointerOverGameObject();
        }

        private void RebuildMarkers(AnchorData[] anchors)
        {
            var seen = new HashSet<string>();
            if (anchors != null)
            {
                foreach (var data in anchors)
                {
                    if (data == null || string.IsNullOrEmpty(data.id)) continue;
                    seen.Add(data.id);
                    if (!markers.TryGetValue(data.id, out var marker) || marker == null)
                    {
                        marker = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                        marker.name = "AnchorMarker_" + data.type;
                        marker.transform.localScale = Vector3.one * 0.08f;
                        var collider = marker.GetComponent<Collider>();
                        if (collider != null) Destroy(collider);
                        markers[data.id] = marker;
                    }
                    if (data.position != null)
                    {
                        marker.transform.position = new Vector3(data.position.x, data.position.y, data.position.z);
                    }
                    if (data.rotation != null)
                    {
                        marker.transform.rotation = new Quaternion(data.rotation.x, data.rotation.y, data.rotation.z, data.rotation.w);
                    }
                }
            }
            var stale = new List<string>();
            foreach (var pair in markers)
            {
                if (!seen.Contains(pair.Key)) stale.Add(pair.Key);
            }
            foreach (var key in stale)
            {
                if (markers.TryGetValue(key, out var marker) && marker != null) Destroy(marker);
                markers.Remove(key);
            }
        }

        private void ClearMarkers()
        {
            foreach (var marker in markers.Values)
            {
                if (marker != null) Destroy(marker);
            }
            markers.Clear();
        }

        private void RefreshUi()
        {
            if (ui == null || socket == null) return;
            bool net = CanUseNetwork();
            bool inLobby = inRoom && !isStopped && phase == "lobby";
            bool canScan = inRoom && !isStopped && phase == "scan";
            bool readyAllowed = inLobby || canScan;
            bool hostTagging = canScan && isHost && net;
            bool guestWaiting = canScan && !isHost;

            ui.LobbyGroup.SetActive(!inRoom);
            ui.RoomGroup.SetActive(!inRoom);
            ui.ScanGroup.SetActive(inRoom && !isStopped);
            ui.GuestHintText.gameObject.SetActive(guestWaiting);
            ui.TypeRow.gameObject.SetActive(hostTagging);
            ui.DoneButton.gameObject.SetActive(canScan && isHost);
            ui.ReadyButton.gameObject.SetActive(readyAllowed);
            ui.AllStopButton.gameObject.SetActive(inRoom);

            ui.UrlField.interactable = !inRoom && !net;
            ui.NameField.interactable = !inRoom;
            ui.CodeField.interactable = !inRoom && net;
            ui.ConnectButton.interactable = !net && !socket.IsConnecting;
            ui.CreateButton.interactable = !inRoom && net;
            ui.JoinButton.interactable = !inRoom && net;
            ui.ReadyButton.interactable = readyAllowed && net && !readySent;
            ui.DoneButton.interactable = canScan && isHost && net && !doneSent && acceptedTypes.Count >= AnchorTypes.Length;
            ui.AllStopButton.interactable = inRoom && net && !isStopped;

            if (ui.BackgroundImage != null)
            {
                var bg = ui.BackgroundImage.color;
                bg.a = (phase == "lobby") ? 1f : 0f;
                ui.BackgroundImage.color = bg;
            }

            for (int i = 0; i < ui.TypeButtons.Length && i < AnchorTypes.Length; i++)
            {
                var type = AnchorTypes[i];
                bool accepted = acceptedTypes.Contains(type);
                bool pending = pendingTypes.Contains(type);
                var image = ui.TypeButtons[i].targetGraphic as Image;
                if (image != null)
                {
                    if (accepted) image.color = new Color(0.13f, 0.5f, 0.22f, 1f);
                    else if (pending) image.color = new Color(0.62f, 0.5f, 0.1f, 1f);
                    else if (selectedType == type) image.color = new Color(0.62f, 0.28f, 0.12f, 1f);
                    else image.color = new Color(0.22f, 0.22f, 0.27f, 1f);
                }
                ui.TypeButtons[i].interactable = hostTagging && !accepted && !pending;
            }

            ui.StateText.text = BuildState(net);
            ui.RoomCodeText.text = inRoom ? "ROOM " + socket.PartyId + "   " + (isHost ? "HOST" : "GUEST") : "";
        }

        private string BuildState(bool net)
        {
            string connection = net ? "CONNECTED" : (socket.IsConnecting ? "CONNECTING" : "DISCONNECTED");
            if (!inRoom) return connection + "  |  phase: " + phase;
            return connection + "  |  " + (isHost ? "HOST" : "GUEST") + "  |  phase: " + phase + (isStopped ? "  |  STOPPED" : "");
        }

        private void SetStatus(string message)
        {
            if (ui != null && ui.StatusText != null) ui.StatusText.text = message;
            Debug.Log("[Phase1] " + message);
        }

        private static string NormalizeName(string raw)
        {
            var name = (raw ?? "").Trim();
            if (name.Length < 2 || name.Length > 16) return null;
            return name;
        }

        private static string NormalizeCode(string raw)
        {
            var code = (raw ?? "").Trim().ToUpperInvariant().Replace(" ", "");
            if (code.Length != 6) return null;
            foreach (var c in code)
            {
                if (!char.IsLetterOrDigit(c)) return null;
            }
            return code;
        }
    }
}
