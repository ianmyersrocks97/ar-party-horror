using UnityEngine;

namespace ARPartyHorror.Haunt
{
    /// <summary>
    /// The scenes have no camera of their own, and the AR camera only exists once a room is paired. Without any camera nothing wipes the
    /// screen, so every old panel and clock digit stays visible under the new ones. This one paints plain black until a real camera runs.
    /// </summary>
    public sealed class ScreenWipe : MonoBehaviour
    {
        private static Camera[] all = new Camera[8];
        private Camera wipe;

        public Camera Wipe => wipe;

        private void Awake()
        {
            var holder = new GameObject("Screen Wipe");
            holder.transform.SetParent(transform, false);
            wipe = holder.AddComponent<Camera>();
            wipe.clearFlags = CameraClearFlags.SolidColor;
            wipe.backgroundColor = Color.black;
            wipe.cullingMask = 0;
            wipe.depth = -100f;
            wipe.allowHDR = wipe.allowMSAA = false;
        }

        private void LateUpdate() => Refresh();

        public void Refresh()
        {
            if (Camera.allCamerasCount > all.Length) all = new Camera[Camera.allCamerasCount];
            int count = Camera.GetAllCameras(all);
            bool other = false;
            for (int i = 0; i < count; i++) other |= all[i] != wipe && all[i].targetTexture == null;
            if (wipe.enabled == other) wipe.enabled = !other;
        }
    }
}
