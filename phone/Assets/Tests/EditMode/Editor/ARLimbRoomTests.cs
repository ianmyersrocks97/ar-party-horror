using ARPartyHorror.Haunt;
using ARPartyHorror.Haunt.Tutorial;
using NUnit.Framework;
using UnityEngine;

public sealed class ARLimbRoomTests
{
    [Test]
    public void ContactMeshHonoursPolygonEdgesWallsTrackingCorrectionsAndTeardown()
    {
        var room=new GoreLimbRoom();
        var focus=Vector3.up;
        var scan=new RoomScan {hasFloor=true,floorY=0};
        scan.walls.Add(new WallPanel {a=new Vector3(-2,0,2),b=new Vector3(2,0,2),
            bottom=0,top=2,inward=Vector3.back});
        scan.tops.Add(new[]{new Vector3(-1,.8f,-1),new Vector3(1,.8f,-1),new Vector3(-1,.8f,1)});
        try
        {
            room.Sync(scan,focus);
            Physics.SyncTransforms();
            var collider=room.Collider;
            var mesh=collider.sharedMesh;
            Assert.AreEqual(2,collider.gameObject.layer);
            Assert.IsFalse(collider.isTrigger);
            Assert.AreEqual(5*3,mesh.triangles.Length);
            Assert.IsTrue(collider.Raycast(new Ray(new Vector3(-.5f,2,-.5f),Vector3.down),out var table,4));
            Assert.AreEqual(.8f,table.point.y,.005f);
            Assert.IsTrue(collider.Raycast(new Ray(new Vector3(.5f,2,.5f),Vector3.down),out var floor,4));
            Assert.AreEqual(0,floor.point.y,.005f);
            Assert.IsTrue(collider.Raycast(new Ray(focus,Vector3.forward),out var wall,4));
            Assert.AreEqual(2,wall.point.z,.005f);
            scan.tops.Clear();
            scan.floorY=.15f;
            room.Sync(scan,focus);
            Physics.SyncTransforms();
            Assert.AreSame(mesh,room.Collider.sharedMesh);
            Assert.IsTrue(collider.Raycast(new Ray(new Vector3(-.5f,2,-.5f),Vector3.down),out var cleared,4));
            Assert.AreEqual(.15f,cleared.point.y,.005f);
            room.Clear();
            Assert.IsFalse(collider.gameObject.activeSelf);
            room.Sync(scan,focus);
            Assert.IsTrue(collider.gameObject.activeSelf);
            room.Sync(null,focus);
            Assert.IsFalse(collider.gameObject.activeSelf);
            room.Dispose();
            room.Sync(scan,focus);
            Assert.IsTrue(collider==null);
            Assert.IsTrue(mesh==null);
        }
        finally { room.Dispose(); }
    }

    [Test]
    public void IncompleteAndInvalidPatchesAreIgnored()
    {
        var scan=new RoomScan();
        scan.tops.Add(new[]{Vector3.zero,Vector3.right,new Vector3(float.NaN,0,0)});
        scan.walls.Add(new WallPanel {a=Vector3.left,b=Vector3.right,top=1,fresh=true});
        using(var room=new GoreLimbRoom())
        {
            room.Sync(scan,Vector3.one);
            Assert.IsNull(room.Collider);
            scan.hasFloor=true;
            scan.floors.Add(new[]{Vector3.zero,Vector3.forward,Vector3.right});
            room.Sync(scan,Vector3.one);
            Assert.AreEqual(3,room.Collider.sharedMesh.triangles.Length);
        }
    }
}
