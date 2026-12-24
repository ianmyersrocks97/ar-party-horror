using System.Collections.Generic;
using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.XR.ARSubsystems;

/// <summary>From a box in a picture to a thing on a wall, and what hangs in the walls.</summary>
public sealed class RoomEyesTests
{
    private static readonly Vector3 Eye = new Vector3(0f, 1.4f, 0f);

    [SetUp]
    [TearDown]
    public void NoRoom() { WallMounts.Room = null; }

    private static WallPanel Wall(float x0, float z0, float x1, float z1)
    {
        var a = new Vector3(x0, 1.2f, z0);
        var b = new Vector3(x1, 1.2f, z1);
        Vector3 n = Vector3.Cross(b - a, Vector3.up).normalized;
        if (Vector3.Dot(n, Eye - a) < 0f) n = -n;
        return new WallPanel { a = a, b = b, bottom = 0f, top = 2.4f, inward = n };
    }

    private static RoomSight.Shot Shot(Quaternion turn, int turnedCW = 90) => new RoomSight.Shot
        { eye = Eye, turn = turn, turnedCW = turnedCW, focal = new Vector2(0.75f, 1f), centre = Vector2.one * 0.5f };

    /// <summary>Where a point of the room shows up in the upright picture.</summary>
    private static Vector2 See(RoomSight.Shot shot, Vector3 place)
    {
        Vector2 best = default;
        float near = float.MaxValue;
        for (float step = 0.1f, u0 = 0.5f, v0 = 0.5f; step > 0.00005f; step *= 0.5f)
        {
            for (int i = -10; i <= 10; i++)
                for (int j = -10; j <= 10; j++)
                {
                    float u = u0 + i * step, v = v0 + j * step, off = Vector3.Angle(shot.Ray(u, v), place - shot.eye);
                    if (off < near) { near = off; best = new Vector2(u, v); }
                }
            u0 = best.x; v0 = best.y;
        }
        return best;
    }

    [TestCase(0)]
    [TestCase(90)]
    [TestCase(180)]
    [TestCase(270)]
    public void ThePicturesUpIsTheRoomsUp(int turned)
    {
        RoomSight.Shot shot = Shot(Quaternion.identity, turned);
        Assert.That(Vector3.Angle(shot.Ray(0.5f, 0.5f), Vector3.forward), Is.LessThan(0.1f));
        Assert.That(shot.Ray(0.5f, 0.2f).y, Is.GreaterThan(0.1f), "the top of the picture looks up");
        Assert.That(shot.Ray(0.8f, 0.5f).x, Is.GreaterThan(0.1f), "its right side looks right");
        Assert.That(Mathf.Abs(shot.Ray(0.5f, 0.2f).x) + Mathf.Abs(shot.Ray(0.8f, 0.5f).y), Is.LessThan(0.01f));
    }

    [TestCase(90)]
    [TestCase(270)]
    public void TheUprightPictureMatchesTheRays(int turned)
    {
        // One white pixel in the raw picture must come out where Sensor() says it came from.
        const int width = 8, height = 6;
        var raw = new byte[width * height * 3];
        raw[(1 * width + 2) * 3] = 255;   // column 2, row 1 from the top
        byte[] upright = RoomSight.Upright(raw, width, height, turned, out int w, out int h);
        Assert.That((w, h), Is.EqualTo((height, width)));
        int at = System.Array.IndexOf(upright, (byte)255) / 3, x = at % w, y = h - 1 - at / w;
        Vector2 from = RoomSight.Sensor(turned, (x + 0.5f) / w, (y + 0.5f) / h);
        Assert.That(new Vector2(from.x * width, from.y * height), Is.EqualTo(new Vector2(2.5f, 1.5f)));
    }

