using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using UnityEngine.UI;
using TMPro;

namespace ARPartyHorror
{
    public class PlayController : MonoBehaviour
    {
        [Header("AR Components")]
        [SerializeField] private ARSession arSession;
        [SerializeField] private ARCameraManager arCameraManager;
        [SerializeField] private ARAnchorManager arAnchorManager;

        [Header("UI")]
        [SerializeField] private TextMeshProUGUI statusText;
        [SerializeField] private Button allStopButton;

        [Header("Components")]
        [SerializeField] private SocketClient socketClient;
        [SerializeField] private AnchorMap anchorMap;

        private bool isInPlay = false;

        private void Awake()
        {
            if (socketClient == null) socketClient = FindObjectOfType<SocketClient>();
            if (anchorMap == null) anchorMap = FindObjectOfType<AnchorMap>();

            allStopButton.onClick.AddListener(OnAllStopClicked);

            socketClient.OnPhaseChanged += OnPhaseChanged;
            socketClient.OnAnchorMapUpdate += OnAnchorMapUpdate;
            socketClient.OnAllStop += OnAllStopReceived;
            socketClient.OnPrivateView += OnPrivateViewReceived;
        }

        private void OnDestroy()
        {
            socketClient.OnPhaseChanged -= OnPhaseChanged;
            socketClient.OnAnchorMapUpdate -= OnAnchorMapUpdate;
            socketClient.OnAllStop -= OnAllStopReceived;
            socketClient.OnPrivateView -= OnPrivateViewReceived;
        }

        private void OnPhaseChanged(string from, string to)
        {
            if (to == "play" && !isInPlay)
            {
                EnterPlayMode();
            }
            else if (from == "play" && isInPlay)
            {
                ExitPlayMode();
            }
        }

        private void OnAnchorMapUpdate(SocketClient.AnchorMapData anchorMapData)
        {
            if (!isInPlay) return;

            anchorMap.LoadAnchorMap(anchorMapData);
            anchorMap.RelocalizeAnchors();
            SetStatus($"Anchor map v{anchorMapData.version} loaded, {anchorMapData.anchors.Length} anchors relocalized");
        }

        private void OnPrivateViewReceived(SocketClient.PrivateViewData view)
        {
            if (view.phase == "play" && !isInPlay)
            {
                EnterPlayMode();
            }
        }

        private void EnterPlayMode()
        {
            if (isInPlay) return;
            isInPlay = true;
            SetStatus("PLAY MODE - Overlays locked to real world");
            allStopButton.gameObject.SetActive(true);
        }

        private void ExitPlayMode()
        {
            isInPlay = false;
            allStopButton.gameObject.SetActive(false);
            SetStatus("Exited play mode");
        }

        private void OnAllStopClicked()
        {
            socketClient.SendAllStop("Player pressed ALL STOP");
        }

        private void OnAllStopReceived(string reason, string triggeredBy)
        {
            ExitPlayMode();
            SetStatus($"ALL STOP by {triggeredBy}: {reason}");
        }

        private void SetStatus(string message)
        {
            if (statusText != null) statusText.text = message;
            Debug.Log($"[PlayController] {message}");
        }
    }
}