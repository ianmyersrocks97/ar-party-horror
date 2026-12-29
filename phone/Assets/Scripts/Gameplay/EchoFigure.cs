using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    public enum EchoProp { None, Blade, TwinBlades, Staff, Orb, Shield, Bow, Stone, Claw,
        Lantern, Candle, Light, Phone, Book, Bell, Incense, Salt, Bottle, Relic }

    // Targets are in hip space. Local +Z faces the viewer. All distances are metres.
    public struct EchoPose
    {
        public Vector3 lHand, rHand, lFoot, rFoot, root, turn, spine, head, propOffset, propAngles;
        public float alpha, scale;
        public EchoProp prop;

        public static bool Sample(int id, float t, out EchoPose pose)
        {
            pose = new EchoPose {
                lHand = new Vector3(.34f,-.1f,.06f), rHand = new Vector3(-.34f,-.1f,.06f),
                lFoot = new Vector3(.14f,-.88f,.05f), rFoot = new Vector3(-.14f,-.88f,.05f),
                alpha = 1, scale = 1
            };
            t = Mathf.Clamp01(t);
            return id <= 203 ? EchoMotionFirst.Sample(id, t, ref pose) : EchoMotionSecond.Sample(id, t, ref pose);
        }
    }

    // A spectral effigy with a carved mask and torn mantle. No colliders, AI or hit targets.
    // Reuse one indexed mesh and a single unlit pass for the entire performance.
    public sealed class EchoFigure : IDisposable
    {
        static readonly Vector3 X = Vector3.right, Y = Vector3.up, Z = Vector3.forward;
        static readonly Color32 Ash = new Color32(66,99,110,255), Ink = new Color32(20,32,43,255),
            Bone = new Color32(186,220,205,255), Gold = new Color32(255,198,97,255),
            Ice = new Color32(188,255,248,255), Veil = new Color32(46,69,85,255);
        static readonly Vector2[] ring = {
            new Vector2(1,0),new Vector2(.5f,.866f),new Vector2(-.5f,.866f),
            new Vector2(-1,0),new Vector2(-.5f,-.866f),new Vector2(.5f,-.866f)
        };
        readonly List<Vector3> vertices = new List<Vector3>(1800);
        readonly List<Color32> shades = new List<Color32>(1800);
        readonly List<int> indices = new List<int>(8500);
        Material material;
        Mesh mesh;
        public Mesh Geometry => mesh;
        public bool Prepare()
        {
            if (material) return true;
            var shader = Resources.Load<Shader>("HauntEchoFigure");
            if (!shader || !shader.isSupported) return false;
            material = new Material(shader);
            mesh = new Mesh { name = "The witness" };
            mesh.MarkDynamic();
            return true;
        }

        // Capped tapered hexagonal sections. Vary the baked value around each ring.
        void Part(Vector3 a, Vector3 b, float start, float end, Color32 tint, float depth = 1f)
        {
            Vector3 n = (b-a).normalized;
            if (n.sqrMagnitude < .5f) return;
            Vector3 u = Vector3.Cross(n, Mathf.Abs(n.z) > .94f ? Y : Z).normalized;
            Vector3 v = Vector3.Cross(u, n) * depth;
            int k = vertices.Count;
            for (int i=0;i<6;i++)
            {
                var r = ring[i];
                Vector3 offset = r.x*u + r.y*v;
                vertices.Add(a + offset*start);
                vertices.Add(b + offset*end);
                float gain = .78f + .18f*r.x + .13f*r.y;
                gain = Mathf.Min(1,gain);
                var c = new Color32((byte)(tint.r*gain),(byte)(tint.g*gain),(byte)(tint.b*gain),255);
                shades.Add(c); shades.Add(c);
                int l=k+2*i, h=k+2*((i+1)%6);
                Tri(l,h,h+1); Tri(l,h+1,l+1);
                if (i>0 && i<5) { Tri(k,l,l+2); Tri(k+1,l+3,l+1); }
            }
        }
        void Tri(int a,int b,int c) { indices.Add(a); indices.Add(b); indices.Add(c); }

        // Two-link IK with an anatomical bend pole. Clamp extreme input before solving.
        static Vector3 Bend(Vector3 a, ref Vector3 b, Vector3 pole, float length)
        {
            var d = Vector3.ClampMagnitude(b-a, 2*length-.001f);
            b = a+d;
            var side = Vector3.ProjectOnPlane(pole, d);
            if (side.sqrMagnitude < .0001f) side = Vector3.Cross(d,X);
            return a + .5f*d + side.normalized*Mathf.Sqrt(Mathf.Max(0, length*length-d.sqrMagnitude*.25f));
        }

        Vector3 Limb(float side, Vector3 hand, Vector3 foot, Quaternion chest)
        {
            Vector3 hip = X*(.109f*side);
            Vector3 knee = Bend(hip, ref foot, Z + X*(.12f*side), .46f);
            Part(hip,knee,.102f,.064f,Veil);
            Part(knee,foot,.071f,.037f,Ash);
            Part(foot-Y*.01f-Z*.047f,foot-Y*.018f+Z*.159f,.053f,.044f,Ink,.69f);
            var shoulder = chest * new Vector3(.213f*side,.545f,0);
            var elbow = Bend(shoulder, ref hand, side*.55f*X-.53f*Y-Z,.357f);
            Part(shoulder,elbow,.088f,.06f,Veil);
            Part(elbow,hand,.057f,.029f,Ash);
            Vector3 along = (hand-elbow).normalized;
            Part(hand,hand+along*.07f,.038f,.044f,Bone);
            for (int j=-1;j<=1;j++)
                Part(hand+along*.066f+X*(.022f*j), hand+along*(.15f-.016f*Mathf.Abs(j))+
                    X*(.036f*j-.021f*side),.012f,.004f,Bone);
            return hand;
        }

        void Tool(EchoProp prop, Vector3 at, Quaternion rotation)
        {
            var x=rotation*X; var y=rotation*Y; var z=rotation*Z;
            switch (prop)
            {
                case EchoProp.Blade: case EchoProp.TwinBlades:
                    Part(at-y*.12f,at+y*.12f,.021f,.021f,Ink);
                    Part(at+y*.11f-x*.13f,at+y*.11f+x*.13f,.022f,.022f,Gold);
                    Part(at+y*.12f,at+y*.76f,.061f,.001f,Ice,.31f); break;
                case EchoProp.Staff:
                    Part(at-y*.88f,at+y*.86f,.019f,.029f,Ash);
                    Part(at+y*.86f,at+y*1.04f,.075f,.002f,Gold); break;
                case EchoProp.Shield: Part(at-z*.02f,at+z*.06f,.29f,.26f,Gold);
                    Part(at+z*.06f,at+z*.12f,.24f,.09f,Veil); break;
                case EchoProp.Claw:
                    for(int i=-1;i<=1;i++) Part(at+x*.033f*i,at+z*.24f+x*.058f*i,.023f,.001f,Ice);
                    break;
                case EchoProp.Bow:
                    for(int i=-1;i<=1;i+=2) {
                        Part(at,at+y*(i*.49f)-z*.16f,.028f,.011f,Gold);
                        Part(at-z*.36f,at+y*(i*.49f)-z*.16f,.005f,.003f,Bone);
                    } break;
                case EchoProp.Phone: Part(at-y*.02f,at+y*.16f,.06f,.06f,Ice,.22f); break;
                case EchoProp.Book:
                    for(int i=-1;i<=1;i+=2)
                        Part(at,at+x*(.19f*i)+y*.048f,.132f,.13f,Bone,.31f);
                    break;
                case EchoProp.Bell: Part(at,at-y*.16f,.021f,.119f,Gold);
                    Part(at-y*.16f,at-y*.21f,.024f,.016f,Ink); break;
                case EchoProp.Lantern: Part(at,at-y*.085f,.026f,.105f,Ash);
                    Part(at-y*.085f,at-y*.26f,.087f,.087f,Gold);
                    Part(at-y*.26f,at-y*.29f,.11f,.11f,Ink); break;
                case EchoProp.Light: Part(at-y*.08f,at+y*.13f,.038f,.062f,Ink);
                    Part(at+y*.13f,at+y*.155f,.061f,.062f,Ice); break;
                case EchoProp.Incense: case EchoProp.Candle:
                    float r=prop==EchoProp.Candle?.031f:.007f;
                    Part(at,at+y*.212f,r,r,Bone); Part(at+y*.212f,at+y*.293f,r,.001f,Gold); break;
                case EchoProp.Salt: case EchoProp.Bottle:
                    float h = prop==EchoProp.Salt?.12f:.218f;
                    Part(at-y*.05f,at+y*h,.055f,.046f,prop==EchoProp.Salt?Bone:Ash);
                    Part(at+y*h,at+y*(h+.065f),.024f,.021f,Gold); break;
                case EchoProp.Relic: Part(at-y*.03f,at+y*.27f,.022f,.022f,Gold);
                    Part(at+y*.18f-x*.098f,at+y*.18f+x*.098f,.023f,.023f,Gold); break;
                case EchoProp.Stone: case EchoProp.Orb:
                    Color32 tint=prop==EchoProp.Orb?Ice:Ash;
                    Part(at-y*.074f,at,.043f,.117f,tint); Part(at,at+y*.109f,.117f,.025f,tint); break;
            }
        }

        public bool Sample(int id,float t,out Matrix4x4 local)
        {
            local = Matrix4x4.identity;
            if (!mesh || !EchoPose.Sample(id,t,out var p)) return false;
            vertices.Clear(); shades.Clear(); indices.Clear();
            var spine=Quaternion.Euler(p.spine);
            Vector3 up=spine*Y, right=spine*X, front=spine*Z;
            Part(-Y*.09f,up*.23f,.17f,.115f,Veil,.86f);
            Part(up*.21f,up*.546f,.119f,.263f,Ash,.69f);
            Part(up*.53f,up*.62f,.268f,.082f,Veil,.71f);
            Part(up*.57f,up*.74f,.062f,.053f,Ink);
            for(int j=-3;j<=3;j++)
            {
                float sway = Mathf.Sin(8*t+j*1.7f);
                Vector3 hem = right*(j*.08f+.026f*sway) - up*(.29f+.054f*(j&1)) - front*(.155f+.044f*sway);
                Part(up*.548f + right*(j*.071f)-front*.057f,hem,.066f,.006f,Veil,.38f);
            }
            // Split ivory mask, recessed eyes, hanging jaw, rib cage and gilt collar.
            var neck=up*.64f;
            var head=spine*Quaternion.Euler(p.head);
            var h=neck+head*Y*.14f;
            Vector3 a=head*X,b=head*Y,c=head*Z;
            Part(h-b*.135f,h+b*.078f,.109f,.149f,Ink,1.13f);
            Part(h+b*.077f,h+b*.169f,.15f,.081f,Veil);
            Part(h-b*.164f+c*.078f,h-b*.072f+c*.121f,.05f,.089f,Bone,.59f);
            Part(h-b*.07f+c*.105f,h+b*.113f+c*.096f,.085f,.135f,Bone,.7f);
            for(int s=-1;s<=1;s+=2)
            {
                var eye = h+a*(s*.054f)+c*.158f+b*.023f;
                Part(eye-a*.039f,eye+a*.039f,.024f,.022f,Ink);
                Part(eye+c*.023f-b*.011f,eye+c*.023f+b*.012f,.009f,.007f,Ice);
                Part(h+b*.087f+a*(s*.108f),h+b*.244f+a*(s*.158f)-c*.06f,.038f,.002f,Bone);
                Part(up*.51f+right*(s*.18f)+front*.078f,up*.402f+front*.147f,.019f,.015f,Gold);
                for(int i=0;i<4;i++)
                    Part(up*(.29f+.05f*i)+front*(.106f+.013f*i),up*(.33f+.049f*i)+right*(s*(.115f+.02f*i))+front*.087f,.017f,.006f,Bone);
            }
            var left=Limb(1,p.lHand,p.lFoot,spine);
            var rightHand=Limb(-1,p.rHand,p.rFoot,spine);
            var grip=Quaternion.Euler(p.propAngles);
            Tool(p.prop,rightHand+p.propOffset,grip);
            if(p.prop==EchoProp.TwinBlades) Tool(p.prop,left,Quaternion.Euler(p.propAngles.x,-p.propAngles.y,-p.propAngles.z));
            var rotation=Quaternion.Euler(p.turn);
            float lowest=0;
            foreach(var v in vertices) lowest=Mathf.Min(lowest,(rotation*v).y);
            float scale=Mathf.Clamp(p.scale,.3f,1.55f);
            Vector3 offset=p.root;
            if(offset.z > .24f) offset.z=.24f+.1f*(1-Mathf.Exp(-10*(offset.z-.24f)));
            if(offset.z < -.56f) offset.z=-.56f-.12f*(1-Mathf.Exp(9*(offset.z+.56f)));
            offset.y=id==69 || id==70 ? .93f+offset.y : Mathf.Max(.93f+offset.y,-lowest*scale);
            local=Matrix4x4.TRS(offset,rotation,Vector3.one*scale);
            mesh.Clear();
            mesh.SetVertices(vertices); mesh.SetColors(shades); mesh.SetTriangles(indices,0,true);
            material.SetFloat(Fade,Mathf.Clamp01(Mathf.Min(t,1-t)*7)*Mathf.Clamp01(p.alpha));
            return true;
        }

        static readonly int Fade = Shader.PropertyToID("_Fade");
        static readonly int Floor = Shader.PropertyToID("_Floor");
        bool warmed;
        public void Warm(Camera cam)
        {
            if(warmed || !cam || !material) return;
            var near = Matrix4x4.TRS(cam.transform.position+cam.transform.forward*2f,Quaternion.identity,Vector3.one*.02f);
            warmed = Draw(cam,near,1,0);
        }
        public bool Draw(Camera cam, Matrix4x4 basis, int id, float t)
        {
            if(!cam || !Sample(id,t,out var pose)) return false;
            material.SetFloat(Floor,id==69 || id==70 ? basis.m13 : -10000f);
            Graphics.DrawMesh(mesh,basis*pose,material,2,cam,0,null,ShadowCastingMode.Off,false,null,LightProbeUsage.Off,null);
            return true;
        }

        public void Dispose() { Things.Kill(mesh); Things.Kill(material); mesh=null; material=null; }
    }
}
