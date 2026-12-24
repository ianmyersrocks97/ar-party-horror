using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;
using UnityEngine.XR.ARFoundation;
using UnityEngine.XR.ARSubsystems;
using Unity.XR.CoreUtils;

namespace ARPartyHorror
{
    public static class Phase1Bootstrap
    {
        private static GameObject root;
        private static Font uiFont;

        /// <summary>
        /// Configurable target frame rate. Defaults to 30 fps to stay within mobile
        /// ARCore thermal budgets on Pixel devices while maintaining portrait lock.
        /// </summary>
        public static int TargetFrameRate = 30;

        private class ArRig
        {
            public GameObject Root;
            public ARSession Session;
            public ARPlaneManager Planes;
            public ARRaycastManager Raycasts;
            public ARAnchorManager Anchors;
            public ARCameraManager CameraManager;
        }

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void Boot()
        {
            if (RoomMapperBootstrap.Enabled) return;
            if (HauntP3Bootstrap.Enabled) return;
            if (root != null) return;
            if (Object.FindObjectOfType<Phase1Flow>() != null) return;

            Application.targetFrameRate = Mathf.Clamp(TargetFrameRate, 15, 60);
            Screen.orientation = ScreenOrientation.Portrait;
            uiFont = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");

            root = new GameObject("Phase1Root");
            Object.DontDestroyOnLoad(root);

            var rig = BuildArRig();
            var eventSystem = BuildEventSystem(root.transform);
            var ui = BuildUi(root.transform);

            var socket = root.AddComponent<SocketClient>();
            var anchorMap = rig.Root.AddComponent<AnchorMap>();

            var flowGo = new GameObject("Phase1Flow");
            flowGo.transform.SetParent(root.transform, false);
            flowGo.SetActive(false);
            var flow = flowGo.AddComponent<Phase1Flow>();
            flow.Initialize(ui, socket, anchorMap, rig.Session, rig.Planes, rig.Raycasts, rig.Anchors, rig.CameraManager, eventSystem);
            flowGo.SetActive(true);
            root.AddComponent<Phase0Diagnostics>().Init(rig.Session, rig.Raycasts, rig.Anchors, rig.CameraManager, socket);
        }

        private static ArRig BuildArRig()
        {
            var rigRoot = new GameObject("AR Rig");

            var offset = new GameObject("Camera Offset");
            offset.transform.SetParent(rigRoot.transform, false);

            var cameraObject = new GameObject("Main Camera");
            cameraObject.transform.SetParent(offset.transform, false);
            cameraObject.tag = "MainCamera";
            var camera = cameraObject.AddComponent<Camera>();
            camera.clearFlags = CameraClearFlags.SolidColor;
            camera.backgroundColor = Color.black;
            camera.nearClipPlane = 0.05f;
            camera.farClipPlane = 100f;
            cameraObject.AddComponent<ARCameraManager>();
            cameraObject.AddComponent<ARCameraBackground>();
            cameraObject.AddComponent<UnityEngine.SpatialTracking.TrackedPoseDriver>();

            var origin = rigRoot.AddComponent<XROrigin>();
            origin.Origin = rigRoot;
            origin.Camera = camera;
            origin.CameraFloorOffsetObject = offset;
            origin.CameraYOffset = 0f;
            origin.RequestedTrackingOriginMode = XROrigin.TrackingOriginMode.Device;

            var session = rigRoot.AddComponent<ARSession>();
            rigRoot.AddComponent<ARInputManager>();
            var planes = rigRoot.AddComponent<ARPlaneManager>();
            planes.requestedDetectionMode = PlaneDetectionMode.Horizontal | PlaneDetectionMode.Vertical;
            var raycasts = rigRoot.AddComponent<ARRaycastManager>();
            var anchors = rigRoot.AddComponent<ARAnchorManager>();

            return new ArRig
            {
                Root = rigRoot,
                Session = session,
                Planes = planes,
                Raycasts = raycasts,
                Anchors = anchors,
                CameraManager = cameraObject.GetComponent<ARCameraManager>()
            };
        }

        private static EventSystem BuildEventSystem(Transform parent)
        {
            var go = new GameObject("EventSystem");
            go.transform.SetParent(parent, false);
            var eventSystem = go.AddComponent<EventSystem>();
            go.AddComponent<StandaloneInputModule>();
            return eventSystem;
        }

        private static Phase1Ui BuildUi(Transform parent)
        {
            var canvasObject = new GameObject("Phase1 Canvas", typeof(RectTransform));
            canvasObject.transform.SetParent(parent, false);
            var canvas = canvasObject.AddComponent<Canvas>();
            canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            canvas.sortingOrder = 10;
            var scaler = canvasObject.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1080f, 1920f);
            scaler.screenMatchMode = CanvasScaler.ScreenMatchMode.MatchWidthOrHeight;
            scaler.matchWidthOrHeight = 0.5f;
            canvasObject.AddComponent<GraphicRaycaster>();