    [TestCase(0f)]
    [TestCase(25f)]
    public void AWindowIsLaidOnItsWallWithItsRealSize(float turn)
    {
        var walls = new List<WallPanel> { Wall(-2.5f, 3f, 2.5f, 3f), Wall(-3f, 6f, 3f, 6f) };   // and another room behind it
        Vector3 centre = new Vector3(0.6f, 1.5f, 3f);
        RoomSight.Shot shot = Shot(Quaternion.Euler(0f, turn, 0f));
        float left = See(shot, centre + Vector3.left * 0.5f).x, right = See(shot, centre + Vector3.right * 0.5f).x;
        float top = See(shot, centre + Vector3.up * 0.6f).y, bottom = See(shot, centre + Vector3.down * 0.6f).y;
        Assert.That(RoomSight.TryLay(walls, shot, FeatureKind.Window, left, top, right, bottom, out RoomFeature window), Is.True);
        Assert.That((window.centre - centre).magnitude, Is.LessThan(0.12f));
        Assert.That(window.width, Is.EqualTo(1f).Within(0.12f));
        Assert.That(window.height, Is.EqualTo(1.2f).Within(0.15f));
        Assert.That(window.inward, Is.EqualTo(Vector3.back));
        Assert.That(RoomSight.TryLay(walls, shot, FeatureKind.Window, 0f, top, 1f, bottom, out _), Is.False, "neither end is in the picture");
        Assert.That(RoomSight.TryLay(walls, shot, FeatureKind.Switch, left, top, right, bottom, out _), Is.False, "no light switch is a metre wide");
        Assert.That(RoomSight.TryLay(new List<WallPanel>(), shot, FeatureKind.Window, left, top, right, bottom, out _), Is.False);
    }

    [Test]
    public void ABlindsRailIsNoVent()
    {
        Assert.That(RoomSight.Fits(FeatureKind.Vent, 1.1f, 0.08f), Is.False);
        Assert.That(RoomSight.Fits(FeatureKind.Vent, 0.35f, 0.2f), Is.True);
    }

    private static RoomFeature On(FeatureKind kind, Vector3 centre, float w, float h) =>
        new RoomFeature { kind = kind, centre = centre, inward = Vector3.back, width = w, height = h, hits = 1 };

    private static RoomMemory Known(params WallPanel[] walls)
    {
        var memory = new RoomMemory();
        for (int i = 0; i < walls.Length; i++) memory.See(new TrackableId((ulong)i + 1, 1), walls[i]);
        memory.Settle(0.6f);
        memory.Settle(0.6f);
        return memory;
    }

    [Test]
    public void AThingCountsWhenSeenTwiceAndFollowsItsWall()
    {
        RoomMemory memory = Known(Wall(-2f, 3f, 2f, 3f));
        memory.Spot(On(FeatureKind.Window, new Vector3(0f, 1.5f, 3f), 1f, 1f));
        memory.Settle(0.2f);
        Assert.That(memory.Scan.features, Is.Empty, "once may be a mistake");
        memory.Spot(On(FeatureKind.Window, new Vector3(0.1f, 1.5f, 3f), 1f, 1f));
        memory.See(new TrackableId(1, 1), Wall(-2f, 3.08f, 2f, 3.08f));
        memory.Settle(0.2f);
        Assert.That(memory.Scan.features.Count, Is.EqualTo(1));
        Assert.That(memory.Scan.features[0].centre.z, Is.EqualTo(3.08f).Within(0.001f));
        for (int i = 0; i < 4; i++) memory.Spot(On(FeatureKind.Mirror, new Vector3(0.1f, 1.5f, 3f), 1f, 1f));
        memory.Settle(0.2f);
        Assert.That(memory.Scan.features[0].kind, Is.EqualTo(FeatureKind.Mirror), "outvoted");
        memory.Clear();
        Assert.That(memory.Scan.features, Is.Empty);
    }

