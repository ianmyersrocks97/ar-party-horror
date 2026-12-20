using System.Reflection;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Tests
{
    public sealed class ResumeReconnectTests
    {
        const BindingFlags PrivateInstance = BindingFlags.Instance | BindingFlags.NonPublic;

        [TestCase("p1", true)]
        [TestCase("p2", false)]
        public void FirstStoppedSnapshotRefreshesResumeWhileTrackingIsLost(string hostId, bool isHost)
        {
            var root = new GameObject(nameof(ResumeReconnectTests));
            try
            {
                var client = root.AddComponent<MinotaurClient>();
                if (EventSystem.current == null) root.AddComponent<EventSystem>();
                var hud = root.AddComponent<RecHudOverlay>();
                var resumeField = typeof(RecHudOverlay).GetField("_resume", PrivateInstance);
                if (resumeField.GetValue(hud) == null)
                    typeof(RecHudOverlay).GetMethod("Awake", PrivateInstance).Invoke(hud, null);
                hud.Bind(client);
                var resume = (Button)resumeField.GetValue(hud);

                typeof(MinotaurClient).GetField("_playerId", PrivateInstance).SetValue(client, "p1");
                typeof(MinotaurClient).GetField("_localTracking", PrivateInstance).SetValue(client, HauntTracking.Lost);
                typeof(MinotaurClient).GetMethod("SetLink", PrivateInstance)
                    .Invoke(client, new object[] { HauntLinkState.Joined });
                Assert.That(resume.gameObject.activeSelf, Is.False);

                int pauseChanges = 0;
                client.ActionsPausedChanged += (_, __) => pauseChanges++;
                var snapshot = new JObject
                {
                    ["you"] = new JObject { ["id"] = "p1", ["trackingState"] = "lost" },
                    ["haunt"] = new JObject { ["host"] = hostId },
                    ["stop"] = new JObject { ["stopped"] = true, ["generation"] = 7 }
                };
                typeof(MinotaurClient).GetMethod("HandleSnapshot", PrivateInstance)
                    .Invoke(client, new object[] { snapshot });

                Assert.That(pauseChanges, Is.Zero);
                Assert.That(resume.gameObject.activeSelf, Is.EqualTo(isHost));
                Assert.That(client.StopGeneration, Is.EqualTo(7));
                Assert.That(client.TrySend("move", out string blockedReason), Is.False);
                Assert.That(blockedReason, Is.EqualTo("TRACKING_PAUSED"));

                var sequence = typeof(MinotaurClient).GetField("_cmdSeq", PrivateInstance);
                object beforeClick = sequence.GetValue(client);
                resume.onClick.Invoke();
                if (isHost) Assert.That(sequence.GetValue(client), Is.Not.EqualTo(beforeClick));
                else Assert.That(sequence.GetValue(client), Is.EqualTo(beforeClick));

                typeof(MinotaurClient).GetMethod("HandleResumed", PrivateInstance)
                    .Invoke(client, new object[] { new MinotaurResumedEvent { stopGeneration = 7 } });
                Assert.That(resume.gameObject.activeSelf, Is.False);
                Assert.That(client.ActionsPausedForTracking, Is.True);
            }
            finally
            {
                Object.DestroyImmediate(root);
            }
        }
    }
}
