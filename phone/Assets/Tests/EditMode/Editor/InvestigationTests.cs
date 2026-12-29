using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using System.Reflection;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class InvestigationTests
    {
        [TestCase("minotaur")]
        [TestCase("H6-02.light-ritual")]
        [TestCase("H2-03.star-spawn-clock")]
        public void ShopAndCaseShareTheTimerAndSurvivePauseAndReconnect(string scenario)
        {
            const BindingFlags hidden = BindingFlags.Instance | BindingFlags.NonPublic;
            var original = Object.FindObjectOfType<EventSystem>();
            var root = new GameObject("Case test");
            try
            {
                var client = root.AddComponent<MinotaurClient>();
                var shop = root.AddComponent<BreatherShopController>();
                void Invoke(string name) => typeof(BreatherShopController).GetMethod(name, hidden).Invoke(shop, null);
                void Set(string name, object value) => typeof(MinotaurClient).GetField(name, hidden).SetValue(client, value);
                Invoke("Awake");
                Set("_link", HauntLinkState.Joined);
                Set("_playerId", "player");
                Set("_isHost", true);
                Set("_joinGeneration", 7);
                var view = Read();
                view.scenarioId = scenario;
                view.raw["scenarioId"] = scenario;
                Set("_view", view);
                shop.Bind(client);
                Invoke("Update");
                var canvas = root.transform.Find("BreatherShopCanvas");
                var panel = canvas.Find("BreatherShopPanel");
                var page = panel.Find("Investigation").gameObject;
                var tabs = panel.Find("Breather tabs");
                Assert.IsTrue(page.activeInHierarchy);
                Assert.IsTrue(panel.Find("Timer").gameObject.activeInHierarchy);
                Assert.IsTrue(panel.Find("HOST: SKIP BREATHER Key").gameObject.activeInHierarchy);
                var pin = page.transform.Find("Evidence 4").GetComponent<Button>();
                pin.onClick.Invoke();
                Invoke("Update");
                StringAssert.Contains("PINNED", pin.GetComponentInChildren<Text>().text);
                tabs.Find("SHOP Key").GetComponent<Button>().onClick.Invoke();
                Invoke("Update");
                Assert.IsFalse(page.activeSelf);
                Assert.IsTrue(panel.Find("CatalogList").gameObject.activeInHierarchy);
                Invoke("ClearView");
                shop.Bind(client);
                Invoke("Update");
                Assert.IsFalse(page.activeSelf, "same case must preserve shop selection");
                tabs.Find("CASE FILE Key").GetComponent<Button>().onClick.Invoke();
                view.hostPaused = true;
                shop.Bind(client);
                Invoke("Update");
                Assert.IsTrue(page.activeInHierarchy);
                StringAssert.Contains("PINNED", pin.GetComponentInChildren<Text>().text);
                foreach (var button in page.GetComponentsInChildren<Button>()) Assert.IsFalse(button.interactable);
                view.hostPaused = false;
                shop.Bind(client);
                Invoke("Update");
                foreach (var button in page.GetComponentsInChildren<Button>()) Assert.IsTrue(button.interactable);
                view.phase = "R2";
                view.raw["haunt"]["phase"] = "R2";
                view.raw["investigation"]["mode"] = "recap";
                view.raw["investigation"]["feedback"] = "The doll stays put.";
                Set("_localTracking", HauntTracking.Lost);
                shop.Bind(client);
                Invoke("Update");
                var receipt = canvas.Find("Case outcome").gameObject;
                Assert.IsFalse(receipt.activeSelf, "wait until the tracking banner clears");
                Set("_localTracking", HauntTracking.Tracking);
                shop.Bind(client);
                Invoke("Update");
                Assert.IsTrue(receipt.activeInHierarchy);
                var bounds = receipt.GetComponent<RectTransform>();
                if (scenario == "minotaur") Assert.Less(bounds.anchorMax.y, .73f, "lens caption");
                else Assert.Less(HauntArHudBands.EncounterBanner(.95f).yMax, bounds.anchorMin.y);
                view.hostPaused = true;
                shop.Bind(client);
                Invoke("Update");
                Assert.IsFalse(receipt.activeSelf);
                Assert.AreEqual(.79f, HauntArHudBands.EncounterBanner(.95f).yMax);
                view.hostPaused = false;
                shop.Bind(client);
                Invoke("Update");
                Assert.IsTrue(receipt.activeInHierarchy);
                StringAssert.Contains("RECONSTRUCTION", receipt.GetComponentInChildren<Text>().text);
                Assert.IsFalse(receipt.GetComponent<Image>().raycastTarget);
                Invoke("ClearView");
                shop.Bind(client);
                Invoke("Update");
                Assert.IsFalse(receipt.activeSelf, "reconnect must not replay a stale outcome");
            }
            finally
            {
                Object.DestroyImmediate(root);
                var generated = Object.FindObjectOfType<EventSystem>();
                if (original == null && generated != null) Object.DestroyImmediate(generated.gameObject);
            }
        }

        [Test]
        public void PinAndRecallArePrivateAndOnlyAnAnswerSubmits()
        {
            var root = new GameObject("Private case", typeof(RectTransform));
            try
            {
                var type = typeof(InvestigationLogic).Assembly.GetType("ARPartyHorror.Haunt.InvestigationPanel", true);
                int submissions = 0;
                string sent = null;
                var panel = System.Activator.CreateInstance(type, root.transform, root.transform,
                    Resources.Load<Font>("Form/Typewriter"), new System.Action(() => { }),
                    new System.Action<string,string>((id, choice) => { submissions++; sent = id + choice; }));
                var page = root.transform.Find("Investigation");
                void Draw(JObject frame, bool paused = false) =>
                    type.GetMethod("Show").Invoke(panel, new object[] {frame, paused, null});
                Button Key(string name) => page.Find(name).GetComponent<Button>();
                string Label(string name) => Key(name).GetComponentInChildren<Text>().text;
                var item = InvestigationLogic.Read(Read());
                var original = item.DeepClone();
                Draw(item);
                Assert.IsFalse(page.Find("Recall").gameObject.activeSelf);
                Key("Evidence 4").onClick.Invoke();
                Draw(item);
                StringAssert.Contains("PINNED / MOVED", Label("Evidence 4"));
                StringAssert.Contains("LIGHT DIFFERS / STILL", Label("Evidence 2"));
                StringAssert.Contains("GAZE DIFFERS / STILL", Label("Evidence 3"));
                StringAssert.Contains("BOTH DIFFER / STILL", Label("Evidence 1"));
                Key("Evidence 4").onClick.Invoke();
                Draw(item);
                StringAssert.DoesNotContain("PINNED", Label("Evidence 4"));
                Assert.IsTrue(JToken.DeepEquals(original, item));

                var view = Read(2);
                view.raw["investigation"]["cards"] = new JArray();
                view.raw["investigation"]["caseId"] = "recall";
                item = InvestigationLogic.Read(view);
                original = item.DeepClone();
                Draw(item);
                Assert.IsFalse(Key("Evidence 4").gameObject.activeSelf);
                Assert.IsTrue(page.Find("Recall").gameObject.activeSelf);
                const string light = "Recall/CANDLE Key", gaze = "Recall/CAMERA Key";
                Assert.AreEqual("CANDLE ?", Label(light));
                Assert.AreEqual("CAMERA ?", Label(gaze));
                Key(light).onClick.Invoke();
                Key(gaze).onClick.Invoke();
                Draw(item);
                Assert.AreEqual("LIT", Label(light));
                Assert.AreEqual("WATCHED", Label(gaze));
                Key(light).onClick.Invoke();
                Draw(item, true);
                Assert.IsFalse(Key(light).interactable || Key(gaze).interactable);
                Draw(item);
                Assert.AreEqual("OUT", Label(light));
                Assert.AreEqual("WATCHED", Label(gaze));
                Key(light).onClick.Invoke();
                Key(gaze).onClick.Invoke();
                Draw(item);
                Assert.AreEqual("CANDLE ?", Label(light));
                Assert.AreEqual("UNSEEN", Label(gaze));
                Key(gaze).onClick.Invoke();
                Draw(item);
                Assert.AreEqual("CAMERA ?", Label(gaze));
                Key(light).onClick.Invoke();
                Key(gaze).onClick.Invoke();
                Assert.IsTrue(JToken.DeepEquals(original, item));
                Assert.AreEqual(0, submissions);
                foreach (var button in page.GetComponentsInChildren<Button>())
                    if (button.GetComponentInChildren<Text>().text == "Camera") button.onClick.Invoke();
                Assert.AreEqual(1, submissions);
                Assert.AreEqual("recallb", sent);
                item["caseId"] = "new";
                Draw(item);
                Assert.AreEqual("CANDLE ?", Label(light));
                Assert.AreEqual("CAMERA ?", Label(gaze));
            }
            finally { Object.DestroyImmediate(root); }
        }

        [TestCase(1, "R2", true)]
        [TestCase(2, "R3", false)]
        public void AnsweredReceiptSpansTheLiveOpeningSound(int step, string round, bool correct)
        {
            var item = InvestigationLogic.Read(Read(step));
            item["mode"] = "recap";
            var plan = JObject.Parse(@"{'state':'live','elapsedMs':500,'beats':[{'atMs':7100,'effect':'whisper'}]}");
            plan["round"] = round;
            Assert.AreEqual(4f, InvestigationLogic.RecapSeconds(item, plan), "skipped");
            item["correct"] = correct;
            Assert.AreEqual(7.7f, InvestigationLogic.RecapSeconds(item, plan), .001f);
            plan["beats"][0]["atMs"] = 15000;
            Assert.AreEqual(11f, InvestigationLogic.RecapSeconds(item, plan));
            plan["elapsedMs"] = 16000;
            Assert.AreEqual(4f, InvestigationLogic.RecapSeconds(item, plan));
            plan["elapsedMs"] = 0;
            plan["state"] = "prepare";
            Assert.AreEqual(4f, InvestigationLogic.RecapSeconds(item, plan));
            plan["state"] = "live";
            plan["beats"][0]["effect"] = "shadow";
            Assert.AreEqual(4f, InvestigationLogic.RecapSeconds(item, plan));
            plan["beats"][0]["effect"] = "knock";
            plan["beats"][0]["atMs"] = long.MaxValue;
            Assert.AreEqual(4f, InvestigationLogic.RecapSeconds(item, plan));
            Assert.AreEqual(4f, InvestigationLogic.RecapSeconds(item, null));
        }

        static MinotaurView Read(int step = 1)
        {
            JObject raw = JObject.Parse(@"{
                'you':{'id':'player'},
                'haunt':{'phase':'BREATHER_1'},
                'investigation':{
                    'caseId':'trial','step':1,'title':'The doll','mode':'question','prompt':'When?',
                    'cards':[{'lit':true,'watched':true,'moved':false},
                             {'lit':true,'watched':false,'moved':false},
                             {'lit':false,'watched':true,'moved':false},
                             {'lit':false,'watched':false,'moved':true}],
                    'options':[{'id':'a','label':'Light'},{'id':'b','label':'Camera'}]
                }
            }");
            raw["haunt"]["phase"] = "BREATHER_" + step;
            raw["investigation"]["step"] = step;
            return MinotaurClient.ParseSnapshot(raw, 7, 2);
        }

        [TestCase(1)]
        [TestCase(2)]
        public void QuestionsRequireFreshSessionAndAnOfferedChoice(int step)
        {
            var view = Read(step);
            Assert.IsTrue(InvestigationLogic.CanAnswer(view, 7, 2, "trial", "a"));
            Assert.IsFalse(InvestigationLogic.CanAnswer(view, 6, 2, "trial", "a"));
            Assert.IsFalse(InvestigationLogic.CanAnswer(view, 7, 1, "trial", "a"));
            Assert.IsFalse(InvestigationLogic.CanAnswer(view, 7, 2, "stale", "a"));
            Assert.IsFalse(InvestigationLogic.CanAnswer(view, 7, 2, "trial", "missing"));
            view.hostPaused = true;
            Assert.IsFalse(InvestigationLogic.CanAnswer(view, 7, 2, "trial", "a"));
            view.hostPaused = false;
            view.stopped = true;
            Assert.IsNull(InvestigationLogic.Read(view));
            Assert.IsTrue(MinotaurClient.TrackingAllows("caseAnswer", HauntTracking.Lost));
            Assert.IsFalse(MinotaurClient.TrackingAllows("strike", HauntTracking.Lost));
        }

        [Test]
        public void DisabledOrIncompleteCaseLeavesTheShopAlone()
        {
            var view = Read();
            view.raw.Remove("investigation");
            Assert.IsNull(InvestigationLogic.Read(view));
            view = Read();
            view.raw["investigation"]["cards"][0]["lit"] = "false";
            Assert.IsNull(InvestigationLogic.Read(view));
            view = Read();
            view.raw["investigation"]["cards"][1] = view.raw["investigation"]["cards"][0].DeepClone();
            Assert.IsNull(InvestigationLogic.Read(view));
            view = Read();
            view.raw["investigation"]["options"][0]["id"] = "b";
            Assert.IsNull(InvestigationLogic.Read(view));
        }

        [TestCase(1, "R2")]
        [TestCase(2, "R3")]
        public void ResultsAndRecapsAreReadOnlyAndPhaseScoped(int step, string round)
        {
            var view = Read(step);
            var item = view.raw["investigation"];
            item["mode"] = "result";
            item["feedback"] = "The doll stays put.";
            item["options"] = new JArray();
            Assert.IsNotNull(InvestigationLogic.Read(view));
            Assert.IsFalse(InvestigationLogic.CanAnswer(view, 7, 2, "trial", "a"));
            view.phase = round;
            Assert.IsNull(InvestigationLogic.Read(view));
            item["mode"] = "recap";
            item["cards"] = new JArray();
            Assert.IsNotNull(InvestigationLogic.Read(view));
            Assert.IsFalse(InvestigationLogic.CanAnswer(view, 7, 2, "trial", "a"));
            view.phase = "LOBBY";
            Assert.IsNull(InvestigationLogic.Read(view));
        }
    }
}