    [Test]
    public void TwoHalvesMakeAWindow()
    {
        RoomMemory memory = Known(Wall(-2f, 3f, 2f, 3f));
        RoomFeature left = On(FeatureKind.Window, new Vector3(-0.2f, 1.5f, 3f), 0.8f, 1f), right = On(FeatureKind.Window, new Vector3(0.2f, 1.5f, 3f), 0.8f, 1f);
        left.partial = right.partial = true;
        memory.Spot(left);
        memory.Spot(right);
        memory.Settle(0.2f);
        RoomFeature window = memory.Scan.features[0];
        Assert.That(window.width, Is.EqualTo(1.2f).Within(0.001f));
        Assert.That(window.centre.x, Is.EqualTo(0f).Within(0.001f));
        memory.Spot(On(FeatureKind.Window, new Vector3(0.02f, 1.5f, 3f), 1.1f, 1f));
        memory.Settle(0.2f);
        Assert.That(memory.Scan.features[0].width, Is.EqualTo(1.1f).Within(0.001f), "the whole one decides");
    }

    [Test]
    public void AnOpeningInAPaperedOverWallIsADoorwayAgain()
    {
        RoomMemory memory = Known(Wall(-2f, 3f, 2f, 3f));
        for (int i = 0; i < 2; i++) memory.Spot(On(FeatureKind.Doorway, new Vector3(0.5f, 1.05f, 3f), 0.9f, 2.1f));
        memory.Settle(0.2f);
        Assert.That(memory.Scan.doors.Count, Is.EqualTo(1));
        Assert.That(DoorwayFinder.TryPick(memory.Scan.doors, Eye, Vector3.forward, out Doorway door), Is.True);
        Assert.That(door.width, Is.EqualTo(0.9f).Within(0.01f));
    }

    [Test]
    public void ASquareRoomHasFourCorners()
    {
        RoomMemory memory = Known(Wall(-2f, 2f, 2f, 2f), Wall(2f, 2f, 2f, -2f), Wall(2f, -2f, -2f, -2f), Wall(-2f, -2f, -2f, 2f));
        Assert.That(memory.Scan.corners.Count, Is.EqualTo(4));
        Assert.That(RoomEyes.Found(memory.Scan), Is.EqualTo("4 walls, 4 corners"));
    }

    [Test]
    public void CabinetsHangInTheNearestBareWallAndNeverInEachOther()
    {
        RoomMemory memory = Known(Wall(-2f, 2f, 2f, 2f), Wall(2f, 2f, 2f, -2f));
        for (int i = 0; i < 2; i++) memory.Spot(On(FeatureKind.Window, new Vector3(0f, 1.5f, 2f), 1f, 1f));
        memory.Settle(0.2f);
        WallMounts.Room = memory.Scan;
        var taken = new List<WallMount>();
        for (int i = 0; i < 4 && WallMounts.TryTake(new Vector3(0f, 0f, 1f), WallCabinet.Half, out WallMount mount); i++) taken.Add(mount);
        Assert.That(taken.Count, Is.EqualTo(4));
        foreach (WallMount one in taken)
        {
            bool north = Mathf.Abs(one.at.z - 2f) < 0.001f;
            Assert.That(north || Mathf.Abs(one.at.x - 2f) < 0.001f, Is.True, "in a wall, not near it");
            Assert.That(one.inward, Is.EqualTo(north ? Vector3.back : Vector3.left));
            if (north) Assert.That(Mathf.Abs(one.at.x), Is.GreaterThan(0.5f + WallCabinet.Half.x), "on the window");
            foreach (WallMount other in taken)
                if (other != one) Assert.That((other.at - one.at).magnitude, Is.GreaterThan(WallCabinet.Half.x * 1.4f));
        }
        foreach (WallMount one in taken) WallMounts.Release(one);
        Assert.That(WallMounts.TryTake(new Vector3(-9f, 0f, -9f), WallCabinet.Half, out _), Is.False, "too far from any wall");
    }

