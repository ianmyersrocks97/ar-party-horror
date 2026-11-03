using UnityEngine;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using UnityEngine.UI;
using TMPro;
using System.Collections.Generic;
using System.Linq;

namespace ARPartyHorror
{
    public class ScanController : MonoBehaviour
    {
        [Header("AR Components")]
        [SerializeField] private ARSession arSession;
        [SerializeField] private ARCameraManager arCameraManager;
        [SerializeField] private ARPlaneManager arPlaneManager;
        [SerializeField] private ARAnchorManager arAnchorManager;

        [Header("UI")]
        [SerializeField] private TextMeshProUGUI statusText;
        [SerializeField] private Button doneTaggingButton;
        [SerializeField] private GameObject anchorTypePanel;
        [SerializeField] private Transform anchorTypeButtonContainer;
        [SerializeField] private GameObject anchorTypeButtonPrefab;

        [Header("Components")]
        [SerializeField] private SocketClient socketClient;
        [SerializeField] private AnchorMap anchorMap;

        private string selectedAnchorType = "door";
        private bool isTagging = false;
        private List<ARPlane> trackedPlanes = new List<ARPlane>();

        private readonly string[] anchorTypes = { "door", "window", "mirror", "vent", "corner" };

        private void Awake()
        {
            if (socketClient == null) socketClient = FindObjectOfType<SocketClient>();
            if (anchorMap == null) anchorMap = FindObjectOfType<AnchorMap>();

            doneTaggingButton.onClick.AddListener(OnDoneTaggingClicked);
            doneTaggingButton.interactable = false;

            CreateAnchorTypeButtons();

            arPlaneManager.planesChanged += OnPlanesChanged;

            socketClient.OnAnchorMapUpdate += OnAnchorMapUpdateReceived;
            socketClient.OnPhaseChanged += OnPhaseChangedReceived;
        }

        private void OnDestroy()
        {
            arPlaneManager.planesChanged -= OnPlanesChanged;
            socketClient.OnAnchorMapUpdate -= OnAnchorMapUpdateReceived;
            socketClient.OnPhaseChanged -= OnPhaseChangedReceived;
        }

        private void CreateAnchorTypeButtons()
        {
            foreach (var type in anchorTypes)
            {
                var btnObj = Instantiate(anchorTypeButtonPrefab, anchorTypeButtonContainer);
                var btn = btnObj.GetComponent<Button>();
                var text = btnObj.GetComponentInChildren<TextMeshProUGUI>();
                text.text = type.ToUpper();
                btn.onClick.AddListener(() => SelectAnchorType(type));
            }
        }

        private void SelectAnchorType(string type)
        {
            selectedAnchorType = type;
            SetStatus($"Selected: {type} - Tap a plane to tag");
        }

        private void OnPlanesChanged(ARPlanesChangedEventArgs args)
        {
            foreach (var plane in args.added)
            {
                trackedPlanes.Add(plane);
                plane.boundaryChanged += OnPlaneBoundaryChanged;
            }
            foreach (var plane in args.updated)
            {
                if (!trackedPlanes.Contains(plane))
                {
                    trackedPlanes.Add(plane);
                    plane.boundaryChanged += OnPlaneBoundaryChanged;
                }
            }
            foreach (var plane in args.removed)
            {
                trackedPlanes.Remove(plane);
                plane.boundaryChanged -= OnPlaneBoundaryChanged;
            }
        }

        private void OnPlaneBoundaryChanged(ARPlane plane)
        {
            // Plane updated, could update visualizer
        }

        private void Update()
        {
            if (!isTagging) return;

            if (Input.touchCount > 0 && Input.GetTouch(0).phase == TouchPhase.Began)
            {
                var touch = Input.GetTouch(0);
                TryTagAnchorAtScreenPosition(touch.position);
            }
#if UNITY_EDITOR
            if (Input.GetMouseButtonDown(0))
            {
                TryTagAnchorAtScreenPosition(Input.mousePosition);
            }
#endif
        }

        private void TryTagAnchorAtScreenPosition(Vector2 screenPos)
        {
            var hits = new List<ARRaycastHit>();
            var raycastManager = FindObjectOfType<ARRaycastManager>();
            if (raycastManager == null) return;

            if (raycastManager.Raycast(screenPos, hits, TrackableType.PlaneWithinPolygon))
            {
                var hit = hits[0];
                var plane = arPlaneManager.GetPlane(hit.trackableId);
                if (plane != null)
                {
                    TagAnchorAtHit(hit, plane);
                }
            }
        }

        private void TagAnchorAtHit(ARRaycastHit hit, ARPlane plane)
        {
            var anchorName = $"{selectedAnchorType}_{anchorMap.Anchors.Count + 1}";
            var anchorData = new SocketClient.AnchorData
            {
                id = System.Guid.NewGuid().ToString(),
                type = selectedAnchorType,
                name = anchorName,
                position = new SocketClient.Vector3Data
                {
                    x = hit.pose.position.x,
                    y = hit.pose.position.y,
                    z = hit.pose.position.z
                },
                rotation = new SocketClient.QuaternionData
                {
                    x = hit.pose.rotation.x,
                    y = hit.pose.rotation.y,
                    z = hit.pose.rotation.z,
                    w = hit.pose.rotation.w
                },
                scale = new SocketClient.Vector3Data { x = 1, y = 1, z = 1 },
                trackableId = plane.trackableId.ToString()
            };

            socketClient.SendAnchorTagged(anchorData);
            SetStatus($"Tagged {anchorName} at {hit.pose.position}");

            // Check if all 5 types tagged
            var taggedTypes = anchorMap.Anchors.Values.Select(e => e.type).Distinct().ToList();
            if (taggedTypes.Count >= 5)
            {
                doneTaggingButton.interactable = true;
                SetStatus("All 5 anchor types tagged! Press Done to start play.");
            }
        }

        public void StartTagging()
        {
            isTagging = true;
            anchorTypePanel.SetActive(true);
            doneTaggingButton.gameObject.SetActive(true);
            SelectAnchorType("door");
            SetStatus("Tap surfaces to tag anchors. Start with DOOR.");
        }

        private void OnAnchorMapUpdateReceived(SocketClient.AnchorMapData anchorMapData)
        {
            anchorMap.LoadAnchorMap(anchorMapData);
            SetStatus($"Anchor map v{anchorMapData.version} received: {anchorMapData.anchors.Length} anchors");

            // Update local UI with confirmed anchors
            var taggedTypes = anchorMap.Anchors.Values.Select(e => e.type).Distinct().ToList();
            if (taggedTypes.Count >= 5)
            {
                doneTaggingButton.interactable = true;
                SetStatus("All 5 anchor types confirmed! Press Done to start play.");
            }
        }

        private void OnPhaseChangedReceived(string from, string to)
        {
            if (from == "scan" && to == "play")
            {
                isTagging = false;
                anchorTypePanel.SetActive(false);
                doneTaggingButton.gameObject.SetActive(false);
                SetStatus("Entering PLAY mode...");
            }
        }

        private void OnDoneTaggingClicked()
        {
            isTagging = false;
            anchorTypePanel.SetActive(false);
            doneTaggingButton.gameObject.SetActive(false);
            SetStatus("Sending anchor map to host...");
            socketClient.RequestPhase("play");
        }

        private void SetStatus(string message)
        {
            if (statusText != null) statusText.text = message;
            Debug.Log($"[ScanController] {message}");
        }
    }
}