            var background = CreateImage(canvasObject.transform, "Background", new Color(0.05f, 0.05f, 0.07f, 1f));
            Stretch(background.rectTransform);
            background.raycastTarget = false;

            var layout = new GameObject("Layout", typeof(RectTransform));
            layout.transform.SetParent(canvasObject.transform, false);
            var layoutRect = (RectTransform)layout.transform;
            layoutRect.anchorMin = Vector2.zero;
            layoutRect.anchorMax = Vector2.one;
            layoutRect.offsetMin = new Vector2(40f, 40f);
            layoutRect.offsetMax = new Vector2(-40f, -40f);
            var vertical = layout.AddComponent<VerticalLayoutGroup>();
            vertical.spacing = 16f;
            vertical.padding = new RectOffset(16, 16, 16, 16);
            vertical.childControlWidth = true;
            vertical.childControlHeight = true;
            vertical.childForceExpandWidth = true;
            vertical.childForceExpandHeight = false;
            vertical.childAlignment = TextAnchor.UpperCenter;

            var ui = new Phase1Ui
            {
                Canvas = canvas,
                EventSystem = Object.FindObjectOfType<EventSystem>()
            };

            ui.TitleText = CreateText(layout.transform, "Title", "HAUNT AR - PHASE 1", 52, TextAnchor.MiddleCenter, 66, Color.white);
            ui.StateText = CreateText(layout.transform, "State", "", 34, TextAnchor.MiddleCenter, 60, new Color(0.75f, 0.8f, 0.9f, 1f));
            ui.RoomCodeText = CreateText(layout.transform, "RoomCode", "", 36, TextAnchor.MiddleCenter, 56, new Color(1f, 0.9f, 0.6f, 1f));

            var lobby = CreateGroup(layout.transform, "LobbyGroup", 16f);
            ui.UrlField = CreateInput(lobby.transform, "UrlField", "http://192.168.1.100:3000", InputField.ContentType.Standard, 0);
            ui.NameField = CreateInput(lobby.transform, "NameField", "Your name", InputField.ContentType.Standard, 16);
            ui.ConnectButton = CreateButton(lobby.transform, "CONNECT", 100, new Color(0.18f, 0.32f, 0.55f, 1f));

            var room = CreateGroup(layout.transform, "RoomGroup", 16f);
            ui.CodeField = CreateInput(room.transform, "CodeField", "6-char room code", InputField.ContentType.Alphanumeric, 6);
            ui.CreateButton = CreateButton(room.transform, "CREATE ROOM (HOST)", 100, new Color(0.2f, 0.45f, 0.3f, 1f));
            ui.JoinButton = CreateButton(room.transform, "JOIN ROOM", 100, new Color(0.45f, 0.35f, 0.18f, 1f));

            var scan = CreateGroup(layout.transform, "ScanGroup", 12f);
            ui.TypeRow = CreateRow(scan.transform, "TypeRow", 92f);
            ui.TypeButtons = new Button[5];
            string[] typeLabels = { "DOOR", "WINDOW", "MIRROR", "VENT", "CORNER" };
            for (int i = 0; i < typeLabels.Length; i++)
            {
                ui.TypeButtons[i] = CreateButton(ui.TypeRow, typeLabels[i], 92, new Color(0.22f, 0.22f, 0.27f, 1f));
            }
            ui.DoneButton = CreateButton(scan.transform, "DONE - REQUEST PLAY", 100, new Color(0.35f, 0.2f, 0.5f, 1f));
            ui.ReadyButton = CreateButton(scan.transform, "I'M READY", 96, new Color(0.25f, 0.3f, 0.45f, 1f));
            ui.CountersText = CreateText(scan.transform, "Counters", "", 28, TextAnchor.MiddleCenter, 58, new Color(0.7f, 0.75f, 0.8f, 1f));
            ui.GuestHintText = CreateText(scan.transform, "GuestHint", "Host is tagging anchors on their phone. Wait for all 5 types.", 30, TextAnchor.MiddleCenter, 100, new Color(0.95f, 0.85f, 0.55f, 1f));

            ui.AllStopButton = CreateButton(layout.transform, "ALL STOP", 116, new Color(0.62f, 0.12f, 0.12f, 1f));
            ui.StatusText = CreateText(layout.transform, "Status", "", 28, TextAnchor.UpperLeft, 170, new Color(0.85f, 0.85f, 0.9f, 1f));

            ui.LobbyGroup = lobby;
            ui.RoomGroup = room;
            ui.ScanGroup = scan;
            ui.BackgroundImage = background;
            return ui;
        }

