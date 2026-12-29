using NUnit.Framework;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Haunt.Tutorial.Tests
{
    public sealed class TrolliePortraitTests
    {
        [Test]
        public void SupervisorFollowsRealOnboardingWithoutCoveringTheGame()
        {
            var owner = new GameObject("Supervisor test");
            var eye = new GameObject("Tutorial camera").AddComponent<Camera>();
            var events = Object.FindObjectOfType<EventSystem>() == null
                ? new GameObject("Tutorial input", typeof(EventSystem)) : null;
            var room = new SimulatedRoomProvider { Camera = eye };
            var m = owner.AddComponent<TutorialStateMachine>();
            try
            {
                eye.transform.position = Vector3.up*1.4f;
                m.Setup(room, null);
                var hud = owner.AddComponent<CommitteeHud>();
                hud.Bind(m, null, null, null);
                var face = hud.Canvas.transform.Find("Safe/Letterhead/Trollie");
                Assert.IsNotNull(face);
                string Expression()
                {
                    hud.Draw(true);
                    string Cell(string key) => face.Find(key).GetComponent<Text>().text;
                    return Cell("Left")+Cell("Right")+Cell("Mouth");
                }
                hud.Draw(true);
                Assert.False(face.gameObject.activeInHierarchy);
                m.Open();
                Assert.AreEqual("o^v", Expression());
                Assert.True(face.gameObject.activeInHierarchy);
                foreach (var cell in face.GetComponentsInChildren<Text>())
                {
                    Assert.False(cell.raycastTarget);
                    Assert.AreEqual(1, cell.text.Length);
                    Assert.That((int)cell.text[0], Is.InRange(33, 126));
                }
                m.Accept();
                Assert.AreEqual("oo.", Expression());
                room.Problem = "Camera unavailable";
                Assert.AreEqual("oo?", Expression());
                room.Retry();
                for (int i=0; i<180; ++i)
                {
                    eye.transform.Rotate(0,2,0);
                    m.Advance(1f/30);
                }
                Assert.AreEqual(TutorialPhase.CollectionAndPranks, m.Phase);
                Assert.AreEqual("^ov", Expression(), "The doorway joke survives the next instruction");
                Assert.AreEqual("Retrieve the Compliance Clipboard.", m.Instruction);
                Assert.AreEqual(3, m.Placed.Count);
                m.onLine.Invoke("turn-away-startled");
                Assert.AreEqual("OoO", Expression());
                m.onLine.Invoke("turn-away-calm");
                Assert.AreEqual("^^w", Expression());
                for (int i=0; i<240; ++i) m.Advance(1f/30);
                Assert.AreEqual("oov", Expression(), "Return to the standing objective after the note");
                m.Abort();
                hud.Draw(false);
                Assert.False(face.gameObject.activeInHierarchy);
                Assert.False(hud.Canvas.transform.Find("Safe/Comment").gameObject.activeSelf);
            }
            finally
            {
                m.Abort();
                Object.DestroyImmediate(owner);
                Object.DestroyImmediate(eye.gameObject);
                if (events) Object.DestroyImmediate(events);
            }
        }
    }
}