    [Test]
    public void AnItemStaysHiddenInItsCabinetUntilSomebodyIsClose()
    {
        RoomMemory memory = Known(Wall(-2f, 3f, 2f, 3f));
        WallMounts.Room = memory.Scan;
        var words = new GameObject("marker").AddComponent<TextMesh>();
        try
        {
            words.text = "Read here";
            words.transform.position = new Vector3(0f, 1.2f, 2f);
            Things.Under(words, new Vector3(0f, 0f, 2f));
            WallCabinet cabinet = words.GetComponent<ThingBody>().Cabinet;
            Assert.That(cabinet.Mount, Is.Not.Null);
            Assert.That(cabinet.transform.position.z, Is.EqualTo(3f).Within(0.001f));
            Assert.That(cabinet.ItemAt.z, Is.InRange(3f, 3f + WallCabinet.Deep), "the item sits inside the wall");
            Assert.That(words.transform.position.z, Is.LessThan(3f), "its words hang in front of the wall");
            cabinet.Step(new Vector3(0f, 1.4f, -1f), Vector3.forward, 0.1f);
            Assert.That(cabinet.transform.Find("Thing truth-notebook"), Is.Null, "not even loaded");
            for (int i = 0; i < 20; i++) cabinet.Step(new Vector3(0f, 1.4f, 1.5f), Vector3.forward, 0.1f);
            Assert.That(cabinet.Opened, Is.EqualTo(1f));
            Transform item = cabinet.transform.Find("Thing truth-notebook");
            Assert.That(item != null && item.gameObject.activeInHierarchy, Is.True);
            int before = Things.Pooled;
            for (int i = 0; i < 20; i++) cabinet.Step(new Vector3(0f, 1.4f, -3f), Vector3.forward, 0.1f);
            Assert.That(cabinet.Shows, Is.False);
            Assert.That(Things.Pooled, Is.EqualTo(Mathf.Min(before + 1, Things.PoolMax)));
            cabinet.Step(new Vector3(0f, 1.4f, 1.5f), Vector3.forward, 0.1f);
            Assert.That(cabinet.transform.Find("Thing truth-notebook"), Is.SameAs(item), "the same object again");
        }
        finally { Object.DestroyImmediate(words.gameObject); }
    }

    [Test]
    public void ABoxHoldsNothingUntilTheHostSaysWhat()
    {
        RoomMemory memory = Known(Wall(-2f, 3f, 2f, 3f));
        WallMounts.Room = memory.Scan;
        var root = new GameObject("root");
        var camera = new GameObject("eye").AddComponent<Camera>();
        camera.transform.position = new Vector3(0f, 1.3f, 1.5f);
        ThingBody.Eye = camera;
        var client = new GameObject("client").AddComponent<MinotaurClient>();
        var boxes = new HauntBoxes();
        void Say(string box, string here)
        {
            boxes.Read(BagState.Read(Newtonsoft.Json.Linq.JObject.Parse("{'bagVersion':1,'you':{'bag':{'boxes':[" + box + "],'here':[" + here + "]}}}")));
            for (int i = 0; i < 20; i++)
                boxes.Place(root.transform, client, camera, new Dictionary<string, int>(), (string id, out Vector3 at) => { at = new Vector3(0f, 0f, 2f); return true; }, (at, n) => at);
        }
        try
        {
            Say("{'id':'box-1','nodeId':'hall','state':'UNOPENED'}", "");
            var cabinet = root.GetComponentInChildren<WallCabinet>();
            Assert.That(cabinet.Mount, Is.Not.Null, "in the wall");
            Assert.That(cabinet.Faced && cabinet.Opened == 0f && !cabinet.Shows, Is.True, "shut, and nothing loaded");
            Say("{'id':'box-1','nodeId':'hall','state':'SPAWNED'}", "{'id':'found-1','typeId':'D209','name':'The Brick','boxId':'box-1'}");
            cabinet.Step(camera.transform.position, Vector3.forward, 0.1f);
            Assert.That(root.GetComponentInChildren<WallCabinet>(), Is.SameAs(cabinet), "the same cabinet");
            Assert.That(cabinet.Shows, Is.True);
            Say("{'id':'box-1','nodeId':'hall','state':'LOOTED'}", "");
            cabinet.Step(camera.transform.position, Vector3.forward, 0.1f);
            Assert.That(cabinet.Shows, Is.False);
            Assert.That(cabinet.Searched, Is.True);
            boxes.Read(null);
            Assert.That(boxes.Count + root.transform.childCount, Is.Zero);
        }
        finally { ThingBody.Eye = null; Object.DestroyImmediate(root); Object.DestroyImmediate(camera.gameObject); Object.DestroyImmediate(client.gameObject); }
    }

