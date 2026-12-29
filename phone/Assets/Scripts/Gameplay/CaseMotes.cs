using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Haunt
{
    /// <summary>Small, silent currents around a floor dressing. All 28 sprites share one mesh and one pass.</summary>
    public sealed class CaseMotes : IDisposable
    {
        const int Count = 28;
        // A fixed envelope also covers the first frame, when the topology was
        // initially assigned against a zero-filled vertex buffer.
        static readonly Bounds Envelope = new Bounds(new Vector3(0,.52f,.16f),new Vector3(1.08f,.96f,.26f));
        enum Flow { Dust, Steam, Ash, Spore, Chaff, Bubble, Shard, Vortex, Thread, Pool }
        readonly struct Recipe
        {
            public readonly Flow flow;
            public readonly Color light, shade;
            public readonly float seconds, rise, width;
            public Recipe(Flow flow, int light, int shade, float seconds, float rise, float width)
            {
                this.flow = flow;
                this.light = Tint(light);
                this.shade = Tint(shade);
                this.seconds = seconds;
                this.rise = rise;
                this.width = width;
            }
            static Color Tint(int rgb) => new Color32((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb, 255);
        }

        // Period (negative for settling), vertical travel, lateral spread in metres.
        static Recipe For(string id)
        {
            switch (id)
            {
                case "minotaur": return new Recipe(Flow.Dust,0xffdf91,0xeaa565,-8,.65f,.33f);
                case "H6-01.dracula": return new Recipe(Flow.Pool,0xffbec0,0xb35079,7,.36f,.31f);
                case "H3-01.the-queen": return new Recipe(Flow.Spore,0xffcbfe,0xb689ec,6,.66f,.24f);
                case "H10-01.talos": return new Recipe(Flow.Shard,0xffecaf,0xf29c52,-5,.51f,.25f);
                case "H8-01.golem-wipe": return new Recipe(Flow.Dust,0xe2e3e5,0xb4a99f,-6,.52f,.29f);
                case "H4-03.drowned-seal": return new Recipe(Flow.Bubble,0xbffefc,0x6eb7ce,5,.65f,.29f);
                case "H0-03.humming-clown": return new Recipe(Flow.Chaff,0xf99786,0xf6df92,-5,.74f,.27f);
                case "H6-03.werewolf-restraint": return new Recipe(Flow.Steam,0xd4edff,0x86a6d5,5,.56f,.19f);
                case "H5-03.cerberus-gate": return new Recipe(Flow.Ash,0xffdc81,0xed7132,4,.75f,.28f);
                case "H9-02.fairy-vote": return new Recipe(Flow.Spore,0xe4ffb8,0x6fcda1,11,.62f,.32f);
                case "H5-01.demon-banish": return new Recipe(Flow.Ash,0xffb061,0xff5243,6,.58f,.20f);
                case "H9-03.troll-toll": return new Recipe(Flow.Chaff,0xd6dda2,0x84b589,-8,.48f,.33f);
                case "H7-03.guardian-wakes": return new Recipe(Flow.Thread,0xe8e3c9,0x98c6b6,-13,.75f,.28f);
                case "H8-03.high-water": return new Recipe(Flow.Pool,0xc0f5ee,0x57aec4,8,.22f,.33f);
                case "H1-02.lay-them-to-rest": return new Recipe(Flow.Shard,0xe5d3b1,0xad9285,-6,.48f,.32f);
                case "H9-01.name-and-wards": return new Recipe(Flow.Steam,0xf7dda2,0xaca56d,7,.75f,.14f);
                case "H4-01.seance-banish": return new Recipe(Flow.Thread,0xd2f8ff,0x779bd0,-7,.82f,.23f);
                case "H7-01.three-seals": return new Recipe(Flow.Vortex,0x87fff1,0x62a0b7,9,.58f,.32f);
                case "H3-02.no-more-hiding": return new Recipe(Flow.Chaff,0xcfc688,0x8cbd7b,-7,.69f,.23f);
                case "H1-01.burn-the-darkness": return new Recipe(Flow.Ash,0xffbf77,0x837474,8,.76f,.13f);
                case "H8-02.pharaoh-burn": return new Recipe(Flow.Dust,0xffed96,0xe4a448,9,.53f,.31f);
                case "finale:H10-03": return new Recipe(Flow.Shard,0xc7fbff,0x69b1ef,5,.62f,.19f);
                case "H4-02.noose-cut": return new Recipe(Flow.Thread,0xe9cfab,0xb5afae,-9,.72f,.16f);
                case "H7-02.kraken-head": return new Recipe(Flow.Bubble,0xebd5ff,0x7996c1,6,.49f,.31f);
                case "H2-02.shoggoth-banish": return new Recipe(Flow.Bubble,0xd8fcb5,0x7dceb7,8,.72f,.21f);
                case "H6-02.light-ritual": return new Recipe(Flow.Dust,0xcd9e78,0xd0bdad,-16,.56f,.26f);
                case "H3-03.the-moult":
                case "H3-03.the-moult.solo-no-traitor": return new Recipe(Flow.Spore,0xf7cf9f,0xbf927d,8,.49f,.31f);
                case "H2-03.star-spawn-clock": return new Recipe(Flow.Vortex,0xe9dcff,0xb08bff,-10,.79f,.29f);
                case "H5-02.lamp-wish": return new Recipe(Flow.Steam,0xffe49d,0xd49768,6,.66f,.09f);
                case "H2-01.deep-one-name": return new Recipe(Flow.Bubble,0xbce3db,0x61b394,7,.57f,.27f);
                case "H10-02.third-call": return new Recipe(Flow.Thread,0x99f5ff,0x84bbca,5,.56f,.31f);
                case "H1-03.own-mess": return new Recipe(Flow.Spore,0xe1ec80,0xa9ad55,7,.38f,.27f);
                case "H0-02.lay-him-right": return new Recipe(Flow.Chaff,0xff9a9d,0xb45267,-8,.63f,.24f);
                case "H0-04.dont-look-away": return new Recipe(Flow.Chaff,0xffdfa0,0xb58b54,-9,.71f,.31f);
                default: return default;
            }
        }

        Mesh mesh;
        Material ink;
        readonly Vector3[] points = new Vector3[Count*4];
        readonly Color32[] colors = new Color32[Count*4];
        bool attempted;

        void Create()
        {
            mesh = new Mesh { name = "Floor currents" };
            mesh.MarkDynamic();
            var triangles = new int[Count*6];
            var uv = new Vector2[points.Length];
            for (int i=0; i<Count; i++)
            {
                int v=i*4, t=i*6;
                uv[v]=new Vector2(-1,-1); uv[v+1]=new Vector2(-1,1);
                uv[v+2]=new Vector2(1,1); uv[v+3]=new Vector2(1,-1);
                triangles[t]=v; triangles[t+1]=v+3; triangles[t+2]=v+1;
                triangles[t+3]=v+1; triangles[t+4]=v+3; triangles[t+5]=v+2;
            }
            mesh.vertices = points;
            mesh.uv = uv;
            mesh.triangles = triangles;
            mesh.bounds = Envelope;
        }

        // The scene clock can pause or reconnect. Each sample is absolute, with
        // staggered lifetimes and zero opacity at both ends of every trajectory.
        public Mesh Sample(string scenarioId, float seconds) => Sample(scenarioId, seconds, 1f, 1f);

        Mesh Sample(string scenarioId, float seconds, float visibility, float scale)
        {
            var recipe = For(scenarioId);
            if (recipe.seconds == 0 || float.IsNaN(seconds) || float.IsInfinity(seconds)) return null;
            if (!mesh) Create();
            for (int i=0; i<Count; i++)
            {
                float seed = Mathf.Repeat(.381966f*i + .31f,1);
                float depth = Mathf.Repeat(.754878f*i + .43f,1);
                float age = Mathf.Repeat(seconds * (.78f + .44f*depth) / recipe.seconds + .56984f*i,1);
                float life = 4*age*(1-age);
                float theta = 6.283185f*(age + depth);
                float wave = Mathf.Sin(theta);
                float x = (seed*2-1)*recipe.width + .038f*wave;
                float y = .065f + recipe.rise*age;
                float z = .055f + .19f*depth;
                float spin = theta;
                float w = .011f + .012f*depth, h = w, alpha = .82f;
                float ring = 0;
                switch (recipe.flow)
                {
                    case Flow.Thread:
                        w = .004f; h = .024f + seed*.052f; spin = wave*.17f;
                        break;
                    case Flow.Spore:
                        y += .03f*wave; h *= .8f; ring = .4f;
                        break;
                    case Flow.Chaff:
                        w = .004f + .009f*Mathf.Abs(wave); h = .024f;
                        x += .043f*Mathf.Cos(theta*2); spin *= 1.6f;
                        break;
                    case Flow.Bubble:
                        w = h = (.013f + seed*.019f)*(.7f+.5f*age);
                        ring = 1;
                        break;
                    case Flow.Shard:
                        w = .005f; h = .035f*(.5f+seed); spin = .48f*wave + seed;
                        break;
                    case Flow.Ash:
                        x += wave*.051f*age; h *= 1.35f;
                        break;
                    case Flow.Vortex:
                        x = recipe.width*Mathf.Cos(theta*1.45f)*(.7f+.3f*life);
                        z = .16f+.11f*Mathf.Sin(theta*1.45f);
                        break;
                }
                // A few broad translucent puffs under the finer particles.
                if (i%7==0 || ((recipe.flow==Flow.Steam || recipe.flow==Flow.Pool) && i%3==0))
                {
                    w = .078f + .052f*life; h = w*.48f;
                    spin = wave*.3f; alpha = .19f; ring = 0;
                    if (recipe.flow == Flow.Pool) h *= .42f;
                    if (recipe.flow == Flow.Steam) x += .057f*Mathf.Sin(theta*1.4f);
                }
                var tint = Color.Lerp(recipe.shade,recipe.light,seed);
                tint.a = life*life*alpha*visibility;
                // Encode shape separately from colour. The mesh is shared for the
                // entire run of a scene, with no per-particle objects or materials.
                int v = i*4;
                float c = Mathf.Cos(spin), s = Mathf.Sin(spin);
                var right = new Vector3(c*w,s*w,0)*scale;
                var up = new Vector3(-s*h,c*h,0)*scale;
                // Give drifting particles physical clearance over noisy floor depth.
                // Keep normal depth testing so hands and the props still occlude them.
                var middle = new Vector3(x,Mathf.Max(y,Mathf.Abs(right.y)+Mathf.Abs(up.y)+.055f),z);
                points[v] = middle-right-up; points[v+1] = middle-right+up;
                points[v+2] = middle+right+up; points[v+3] = middle+right-up;
                colors[v] = colors[v+1] = colors[v+2] = colors[v+3] = tint;
                style[v] = style[v+1] = style[v+2] = style[v+3] = new Vector2(ring,0);
            }
            mesh.vertices = points;
            mesh.colors32 = colors;
            mesh.uv2 = style;
            mesh.bounds = Envelope;
            return mesh;
        }

        readonly Vector2[] style = new Vector2[Count*4];

        public void Draw(string scenarioId, Camera cam, Vector3 floorPoint, Vector3 inwardNormal, float seconds)
        {
            if (!cam || !cam.isActiveAndEnabled || float.IsNaN(seconds) || float.IsInfinity(seconds)) return;
            var n = Vector3.ProjectOnPlane(inwardNormal, Vector3.up);
            if (n.sqrMagnitude < .001f) return;
            n.Normalize();
            var eye = cam.transform.position-floorPoint;
            float range = eye.magnitude, clearance = Vector3.Dot(eye,n);
            if (!(range < 5.5f && clearance > .9f)) return;
            float visibility = Mathf.Clamp01((clearance-.9f)*3f) * Mathf.Clamp01(5.5f-range);
            // The closest particle is 27 cm inward. Limit the angular footprint
            // near the wall so even a large wisp stays under about ten degrees.
            float scale = Mathf.Min(1f,(clearance-.27f)*.6f);
            if (!attempted)
            {
                attempted = true;
                var shader = Resources.Load<Shader>("HauntCaseMotes");
                if (shader && shader.isSupported) ink = new Material(shader);
            }
            if (!ink || !Sample(scenarioId,seconds,visibility,scale)) return;
            var basis = Matrix4x4.TRS(floorPoint,Quaternion.LookRotation(n,Vector3.up),Vector3.one);
            Graphics.DrawMesh(mesh,basis,ink,2,cam,0,null,ShadowCastingMode.Off,false,null,LightProbeUsage.Off,null);
        }

        public void Dispose()
        {
            RoomHauntEffects.Release(mesh);
            RoomHauntEffects.Release(ink);
            mesh = null;
            ink = null;
            attempted = false;
        }
    }
}
