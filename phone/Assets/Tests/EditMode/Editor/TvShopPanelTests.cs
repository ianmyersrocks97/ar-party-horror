using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class TvShopPanelTests
    {
        GameObject panel;
        TvShopPanel shop;
        BreatherShopView view;
        int orders;
        string bought;

        [SetUp]
        public void Start()
        {
            orders = 0;
            panel = new GameObject("Paper", typeof(RectTransform), typeof(RawImage));
            shop = new TvShopPanel(panel.transform, () => { }, id => { orders++; bought = id; });
            view = new BreatherShopView { phase = "BREATHER_1", coins = 30, shopOpen = true };
            view.catalog.Add(new ShopCatalogEntry("brick","D209","Brick",20,2,"enemy","Strike"));
            view.catalog.Add(new ShopCatalogEntry("medkit","D198","Meal Prep Box",25,1,"self","Heal"));
        }

        [TearDown]
        public void End()
        {
            shop?.Dispose();
            Object.DestroyImmediate(panel);
        }

        Button Key(string path) => panel.transform.Find(path + " Key").GetComponent<Button>();
        Button Buy => Key("Apothecary/BUY");

        void Open()
        {
            shop.Show(view, true, true);
            Assert.IsFalse(shop.Open);
            Key("3D SHOP").onClick.Invoke();
            shop.Show(view, true, true);
            Assert.IsTrue(shop.Open);
            Assert.AreEqual("brick", shop.Selected);
        }

        [Test]
        public void PagingAndRefreshNeverChargeAndOnePressCanOnlyBuyOnce()
        {
            Open();
            Key("Apothecary/NEXT").onClick.Invoke();
            Assert.AreEqual("medkit", shop.Selected);
            view.catalog.Reverse();
            shop.Show(view, true, true);
            Assert.AreEqual("medkit", shop.Selected);
            Assert.IsTrue(shop.Matches(view, "medkit"));
            Assert.AreEqual(0, orders);
            Buy.GetComponent<EventTrigger>().OnPointerDown(null);
            Buy.onClick.Invoke();
            Buy.onClick.Invoke();
            Assert.AreEqual("medkit", bought);
            Assert.AreEqual(1, orders);
        }

        [Test]
        public void AChangedPriceOrSelectionCancelsTheOldPress()
        {
            Open();
            Buy.GetComponent<EventTrigger>().OnPointerDown(null);
            view.catalog[0].cost++;
            Assert.IsFalse(shop.Matches(view, "brick"));
            shop.Show(view, true, false);
            Buy.onClick.Invoke();
            Buy.GetComponent<EventTrigger>().OnPointerDown(null);
            Key("Apothecary/PREV").onClick.Invoke();
            Buy.onClick.Invoke();
            Assert.AreEqual(0, orders);
        }

        [Test]
        public void SameCapacityAndCoinsAsPaperAndNoAutoReopen()
        {
            Open();
            view.coins = 19;
            shop.Show(view, true, false);
            Assert.IsFalse(Buy.interactable);
            view.coins = 30;
            view.ownedItems.Add(new OwnedShopItem());
            view.ownedItems.Add(new OwnedShopItem());
            shop.Show(view, true, false);
            Assert.IsFalse(Buy.interactable);
            shop.Show(view, false, false);
            Assert.IsFalse(shop.Open);
            Assert.AreEqual(1f, panel.GetComponent<RawImage>().color.a);
            shop.Show(view, true, false);
            Assert.IsFalse(shop.Open);
            Assert.IsTrue(Key("3D SHOP").gameObject.activeSelf);
            Assert.AreEqual(0, orders);
        }

        [Test]
        public void SlowOrdersBlockBothDisplaysUntilEvidenceOrTimeout()
        {
            var guard = new ShopPurchaseGuard();
            guard.Sent("first", view, 1f);
            guard.Reject("unrelated");
            guard.Observe(view);
            Assert.IsTrue(guard.Busy(3.9f));
            Assert.IsFalse(guard.Busy(4f));
            guard.Sent("second", view, 5f);
            guard.Reject("first");
            Assert.IsTrue(guard.Busy(6f));
            guard.Reject("second");
            Assert.IsFalse(guard.Busy(6f));
            guard.Sent("third", view, 7f);
            guard.LinkChanged();
            Assert.IsTrue(guard.Busy(7.1f));
            Assert.IsFalse(guard.Busy(8f));
        }

        [Test]
        public void WalletAndInventorySettleOrdersButDoNotAllowDoubleTaps()
        {
            var guard = new ShopPurchaseGuard();
            guard.Sent("pay", view, 1f);
            view.coins -= 20;
            guard.Observe(view);
            Assert.IsTrue(guard.Busy(1.5f));
            Assert.IsFalse(guard.Busy(1.7f));
            guard.Sent("free", view, 2f);
            view.ownedItems.Add(new OwnedShopItem());
            guard.Observe(view);
            Assert.IsFalse(guard.Busy(3f));
        }

        [Test]
        public void PendingOrderDisablesSpatialCheckoutAcrossPages()
        {
            Open();
            shop.Show(view, true, true, true);
            Key("Apothecary/NEXT").onClick.Invoke();
            Assert.IsFalse(Buy.interactable);
            shop.Show(view, true, true, false);
            Assert.IsTrue(Buy.interactable);
        }

        [Test]
        public void NextBreakClosesEvenWhenTrackingRemainsHealthy()
        {
            Open();
            view.phase = "BREATHER_2";
            shop.Show(view, true, true);
            Assert.IsFalse(shop.Open);
            Assert.IsFalse(shop.Matches(view, "brick"));
        }

        [Test]
        public void BothSurfacesFaceIntoTheRoomAndOnlyTheBorrowedCopyIsCut()
        {
            Open();
            var source = Things.Make("brick", panel.transform);
            var shared = source.GetComponentInChildren<MeshRenderer>().sharedMaterial;
            var turn = Quaternion.LookRotation(Vector3.up, Vector3.back);
            shop.Place(Matrix4x4.TRS(new Vector3(1,2,3), turn, Vector3.one));
            var display = GameObject.Find("TV apothecary");
            var part = display.transform.Find("Thing brick").GetComponentInChildren<MeshRenderer>();
            var stock = part.sharedMaterial;
            Assert.AreNotSame(shared, stock);
            Assert.IsFalse(shared.IsKeywordEnabled("HAUNT_WALL"));
            var pose = Matrix4x4.TRS(new Vector3(2,2,1), Quaternion.Euler(0,60,0) * turn, Vector3.one);
            shop.Place(pose);
            Assert.AreSame(stock, part.sharedMaterial);
            foreach (var surface in new[] { display.GetComponent<MeshRenderer>().sharedMaterial, stock })
            {
                Assert.IsTrue(surface.IsKeywordEnabled("HAUNT_WALL"));
                Vector3 normal = surface.GetVector("_WallN");
                Vector3 screen = surface.GetVector("_WallAt");
                Assert.Less(Vector3.Distance(screen, pose.GetColumn(3)), .0001f);
                Assert.Greater(Vector3.Dot(normal, pose.GetColumn(1)), .999f);
                Assert.Greater(Vector3.Dot(part.transform.position - screen, normal), 0);
            }
            shop.Close();
            Assert.AreSame(shared, part.sharedMaterial);
            Assert.IsTrue(stock == null, "private paint released after return");
        }

        [Test]
        public void ReliefIsOneMeshOnTheRoomSideOfTheScreenAndHides()
        {
            Open();
            view.catalog[0].sourceId = null;
            var rotation = Quaternion.LookRotation(Vector3.up, Vector3.back);
            var target = Matrix4x4.TRS(new Vector3(1,2,3), rotation, Vector3.one);
            shop.Place(target);
            var display = GameObject.Find("TV apothecary");
            var mesh = display.GetComponent<MeshFilter>().sharedMesh;
            Assert.AreEqual(1, mesh.subMeshCount);
            Assert.Less(mesh.vertexCount, 3500);
            Assert.Less(mesh.bounds.max.z, 0);
            Assert.Greater(Vector3.Dot(-display.transform.forward, Vector3.back), .999f);
            Assert.AreEqual(new Vector3(1,2,3), display.transform.position);
            Key("Apothecary/2D SHOP").onClick.Invoke();
            Assert.IsFalse(display.activeSelf);
            Assert.IsFalse(shop.Open);
        }
    }
}