        private static GameObject CreateGroup(Transform parent, string name, float spacing)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var group = go.AddComponent<VerticalLayoutGroup>();
            group.spacing = spacing;
            group.childControlWidth = true;
            group.childControlHeight = true;
            group.childForceExpandWidth = true;
            group.childForceExpandHeight = false;
            group.childAlignment = TextAnchor.UpperCenter;
            return go;
        }

        private static Transform CreateRow(Transform parent, string name, float height)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var layoutElement = go.AddComponent<LayoutElement>();
            layoutElement.minHeight = height;
            layoutElement.preferredHeight = height;
            var row = go.AddComponent<HorizontalLayoutGroup>();
            row.spacing = 8f;
            row.childControlWidth = true;
            row.childControlHeight = true;
            row.childForceExpandWidth = true;
            row.childForceExpandHeight = true;
            row.childAlignment = TextAnchor.MiddleCenter;
            return go.transform;
        }

        private static Image CreateImage(Transform parent, string name, Color color)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var image = go.AddComponent<Image>();
            image.color = color;
            image.raycastTarget = true;
            return image;
        }

        private static void Stretch(RectTransform rect, float horizontalPadding = 0f, float verticalPadding = 0f)
        {
            rect.anchorMin = Vector2.zero;
            rect.anchorMax = Vector2.one;
            rect.offsetMin = new Vector2(horizontalPadding, verticalPadding);
            rect.offsetMax = new Vector2(-horizontalPadding, -verticalPadding);
        }

        private static Text CreateText(Transform parent, string name, string content, int size, TextAnchor anchor, float height, Color color)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var layoutElement = go.AddComponent<LayoutElement>();
            layoutElement.minHeight = height;
            layoutElement.preferredHeight = height;
            var text = go.AddComponent<Text>();
            text.font = uiFont;
            text.fontSize = size;
            text.text = content;
            text.alignment = anchor;
            text.color = color;
            text.horizontalOverflow = HorizontalWrapMode.Wrap;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            text.raycastTarget = false;
            return text;
        }

        private static InputField CreateInput(Transform parent, string name, string placeholder, InputField.ContentType contentType, int characterLimit)
        {
            var go = new GameObject(name, typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var layoutElement = go.AddComponent<LayoutElement>();
            layoutElement.minHeight = 96f;
            layoutElement.preferredHeight = 96f;
            var background = go.AddComponent<Image>();
            background.color = new Color(0.16f, 0.16f, 0.2f, 1f);

            var input = go.AddComponent<InputField>();

            var textObject = new GameObject("Text", typeof(RectTransform));
            textObject.transform.SetParent(go.transform, false);
            Stretch((RectTransform)textObject.transform, 18f, 12f);
            var text = textObject.AddComponent<Text>();
            text.font = uiFont;
            text.fontSize = 40;
            text.color = Color.white;
            text.alignment = TextAnchor.MiddleLeft;
            text.supportRichText = false;
            text.horizontalOverflow = HorizontalWrapMode.Overflow;
            text.verticalOverflow = VerticalWrapMode.Truncate;
            input.textComponent = text;

            var placeholderObject = new GameObject("Placeholder", typeof(RectTransform));
            placeholderObject.transform.SetParent(go.transform, false);
            Stretch((RectTransform)placeholderObject.transform, 18f, 12f);
            var placeholderText = placeholderObject.AddComponent<Text>();
            placeholderText.font = uiFont;
            placeholderText.fontSize = 40;
            placeholderText.color = new Color(1f, 1f, 1f, 0.35f);
            placeholderText.text = placeholder;
            placeholderText.alignment = TextAnchor.MiddleLeft;
            placeholderText.raycastTarget = false;
            input.placeholder = placeholderText;

            input.contentType = contentType;
            if (characterLimit > 0) input.characterLimit = characterLimit;
            return input;
        }

        private static Button CreateButton(Transform parent, string label, int height, Color color)
        {
            var go = new GameObject(label + " Button", typeof(RectTransform));
            go.transform.SetParent(parent, false);
            var layoutElement = go.AddComponent<LayoutElement>();
            layoutElement.minHeight = height;
            layoutElement.preferredHeight = height;
            var image = go.AddComponent<Image>();
            image.color = color;
            var button = go.AddComponent<Button>();
            button.targetGraphic = image;

            var labelObject = new GameObject("Label", typeof(RectTransform));
            labelObject.transform.SetParent(go.transform, false);
            Stretch((RectTransform)labelObject.transform, 8f, 8f);
            var text = labelObject.AddComponent<Text>();
            text.font = uiFont;
            text.fontSize = 36;
            text.color = Color.white;
            text.alignment = TextAnchor.MiddleCenter;
            text.text = label;
            text.raycastTarget = false;
            return button;
        }
    }

    public class Phase1Ui
    {
        public Canvas Canvas;
        public Image BackgroundImage;
        public EventSystem EventSystem;
        public Text TitleText;
        public Text StateText;
        public Text RoomCodeText;
        public Text CountersText;
        public Text GuestHintText;
        public Text StatusText;
        public InputField UrlField;
        public InputField NameField;
        public InputField CodeField;
        public Button ConnectButton;
        public Button CreateButton;
        public Button JoinButton;
        public Button ReadyButton;
        public Button DoneButton;
        public Button AllStopButton;
        public Button[] TypeButtons;
        public GameObject LobbyGroup;
        public GameObject RoomGroup;
        public GameObject ScanGroup;
        public Transform TypeRow;
    }
}
