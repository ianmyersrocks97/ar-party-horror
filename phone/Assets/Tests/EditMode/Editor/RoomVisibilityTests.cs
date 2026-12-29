using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests
{
    public class RoomVisibilityTests
    {
        static readonly Vector3 Eye = new Vector3(0, 1.5f, -1);
        static readonly Vector3 Target = new Vector3(0, 1.2f, 1);

        [Test] public void SightIsTwoSidedButFiniteAndStopsAtSixMetres()
        {
            var scan = new RoomScan();
            scan.walls.Add(new WallPanel { a = Vector3.left, b = Vector3.right, top = 2 });
            Assert.False(RoomVisibility.Clear(null, scan, Eye, Target));
            Assert.False(RoomVisibility.Clear(null, scan, Target, Eye));
            Assert.True(RoomVisibility.Clear(null, scan, Eye, Target + Vector3.right * 3));
            Assert.True(RoomVisibility.Clear(null, scan, Eye, Target + Vector3.up * 2));
            Assert.True(RoomVisibility.Clear(null, scan, Eye, Vector3.back * .04f));
            Assert.True(RoomVisibility.Clear(null, null, Eye, Eye + Vector3.forward * 6));
            Assert.False(RoomVisibility.Clear(null, null, Eye, Eye + Vector3.forward * 6.01f));
        }

        [Test] public void DepthNeedsARealForegroundHitAndDoorsReserveAnApproach()
        {
            Assert.False(RoomVisibility.Foreground(0f, 2f));
            Assert.False(RoomVisibility.Foreground(1.90f, 2f));
            Assert.True(RoomVisibility.Foreground(1.4f, 2f));
            var zones = new RoomZones();
            zones.AddDoor(null, Vector3.zero, Vector3.forward);
            Assert.True(zones.InDoor(Vector3.right * .6f));
            Assert.False(zones.InDoor(Vector3.forward));
        }

        [Test] public void OnlyConfirmedCompleteMirrorsShowAReflection()
        {
            var scan = new RoomScan();
            var f = new RoomFeature { kind = FeatureKind.Window, hits = 2, centre = Vector3.up * 1.4f,
                inward = Vector3.back, width = 1f, height = .8f };
            scan.features.Add(f);
            Assert.False(MirrorHeadLogic.Usable(f));
            f.kind = FeatureKind.Mirror;
            f.hits = 1;
            Assert.False(MirrorHeadLogic.Usable(f));
            Assert.True(RoomVisibility.Clear(null, scan, Eye, Target));
            f.hits++;
            Assert.True(MirrorHeadLogic.Usable(f));
            Assert.False(RoomVisibility.Clear(null, scan, Eye, Target));
            Assert.True(RoomVisibility.Clear(null, scan, Eye, f.centre + f.inward * .05f));
            f.partial = true;
            Assert.False(MirrorHeadLogic.Usable(f));
        }

        [Test] public void CrossingSelectsANearbyHubWithoutPullingTheNextRoomOrChangingFloor()
        {
            var zones = new RoomZones();
            zones.AddDoor(null, Vector3.zero, Vector3.forward);
            var layers = new RoomLayers();
            layers.Begin(Matrix4x4.identity, .05f, 2);
            var hub = layers.Add(Eye, Quaternion.identity);
            hub.seen = true;
            hub.arAt += new Vector3(.12f, .07f, 0);
            Assert.False(RoomVisibility.Clear(zones, null, Eye, Target));
            Assert.AreEqual(Target, RoomVisibility.LocalPoint(layers, zones, Target));
            Assert.AreEqual(Eye + Vector3.right * .12f, RoomVisibility.LocalPoint(layers, zones, Eye));
            Assert.AreEqual(Eye * 5, RoomVisibility.LocalPoint(layers, zones, Eye * 5));
            zones.Tick(null, Target);
            Assert.True(RoomVisibility.Clear(zones, null, Target, Target));
            Assert.True(RoomVisibility.NeedsHub(layers, zones, Target));
            layers.Add(Target, Quaternion.identity);
            Assert.False(RoomVisibility.NeedsHub(layers, zones, Target));
        }

        [Test] public void HiddenLootKeepsItsReservationButCannotBeTakenAndReturnsOnReentry()
        {
            var old = WallMounts.Room;
            var eye = ThingBody.Eye;
            var root = new GameObject("Loot");
            var cam = new GameObject("Eye").AddComponent<Camera>();
            try
            {
                ThingBody.Eye = cam;
                WallMounts.Room = new RoomScan();
                var body = root.AddComponent<ThingBody>();
                cam.transform.position = Eye;
                body.Hang(Vector3.forward, Vector3.forward);
                Assert.True(body.Reachable);
                var cabinet = body.Cabinet;
                cam.transform.position = Eye + Vector3.back * 6;
                body.Hang(Vector3.forward, Vector3.forward);
                Assert.False(body.Reachable);
                Assert.False(cabinet.gameObject.activeSelf);
                Assert.True(root.activeSelf);
                cam.transform.position = Eye;
                body.Hang(Vector3.forward, Vector3.forward);
                Assert.True(body.Reachable);
                Assert.AreSame(cabinet, body.Cabinet);
            }
            finally
            {
                Object.DestroyImmediate(root);
                Object.DestroyImmediate(cam.gameObject);
                WallMounts.Room = old;
                ThingBody.Eye = eye;
            }
        }
    }
}
