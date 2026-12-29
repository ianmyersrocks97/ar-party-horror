using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

public sealed class MonsterReactionsTests
{
    readonly List<MonsterBody> actors = new List<MonsterBody>();

    MonsterBody Spawn(string key, string id)
    {
        var body = MonsterBody.Ensure(new GameObject(key), key);
        Assert.NotNull(body, key);
        actors.Add(body);
        body.StreamId = id;
        // EditMode does not dispatch OnEnable on ordinary scene components.
        Register(body, "Join");
        return body;
    }

    static void Register(MonsterBody body, string method) =>
        typeof(FlashlightShadows).GetMethod(method, BindingFlags.Static | BindingFlags.NonPublic)
            .Invoke(null, new object[]{body});

    [SetUp]
    public void Start()
    {
        MonsterPoseStream.Clear();
        MonsterBody.Paused = false;
    }

    [TearDown]
    public void End()
    {
        MonsterPoseStream.Clear();
        MonsterBody.Paused = false;
        foreach (var body in actors)
        {
            Register(body, "Leave");
            Object.DestroyImmediate(body.gameObject);
        }
        actors.Clear();
    }

    static Vector4 Cue(MonsterBody body) => body.transform.GetChild(0).GetComponentInChildren<Renderer>()
        .sharedMaterial.GetVector("_Reaction");

    [Test]
    public void FittedStalkerMatchesPilotPoseAndKeepsHocksPlanted()
    {
        var body = Spawn("m-wolf", "pack-1");
        Assert.IsTrue(body.IsRigged);
        var skin = body.GetComponentInChildren<SkinnedMeshRenderer>();
        var joints = body.GetComponentsInChildren<Transform>().Where(t=>t.name.StartsWith("bone_")).ToDictionary(t=>t.name);
        Assert.AreEqual(52, joints.Count);
        Assert.True(skin.sharedMaterial.IsKeywordEnabled("HAUNT_SKINNED"));
        Vector3 Bone(int i) => joints["bone_" + i].position;
        var left = Bone(50);
        var right = Bone(46);
        void Step(int frames)
        {
            for (int i = 0; i < frames; i++)
            {
                body.Advance(1f/30);
                Assert.Less(Vector3.Distance(left, Bone(50)), .001f, "left hock frame " + i);
                Assert.Less(Vector3.Distance(right, Bone(46)), .001f, "right hock frame " + i);
            }
        }
        Step(15);
        // Offline SkinTokens pilot, mirrored along X on Unity import.
        Assert.Less(Vector3.Distance(Bone(4), new Vector3(-.013f,1.159f,.064f)), .009f, Bone(4).ToString("F3"));
        Assert.Less(Vector3.Distance(Bone(26), new Vector3(-.45f,.59f,.05f)), .009f, Bone(26).ToString("F3"));
        body.Posture = MonsterPosture.CrouchedPeek;
        Step(12);
        Assert.Less(Vector3.Distance(Bone(4), new Vector3(-.03f,.866f,.184f)), .012f, Bone(4).ToString("F3"));
        body.Posture = MonsterPosture.Normal;
        body.Alert = true;
        Step(17);
        Assert.Greater(Bone(26).z, .38f, "left claw extends");
        Assert.Greater(Bone(10).z, .38f, "right claw extends");
        body.Stunned = true;
        Step(24);
        body.Stunned = body.Alert = false;
        Step(30);
    }

    [Test]
    public void CommandsAnticipateOnlyTheTargetAndHostHealthLossConfirmsRecoil()
    {
        var first = Spawn("m-wolf","wolf1");
        var other = Spawn("m-wolf","wolf2");
        var boss = Spawn("mimic","boss");
        MonsterReactions.Command("strike", "wolf1", Vector3.forward);
        foreach (var body in actors) body.Advance(.08f);
        Assert.Greater(Cue(first).z,.5f);
        Assert.Zero(Cue(first).y);
        Assert.AreEqual(Vector4.zero, Cue(other));
        Assert.AreEqual(Vector4.zero, Cue(boss));
        MonsterReactions.Command("useItem","android",Vector3.forward);
        var before = JObject.Parse(@"{'enemies':[{'id':'wolf2','health':70}]}");
        var now = JObject.Parse(@"{'enemies':[{'id':'wolf2','health':50}],
            'attacks':[{'sourceId':'wolf1','hitInMs':120}]}");
        MonsterReactions.Snapshot(before, now);
        foreach (var body in actors) body.Advance(.08f);
        Assert.Greater(Cue(first).x,.5f);
        Assert.Greater(Cue(other).y,.7f);
        Assert.Greater(Cue(boss).z,.5f);
        MonsterBody.Paused = true;
        var frozen = Cue(first);
        MonsterReactions.Command("strike","wolf1",Vector3.forward);
        first.Advance(.5f);
        Assert.AreEqual(frozen, Cue(first));
        MonsterBody.Paused = false;
        for (int i = 0; i < 40; i++) first.Advance(1f/30);
        Assert.AreEqual(Vector4.zero, Cue(first));
    }

