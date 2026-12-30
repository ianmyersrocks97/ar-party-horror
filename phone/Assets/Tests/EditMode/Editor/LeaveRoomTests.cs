using System.Linq;
using System.Reflection;
using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.UI;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class LeaveRoomTests
    {
        [TestCase(HauntLinkState.Joined)]
        [TestCase(HauntLinkState.Connecting)]
        [TestCase(HauntLinkState.Handshaking)]
        public void LeaveRequiresConfirmationAndStopsRetrying(HauntLinkState link)
        {
            const string key = "haunt.seat.v1";
            const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
            bool saved = PlayerPrefs.HasKey(key);
            string prior = PlayerPrefs.GetString(key);
            var root = new GameObject("Leave test");
            try
            {
                var client = root.AddComponent<MinotaurClient>();
                typeof(MinotaurClient).GetField("_link", flags).SetValue(client, link);
                typeof(MinotaurClient).GetField("_wantConnection", flags).SetValue(client, true);
                var hud = root.AddComponent<RecHudOverlay>();
                if (hud.GetComponentInChildren<Canvas>(true) == null)
                    typeof(RecHudOverlay).GetMethod("Awake", flags).Invoke(hud, null);
                hud.Bind(client);
                Button Key(string name) => hud.GetComponentsInChildren<Button>(true).Single(b => b.name == name);
                Assert.True(Key("LeaveRoom").gameObject.activeInHierarchy);
                Key("LeaveRoom").onClick.Invoke();
                Assert.True(Key("Stay").gameObject.activeInHierarchy);
                Key("Stay").onClick.Invoke();
                Assert.False(Key("ConfirmLeave").gameObject.activeInHierarchy);
                Assert.AreEqual(link, client.Link);
                Key("LeaveRoom").onClick.Invoke();
                Key("ConfirmLeave").onClick.Invoke();
                Assert.True(client.LeftRoom);
                Assert.AreEqual(HauntLinkState.Disconnected, client.Link);
                Assert.False((bool)typeof(MinotaurClient).GetField("_wantConnection", flags).GetValue(client));
                Assert.False(Key("LeaveRoom").gameObject.activeInHierarchy);
                Assert.False(Key("AllStop").gameObject.activeInHierarchy);
                Assert.False(PlayerPrefs.HasKey(key));
            }
            finally
            {
                Object.DestroyImmediate(root);
                if (saved) PlayerPrefs.SetString(key, prior);
                else PlayerPrefs.DeleteKey(key);
                PlayerPrefs.Save();
            }
        }

        [Test]
        public void ReadySheetOnlyAsksForCrowAfterDisplayLock()
        {
            const BindingFlags flags = BindingFlags.Instance | BindingFlags.NonPublic;
            var root = new GameObject("TV instructions");
            try
            {
                var setup = root.AddComponent<RoomSetup>();
                var type = typeof(RoomSetup);
                type.GetField("tracker", flags).SetValue(setup, root.AddComponent<RoomLocationTracker>());
                var step = type.GetField("step", flags);
                step.SetValue(setup, System.Enum.Parse(step.FieldType, "Ready"));
                string Hint() => (string)type.GetProperty("DisplayHint", flags).GetValue(setup);
                StringAssert.Contains("lock the picture", Hint());
                type.GetField("lockedDisplay", flags).SetValue(setup, true);
                StringAssert.Contains("crow", Hint());
                step.SetValue(setup, System.Enum.Parse(step.FieldType, "Closed"));
            }
            finally { Object.DestroyImmediate(root); }
        }
    }
}
