using ARPartyHorror.Haunt;
using NUnit.Framework;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.Rendering;

public sealed class ARLimbTests
{
    [Test]
    public void ClosedProxyHasTwoOppositeFacesPerEdgeAndTwoRealSectionCaps()
    {
        var mesh=GoreLimbMesh.Create();
        EzySlice.SlicedHull hull=null;
        try
        {
            var edges=new HashSet<(int,int)>();
            int[] ids=mesh.triangles;
            for(int i=0;i<ids.Length;i+=3)
                for(int j=0;j<3;j++)
                    Assert.True(edges.Add((ids[i+j],ids[i+(j+1)%3])));
            foreach(var pair in edges) Assert.True(edges.Contains((pair.Item2,pair.Item1)));
            var direction=new Vector3(.21f,1,.12f).normalized;
            hull=EzySlice.Slicer.Slice(mesh,new EzySlice.Plane(Vector3.zero,direction),
                new EzySlice.TextureRegion(0,0,1,1),1);
            Assert.NotNull(hull);
            foreach(var chunk in new[]{hull.lowerHull,hull.upperHull})
            {
                Assert.AreEqual(2,chunk.subMeshCount);
                var cap=chunk.GetTriangles(1);
                Assert.GreaterOrEqual(cap.Length,30);
                var points=chunk.vertices;
                foreach(int i in cap) Assert.Less(Mathf.Abs(Vector3.Dot(points[i],direction)),.0001f);
            }
        }
        finally
        {
            Object.DestroyImmediate(mesh);
            if(hull!=null) { Object.DestroyImmediate(hull.upperHull); Object.DestroyImmediate(hull.lowerHull); }
        }
    }

    static GoreLimbContact[] FindParts(ARLimbDismemberer pool) =>
        Resources.FindObjectsOfTypeAll<GoreLimbContact>().Where(p=>p.gameObject.scene.IsValid()
            && p.gameObject.activeInHierarchy && p.transform.root.name=="Haunt break").ToArray();

    [Test]
    public void RingIsBoundedResetsAndDoesNotMutateTheAnimatedCharacter()
    {
        if(SystemInfo.graphicsDeviceType==GraphicsDeviceType.Null) return;
        var host=new GameObject("Limb test");
        var pool=new ARLimbDismemberer();
        try
        {
            var monster=host.AddComponent<MonsterBody>();
            var elbow=new GameObject("LeftForeArm").transform;
            elbow.SetParent(host.transform);
            elbow.position=new Vector3(.7f,1,1);
            var hand=new GameObject("LeftHand").transform;
            hand.SetParent(elbow);
            hand.position=new Vector3(1,1,1);
            Assert.IsTrue(pool.Prepare());
            pool.BurstAt(monster,Vector3.zero,Vector3.up,9f,true);
            var parts=FindParts(pool);
            Assert.AreEqual(3,parts.Length);
            foreach(var p in parts)
            {
                Assert.Less(Vector3.Distance(p.transform.position,new Vector3(.85f,1,1)),.001f);
                Assert.AreEqual(2,p.gameObject.layer);
            }
            var joint=parts.Select(p=>p.GetComponent<CharacterJoint>()).Single(j=>j!=null);
            Assert.NotNull(joint.connectedBody);
            Assert.Greater(joint.breakForce,0);
            Assert.Less(joint.breakTorque,1);
            var spray=parts.Select(p=>p.GetComponent<ParticleSystem>()).Single(p=>p!=null);
            Assert.AreEqual(32,spray.main.maxParticles);
            Assert.IsTrue(spray.collision.enabled);
            Assert.AreSame(elbow,hand.parent);
            Assert.IsNull(hand.GetComponent<Rigidbody>());
            pool.Burst(new Vector3(float.NaN,0,0),Vector3.up,10,true);
            Assert.AreEqual(1,pool.ActiveCount);
            for(int i=0;i<64;i++) pool.Burst(Vector3.one,Vector3.zero,11,false);
            Assert.AreEqual(ARLimbDismemberer.Capacity,pool.ActiveCount);
            Assert.AreEqual(3*ARLimbDismemberer.Capacity,FindParts(pool).Length);
            pool.Tick(ARLimbDismemberer.Lifetime);
            Assert.Zero(pool.ActiveCount);
            Assert.Zero(FindParts(pool).Length);
            pool.Burst(Vector3.zero,Vector3.up,5,false);
            pool.Clear();
            Assert.Zero(pool.ActiveCount);
            pool.Dispose();
            pool.Burst(Vector3.zero,Vector3.up,5,false);
            Assert.Zero(pool.ActiveCount);
        }
        finally {pool.Dispose(); Object.DestroyImmediate(host);}
    }
}
