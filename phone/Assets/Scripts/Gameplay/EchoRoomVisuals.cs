using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    public sealed partial class EchoRoom
    {
        const float Tau = 6.2831853f;
        static readonly Color Ash = new Color(.94f,.82f,.63f), Ink = new Color(.019f,.014f,.03f),
            Ice = new Color(.58f,.86f,.91f), Gold = new Color(1,.59f,.17f), Rust = new Color(.96f,.12f,.03f),
            Moss = new Color(.55f,.78f,.24f);
        readonly List<Vector3> corners = new List<Vector3>(640);
        readonly List<Color> colours = new List<Color>(640);
        readonly List<Vector2> uv = new List<Vector2>(640);
        readonly List<int> triangles = new List<int>(960);
        Material ink;
        Mesh mesh;
        float aspect, edge, fade;
        bool warmed;

        static float Hash(int n)
        {
            uint x = unchecked((uint)(n + 127) * 2654435761u);
            x = unchecked((x ^ (x >> 16)) * 2246822519u);
            return (x & 65535) / 65536f;
        }
        static Vector2 Polar(float angle, float r) => new Vector2(Mathf.Cos(angle)*r, Mathf.Sin(angle)*r);
        static Vector2 V(float x, float y) => new Vector2(x,y);

        void Point(Vector2 p, Color c, Vector2 tex)
        {
            corners.Add(new Vector3(p.x, p.y*aspect, 0));
            colours.Add(c);
            uv.Add(tex);
        }
        void Quad(Vector2 a, Vector2 b, Vector2 c, Vector2 d, Color colour, float amount, bool soft = false)
        {
            if (amount <= .001f) return;
            int i = corners.Count;
            colour.a = amount*fade;
            Point(a,colour,soft ? V(-1,-1) : default);
            Point(b,colour,soft ? V(1,-1) : default);
            Point(c,colour,soft ? V(1,1) : default);
            Point(d,colour,soft ? V(-1,1) : default);
            triangles.Add(i); triangles.Add(i+1); triangles.Add(i+2);
            triangles.Add(i); triangles.Add(i+2); triangles.Add(i+3);
        }
        void Box(Vector2 p, float w, float h, Color c, float a, bool blur = false)
        {
            Quad(p-V(w,h),p+V(w,-h),p+V(w,h),p+V(-w,h),c,a,blur);
        }
        void Dot(Vector2 p, float size, Color c, float a) => Box(p,size,size,c,a,true);
        void Stroke(Vector2 p, Vector2 q, float width, Color c, float a)
        {
            Vector2 n = Vector2.Perpendicular(q-p).normalized * (.5f*width);
            Quad(p-n,p+n,q+n,q-n,c,a);
        }
        void Rim(Color c, float amount, float size = .32f)
        {
            for (int sign=-1; sign<=1; sign+=2)
            {
                Box(V(sign*.51f,0),size,2*edge,c,amount,true);
                Box(V(0,sign*edge),.9f,size,c,amount,true);
            }
        }
        void Ring(Vector2 p, float radius, float w, Color c, float a)
        {
            Vector2 last = p + V(radius,0);
            for (int i=1; i<=24; i++)
            {
                Vector2 next = p + Polar(i*Tau/24,radius);
                Stroke(last,next,w,c,a);
                last = next;
            }
        }

        public void Warm(Camera cam)
        {
            if (warmed || disposed || active != 0 || !ink || !mesh || !cam || !cam.isActiveAndEnabled) return;
            // Submit a non-degenerate, transparent quad through the same material,
            // vertex layout and pipeline as the scheduled cue.
            aspect = Mathf.Max(.1f,cam.aspect);
            fade = 0;
            corners.Clear(); colours.Clear(); uv.Clear(); triangles.Clear();
            Box(default,.01f,.01f,Ink,1,true);
            Submit(cam);
            warmed = true;
        }

        void Draw(float t)
        {
            aspect = Mathf.Max(.1f,camera.aspect);
            edge = .5f / aspect;
            fade = Mathf.SmoothStep(0,1,Mathf.Min(1-t,t)*6);
            corners.Clear(); colours.Clear(); uv.Clear(); triangles.Clear();
            float swell = Mathf.Sin(t*Mathf.PI);
            switch (active)
            {
                case 1: Box(default,.5f,edge,Ink,.16f*swell); Rim(Ink,.32f); break;
                case 9: Rim(Rust,.22f+.12f*swell,.39f); Box(V(-.38f,edge*.3f),.48f,.6f,Rust,.13f,true); break;
                case 10: Rim(Moss,.22f,.42f); Box(V(.37f,edge*(t-.4f)),.38f,.45f,Moss,.23f,true); break;
                case 18:
                    Vector2 match = V(-.28f,-.43f*edge);
                    Dot(match,.16f+.21f*Bell((t-.2f)*7),Gold,.49f);
                    Stroke(match,match-V(.045f,.097f),.005f,Ash,.61f);
                    Box(match+V(.004f*Mathf.Sin(14*t),.028f),.016f,.045f+.013f*swell,Gold,.90f,true);
                    Dot(match,.015f,Ash,.95f);
                    break;
                case 20: Rim(Ink,.69f,.19f+.21f*swell); break;
                case 25: Box(V(.45f,edge*(1-.6f*t)),.72f,.85f,Gold,.23f,true);
                    Box(V(.32f,edge*(1-.5f*t)),.48f,.61f,Ash,.24f,true); break;
                case 101: case 102: case 103: case 106: case 107: case 108: case 109:
                case 110: case 111: case 113: case 120: case 125: case 133: case 136:
                    Air(t); break;
                case 114: Rim(Ice,.18f,.22f+.2f*swell);
                    Ring(V(-.3f,-.19f*edge),.22f-.18f*t,.0025f,Ice,.4f); break;
                case 123: case 143: case 194: Compass(t); break;
                case 137: case 142: case 144: case 148: case 150: case 151: case 152: case 172:
                    Instrument(t); break;
                case 147:
                    Figure(V(.24f-t*.09f,-.13f),-.36f*t,.27f,Ice);
                    Figure(V(.25f+t*.14f,-.13f),-.36f*t,.34f,Ink);
                    break;
                case 185:
                    float x = .52f-.19f*swell;
                    for (int i=0; i<5; i++) Dot(V(x+i*.015f,.33f-.62f*t+i*.025f),.073f-.009f*i,Ink,.53f);
                    Dot(V(x-.02f,.347f-.62f*t),.008f,Gold,.84f); break;
                case 165: case 173: case 193:
                    Vector3 point = camera.WorldToViewportPoint(anchor);
                    if (point.z > .35f && point.x > -.2f && point.x < 1.2f && point.y > -.2f && point.y < 1.2f)
                        Apparition(t,V(point.x-.5f,(point.y-.5f)/aspect));
                    break;
            }
            if (corners.Count == 0 || fade == 0) return;
            Submit(camera);
        }

        void Submit(Camera target)
        {
            mesh.Clear();
            mesh.SetVertices(corners);
            mesh.SetColors(colours);
            mesh.SetUVs(0,uv);
            mesh.SetTriangles(triangles,0,false);
            var draw = new RenderParams(ink)
            {
                camera = target, layer = 2, renderingLayerMask = 1,
                worldBounds = new Bounds(target.transform.position,Vector3.one*10),
                shadowCastingMode = ShadowCastingMode.Off, receiveShadows = false,
                lightProbeUsage = LightProbeUsage.Off, reflectionProbeUsage = ReflectionProbeUsage.Off,
                motionVectorMode = MotionVectorGenerationMode.ForceNoMotion
            };
            Graphics.RenderMesh(draw, mesh, 0, Matrix4x4.identity);
        }

        void Air(float t)
        {
            if (active == 103) Rim(Ice,.22f,.16f);
            if (active == 133) Rim(Ice,.11f,.35f);
            for (int i=0; i<32; i++)
            {
                float a=Hash(i), b=Hash(i+32), c=Hash(i+64), phase=Tau*a;
                float side = i%2==0 ? 1 : -1;
                Vector2 point = V(a-.5f,(b-.5f)*1.7f*edge);
                switch (active)
                {
                    case 101:
                        if (i < 10) Dot(V(.23f+.059f*Mathf.Sin(phase+3*t),-.22f+.12f*b),.094f+c*.035f,Ice,.098f);
                        break;
                    case 102:
                        if (i<12) Dot(V(-.08f-.13f*t+.1f*a,-.56f*edge+t*.26f+.12f*b),.038f+t*.104f,Ice,.096f);
                        break;
                    case 103:
                        Vector2 rim = V(.504f*side,(b-.5f)*edge*2);
                        Vector2 tip = rim+V(-side*(.03f+.1f*a)*(.3f+.7f*t),.04f*(c-.5f));
                        Stroke(rim,tip,.003f,Ice,.47f);
                        Stroke(Vector2.Lerp(rim,tip,.56f),tip+V(side*.012f,.02f),.002f,Ash,.34f);
                        break;
                    case 106: case 107: case 125:
                        float progress = active==107 ? Mathf.Min(.43f,t) : t;
                        point.x += .051f*Mathf.Sin(phase+progress*3);
                        point.y += active==125 ? -.15f*(2-t)*t : .09f*progress;
                        Dot(point,.0035f+.006f*c,active==107 ? Ice : Ash,.6f*(active==125 ? 1-t : 1));
                        break;
                    case 108: case 109:
                        float h = Mathf.Repeat(b+.49f*t,1);
                        float bend = active==109 ? .27f*h*h*t : 0;
                        Dot(V(-.29f+bend+(.018f+.04f*h)*Mathf.Sin(phase+6*h+t),-.4f*edge+.38f*h),
                            .022f+.056f*h,Ash,.12f*(1-h));
                        break;
                    case 110:
                        Vector2 ember = V(point.x+.046f*Mathf.Sin(phase+4*t),-.64f*edge+.75f*Mathf.Repeat(b+t*.44f,1));
                        Dot(ember,.017f,Rust,.35f);
                        Stroke(ember,ember+V(.002f,.007f+.008f*c),.003f,Gold,.81f);
                        break;
                    case 111:
                        point += Polar(phase+2*t,.064f);
                        Dot(point,.022f*c+.006f,Moss,.42f);
                        Dot(point,.003f,Ash,.57f);
                        break;
                    case 113:
                        float arc = side*.36f;
                        Vector2 start = V(arc,.17f*(b-.5f)-.06f);
                        Stroke(start,start+Polar(phase,.054f*t),.003f,Ice,.69f*Beat(t-.3f,.41f,.12f));
                        break;
                    case 120:
                        Dot(V(.42f-.12f*a,-edge*.5f+.21f*b-.046f*t),.017f+.09f*c,Ink,.24f);
                        break;
                    case 133:
                        Vector2 drop = V(side*(.29f+.2f*a),point.y-.12f*t*t*c);
                        float d = .008f+.021f*c;
                        Dot(drop,d,Ink,.34f);
                        Dot(drop+V(.003f,.006f),d*.5f,Ice,.5f);
                        break;
                    case 136:
                        Box(V(-.38f+.005f*(i%5),edge*.27f+.004f*(i/5)),.0019f,.0019f,
                            i%3==0 ? Ice : Ink, .52f+.28f*Mathf.Sin(phase+t*5));
                        break;
                }
            }
        }

        void Compass(float t)
        {
            bool dial = active==123;
            Vector2 p = V(active==194 ? -.29f : .31f,edge*.38f);
            float angle = active==194 ? -1.8f*t : 0;
            Dot(p,.136f,Ink,.51f);
            Ring(p,.093f,.0026f,Ash,.59f);
            for (int i=0;i<24;i++)
            {
                float a = angle+i*Tau/24;
                Stroke(p+Polar(a,i%6==0 ? .059f : .077f),p+Polar(a,.088f),.003f,i==6 ? Rust : Ash,.72f);
            }
            float needle = dial ? 2.45f-2.25f*Bell((t-.39f)*4) :
                active==143 ? 1.57f+Tau*(2*t-t*t*.4f) : 1.57f;
            Stroke(p,p+Polar(needle,.081f),.006f,Rust,.94f);
            Stroke(p,p-Polar(needle,.054f),.004f,Ice,.84f);
            if (active==194) for (int i=0;i<4;i++)
            {
                float a=angle+i*Tau/4;
                Stroke(p+Polar(a,.145f),p+Polar(a+Tau/4,.145f),.003f,Ice,.54f);
            }
        }

        // Seven-segment counter painted inside the lens, below the real recorder overlay.
        static readonly byte[] Segments = { 63,6,91,79,102,109,125,7,127,111 };
        void Digit(Vector2 pos, int digit)
        {
            int mask=Segments[digit];
            for (int i=0;i<7;i++) if ((mask&(1<<i))!=0)
            {
                bool wide=i==0 || i==3 || i==6;
                float x=wide ? 0 : i<3 ? .011f : -.011f;
                float y=i==0 ? .021f : i==3 ? -.021f : i==6 ? 0 : i==1 || i==5 ? .011f : -.011f;
                Box(pos+V(x,y),wide ? .011f : .0019f,wide ? .0019f : .009f,Gold,.76f);
            }
        }

        void Instrument(float t)
        {
            Vector2 p=V(-.29f,.37f*edge);
            switch (active)
            {
                case 137: // Only the ghosted targeting marks stutter.
                    for (int i=0;i<3;i++)
                    {
                        float a=Mathf.Floor(t*5)*.05f-i*.037f;
                        Box(p+V(a,0),.005f,.033f,Ice,.66f-.2f*i);
                        Box(p+V(a,.03f),.018f,.002f,Ice,.66f-.2f*i);
                    }
                    break;
                case 142:
                    int counter=(int)(5824+47*t-86*Bell((t-.61f)*3));
                    Box(p,.114f,.038f,Ink,.58f);
                    for(int j=0;j<4;j++) { Digit(p+V(.067f-j*.04f,.001f),counter%10); counter/=10; }
                    Dot(p+V(-.006f,-.008f),.005f,Rust,.95f);
                    Dot(p+V(-.006f,.008f),.005f,Rust,.95f);
                    break;
                case 144: case 152:
                    bool sweep=active==152;
                    Box(p,.15f,.073f,Ink,.41f);
                    for(int i=0;i<43;i++)
                    {
                        float u=i/42f;
                        float amp=.08f+.7f*Bell((u-(sweep?t:.5f))*7)*(sweep ? 1 : Bell((t-.51f)*8));
                        float y=(.5f+.5f*Mathf.Sin(17*t+8*i))*.063f*amp;
                        Box(p+V(.25f*(u-.5f),0),.0017f,.003f+y,sweep?Gold:Ice,.8f);
                    }
                    if (sweep) Stroke(p+V(.25f*t-.125f,.053f),p+V(.25f*t-.125f,-.053f),.003f,Rust,.82f);
                    break;
                case 148: case 150:
                    float noise=active==150 ? 1-t : 1;
                    Rim(Ink,.48f*noise);
                    for(int i=0;i<26;i++)
                        Box(V(0,(Mathf.Repeat(i/26f+.12f*t,1)-.5f)*edge*2),.5f,.0016f,Ice,.095f*noise);
                    Box(V(0,edge*(1-2*t)),.61f,.094f,Ice,active==150 ? .22f:.1f,true); break;
                case 151:
                    Box(p,.112f,.049f,Ink,.72f);
                    float meter=1+4*Beat(t*2.4f-.18f,.48f,.21f);
                    for(int i=0;i<5;i++) Box(p+V((i-2)*.039f,0),.014f,.023f,
                        i<2?Moss:i<4?Gold:Rust, i<meter ? .85f:.14f);
                    break;
                case 172:
                    Dot(p,.118f,Ink,.76f);
                    for(int i=1;i<4;i++) Ring(p,.025f*i,.002f,Ash,.34f);
                    Dot(p,.023f,Rust,.92f);
                    float spin=Mathf.Repeat(t*2.4f,.57f)*Tau;
                    Stroke(p,p+Polar(spin,.073f),.003f,Ash,.71f);
                    Stroke(p+V(.09f,.115f),p+V(.024f+.018f*Beat(t*2.4f-.12f,.57f,.062f),.036f),.007f,Ice,.82f);
                    break;
            }
        }

        void Figure(Vector2 p,float tilt,float amount,Color c)
        {
            Vector2 neck=p+V(0,.07f),face=neck+Polar(1.57f+tilt,.05f);
            for(int sign=-1;sign<=1;sign+=2)
            {
                Stroke(p+V(sign*.015f,-.043f),p+V(sign*.035f,-.112f),.014f,c,amount);
                Stroke(neck,neck+V(sign*.071f,-.073f),.013f,c,amount);
            }
            Quad(neck-V(.02f,0),neck+V(.02f,0),p+V(.057f,-.062f),p+V(-.057f,-.062f),c,amount);
            Dot(face,.079f,c,amount);
            for(int i=-1;i<=1;i+=2) Dot(face+Polar(tilt,.017f*i),.006f,Gold,amount);
        }

        void Apparition(float t,Vector2 p)
        {
            Box(p-V(0,.11f),.145f,.029f,Ink,.43f,true);
            if (active==165)
            {
                Figure(p,Mathf.SmoothStep(0,.89f,t*1.6f),.83f,Ink);
                for(int i=0;i<4;i++) Stroke(p+V(-.027f,i*.009f-.022f),p+V(.027f,i*.009f-.012f),.003f,Ash,.67f);
            }
            if (active==173)
            {
                float tip=1.57f*Mathf.SmoothStep(0,1,t*2.85f);
                Vector2 up=Polar(1.57f-tip,.124f),side=Polar(-tip,.035f),basePt=p-V(0,.075f);
                Quad(basePt-side,basePt+side,basePt+up+side,basePt+up-side,Ice,.53f);
                Stroke(basePt+up-side,basePt+up+side,.023f,Ink,.76f);
                for(int i=0;i<23;i++)
                {
                    float age=Mathf.Clamp01((t-.31f-.32f*Hash(i))*4);
                    if (age>0) Dot(basePt+up+V(age*(.04f+.09f*Hash(i+32)),.02f*age-.05f*age*age),.0044f,Ash,.92f);
                }
            }
            if (active==193)
            {
                Vector2 shift=V(.093f,-.018f)*Mathf.SmoothStep(0,1,t*1.42f);
                Vector2 a=p+V(-.082f,.05f),b=p+V(.079f,.05f),c=p+V(.109f,-.05f),d=p-V(.112f,.05f);
                Quad(a,b,c,d,Ink,.65f);
                Quad(a+shift,b+shift,c+shift,d+shift,Ash,.5f);
                Stroke(a+shift,c+shift,.004f,Ink,.6f);
                Stroke(b+shift,d+shift,.004f,Ink,.6f);
            }
        }
    }
}
