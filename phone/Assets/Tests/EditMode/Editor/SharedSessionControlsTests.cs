using System;
using System.Reflection;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.EventSystems;

namespace ARPartyHorror.Tests
{
    public sealed class SharedSessionControlsTests
    {
        private const BindingFlags PrivateInstance = BindingFlags.Instance | BindingFlags.NonPublic;
        private GameObject _root;

        [TearDown]
        public void TearDown()
        {
            if (_root != null) UnityEngine.Object.DestroyImmediate(_root);
        }

        [Test]
        public void RejoinWithReusedSeatRequiresFreshMatchingSnapshot()
        {
            var client = MakeClient();
            var overlay = _root.AddComponent<GameTypeArOverlayPresenter>();
            var shop = _root.AddComponent<BreatherShopController>();
            var offering = _root.AddComponent<OfferingInteractionController>();
            Set(client, "_view", Snapshot(4, "p1"));

            overlay.Bind(client, null);
            shop.Bind(client);
            offering.Bind(client, null);
            AssertState(overlay, shop, offering, true);

            Invoke(client, "SetLink", HauntLinkState.Disconnected);
            AssertState(overlay, shop, offering, false);

            Set(client, "_joinGeneration", 5);
            Invoke(client, "SetLink", HauntLinkState.Joined);
            overlay.Bind(client, null);
            shop.Bind(client);
            offering.Bind(client, null);
            AssertState(overlay, shop, offering, false);

            var components = new Component[] { overlay, shop, offering };
            foreach (var component in components) Invoke(component, "OnSnapshot", Snapshot(5, "p2"));
            AssertState(overlay, shop, offering, false);

            foreach (var component in components) Invoke(component, "OnSnapshot", Snapshot(5, null));
            AssertState(overlay, shop, offering, false);

            foreach (var component in components) Invoke(component, "OnSnapshot", Snapshot(5, "p1"));
            AssertState(overlay, shop, offering, true);
        }

        [Test]
        public void ReplacementSnapshotClearsPendingActionsBeforeReadingFreshTargets()
        {
            var client = MakeClient();
            var offering = _root.AddComponent<OfferingInteractionController>();
            offering.Bind(client, null);
            Invoke(offering, "OnSnapshot", Snapshot(4, "p1"));
            Set(offering, "_pendingTouchCancel", true);
            Set(offering, "_reviveInProgress", true);
            Set(offering, "_nextReviveRetryAt", 123f);

            Set(client, "_joinGeneration", 5);
            Invoke(offering, "OnSnapshot", Snapshot(5, "p1"));

            Assert.That(Get(offering, "_pendingTouchCancel"), Is.False);
            Assert.That(Get(offering, "_reviveInProgress"), Is.False);
            Assert.That(Get(offering, "_nextReviveRetryAt"), Is.EqualTo(0f));
            Assert.That(Get(offering, "_downedMateId"), Is.EqualTo("downed-mate"));
        }

        [TestCase("H7-03.guardian-wakes", false)]
        [TestCase("H8-03.high-water", false)]
        [TestCase("H1-02.lay-them-to-rest", false)]
        [TestCase("H9-01.name-and-wards", false)]
        [TestCase("H9-03.troll-toll", true)]
        [TestCase("minotaur", true)]
        public void SharedAutoReviveEligibilityDependsOnScenario(string scenarioId, bool expected)
        {
            var client = MakeClient();
            var offering = _root.AddComponent<OfferingInteractionController>();
            offering.Bind(client, null);
            var view = Snapshot(4, "p1");
            view.scenarioId = scenarioId;
            Invoke(offering, "OnSnapshot", view);

            Assert.That(Get(offering, "_downedMateId"), Is.EqualTo("downed-mate"));
            Set(offering, "handsFreeController", null);
            Assert.That(offering.ActionsGated, Is.False);
            Invoke(offering, "TickHandsFree", 10f, 1f, false);
            Invoke(offering, "TickHandsFree", 20f, 10f, false);

            // Retry time advances only when the controller attempts revive. No socket is attached.
            float retryAt = (float)Get(offering, "_nextReviveRetryAt");
            Assert.That(retryAt > 20f, Is.EqualTo(expected));
        }

