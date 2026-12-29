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

        [Test]
        public void LightPlanKeepsLocalArtButEmptyPlanDoesNot()
        {
            var director = new CaseDirector();
            var view = Frame();
            Assert.True(director.Read(view,1,3,20));
            Assert.True(director.ShowScenery(2,20));
            ((JArray)view.raw["caseDirector"]["beats"]).Clear();
            Assert.True(director.Read(view,1,3,20));
            Assert.False(director.ShowScenery(3,20));
        }

        [Test]
        public void ReservedBeatKeepsTheCarvingButLowBudgetRequiresRecovery()
        {
            var director = new CaseDirector();
            var view = Frame();
            ((JArray)view.raw["caseDirector"]["beats"]).Add(new JObject { ["atMs"]=9000, ["effect"]="knock" });
            Assert.True(director.Read(view,1,3,20));
            Assert.AreEqual("knock",director.Take(true,out bool reserved));
            Assert.True(reserved);
            Assert.True(director.ShowScenery(2,20));
            Assert.False(director.ShowScenery(1,21));
            Assert.False(director.ShowScenery(2,22));
            Assert.True(director.ShowScenery(2,24));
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

        // The host's 34 scenarios plus Moult's alternate solo identifier.
        [TestCase("minotaur")]
        [TestCase("H6-01.dracula")]
        [TestCase("H3-01.the-queen")]
        [TestCase("H10-01.talos")]
        [TestCase("H8-01.golem-wipe")]
        [TestCase("H4-03.drowned-seal")]
        [TestCase("H0-03.humming-clown")]
        [TestCase("H6-03.werewolf-restraint")]
        [TestCase("H5-03.cerberus-gate")]
        [TestCase("H9-02.fairy-vote")]
        [TestCase("H5-01.demon-banish")]
        [TestCase("H9-03.troll-toll")]
        [TestCase("H7-03.guardian-wakes")]
        [TestCase("H8-03.high-water")]
        [TestCase("H1-02.lay-them-to-rest")]
        [TestCase("H9-01.name-and-wards")]
        [TestCase("H4-01.seance-banish")]
        [TestCase("H7-01.three-seals")]
        [TestCase("H3-02.no-more-hiding")]
        [TestCase("H1-01.burn-the-darkness")]
        [TestCase("H8-02.pharaoh-burn")]
        [TestCase("finale:H10-03")]
        [TestCase("H4-02.noose-cut")]
        [TestCase("H7-02.kraken-head")]
        [TestCase("H2-02.shoggoth-banish")]
        [TestCase("H6-02.light-ritual")]
        [TestCase("H3-03.the-moult")]
        [TestCase("H2-03.star-spawn-clock")]
        [TestCase("H5-02.lamp-wish")]
        [TestCase("H2-01.deep-one-name")]
        [TestCase("H10-02.third-call")]
        [TestCase("H1-03.own-mess")]
        [TestCase("H0-02.lay-him-right")]
        [TestCase("H0-04.dont-look-away")]
        [TestCase("H3-03.the-moult.solo-no-traitor")]
        public void KnownScenariosShareBreakAndLiveDirectorFrames(string scenarioId)
        {
            var director = new CaseDirector();
            var raw = Frame("BREATHER_1", true).raw;
            if (scenarioId == "minotaur") raw.Remove("scenarioId");
            else raw["scenarioId"] = scenarioId;
            raw["investigation"] = JObject.Parse(@"{
              'caseId':'file','step':1,'mode':'result','title':'The witness','feedback':'Still.'
            }");
            var view = MinotaurClient.ParseSnapshot(raw, 1, 3);
            view.receivedAt = 20;
            Assert.AreEqual(scenarioId, view.scenarioId);
            Assert.NotNull(InvestigationLogic.Read(view));
            Assert.True(director.Read(view, 1, 3, 20));
            Assert.False(director.Live);
            Assert.True(director.ReportDue(1, 3, 20));
            raw["haunt"]["phase"] = "R2";
            raw["caseDirector"]["state"] = "live";
            raw["investigation"]["mode"] = "recap";
            raw["tvSwarm"] = JObject.Parse(@"{'frameId':'f','revision':'r','elapsedMs':100,'seed':42}");
            view = MinotaurClient.ParseSnapshot(raw, 1, 3);
            view.receivedAt = 21;
            Assert.NotNull(InvestigationLogic.Read(view));
            Assert.True(director.Read(view, 1, 3, 21));
            Assert.True(director.Live);
            Assert.True(TvSwarmCue.TryRead(view, "f", "r", 3, 21, out _, out _));
            Assert.AreEqual(scenarioId == "H6-02.light-ritual", HauntSoundLogic.Quiet(view));
            Assert.AreEqual(scenarioId != "H7-03.guardian-wakes" && scenarioId != "H8-01.golem-wipe",
                CaseDirector.AllowShadow(view));
        }

        [TestCase("attacks")]
        [TestCase("tells")]
        public void CombatWindowsAreLocalExceptForUnscopedAttacks(string field)
        {
            var v = Frame();
            v.raw["you"]["id"] = "p1";
            v.raw["haunt"][field] = JArray.Parse(@"[{'targetId':'p2'},{'targetId':'p3'}]");
            Assert.False(CaseDirector.Threatened(v));
            var attack = (JObject)v.raw["haunt"][field][1];
            attack["targetId"] = "p1";
            Assert.True(CaseDirector.Threatened(v));
            attack.Remove("targetId");
            Assert.True(CaseDirector.Threatened(v));
            attack["targetId"] = null;
            Assert.True(CaseDirector.Threatened(v));
        }

        [TestCase("{'boss':{'lightState':'YELLOW'}}",true)]
        [TestCase("{'boss':{'lightState':'RED'}}",true)]
        [TestCase("{'boss':{'lightState':'GREEN'}}",false)]
        [TestCase("{'boss':{'activeThrow':{'targetId':'p1'}}}",true)]
        [TestCase("{'boss':{'activeThrow':{'targetId':'p2'}}}",false)]
        [TestCase("{'boss':{'tell':{'targetId':'p1'}}}",true)]
        [TestCase("{'mech':{'tell':{'targetId':'p1'}}}",true)]
        [TestCase("{'crush':{'state':'tell'}}",true)]
        [TestCase("{'crush':{'state':'wait'}}",false)]
        [TestCase("{'tide':{'warningNodeId':'dock'}}",true)]
        [TestCase("{'mark':{'playerId':'p1'}}",true)]
        [TestCase("{'mark':{'playerId':'p2'}}",false)]
        [TestCase("{'scarecrow':{'crowded':true}}",true)]
        public void SpecialTelegraphsProtectTheActiveSeat(string fields, bool blocked)
        {
            var v = Frame();
            v.raw["you"]["id"] = "p1";
            v.raw["haunt"] = JObject.Parse(fields);
            v.raw["you"]["warning"] = JObject.Parse(@"{'seq':2,'rise':null}");
            Assert.AreEqual(blocked, CaseDirector.Threatened(v));
            v.raw["you"]["warning"]["rise"] = JObject.Parse(@"{'remainingMs':500}");
            Assert.True(CaseDirector.Threatened(v));
        }

        [Test]
        public void FocusedRitualsAndRevivesBlockDecorativeCuesForTheBusySeat()
        {
            var view = Frame();
            var you = view.raw["you"];
            you["id"] = "p1";
            Assert.False(CaseDirector.Busy(view));
            you["hold"] = new JObject { ["id"] = "ritual" };
            Assert.True(CaseDirector.Busy(view));
            you["hold"] = null;
            view.raw["haunt"]["revives"] = JArray.Parse(@"[{'reviverId':'p2','targetId':'p3'}]");
            Assert.False(CaseDirector.Busy(view));
            you["id"] = "p2";
            Assert.True(CaseDirector.Busy(view));
            you["id"] = "p1";
            view.raw["haunt"]["thread"] = JObject.Parse(@"{'layingMs':300,'carriedBy':'p1'}");
            Assert.True(CaseDirector.Busy(view));
        }

        [Test]
        public void OldHostsAndUnknownHauntsLeaveLocalPlayAlone()
        {
            var director = new CaseDirector();
            var view = Frame();
            view.scenarioId = "H10-99.unknown";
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
