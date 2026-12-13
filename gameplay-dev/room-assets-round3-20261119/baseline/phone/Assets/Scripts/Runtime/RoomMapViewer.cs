using System;
using System.Collections.Generic;
using System.IO;
using System.Threading.Tasks;
using GLTFast;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror
{
    // Reuse Unity glTFast for the actual reconstructed mesh; this camera is never AR tracking.
    public sealed class RoomMapViewer : MonoBehaviour
    {
        const int MapLayer = 30;
        GltfImport importer;
        GameObject model, overlay;
        Camera viewCamera;
        RawImage image;
        RenderTexture texture;
        Text status;
        Vector3 center;
        float radius, yaw = 30, pitch = 20, distance;
        int generation;
        string file;
        bool loading;

        public async Task<bool> ShowFile(string absolutePath)
        {
            if (loading || !File.Exists(absolutePath)) return false;
            if (model && file == absolutePath) { overlay.SetActive(true); viewCamera.enabled = true; ResetView(); return true; }
            Clear();
            loading = true;
            int current = generation;
            var candidate = new GltfImport();
            GameObject sceneRoot = null;
            try
            {
                BuildOverlay();
                status.text = "Loading your 3D map...";
                if (!await candidate.Load(new Uri(absolutePath).AbsoluteUri)) throw new Exception("Could not read the downloaded 3D map.");
                if (!this || current != generation) return false;
                sceneRoot = new GameObject("Reconstructed room");
                if (!await candidate.InstantiateMainSceneAsync(sceneRoot.transform)) throw new Exception("Could not create the 3D scene.");
                if (!this || current != generation) return false;
                var renderers = sceneRoot.GetComponentsInChildren<Renderer>(true);
                if (renderers.Length == 0) throw new Exception("The map has no visible geometry.");
                var bounds = renderers[0].bounds;
                foreach (var renderer in renderers) bounds.Encapsulate(renderer.bounds);
                foreach (var node in sceneRoot.GetComponentsInChildren<Transform>(true)) node.gameObject.layer = MapLayer;
                float fullRadius = bounds.extents.magnitude;
                if (float.IsNaN(fullRadius) || float.IsInfinity(fullRadius) || fullRadius <= 0) throw new Exception("The map has invalid dimensions.");
                var focus = FocusBounds(sceneRoot, bounds);
                radius = focus.extents.magnitude;
                center = focus.center;
                importer = candidate; candidate = null;
                model = sceneRoot; sceneRoot = null;
                file = absolutePath;
                viewCamera.nearClipPlane = Mathf.Max(0.001f, radius * 0.001f);
                viewCamera.farClipPlane = fullRadius * 100f;
                viewCamera.enabled = true;
                ResetView();
                status.text = "Drag to rotate. Pinch to zoom. Geometry and measurements are estimates.";
                Debug.Log("ROOM_MAP_VIEW_READY renderers=" + renderers.Length);
                return true;
            }
            catch (Exception error)
            {
                if (this && current == generation && status) status.text = error.Message;
                return false;
            }
            finally
            {
                if (sceneRoot) Destroy(sceneRoot);
                candidate?.Dispose();
                if (current == generation) loading = false;
            }
        }

        public void ResetView()
        {
            if (!viewCamera) return;
            yaw = 30; pitch = 20;
            distance = Mathf.Max(0.1f, radius / Mathf.Sin(viewCamera.fieldOfView * Mathf.Deg2Rad * 0.5f) / Mathf.Min(1f, viewCamera.aspect) * 1.15f);
            UpdateCamera();
        }

        static Bounds FocusBounds(GameObject scene, Bounds fallback)
        {
            var x = new List<float>(); var y = new List<float>(); var z = new List<float>();
            var vertices = new List<Vector3>();
            foreach (var filter in scene.GetComponentsInChildren<MeshFilter>())
            {
                var mesh = filter.sharedMesh;
                if (!mesh || !mesh.isReadable) continue;
                mesh.GetVertices(vertices);
                int stride = Mathf.Max(1, vertices.Count / 512);
                for (int i = 0; i < vertices.Count; i += stride)
                {
                    var p = filter.transform.TransformPoint(vertices[i]);
                    if (float.IsNaN(p.x + p.y + p.z) || float.IsInfinity(p.x + p.y + p.z)) continue;
                    x.Add(p.x); y.Add(p.y); z.Add(p.z);
                }
            }
            if (x.Count < 100) return fallback;
            x.Sort(); y.Sort(); z.Sort();
            // Focus on the room, keeping distant window/exterior geometry available when zooming out.
            int low = x.Count / 100, high = x.Count - 1 - low;
            var min = new Vector3(x[low], y[low], z[low]);
            var max = new Vector3(x[high], y[high], z[high]);
            return (max - min).sqrMagnitude > 0 ? new Bounds((min + max) * 0.5f, max - min) : fallback;
        }

        public void Clear()
        {
            generation++; loading = false;
            if (model) Destroy(model);
            model = null; importer?.Dispose(); importer = null; file = null;
            if (viewCamera) Destroy(viewCamera.gameObject);
            if (overlay) Destroy(overlay);
            if (texture) { texture.Release(); Destroy(texture); }
            overlay = null; viewCamera = null; image = null; texture = null;
        }

        void OnDestroy() { Clear(); }

        void BuildOverlay()
        {
            overlay = new GameObject("Room map viewer", typeof(RectTransform), typeof(Canvas), typeof(CanvasScaler), typeof(GraphicRaycaster));
            overlay.transform.SetParent(transform, false);
            var canvas = overlay.GetComponent<Canvas>(); canvas.renderMode = RenderMode.ScreenSpaceOverlay; canvas.sortingOrder = 100;
            var scaler = overlay.GetComponent<CanvasScaler>(); scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize; scaler.referenceResolution = new Vector2(720, 1280); scaler.matchWidthOrHeight = 0.5f;
            var background = Element<Image>(overlay.transform, "Viewer background", new Vector2(0, 0), new Vector2(1, 1), Vector2.zero, Vector2.zero);
            background.color = new Color(0.035f, 0.04f, 0.06f);
            image = Element<RawImage>(overlay.transform, "3D room", new Vector2(0, 0), new Vector2(1, 1), new Vector2(12, 190), new Vector2(-12, -105));
            image.raycastTarget = false;
            int width = Mathf.Clamp(Screen.width, 360, 1440), height = Mathf.Clamp(Screen.height, 640, 1920);
            texture = new RenderTexture(width, height, 24, RenderTextureFormat.ARGB32); texture.Create(); image.texture = texture;
            var cameraObject = new GameObject("Map viewer camera"); cameraObject.transform.SetParent(transform, false);
            viewCamera = cameraObject.AddComponent<Camera>(); viewCamera.targetTexture = texture; viewCamera.cullingMask = 1 << MapLayer;
            viewCamera.clearFlags = CameraClearFlags.SolidColor; viewCamera.backgroundColor = new Color(0.035f, 0.04f, 0.06f); viewCamera.fieldOfView = 55; viewCamera.enabled = false;
            var lightObject = new GameObject("Map viewer light"); lightObject.transform.SetParent(cameraObject.transform, false);
            var light = lightObject.AddComponent<Light>(); light.type = LightType.Directional; light.intensity = 1.5f; light.cullingMask = 1 << MapLayer;
            status = Element<Text>(overlay.transform, "Viewer status", new Vector2(0, 0), new Vector2(1, 0), new Vector2(24, 100), new Vector2(-24, 180));
            StyleText(status, "Loading map...", 25);
            MakeButton("Close map", new Vector2(0, 1), new Vector2(1, 1), new Vector2(24, -95), new Vector2(-24, -20), () => { overlay.SetActive(false); viewCamera.enabled = false; });
            MakeButton("Reset view", new Vector2(0, 0), new Vector2(0.48f, 0), new Vector2(24, 20), new Vector2(-8, 90), ResetView);
            MakeButton("Share 3D file", new Vector2(0.48f, 0), new Vector2(1, 0), new Vector2(8, 20), new Vector2(-24, 90), () => { if (!string.IsNullOrEmpty(file) && File.Exists(file)) new NativeShare().AddFile(file, "model/gltf-binary").SetSubject("Haunt room map").Share(); });
        }

        static T Element<T>(Transform parent, string name, Vector2 min, Vector2 max, Vector2 low, Vector2 high) where T : Component
        {
            var obj = new GameObject(name, typeof(RectTransform)); obj.transform.SetParent(parent, false);
            var rect = (RectTransform)obj.transform; rect.anchorMin = min; rect.anchorMax = max; rect.offsetMin = low; rect.offsetMax = high;
            return obj.AddComponent<T>();
        }

        static void StyleText(Text text, string value, int size)
        {
            text.font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); text.fontSize = size; text.text = value;
            text.color = Color.white; text.alignment = TextAnchor.MiddleCenter; text.raycastTarget = false; text.supportRichText = false;
        }

        void MakeButton(string label, Vector2 min, Vector2 max, Vector2 low, Vector2 high, UnityEngine.Events.UnityAction action)
        {
            var button = Element<Button>(overlay.transform, label, min, max, low, high);
            var background = button.gameObject.AddComponent<Image>(); background.color = new Color(0.12f, 0.3f, 0.65f); button.targetGraphic = background;
            button.onClick.AddListener(action);
            var text = Element<Text>(button.transform, "Label", Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero); StyleText(text, label, 26);
        }

        void Update()
        {
            if (!model || !overlay || !overlay.activeSelf || !viewCamera) return;
            if (Input.GetKeyDown(KeyCode.Escape)) { overlay.SetActive(false); viewCamera.enabled = false; return; }
            if (Input.touchCount == 1)
            {
                var touch = Input.GetTouch(0);
                if (touch.phase == TouchPhase.Moved && RectTransformUtility.RectangleContainsScreenPoint(image.rectTransform, touch.position)) { yaw += touch.deltaPosition.x * 0.25f; pitch -= touch.deltaPosition.y * 0.25f; }
            }
            else if (Input.touchCount >= 2)
            {
                var a = Input.GetTouch(0); var b = Input.GetTouch(1);
                float old = Vector2.Distance(a.position - a.deltaPosition, b.position - b.deltaPosition);
                float current = Vector2.Distance(a.position, b.position);
                if (current > 1) distance *= old / current;
            }
#if UNITY_EDITOR || UNITY_STANDALONE
            if (Input.GetMouseButton(0) && RectTransformUtility.RectangleContainsScreenPoint(image.rectTransform, Input.mousePosition)) { yaw += Input.GetAxis("Mouse X") * 5; pitch -= Input.GetAxis("Mouse Y") * 5; }
            distance *= Mathf.Exp(-Input.mouseScrollDelta.y * 0.1f);
#endif
            pitch = Mathf.Clamp(pitch, -85, 85); distance = Mathf.Clamp(distance, radius * 0.15f, radius * 30f);
            UpdateCamera();
        }

        void UpdateCamera()
        {
            if (!viewCamera) return;
            viewCamera.transform.position = center + Quaternion.Euler(pitch, yaw, 0) * new Vector3(0, 0, distance);
            viewCamera.transform.LookAt(center);
        }
    }
}