    [Test]
    public void EveryItemFitsInItsCabinet()
    {
        var root = new GameObject("root");
        try
        {
            foreach (ThingRoster.Entry entry in Things.Roster.items)
            {
                if (entry.slug == null || Resources.Load<GameObject>("Things/" + entry.slug) == null) continue;
                WallCabinet cabinet = WallCabinet.Make(root.transform, entry.slug);
                cabinet.Hang(new WallMount { at = Vector3.zero, inward = Vector3.forward }, Vector3.zero, Vector3.forward);
                cabinet.Step(Vector3.forward, Vector3.back, 0.1f);
                Transform item = cabinet.transform.Find("Thing " + entry.slug);
                foreach (MeshRenderer part in item.GetComponentsInChildren<MeshRenderer>(true))
                    foreach (Vector3 corner in part.GetComponent<MeshFilter>().sharedMesh.vertices)
                    {
                        Vector3 p = part.transform.TransformPoint(corner);
                        if (Mathf.Abs(p.x) > WallCabinet.Half.x || Mathf.Abs(p.y) > WallCabinet.Half.y || p.z > 0.03f || p.z < -WallCabinet.Deep - 0.001f)
                            Assert.Fail(entry.slug + " sticks out at " + p.ToString("F3"));
                    }
                Object.DestroyImmediate(cabinet.gameObject);
            }
        }
        finally { Object.DestroyImmediate(root); }
    }

    [Test]
    public void WallsAreGentleFirstAndChildrensWallsStayGentle()
    {
        for (float dice = 0f; dice < 1f; dice += 0.05f)
        {
            Assert.That(RoomHauntEffects.WallEffect(true, true, false, 1, dice), Is.EqualTo(RoomSurfaceEffect.Breathe).Or.EqualTo(RoomSurfaceEffect.Ripple));
            Assert.That(RoomHauntEffects.WallEffect(true, true, true, 3, dice), Is.EqualTo(RoomSurfaceEffect.Breathe).Or.EqualTo(RoomSurfaceEffect.Ripple));
            Assert.That(RoomHauntEffects.WallEffect(true, false, false, 3, dice), Is.Not.EqualTo(RoomSurfaceEffect.Press), "no face on a window");
        }
        Assert.That(RoomHauntEffects.WallEffect(true, true, false, 2, 0.1f), Is.EqualTo(RoomSurfaceEffect.Press));
    }

    [Test]
    public void TheBareWallIsTheOneThePhonePointsAt()
    {
        RoomMemory memory = Known(Wall(-2f, 3f, 2f, 3f), Wall(-3f, 5f, 3f, 5f));
        Assert.That(WallLife.TryBareWall(memory.Scan, Eye, Vector3.forward, out Vector3 at, out Vector3 n), Is.True);
        Assert.That(at.z, Is.EqualTo(3f).Within(0.001f));
        Assert.That(n, Is.EqualTo(Vector3.back));
        for (int i = 0; i < 2; i++) memory.Spot(On(FeatureKind.Door, new Vector3(0f, 1.05f, 3f), 0.9f, 2.1f));
        memory.Settle(0.2f);
        Assert.That(WallLife.TryBareWall(memory.Scan, Eye, Vector3.forward, out _, out _), Is.False, "nobody comes through a door that is shut");
    }
}
