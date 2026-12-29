using System;
using System.Collections.Generic;
using ARPartyHorror.Haunt.Tutorial;
using UnityEngine;
using Object = UnityEngine.Object;

namespace ARPartyHorror.Haunt
{
    /// <summary>One reusable static collision mesh in AR world coordinates. The AR
    /// provider supplies convex plane outlines and finite, settled wall segments.</summary>
    public sealed class GoreLimbRoom : IDisposable
    {
        const int MaxSurfaces = 16, MaxPoints = 48;
        readonly List<Vector3> points = new List<Vector3>(MaxSurfaces*MaxPoints);
        readonly List<Vector3> cooked = new List<Vector3>(MaxSurfaces*MaxPoints);
        readonly List<int> indices = new List<int>(MaxSurfaces*MaxPoints*3);
        readonly int[] ranks = new int[MaxSurfaces], oldRanks = new int[MaxSurfaces];
        GameObject root;
        Mesh mesh;
        MeshCollider body;
        bool disposed;
        int surfaces;

        public MeshCollider Collider => body;

        public void Sync(RoomScan scan, Vector3 focus)
        {
            if (disposed) return;
            if (scan==null || !Finite(focus)) { Clear(); return; }
            points.Clear();
            indices.Clear();
            surfaces=0;
            if(scan.hasFloor)
            {
                AddOutlines(scan.floors,focus,4);
                // Tracking can retain floor height while boundaries are missing.
                if(surfaces==0 && Mathf.Abs(scan.floorY)<10000)
                {
                    var p=new Vector3(Mathf.Round(focus.x),scan.floorY,Mathf.Round(focus.z));
                    Quad(p+new Vector3(-6,0,-6),p+new Vector3(-6,0,6),
                        p+new Vector3(6,0,6),p+new Vector3(6,0,-6));
                }
            }
            AddOutlines(scan.tops,focus,4);
            AddOutlines(scan.lowObstacles,focus,2);
            foreach(var wall in scan.walls)
            {
                if(surfaces>=MaxSurfaces) break;
                if(wall.fresh || !Finite(wall.a) || !Finite(wall.b) ||
                    !(wall.top-wall.bottom>.05f && wall.top-wall.bottom<30)) continue;
                Vector3 a=wall.a,b=wall.b;
                a.y=b.y=wall.bottom;
                Vector3 up=Vector3.up*(wall.top-wall.bottom);
                if(!Finite(a) || (b-a).sqrMagnitude<.0025f) continue;
                var bounds=new Bounds(a,Vector3.zero);
                bounds.Encapsulate(b+up);
                if(bounds.SqrDistance(focus)>64) continue;
                // Face into the room. Opposing triangles at the same location
                // would be welded away on some versions of PhysX.
                Vector3 inside=wall.inward.sqrMagnitude>.1f ? wall.inward : focus-a;
                if(Vector3.Dot(Vector3.Cross(b-a,up),inside)<0) (a,b)=(b,a);
                Quad(a,b,b+up,a+up);
            }
            if(indices.Count==0) { Clear(); return; }
            if(!root)
            {
                root=new GameObject("Haunt room contacts") { layer=2,hideFlags=HideFlags.DontSave };
                root.SetActive(false);
                body=root.AddComponent<MeshCollider>();
                mesh=new Mesh {name="Scanned room contacts",hideFlags=HideFlags.DontSave};
            }
            if(Changed())
            {
                body.sharedMesh=null;
                mesh.Clear();
                mesh.SetVertices(points);
                mesh.SetTriangles(indices,0);
                body.sharedMesh=mesh;
                cooked.Clear();
                cooked.AddRange(points);
                Array.Copy(ranks,oldRanks,surfaces);
            }
            if(!root.activeSelf) root.SetActive(true);
        }

        static bool Finite(Vector3 p) => p.sqrMagnitude<1e8f;

        bool Changed()
        {
            if(cooked.Count!=points.Count) return true;
            for(int i=0;i<surfaces;i++) if(ranks[i]!=oldRanks[i]) return true;
            for(int i=0;i<points.Count;i++)
                if((points[i]-cooked[i]).sqrMagnitude>.000225f) return true;
            return false;
        }

        void Quad(Vector3 a,Vector3 b,Vector3 c,Vector3 d)
        {
            int start=points.Count;
            points.Add(a); points.Add(b); points.Add(c); points.Add(d);
            ranks[surfaces++]=4;
            indices.Add(start); indices.Add(start+1); indices.Add(start+2);
            indices.Add(start); indices.Add(start+2); indices.Add(start+3);
        }

        void AddOutlines(List<Vector3[]> outlines,Vector3 focus,int allowance)
        {
            foreach(var polygon in outlines)
            {
                if(allowance<=0 || surfaces>=MaxSurfaces) break;
                if(polygon==null || polygon.Length<3 || !Finite(polygon[0])) continue;
                int count=Mathf.Min(MaxPoints,polygon.Length);
                int start=points.Count;
                var bounds=new Bounds(polygon[0],Vector3.zero);
                for(int i=0;i<count;i++)
                {
                    Vector3 p=polygon[(int)((long)i*polygon.Length/count)];
                    if(!Finite(p)) break;
                    bounds.Encapsulate(p);
                    points.Add(p);
                }
                int first=indices.Count;
                if(points.Count-start==count && bounds.SqrDistance(focus)<=64)
                {
                    // Either winding can be supplied. Keep only upward faces.
                    for(int i=start+2;i<points.Count;i++)
                    {
                        float y=Vector3.Cross(points[i-1]-points[start],points[i]-points[start]).y;
                        if(Mathf.Abs(y)<.00001f) continue;
                        indices.Add(start);
                        indices.Add(y>0 ? i-1 : i);
                        indices.Add(y>0 ? i : i-1);
                    }
                }
                if(indices.Count==first) { points.RemoveRange(start,points.Count-start); continue; }
                ranks[surfaces++]=count;
                allowance--;
            }
        }

        public void Clear()
        {
            if(root && root.activeSelf) root.SetActive(false);
        }

        public void Dispose()
        {
            if(disposed) return;
            disposed=true;
            Clear();
            if(body) body.sharedMesh=null;
            if(Application.isPlaying)
            {
                if(root) Object.Destroy(root);
                if(mesh) Object.Destroy(mesh);
            }
            else
            {
                if(root) Object.DestroyImmediate(root);
                if(mesh) Object.DestroyImmediate(mesh);
            }
        }
    }
}
