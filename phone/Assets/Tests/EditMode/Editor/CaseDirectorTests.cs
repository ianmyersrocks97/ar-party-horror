using ARPartyHorror.Haunt;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class CaseDirectorTests
    {
        static MinotaurView Frame(string phase = "R2", bool prepare = false, int elapsed = 1000, int revision = 9)
        {
            var snapshot = JObject.Parse(@"{
                'scenarioId':'H6-03.werewolf-restraint', 'you':{'hp':100},
                'caseDirector':{'beats':[{'atMs':1000,'effect':'knock'},{'atMs':4500,'effect':'shadow'}]}
            }");
            snapshot["haunt"] = new JObject { ["phase"] = phase };
            var cue = snapshot["caseDirector"];
            cue["state"] = prepare ? "prepare" : "live";
            cue["revision"] = revision;
            cue["round"] = "R2";
            cue["elapsedMs"] = elapsed;
            var view = MinotaurClient.ParseSnapshot(snapshot, 1, 3);
            view.receivedAt = 20;
            return view;
        }

        [TestCase("PREP", "R1")]
        [TestCase("BREATHER_1", "R2")]
        [TestCase("BREATHER_2", "R3")]
        public void PrepareDoesNotPlayOrLatchAnUncommittedBeat(string during, string round)
        {
            var director = new CaseDirector();
            var view = Frame(during, true);
            view.raw["caseDirector"]["round"] = round;
            Assert.True(director.Read(view, 1, 3, 24));
            Assert.IsNull(director.Take(true, out bool reserve));
            Assert.False(reserve);
            Assert.True(director.Read(view, 1, 3, 65));
            Assert.IsNull(director.Take(true, out _));
            view.phase = round;
            Assert.False(director.Read(view, 1, 3, 20));
            view.raw["caseDirector"]["state"] = "live";
            view.raw["caseDirector"]["beats"][0]["effect"] = "whisper";
            Assert.True(director.Read(view, 1, 3, 20));
            Assert.AreEqual("whisper", director.Take(true, out reserve));
            Assert.True(reserve);
        }

        [Test]
        public void RejoinAndResumeRefreshReadinessWithoutRepeatingOrResurrectingABeat()
        {
            var director = new CaseDirector();
            var view = Frame();
            view.scenarioId = "H0-04.dont-look-away";
            Assert.True(director.Read(view, 1, 3, 20));
            Assert.True(director.ReportDue(1, 3, 20));
            Assert.AreEqual("knock", director.Take(true, out _));
            Assert.False(director.ReportDue(1, 3, 22.9));
            Assert.True(director.ReportDue(1, 3, 23));
            Assert.False(director.Read(view, 2, 3, 20));
            view.joinGeneration = 2;
            Assert.True(director.Read(view, 2, 3, 20));
            Assert.True(director.ReportDue(2, 3, 23.1));
            Assert.IsNull(director.Take(true, out _));
            view.stopped = true;
            Assert.False(director.Read(view, 2, 3, 20));
            view.stopped = false;
            view.hostPaused = true;
            Assert.False(director.Read(view, 2, 3, 20));
            view.hostPaused = false;
            Assert.False(director.Read(view, 2, 4, 20));
            view.stopGeneration = 4;
            Assert.True(director.Read(view, 2, 4, 20));
            Assert.True(director.ReportDue(2, 4, 23.2));
            Assert.IsNull(director.Take(true, out _));
            view.raw["caseDirector"]["elapsedMs"] = 4750;
            Assert.True(director.Read(view, 2, 4, 20));
            Assert.AreEqual("shadow", director.Take(true, out _));
            Assert.True(director.Read(Frame(revision: 10), 1, 3, 20));
            Assert.True(director.ReportDue(1, 3, 23.3));
            Assert.AreEqual("knock", director.Take(true, out _));
        }

        [Test]
        public void DisabledAndMissedBeatsExpireAndDontCatchUp()
        {
            var director = new CaseDirector();
            Assert.True(director.Read(Frame(elapsed: 700), 1, 3, 20));
            Assert.IsNull(director.Take(true, out bool reserve));
            Assert.True(reserve);
            Assert.True(director.Read(Frame(), 1, 3, 20));
            Assert.IsNull(director.Take(false, out reserve));
            Assert.False(reserve);
            Assert.IsNull(director.Take(true, out _));
            Assert.True(director.Read(Frame(elapsed: 5151), 1, 3, 20));
            Assert.IsNull(director.Take(true, out _));
            Assert.False(director.Read(Frame(), 1, 3, 20.61));
            Assert.False(director.Read(Frame(), 1, 3, 19.8));
            Assert.True(director.Read(Frame(elapsed: 4500), 1, 3, 20));
            Assert.IsNull(director.Take(true, out _));
        }

        [TestCase("revision", "0")]
        [TestCase("revision", "9999999999999999999999999")]
        [TestCase("elapsedMs", "-10")]
        [TestCase("elapsedMs", "'500'")]
        [TestCase("round", "'R1'")]
        [TestCase("state", "'live2'")]
        [TestCase("beats", "[{'atMs':0,'effect':'lightsOut'}]")]
        [TestCase("beats", "[{'atMs':0,'effect':'knock','url':'other'}]")]
        [TestCase("beats", "[{'atMs':2,'effect':'knock'},{'atMs':1,'effect':'footsteps'}]")]
        [TestCase("beats", "[{'atMs':0.2,'effect':'knock'}]")]
        [TestCase("beats", "[null,null,null,null,null,null,null,null,null]")]
        [TestCase("script", "'edit'")]
        public void MalformedOrUntrustedPlansNeverPlay(string field, string json)
        {
            var view = Frame();
            var director = new CaseDirector();
            view.raw["caseDirector"][field] = JToken.Parse(json);
            Assert.False(director.Read(view, 1, 3, 20));
            Assert.IsNull(director.Take(true, out _));
        }

        [Test]
        public void OldHostsAndOtherHauntsLeaveLocalPlayAlone()
        {
            var director = new CaseDirector();
            var view = Frame();
            view.scenarioId = "minotaur";
            Assert.False(director.Read(view, 1, 3, 20));
            view = Frame();
            view.raw.Remove("caseDirector");
            Assert.False(director.Read(view, 1, 3, 20));
            var report = JObject.Parse(JsonConvert.SerializeObject(new CaseDirectorReady { revision=2, stopGeneration=3, budget=1 }));
            Assert.AreEqual(3, report.Count);
            Assert.AreEqual(2, (int)report["revision"]);
            Assert.AreEqual(3, (int)report["stopGeneration"]);
            Assert.AreEqual(1, (int)report["budget"]);
        }

        [Test]
        public void BudgetCombinesFramePressureAndSharedThermalCooldown()
        {
            var director = new CaseDirector();
            var heat = new TvThermalBudget();
            Assert.True(heat.Record(0, 0, .3f));
            Assert.AreEqual(1, director.Sample(.03f, heat.DirectorTier, true));
            for (int i=0; i<30; ++i) director.Sample(.033f, heat.DirectorTier, true);
            Assert.AreEqual(3, director.Sample(.033f, heat.DirectorTier, true));
            Assert.True(heat.Record(11, 1, .4f));
            Assert.AreEqual(2, director.Sample(.033f, heat.DirectorTier, true));
            Assert.True(heat.Record(22, 0, float.NaN));
            Assert.AreEqual(2, director.Sample(.033f, heat.DirectorTier, true));
            var unknown = new TvThermalBudget();
            Assert.False(unknown.Record(0, -1, float.NaN));
            Assert.AreEqual(1, director.Sample(.033f, unknown.DirectorTier, true));
            Assert.False(heat.Record(33, 2, .9f));
            Assert.AreEqual(1, director.Sample(.033f, heat.DirectorTier, true));
            Assert.False(heat.Record(44, 0, .3f));
            Assert.AreEqual(1, director.Sample(.033f, heat.DirectorTier, true));
            var severe = new TvThermalBudget();
            Assert.False(severe.Record(44, 3, .95f));
            Assert.AreEqual(0, director.Sample(.033f, severe.DirectorTier, true));
            Assert.True(heat.Record(66, 0, .3f));
            Assert.AreEqual(0, director.Sample(.033f, heat.DirectorTier, false));
            for (int i=0; i<40; ++i) director.Sample(.075f, heat.DirectorTier, true);
            Assert.AreEqual(0, director.Sample(.075f, heat.DirectorTier, true));
        }

        [Test]
        public void ExistingAudioAndShadowAssetsArePresent()
        {
            foreach (var name in new[] {"knock-1","step-heavy-1","whisper-1"})
                Assert.NotNull(Resources.Load<AudioClip>("Audio/" + name));
            Assert.NotNull(Shader.Find(RoomHauntEffects.SurfaceShader));
        }
    }
}