    [Test]
    public void LiveStreamBlendsBackToOfflineAndRespectsPause()
    {
        var body = Spawn("m-wolf","wolf");
        var hips = body.GetComponentsInChildren<Transform>().Single(t => t.name == "bone_0");
        float rest = hips.position.y;
        var payload = MonsterPoseBank.EncodeFrame(-.20f, 3, null);
        MonsterPoseStream.Ingest(new MinotaurMonsterPoses {
            monsters = new[]{new MinotaurStreamedMonsterPose {id="wolf",key="m-wolf",seq=1,b64=System.Convert.ToBase64String(payload)}}
        });
        body.Advance(.3f);
        Assert.AreEqual(rest - .16f, hips.position.y, .003f);
        Assert.False(MonsterPoseStream.TrySampleLive("sibling","m-wolf",Time.unscaledTime,out _,out _,new Quaternion[23]));
        MonsterPoseStream.Clear();
        MonsterBody.Paused = true;
        body.Advance(.3f);
        Assert.AreEqual(rest - .16f, hips.position.y, .003f);
        MonsterBody.Paused = false;
        body.Advance(.3f);
        Assert.AreEqual(rest, hips.position.y, .02f);
    }

    [Test]
    public void AllLooksAnimateWithoutLosingAnchorsOrCatchingHitsForAnotherActor()
    {
        int rigged = 0;
        var seen = new HashSet<Mesh>();
        foreach (var key in MonsterBody.Keys)
        {
            var body = Spawn(key, key);
            var model = body.transform.GetChild(0);
            var skin = model.GetComponentInChildren<SkinnedMeshRenderer>();
            var renderer = (Renderer)skin ?? model.GetComponentInChildren<MeshRenderer>();
            var mesh = skin ? skin.sharedMesh : renderer.GetComponent<MeshFilter>().sharedMesh;
            seen.Add(mesh);
            Assert.AreEqual(skin != null, body.IsRigged, key + " missing bone mapping");
            Assert.AreEqual(body.IsRigged, renderer.sharedMaterial.IsKeywordEnabled("HAUNT_SKINNED"), key);
            Assert.False(UnityEditor.ShaderUtil.ShaderHasError(renderer.sharedMaterial.shader), key);
            if (body.IsRigged)
            {
                rigged++;
                Assert.True(mesh.HasVertexAttribute(UnityEngine.Rendering.VertexAttribute.TexCoord1), key);
                Assert.True(mesh.HasVertexAttribute(UnityEngine.Rendering.VertexAttribute.Color), key);
            }
            Vector3 anchor = new Vector3(1,0,2);
            body.Pose(anchor + Vector3.right, anchor, 0);
            MonsterReactions.Command("strike", key, Vector3.right);
            body.Advance(.1f);
            Assert.Greater(Cue(body).z, .75f, key + " guard");
            MonsterReactions.Snapshot(JObject.Parse("{'enemies':[{'id':'" + key + "','hp':2}]}"),
                JObject.Parse("{'enemies':[{'id':'" + key + "','hp':1}]}"));
            body.Advance(.1f);
            Assert.Greater(Cue(body).y, .8f, key + " recoil");
            body.Stunned = true;
            body.Advance(.4f);
            Assert.AreEqual(anchor, model.position, key);
            body.Stunned = false;
            body.Alert = true;
            body.Advance(.6f);
            Assert.AreEqual(anchor, model.position, key + " lunge must not move its anchor");
            if (skin)
            {
                var baked = new Mesh();
                try
                {
                    skin.BakeMesh(baked);
                    baked.RecalculateBounds();
                    float span = skin.transform.TransformVector(baked.bounds.size).magnitude;
                    Assert.That(span / body.Height, Is.InRange(.4f, 4f), key + " posed bounds");
                }
                finally { Object.DestroyImmediate(baked); }
            }
            Register(body,"Leave");
            actors.Remove(body);
            Object.DestroyImmediate(body.gameObject);
        }
        Assert.AreEqual(48, seen.Count);
        Assert.AreEqual(44, rigged, "38 distinct rigs and six alternate skins");
    }