        [Test]
        public void OnlyOwningPointerCanReleaseAndCompleteClick()
        {
            var button = MakeHoldButton();
            int releases = 0;
            int clicked = 0;
            Listen(button, "Released", (Action)(() => releases++));
            Listen(button, "PointerClicked", (Action<int>)(id => clicked = id));
            var owner = Pointer(10);
            var other = Pointer(11);

            ((IPointerDownHandler)button).OnPointerDown(owner);
            ((IPointerDownHandler)button).OnPointerDown(other);
            Assert.That(other.eligibleForClick, Is.False);
            ((IPointerExitHandler)button).OnPointerExit(other);
            ((IPointerUpHandler)button).OnPointerUp(other);
            ((IPointerClickHandler)button).OnPointerClick(other);
            ((IPointerClickHandler)button).OnPointerClick(owner);
            Assert.That(releases, Is.Zero);
            Assert.That(clicked, Is.Zero);

            ((IPointerUpHandler)button).OnPointerUp(owner);
            ((IPointerClickHandler)button).OnPointerClick(other);
            ((IPointerClickHandler)button).OnPointerClick(owner);
            Assert.That(releases, Is.EqualTo(1));
            Assert.That(clicked, Is.EqualTo(owner.pointerId));
        }

        [TestCase("exit")]
        [TestCase("cancel")]
        [TestCase("disable")]
        [TestCase("ineligible-up")]
        public void CancelledPointerReleasesOnceWithoutClick(string cancellation)
        {
            var button = MakeHoldButton();
            int releases = 0;
            int clicks = 0;
            Listen(button, "Released", (Action)(() => releases++));
            Listen(button, "PointerClicked", (Action<int>)(_ => clicks++));
            var owner = Pointer(10);
            ((IPointerDownHandler)button).OnPointerDown(owner);

            switch (cancellation)
            {
                case "exit":
                    ((IPointerExitHandler)button).OnPointerExit(owner);
                    break;
                case "cancel":
                    ((ICancelHandler)button).OnCancel(new BaseEventData(null));
                    break;
                case "disable":
                    Invoke(button, "OnDisable"); // Unity does not fire it in edit mode
                    break;
                case "ineligible-up":
                    owner.eligibleForClick = false;
                    break;
            }

            ((IPointerUpHandler)button).OnPointerUp(owner);
            ((IPointerClickHandler)button).OnPointerClick(owner);
            Assert.That(owner.eligibleForClick, Is.False);
            Assert.That(releases, Is.EqualTo(1));
            Assert.That(clicks, Is.Zero);
        }

        private MinotaurClient MakeClient()
        {
            _root = new GameObject("Shared session test");
            _root.SetActive(false);
            var client = _root.AddComponent<MinotaurClient>();
            Set(client, "_link", HauntLinkState.Joined);
            Set(client, "_playerId", "p1");
            Set(client, "_joinGeneration", 4);
            return client;
        }

        private Component MakeHoldButton()
        {
            _root = new GameObject("Shared hold test");
            var type = typeof(OfferingInteractionController).Assembly.GetType("ARPartyHorror.Haunt.B4HoldButton", true);
            return _root.AddComponent(type);
        }

        private static MinotaurView Snapshot(int generation, string viewer) => new MinotaurView
        {
            joinGeneration = generation,
            scenarioId = "minotaur",
            phase = "ACTIVE",
            myNodeId = "hall",
            raw = new JObject
            {
                ["you"] = new JObject
                {
                    ["id"] = viewer,
                    ["professionId"] = "medic",
                    ["items"] = new JArray(new JObject { ["instanceId"] = "bandage-1" }),
                },
                ["haunt"] = new JObject { ["phase"] = "ACTIVE" },
                ["players"] = new JArray(new JObject
                {
                    ["id"] = "downed-mate",
                    ["nodeId"] = "hall",
                    ["downed"] = true,
                }),
            },
        };

        private static void AssertState(GameTypeArOverlayPresenter overlay, BreatherShopController shop,
            OfferingInteractionController offering, bool hasSnapshot)
        {
            Assert.That(overlay.CurrentView.myId, Is.EqualTo(hasSnapshot ? "p1" : ""));
            Assert.That(shop.CurrentView.professionId, Is.EqualTo(hasSnapshot ? "medic" : null));
            Assert.That(shop.CurrentView.ownedItems, Has.Count.EqualTo(hasSnapshot ? 1 : 0));
            Assert.That(Get(offering, "_downedMateId"), Is.EqualTo(hasSnapshot ? "downed-mate" : null));
            if (!hasSnapshot) Assert.That(offering.ActionsGated, Is.True);
        }

        private static PointerEventData Pointer(int id) => new PointerEventData(null)
        {
            pointerId = id,
            button = PointerEventData.InputButton.Left,
            eligibleForClick = true,
        };

        private static object Invoke(object target, string method, params object[] args) =>
            target.GetType().GetMethod(method, PrivateInstance).Invoke(target, args);

        private static void Set(object target, string field, object value) =>
            target.GetType().GetField(field, PrivateInstance).SetValue(target, value);

        private static object Get(object target, string field) =>
            target.GetType().GetField(field, PrivateInstance).GetValue(target);

        private static void Listen(Component target, string eventName, Delegate callback) =>
            target.GetType().GetEvent(eventName).AddEventHandler(target, callback);
    }
}
