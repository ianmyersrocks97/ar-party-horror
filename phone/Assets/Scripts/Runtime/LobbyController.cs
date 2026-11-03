using UnityEngine;
using UnityEngine.UI;
using TMPro;
using System.Collections;

namespace ARPartyHorror
{
    public class LobbyController : MonoBehaviour
    {
        [Header("UI References")]
        [SerializeField] private TMP_InputField playerNameInput;
        [SerializeField] private Toggle frontCameraToggle;
        [SerializeField] private Button joinButton;
        [SerializeField] private Button createPartyButton;
        [SerializeField] private Button scanQRButton;
        [SerializeField] private TMP_Text statusText;
        [SerializeField] private GameObject qrScannerPanel;
        [SerializeField] private RawImage qrCameraPreview;
        [SerializeField] private TMP_InputField manualCodeInput;
        [SerializeField] private Button manualJoinButton;
        [SerializeField] private Button readyButton;

        [Header("Components")]
        [SerializeField] private SocketClient socketClient;
        [SerializeField] private QRJoin qrJoin;
        [SerializeField] private ScanController scanController;

        private string pendingPartyId;
        private string pendingServerUrl;
        private bool isHost = false;

        private void Awake()
        {
            if (socketClient == null) socketClient = FindObjectOfType<SocketClient>();
            if (qrJoin == null) qrJoin = FindObjectOfType<QRJoin>();
            if (scanController == null) scanController = FindObjectOfType<ScanController>();

            joinButton.onClick.AddListener(OnJoinClicked);
            createPartyButton.onClick.AddListener(OnCreatePartyClicked);
            scanQRButton.onClick.AddListener(OnScanQRClicked);
            manualJoinButton.onClick.AddListener(OnManualJoinClicked);
            readyButton.onClick.AddListener(OnReadyClicked);

            qrJoin.OnQRDecoded += OnQRDecoded;
            qrJoin.OnScanError += OnScanError;

            socketClient.OnRoomCreated += OnRoomCreated;
            socketClient.OnJoined += OnJoined;
            socketClient.OnReconnected += OnReconnected;
            socketClient.OnError += OnError;
            socketClient.OnAllStop += OnAllStop;
            socketClient.OnPrivateView += OnPrivateView;
            socketClient.OnPhaseChanged += OnPhaseChanged;
            socketClient.OnReadyUpdate += OnReadyUpdate;
        }

        private void OnDestroy()
        {
            qrJoin.OnQRDecoded -= OnQRDecoded;
            qrJoin.OnScanError -= OnScanError;

            socketClient.OnRoomCreated -= OnRoomCreated;
            socketClient.OnJoined -= OnJoined;
            socketClient.OnReconnected -= OnReconnected;
            socketClient.OnError -= OnError;
            socketClient.OnAllStop -= OnAllStop;
            socketClient.OnPrivateView -= OnPrivateView;
            socketClient.OnPhaseChanged -= OnPhaseChanged;
            socketClient.OnReadyUpdate -= OnReadyUpdate;
        }

        public void SetServerUrl(string url)
        {
            socketClient.SetServerUrl(url);
        }

        private void OnCreatePartyClicked()
        {
            var name = playerNameInput.text.Trim();
            if (string.IsNullOrEmpty(name))
            {
                SetStatus("Enter your name first");
                return;
            }

            isHost = true;
            SetStatus("Creating party...");
            socketClient.CreateParty(name, frontCameraToggle.isOn);
        }

        private void OnJoinClicked()
        {
            var name = playerNameInput.text.Trim();
            if (string.IsNullOrEmpty(name))
            {
                SetStatus("Enter your name first");
                return;
            }

            if (string.IsNullOrEmpty(pendingPartyId))
            {
                SetStatus("Scan QR or enter room code first");
                return;
            }

            isHost = false;
            SetStatus("Joining party...");
            socketClient.JoinParty(pendingPartyId, name, frontCameraToggle.isOn);
        }

        private void OnReadyClicked()
        {
            SetStatus("Marking ready...");
            socketClient.SendReady(true);
        }

        private void OnScanQRClicked()
        {
            qrScannerPanel.SetActive(true);
            qrJoin.StartScanning();
            SetStatus("Scanning QR code...");
        }

        private void OnManualJoinClicked()
        {
            var code = manualCodeInput.text.Trim().ToUpper();
            if (code.Length == 6 && System.Text.RegularExpressions.Regex.IsMatch(code, "^[A-Z0-9]{6}$"))
            {
                pendingPartyId = code;
                pendingServerUrl = null;
                SetStatus($"Room code: {code} - Enter name and press Join");
            }
            else
            {
                SetStatus("Invalid room code (6 chars A-Z, 0-9)");
            }
        }

        private void OnQRDecoded(string serverUrl, string partyId)
        {
            qrScannerPanel.SetActive(false);
            pendingServerUrl = serverUrl;
            pendingPartyId = partyId;

            if (!string.IsNullOrEmpty(serverUrl))
            {
                socketClient.SetServerUrl(serverUrl);
            }

            SetStatus($"Found party: {partyId} - Enter name and press Join");
        }

        private void OnScanError(string error)
        {
            qrScannerPanel.SetActive(false);
            SetStatus($"QR scan error: {error}");
        }

        private void OnRoomCreated(bool success, string error, string playerId, string token, SocketClient.RoomData room, string joinUrl, string qrSvg)
        {
            if (success)
            {
                SetStatus($"Party created! Code: {room.id} - Share QR or code with others");
                // TODO: Display QR code (qrSvg) on screen for others to scan
                readyButton.gameObject.SetActive(true);
            }
            else
            {
                SetStatus($"Failed to create party: {error}");
            }
        }

        private void OnJoined(bool success, string error, string playerId, string token, SocketClient.RoomData room)
        {
            if (success)
            {
                SetStatus($"Joined party {room.id} as {playerNameInput.text} - Waiting for host to start...");
                readyButton.gameObject.SetActive(true);
            }
            else
            {
                SetStatus($"Failed to join: {error}");
            }
        }

        private void OnReconnected(bool success, string error, string playerId, SocketClient.RoomData room, SocketClient.PrivateViewData privateView)
        {
            if (success)
            {
                SetStatus($"Reconnected to party {room.id}");
                if (privateView != null && privateView.phase == "scan")
                {
                    scanController.StartTagging();
                }
            }
            else
            {
                SetStatus($"Reconnect failed: {error}");
            }
        }

        private void OnPhaseChanged(string from, string to)
        {
            if (from == "lobby" && to == "scan")
            {
                if (isHost)
                {
                    scanController.StartTagging();
                }
                else
                {
                    SetStatus("Host is tagging anchors... please wait");
                }
            }
        }

        private void OnReadyUpdate(string playerId, bool ready, bool allReady)
        {
            SetStatus($"Player ready: {ready}, All ready: {allReady}");
            if (allReady && isHost)
            {
                SetStatus("All players ready! Starting scan phase...");
            }
        }

        private void OnError(string code, string message)
        {
            SetStatus($"Error [{code}]: {message}");
        }

        private void OnAllStop(string reason, string triggeredBy)
        {
            SetStatus($"ALL STOP triggered by {triggeredBy}: {reason}");
        }

        private void OnPrivateView(SocketClient.PrivateViewData view)
        {
            Debug.Log($"[LobbyController] Private view received: phase={view.phase}, isHost={view.isHost}");
        }

        private void SetStatus(string message)
        {
            if (statusText != null)
            {
                statusText.text = message;
            }
            Debug.Log($"[LobbyController] {message}");
        }
    }
}