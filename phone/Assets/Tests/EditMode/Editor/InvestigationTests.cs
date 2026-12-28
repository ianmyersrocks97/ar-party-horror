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
        [Test]
        public void ShopAndCaseShareTheTimerAndSurvivePauseAndReconnect()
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
                Assert.IsFalse(page.GetComponentInChildren<Button>().interactable);
                view.hostPaused = false;
                shop.Bind(client);
                Invoke("Update");
                Assert.IsTrue(page.GetComponentInChildren<Button>().interactable);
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
                view.hostPaused = true;
                shop.Bind(client);
                Invoke("Update");
                Assert.IsFalse(receipt.activeSelf);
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
