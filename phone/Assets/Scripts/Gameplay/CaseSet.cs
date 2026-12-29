using System;
using UnityEngine;
using UnityEngine.Rendering;
using ARPartyHorror.Haunt.Tutorial;
using ARPartyHorror.Spatial;

namespace ARPartyHorror.Haunt
{
    // One loaded still life per phone. Optional props never delay directorReady.
    public sealed class CaseSet : IDisposable
    {
        readonly CasePlinth place = new CasePlinth();
        readonly CaseMotes motes = new CaseMotes();
        ResourceRequest pending;
        Material material;
        Mesh mesh;
        string current;
        int revision, drops;
        bool visible;
        float motesAfter;

        public static string Slug(string id)
        {
            switch (id)
            {
                case "H3-03.the-moult.solo-no-traitor": return "moult";
                case "minotaur": return "minotaur";
                case "H6-01.dracula": return "dracula";
                case "H3-01.the-queen": return "queen";
                case "H10-01.talos": return "talos";
                case "H8-01.golem-wipe": return "golem";
                case "H4-03.drowned-seal": return "drowned";
                case "H0-03.humming-clown": return "clown";
                case "H6-03.werewolf-restraint": return "werewolf";
                case "H5-03.cerberus-gate": return "cerberus";
                case "H9-02.fairy-vote": return "fairy";
                case "H5-01.demon-banish": return "demon";
                case "H9-03.troll-toll": return "troll";
                case "H7-03.guardian-wakes": return "guardian";
                case "H8-03.high-water": return "flood";
                case "H1-02.lay-them-to-rest": return "brute";
                case "H9-01.name-and-wards": return "sage";
                case "H4-01.seance-banish": return "llorona";
                case "H7-01.three-seals": return "leviathan";
                case "H3-02.no-more-hiding": return "hunter";
                case "H1-01.burn-the-darkness": return "darkness";
                case "H8-02.pharaoh-burn": return "pharaoh";
                case "finale:H10-03": return "mech";
                case "H4-02.noose-cut": return "hanged";
                case "H7-02.kraken-head": return "kraken";
                case "H2-02.shoggoth-banish": return "shoggoth";
                case "H6-02.light-ritual": return "camazotz";
                case "H3-03.the-moult": return "moult";
                case "H2-03.star-spawn-clock": return "star-spawn";
                case "H5-02.lamp-wish": return "lamp";
                case "H2-01.deep-one-name": return "deep-one";
                case "H10-02.third-call": return "mimic";
                case "H1-03.own-mess": return "spitter";
                case "H0-02.lay-him-right": return "crimson-jack";
                case "H0-04.dont-look-away": return "scarecrow";
                default: return null;
            }
        }

        static int Short(byte[] b,int i) => b[i] | (b[i+1]<<8);
        static float Metres(byte[] b,int i) => unchecked((short)Short(b,i)) * .001f;

        // Millimetres, shaded RGB, encoded normal, edge wear and surface class per vertex.
        // The last three bytes carry the three convex edge distances in mm.
        const int Stride=17;
        public static Material CreateMaterial()
        {
            var shader = Resources.Load<Shader>("HauntCaseSet");
            var patina = Resources.Load<Texture2D>("CasePatina");
            if (!shader || !shader.isSupported || !patina) return null;
            var result = new Material(shader);
            result.SetTexture("_Patina",patina);
            return result;
        }

        public static Mesh Decode(byte[] data)
        {
            if (data == null || data.Length < 4) return null;
            int count=Short(data,0), triangles=Short(data,2), cursor=4;
            if (count < 3 || triangles < 1 || triangles > 10000 || data.Length != 4+count*Stride+triangles*6) return null;
            var points = new Vector3[count];
            var normals = new Vector3[count];
            var surfaces = new Vector4[count];
            var colors = new Color32[count];
            var indices = new int[triangles*3];
            for (int i=0; i<count; ++i, cursor+=Stride)
            {
                var p = new Vector3(Metres(data,cursor),Metres(data,cursor+2),Metres(data,cursor+4));
                if (Mathf.Abs(p.x) > .46f || Mathf.Abs(p.z) > .22f || p.y < 0 || p.y > .8f) return null;
                points[i] = p;
                normals[i] = new Vector3(data[cursor+9],data[cursor+10],data[cursor+11])/127.5f - Vector3.one;
                if (data[cursor+13]>7) return null;
                surfaces[i] = new Vector4(data[cursor+13],data[cursor+14],data[cursor+15],data[cursor+16]);
                colors[i] = new Color32(data[cursor+6],data[cursor+7],data[cursor+8],data[cursor+12]);
            }
            for (int j=0; j<indices.Length; ++j, cursor+=2)
            {
                indices[j] = Short(data,cursor);
                if (indices[j]>=count) return null;
            }
            var mesh = new Mesh { name="Case still life", vertices=points, normals=normals, colors32=colors, triangles=indices };
            mesh.SetUVs(0,surfaces);
            return mesh;
        }

        public void Prepare(string scenario)
        {
            if (scenario != current)
            {
                Reset();
                RoomHauntEffects.Release(mesh);
                mesh = null;
                pending = null;
                current = scenario;
                string slug = Slug(current);
                if (slug == null) return;
                if (!material)
                {
                    material = CreateMaterial();
                    if (!material) return;
                }
                pending = Resources.LoadAsync<TextAsset>("CaseSets/"+slug);
            }
            if (pending == null || !pending.isDone) return;
            if (pending.asset is TextAsset data)
            {
                mesh = Decode(data.bytes);
                if (mesh) mesh.UploadMeshData(true);
            }
            pending = null;
        }

        public bool CanDraw(int plan, int budget, bool scenery, float now)
        {
            if (revision != plan) { revision = plan; drops = 0; visible = false; }
            if (budget < 3) motesAfter = now + 3;
            if (visible && budget < 2) ++drops;
            visible = scenery && budget >= 2 && drops < 2;
            return visible;
        }

        internal bool UpdateNodes(RoomPackageV2 pkg, RoomLocationTracker tracker)
            => tracker && place.UpdateNodes(pkg, tracker.GameLocation, tracker.LastFrameConvention);

        public void Draw(RoomScan scan, Camera camera, Vector3? avoid, Vector3? actor, bool animate)
        {
            if (!mesh || !material || !place.Locate(scan, camera.transform.position, out var at, out var n, avoid)) return;
            if (!RoomVisibility.Clear(ThingBody.Tracker ? ThingBody.Tracker.Zones : null, scan, camera.transform.position, at + Vector3.up * .4f)) return;
            if (actor.HasValue && (actor.Value-at).sqrMagnitude < .81f) return;
            var basis = Matrix4x4.TRS(at,Quaternion.LookRotation(-n),Vector3.one);
            Graphics.DrawMesh(mesh,basis,material,2,camera,0,null,ShadowCastingMode.Off,false,null,LightProbeUsage.Off,null);
            if (animate && Time.unscaledTime >= motesAfter) motes.Draw(current,camera,at,n,Time.unscaledTime);
        }

        public void Reset() { place.Reset(); revision = drops = 0; visible = false; motesAfter = 0; }
        public void Dispose()
        {
            RoomHauntEffects.Release(mesh);
            RoomHauntEffects.Release(material);
            motes.Dispose();
            pending=null;
            current=null;
            mesh=null;
            material=null;
            Reset();
        }
    }
}
