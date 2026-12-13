using UnityEngine;
using UnityEngine.EventSystems;

namespace ARPartyHorror
{
    public static class RoomMapperBootstrap
    {
        public const bool Enabled = true;
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Boot()
        {
            if (!Enabled || Object.FindObjectOfType<RoomMapperFlow>()) return;
            Application.targetFrameRate = 30;
            Screen.orientation = ScreenOrientation.Portrait;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;
            if (!Object.FindObjectOfType<EventSystem>()) new GameObject("Mapper input", typeof(EventSystem), typeof(StandaloneInputModule));
            var root = new GameObject("Haunt Room Mapper");
            Object.DontDestroyOnLoad(root);
            root.AddComponent<RoomMapViewer>();
            root.AddComponent<RoomMapperFlow>();
        }
    }
}
