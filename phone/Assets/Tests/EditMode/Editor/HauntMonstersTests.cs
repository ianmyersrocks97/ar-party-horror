using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

public sealed class HauntMonstersTests
{
    [Test]
    public void EveryMonsterHasASculptAndASkinInTheBuild()
    {
        foreach (string key in MonsterBody.Keys)
        {
            var owner = new GameObject(key);
            MonsterBody body = MonsterBody.Ensure(owner, key);
            Assert.That(body, Is.Not.Null, key);
            var material = owner.GetComponentInChildren<MeshRenderer>().sharedMaterial;
            Assert.That(material.GetTexture("_Skin"), Is.Not.Null, key + " skin");
            Object.DestroyImmediate(owner);
        }
    }

    [Test]
    public void ReadsTheBossAndLivingEnemiesOnTheirNodes()
    {
        var snapshot = JObject.Parse(@"{ 'scenarioId':'H6-01.dracula', 'creature':{'nodeId':'n1'}, 'haunt':{
            'strikeTargets':['b'],
            'enemies':[{'id':'a','kind':'thrall','nodeId':'n2','alive':true,'stunnedMs':900},
                       {'id':'b','kind':'bat-swarm','nodeId':'n3','alive':true},
                       {'id':'c','kind':'thrall','nodeId':'n3','alive':false},
                       {'id':'d','kind':'something new','nodeId':'n4','alive':true}] } }".Replace('\'', '"'));
        var seen = new List<MonsterSighting>();
        HauntMonstersLogic.Read(snapshot, "R3", seen);
        Assert.That(seen.ConvertAll(m => m.id + ":" + m.key + "@" + m.nodeId),
            Is.EqualTo(new[] { "boss:dracula@n1", "a:m-thrall@n2", "b:m-bat@n3", "d:m-zombie@n4" }));
        Assert.That(seen[1].stunned, Is.True);
        Assert.That(seen[2].alert, Is.True);

        HauntMonstersLogic.Read(snapshot, "R1", seen);
        Assert.That(seen.Exists(m => m.id == "boss"), Is.False, "the boss waits for the finale");
        HauntMonstersLogic.Read(null, null, seen);
        Assert.That(seen, Is.Empty);
    }

    [Test]
    public void ABossStandsUnderItsMarkerAndLeavesWhenTheMarkerIsReused()
    {
        var camera = new GameObject("camera").AddComponent<Camera>();
        camera.transform.position = new Vector3(0f, 1.5f, -4f);
        var words = new GameObject("marker").AddComponent<TextMesh>();
        words.text = "PHARAOH";
        words.transform.position = new Vector3(0f, 1.6f, 0f);
        MonsterBody.Under(words, "pharaoh", "PHARAOH", 1.6f, camera);
        var label = words.GetComponent<MeshRenderer>();
        Transform model = words.transform.GetChild(0);
        Assert.That(label.enabled, Is.False);
        Assert.That(model.position.y, Is.EqualTo(0f).Within(0.001f), "feet on the floor");

        words.text = "BURN HIM";
        words.transform.position = new Vector3(0f, 1.6f, 0f);
        MonsterBody.Under(words, "pharaoh", "PHARAOH", 1.6f, camera);
        Assert.That(label.enabled, Is.True, "a state still shows");
        Assert.That(words.GetComponent<MonsterBody>().Stunned, Is.True);

        MonsterBody.Release(words);
        Assert.That(words.transform.childCount, Is.Zero);
        Object.DestroyImmediate(words.gameObject);
        Object.DestroyImmediate(camera.gameObject);
    }
}