    [TestCase("m-hound")]
    [TestCase("cerberus")]
    public void CaninePawsStayAboveTheFloorWhenMovingAndStunned(string key)
    {
        var body = Spawn(key, "hound");
        var paws = body.GetComponentsInChildren<Transform>().Where(t => t.name.StartsWith("paw_")).ToArray();
        Assert.AreEqual(5, paws.Length, key + " has an extra inner hind leg");
        var rest = paws.Select(t => t.position.y).ToArray();
        for (int frame = 0; frame < 80; frame++)
        {
            if (frame < 40) body.transform.position += Vector3.forward * .03f;
            body.Stunned = frame >= 40;
            body.Advance(1f/30);
            for (int n = 0; n < paws.Length; n++)
            {
                float dy = paws[n].position.y - rest[n];
                Assert.GreaterOrEqual(dy, -.001f, paws[n].name);
                if (frame >= 60) Assert.Less(dy, .001f, paws[n].name);
            }
        }
    }

    [TestCase("m-hound","jaw")]
    [TestCase("cerberus","jaw_left")]
    [TestCase("cerberus","jaw_right")]
    [TestCase("m-bat","wing_tip_left")]
    [TestCase("moult","LeftArm")]
    [TestCase("lamp","RightArm")]
    public void NewAnatomicalChainsActuallyMove(string key,string joint)
    {
        var body = Spawn(key, "a");
        Assert.True(body.IsRigged, key);
        var bone = body.GetComponentsInChildren<Transform>().Single(t => t.name == joint);
        var start = bone.localRotation;
        MonsterReactions.Snapshot(null,JObject.Parse("{'attacks':[{'creatureId':'a','hitInMs':0}]}"));
        body.Advance(.1f);
        Assert.Greater(Quaternion.Angle(start,bone.localRotation),1f,key);
    }

    [Test]
    public void DesktopImpactOnlyFindsPresentActorsAtTheContact()
    {
        var body = Spawn("m-hound","hound");
        var hidden = Spawn("m-wolf","wolf");
        hidden.Veiled = true;
        foreach (var actor in actors) actor.Advance(.8f);
        Assert.Null(MonsterReactions.ImpactAt(Vector3.right * 3));
        Assert.Null(MonsterReactions.ImpactAt(Vector3.up * 1.2f));
        var contact = Vector3.up * .4f;
        Assert.AreSame(body, MonsterReactions.ImpactAt(contact));
        foreach (var actor in actors) actor.Advance(.1f);
        Assert.Greater(Cue(body).y,.8f);
        Assert.AreEqual(Vector4.zero,Cue(hidden));
        MonsterBody.Paused = true;
        Assert.Null(MonsterReactions.ImpactAt(contact));
    }

    [Test]
    public void InteractionNoiseTurnsOnlyTheClosestMobileActor()
    {
        var statue = Spawn("s-statue","statue");
        statue.Still = true;
        var nearby = Spawn("m-spider","arachnid");
        var far = Spawn("kraken","boss");
        far.Pose(Vector3.zero,new Vector3(0,0,6),0);
        MonsterReactions.Command("holdAck",null,Vector3.zero);
        nearby.Advance(.1f);
        Assert.AreEqual(Vector4.zero, Cue(nearby));
        MonsterReactions.Command("pickupItem",null,Vector3.zero);
        foreach (var body in actors) body.Advance(.1f);
        Assert.Greater(Mathf.Abs(Cue(nearby).w),.2f);
        Assert.AreEqual(Vector4.zero, Cue(statue));
        Assert.AreEqual(Vector4.zero, Cue(far));
    }
}
