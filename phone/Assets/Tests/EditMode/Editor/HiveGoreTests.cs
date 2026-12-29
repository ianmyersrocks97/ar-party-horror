using ARPartyHorror.Haunt;
using NUnit.Framework;
using UnityEngine;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
public class HiveGoreTests
{
    [Test] public void OnlyExplicitDamageOrDeathPlays()
    {
        var alive=JObject.Parse("{id:'m',health:2,alive:true}");
        var hit=JObject.Parse("{id:'m',health:1,alive:true}");
        var dead=JObject.Parse("{id:'m',health:0,alive:false}");
        Assert.IsNull(HiveGoreBridge.Transition(alive,null));
        Assert.IsNull(HiveGoreBridge.Transition(alive,JObject.Parse("{id:'n',health:0}")));
        Assert.AreEqual("splatter",HiveGoreBridge.Transition(alive,hit));
        Assert.AreEqual("gib",HiveGoreBridge.Transition(hit,dead));
        Assert.IsNull(HiveGoreBridge.Transition(dead,dead));
    }
    [Test] public void SixFieldRoomEventHasRightHandedZ()
    {
        var e=new HiveGoreTrigger{type="tear",source="troll_os",force=10,position=HiveGoreTrigger.Write(Vector3.forward),normal=HiveGoreTrigger.Write(Vector3.up)};
        var json=JObject.Parse(JsonConvert.SerializeObject(e));
        Assert.AreEqual(6,json.Count);Assert.AreEqual("gore_trigger",(string)json["event"]);
        Assert.AreEqual(-1,e.position[2]);Assert.AreEqual(Vector3.forward,HiveGoreTrigger.Read(e.position));
        Assert.IsTrue(e.Valid("troll_os"));Assert.IsFalse(e.Valid("haunt_ar"));
        var path=System.Environment.GetEnvironmentVariable("HAUNT_GORE_CAPTURE");
        if(!string.IsNullOrEmpty(path))
        {
            e.source="haunt_ar";
            e.position=HiveGoreTrigger.Write(Vector3.up);
            System.IO.File.WriteAllText(path,JsonConvert.SerializeObject(e));
            e.source="troll_os";
        }
        e.force=float.NaN;Assert.IsFalse(e.Valid("troll_os"));
    }
}
