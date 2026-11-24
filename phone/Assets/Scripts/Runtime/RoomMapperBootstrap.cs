using UnityEngine;
using UnityEngine.EventSystems;

namespace ARPartyHorror
{
    public static class RoomMapperBootstrap
    {
        #if HAUNT_MAPPER
        public const bool Enabled = true;
#else
        public const bool Enabled = false;   // P2 Phase 0/1 build; mapper builds set HAUNT_MAPPER
#endif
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
