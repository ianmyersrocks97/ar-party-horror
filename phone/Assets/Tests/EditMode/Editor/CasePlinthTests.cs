using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class CasePlinthTests
    {
        static readonly Vector3 Eye = new Vector3(20, 1.6f, 0);

        static Vector3[] Box(float x0, float x1, float z0, float z1, float y=.1f) => new[] {
            new Vector3(x0,y,z0), new Vector3(x1,y,z0), new Vector3(x1,y,z1), new Vector3(x0,y,z1)
        };

        static RoomScan Room(float halfWidth = .9f)
        {
            var scan = new RoomScan { hasFloor=true, floorY=.1f, ceiling=2.5f };
            scan.floors.Add(Box(16,24,-2,2));
            scan.walls.Add(new WallPanel {
                a=new Vector3(20-halfWidth,1,2), b=new Vector3(20+halfWidth,1,2),
                bottom=.3f, top=2, inward=Vector3.back
            });
            return scan;
        }

        static bool Allowed(RoomScan scan) => new CasePlinth().Locate(scan,Eye,out _,out _);

        [Test]
        public void NewRitualNodeImmediatelyBlocksOldAnchorWithoutPlaySpace()
        {
            var scan = Room();
            var spot = new CasePlinth();
            Assert.True(spot.Locate(scan,Eye,out var foot,out _));
            var location = new GameObject("Test room").AddComponent<RoomGameLocation>();
            try
            {
                var pkg = new RoomPackageV2 { frameId="test" };
                const RoomFrameConvention convention = RoomFrameConvention.OpenCvYDown;
                location.SetRoomActive(true);
                Assert.True(location.SetRoomAlignment("test", Matrix4x4.Translate(foot),
                    System.Array.Empty<RoomLocationMarker>()));
                location.SetTrackingState(true,Eye,Time.unscaledTime);
                var node = new RoomNodeBindingV2 { nodeId="gate", position=new double[]{0,0,0} };
                pkg.nodeBindings.Add(node);
                Assert.True(spot.UpdateNodes(pkg,location,convention));
                Assert.False(spot.Locate(scan,Eye,out _,out _));
                scan.clock += 2;
                Assert.False(spot.Locate(scan,Eye,out _,out _));
                node.forbidden = true;
                Assert.True(spot.UpdateNodes(pkg,location,convention));
                scan.clock += 1;
                Assert.True(spot.Locate(scan,Eye,out _,out _));
                pkg.frameId = "old-room";
                Assert.False(spot.UpdateNodes(pkg,location,convention));
                pkg.frameId = "test";
                location.InvalidateTracking(false);
                Assert.False(spot.UpdateNodes(pkg,location,convention));
            }
            finally { Object.DestroyImmediate(location.gameObject); }
        }

        [Test]
        public void NeedsMeasuredFloorAndSettledWall()
        {
            Assert.False(Allowed(null));
            Assert.False(Allowed(Room(.6f)));
            var scan = Room();
            Assert.True(Allowed(scan));
            scan.hasFloor=false;
            Assert.False(Allowed(scan));
            scan.hasFloor=true;
            scan.ceiling=.75f;
            Assert.False(Allowed(scan));
            scan.ceiling=2.5f;
            var wall = scan.walls[0];
            wall.fresh=true;
            scan.walls[0]=wall;
            Assert.False(Allowed(scan));
            wall.fresh=false;
            wall.bottom=1;
            scan.walls[0]=wall;
            Assert.False(Allowed(scan));
            wall.bottom=.25f;
            scan.walls[0]=wall;
            scan.floors.Clear();
            Assert.False(Allowed(scan));
            scan.floors.Add(Box(16,19.95f,0,2));
            scan.floors.Add(Box(20.05f,24,0,2));
            Assert.False(Allowed(scan), "Cannot bridge two patches.");
        }

        [Test]
        public void RejectsObstructionsThatOnlyClipTheFootprint()
        {
            var scan = Room();
            scan.tops.Add(Box(19,21,1.29f,1.51f));
            Assert.False(Allowed(scan));
            scan.tops.Clear();
            scan.tables.Add(new Vector3(20,.75f,1.5f));
            Assert.False(Allowed(scan));
            scan.tables.Clear();
            scan.walls.Add(new WallPanel {
                a=new Vector3(20,1,1.28f), b=new Vector3(20,1,1.52f), fresh=true
            });
            Assert.False(Allowed(scan));
            scan.walls.RemoveAt(1);
            Assert.True(Allowed(scan));
        }

        [Test]
        public void KeepsClearOfScreenDoorsAndLowerCarvings()
        {
            var scan = Room();
            scan.features.Add(new RoomFeature { kind=FeatureKind.Tv,
                centre=new Vector3(20,1.75f,2), width=1.4f, height=.75f, inward=Vector3.back });
            Assert.False(Allowed(scan), "Keep the TV column clear even below the screen.");
            scan.features.Clear();
            scan.doors.Add(new Doorway { centre=new Vector3(20,0,2), width=.95f });
            Assert.False(Allowed(scan));
            scan.doors.Clear();
            var spot = new CasePlinth();
            Assert.True(spot.Locate(scan,Eye,out _,out _,new Vector3(20,1.94f,2)));
            Assert.False(spot.Locate(scan,Eye,out _,out _,new Vector3(20,.72f,2)));
            Assert.True(spot.Locate(scan,Eye,out _,out _));
        }

        [Test]
        public void MovementHidesWithoutReanchoringAndWallCorrectionsFollow()
        {
            var scan = Room(2);
            var spot = new CasePlinth();
            var from = Eye + Vector3.left * 1.25f;
            Assert.True(spot.Locate(scan,from,out var original,out var inward));
            Assert.AreEqual(Vector3.back,inward);
            Assert.That(original.y, Is.EqualTo(scan.floorY));
            Assert.That(original.z, Is.EqualTo(1.64f).Within(.001f));
            Assert.That(original.x, Is.LessThan(19));
            foreach (var eye in new[] { from + Vector3.forward*1.35f, from + Vector3.forward*3, from + Vector3.back*6 })
            {
                scan.clock++;
                Assert.False(spot.Locate(scan,eye,out _,out _));
            }
            scan.clock++;
            var otherSide = Eye + Vector3.right * 1.25f;
            Assert.True(spot.Locate(scan,otherSide,out var again,out _));
            Assert.Less((again-original).magnitude,.001f);
            var panel = scan.walls[0];
            panel.a.z -= .07f;
            panel.b.z -= .07f;
            scan.walls[0] = panel;
            scan.clock++;
            Assert.True(spot.Locate(scan,otherSide,out again,out _));
            Assert.That(again.z, Is.EqualTo(original.z-.07f).Within(.001f));
            spot.Reset();
            Assert.True(spot.Locate(scan,otherSide,out var fresh,out _));
            Assert.Greater(fresh.x,21);
        }

        [Test]
        public void StepsAndLowBenchesOverrideBaseFloor()
        {
            var scan = Room();
            scan.floors.Add(Box(19,21,1.29f,1.51f,.22f));
            Assert.False(Allowed(scan));
            scan.floors.RemoveAt(1);
            scan.lowObstacles.Add(Box(19,21,1.29f,1.51f,.4f));
            Assert.False(Allowed(scan));
            scan.lowObstacles.Clear();
            Assert.True(Allowed(scan));
        }

        [Test]
        public void PlaySpotsAndFreestandingCabinetsTakePriority()
        {
            var scan = Room();
            var place = new PlaySpot { room = new Vector3(20,0,1.5f) };
            var cabinet = new GameObject("Cabinet clearance").AddComponent<WallCabinet>();
            try
            {
                cabinet.Hang(null,place.room,Vector3.back);
                Assert.False(Allowed(scan));
                cabinet.gameObject.SetActive(false);
                Assert.True(Allowed(scan));
                PlaySpace.Items.Add(place);
                PlaySpace.Follow((Vector3 p,out Vector3 result)=>{result=p;return true;});
                Assert.False(Allowed(scan));
                PlaySpace.Items.Remove(place);
                PlaySpace.Monsters.Add(place);
                Assert.False(Allowed(scan));
            }
            finally
            {
                Object.DestroyImmediate(cabinet.gameObject);
                PlaySpace.Clear();
            }
        }

        [Test]
        public void VisibilityHasADeadBandAndTransientBlockDoesNotMoveTheAnchor()
        {
            var scan = Room(2);
            var spot = new CasePlinth();
            var from = Eye + Vector3.left * 1.25f;
            Assert.True(spot.Locate(scan,from,out var start,out _));
            var mid = from + Vector3.forward * .43f;
            Assert.True(spot.Locate(scan,mid,out _,out _));
            Assert.False(spot.Locate(scan,from + Vector3.forward * .55f,out _,out _));
            Assert.False(spot.Locate(scan,mid,out _,out _));
            Assert.True(spot.Locate(scan,from,out _,out _));
            scan.clock = .5f;
            scan.lowObstacles.Add(Box(18,19,1.3f,1.8f,.3f));
            Assert.False(spot.Locate(scan,from,out _,out _));
            Assert.False(spot.Locate(scan,from,out _,out _));
            scan.clock = 1;
            scan.lowObstacles.Clear();
            Assert.True(spot.Locate(scan,from,out var end,out _));
            Assert.Less((end-start).magnitude,.001f);
        }

        [Test]
        public void OccupiedCabinetBlocksReservationUntilReleased()
        {
            var prior = WallMounts.Room;
            WallMount mount = null;
            try
            {
                var scan = WallMounts.Room = Room();
                Assert.True(WallMounts.TryTake(Eye,new Vector2(.25f,.25f),out mount));
                Assert.False(Allowed(scan));
                WallMounts.Release(mount);
                mount = null;
                Assert.True(Allowed(scan));
            }
            finally
            {
                if (mount != null) WallMounts.Release(mount);
                WallMounts.Room = prior;
            }
        }
    }
}
