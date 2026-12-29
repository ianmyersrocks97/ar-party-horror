using ARPartyHorror.Haunt;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;
using UnityEngine.Rendering;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class EchoPlaybackTests
    {
        static MinotaurView Frame(bool live, int time, int revision=9)
        {
            var raw=JObject.Parse(@"{
                'scenarioId':'H6-03.werewolf-restraint','you':{'hp':100},
                'caseDirector':{'round':'R2','beats':[{'atMs':7000,'effect':'knock'}]},
                'caseEcho':{'round':'R2','cues':[{'id':'A226','atMs':13000,'budget':2},
                    {'id':'R103','atMs':27000,'budget':2}]}
            }");
            raw["haunt"]=new JObject {["phase"]=live ? "R2" : "BREATHER_1"};
            raw["caseDirector"]["state"]=live ? "live" : "prepare";
            raw["caseDirector"]["revision"]=revision;
            raw["caseEcho"]["revision"]=revision;
            raw["caseDirector"]["elapsedMs"]=time;
            var v=MinotaurClient.ParseSnapshot(raw,1,2);
            v.receivedAt=30;
            return v;
        }

        [Test]
        public void EchoCapabilityOnlyGoesToAnEchoHost()
        {
            var report = new CaseDirectorReady { revision = 1, budget = 3 };
            Assert.False(JsonConvert.SerializeObject(report).Contains("echo"));
            report.echo=true;
            StringAssert.Contains("\"echo\":true",JsonConvert.SerializeObject(report));
            int motions=0, room=0;
            for (int i=0;i<1000;i++)
            {
                if (EchoPlayback.Decode("A"+i.ToString("000"),out _,out _)) motions++;
                if (EchoPlayback.Decode("R"+i.ToString("000"),out _,out _)) room++;
            }
            Assert.AreEqual(349,motions);
            Assert.AreEqual(51,room);
            foreach(var code in new[]{"A000","R000","R999","A501","a001","X042","A05/","R001.txt",null})
                Assert.False(EchoPlayback.Decode(code,out _,out _),code);
        }

        [Test]
        public void OldSessionMalformedOrWrongTierNeverArms()
        {
            var director=new CaseDirector();
            using(var playback=new EchoPlayback())
            {
                var v=Frame(false,0);
                Assert.True(director.Read(v,1,2,30));
                var echo=v.raw["caseEcho"];
                echo["revision"]=8;
                playback.Update(v,director,null,3,true);
                Assert.False(playback.Ready);
                echo["revision"]=9;
                echo["cues"][0]["budget"]=1;
                playback.Update(v,director,null,3,true);
                Assert.False(playback.Ready);
                echo["cues"][0]["budget"]=2;
                echo["cues"][1]["atMs"]=13200;
                playback.Update(v,director,null,3,true);
                Assert.False(playback.Ready);
                echo["cues"][1]["atMs"]=27000;
                echo["cues"][0]["path"]="invalid";
                playback.Update(v,director,null,3,true);
                Assert.False(playback.Ready);
            }
        }

        [Test]
        public void EchoStartsOnceAndInterruptionsExpireItWithoutAReplay()
        {
            if(SystemInfo.graphicsDeviceType==GraphicsDeviceType.Null) return;
            var cam=new GameObject("echo test").AddComponent<Camera>();
            try
            {
                var director=new CaseDirector();
                using(var playback=new EchoPlayback())
                {
                    bool Run(int ms, bool free=true, int tier=3, int rev=9, bool threat=false)
                    {
                        var v=Frame(ms>=0,Mathf.Max(0,ms),rev);
                        Assert.True(director.Read(v,1,2,30));
                        return playback.Update(v,director,cam,tier,free,threatened:threat);
                    }
                    Assert.False(Run(-1));
                    Assert.True(playback.Ready);
                    Assert.False(Run(12599));
                    Assert.True(Run(12600));
                    var arriving=Frame(true,13000);
                    Assert.True(director.Read(arriving,1,2,30));
                    Assert.False(playback.Update(arriving,director,cam,3,true,null,true));
                    Assert.True(Run(13250));
                    Assert.AreEqual(0,playback.Active);
                    Assert.True(Run(14800));
                    Assert.True(Run(14650)); // late packet cannot rewind or cancel playback
                    playback.Stop();
                    Assert.False(Run(14900));
                    Assert.True(Run(27100));
                    Assert.False(Run(27200,false));
                    Assert.False(Run(27300));
                    Assert.False(Run(-1,rev:10));
                    Assert.False(Run(13000,tier:1,rev:10));
                    Assert.False(Run(13100,rev:10));
                    Assert.False(Run(27851,rev:10));
                    Assert.AreEqual(-1,playback.Active);
                    Assert.False(Run(-1,rev:11));
                    Assert.False(Run(13000,rev:11,threat:true));
                    Assert.True(Run(13500,rev:11));
                    Assert.False(Run(13600,rev:11,threat:true));
                    Assert.False(Run(13700,rev:11), "an interrupted cue must not restart");
                    Assert.False(Run(27000,rev:11,threat:true));
                    Assert.False(Run(27851,rev:11), "a long threat expires the unstarted cue");
                }
            }
            finally { Object.DestroyImmediate(cam.gameObject); }
        }
    }
}
