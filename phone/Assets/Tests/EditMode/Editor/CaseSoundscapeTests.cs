using System.Collections.Generic;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

namespace ARPartyHorror.Tests.EditMode
{
    public sealed class CaseSoundscapeTests
    {
        static readonly string[] Scenarios =
        {
            "minotaur", "H6-01.dracula", "H3-01.the-queen",
            "H10-01.talos", "H8-01.golem-wipe", "H4-03.drowned-seal",
            "H0-03.humming-clown", "H6-03.werewolf-restraint", "H5-03.cerberus-gate",
            "H9-02.fairy-vote", "H5-01.demon-banish", "H9-03.troll-toll",
            "H7-03.guardian-wakes", "H8-03.high-water", "H1-02.lay-them-to-rest",
            "H9-01.name-and-wards", "H4-01.seance-banish", "H7-01.three-seals",
            "H3-02.no-more-hiding", "H1-01.burn-the-darkness", "H8-02.pharaoh-burn",
            "finale:H10-03", "H4-02.noose-cut", "H7-02.kraken-head",
            "H2-02.shoggoth-banish", "H6-02.light-ritual", "H3-03.the-moult",
            "H2-03.star-spawn-clock", "H5-02.lamp-wish", "H2-01.deep-one-name",
            "H10-02.third-call", "H1-03.own-mess", "H0-02.lay-him-right",
            "H0-04.dont-look-away"
        };

        static MinotaurView Frame(string scenario) => new MinotaurView {
            scenarioId = scenario, phase = "R1",
            raw = JObject.Parse("{'caseDirector':{'beats':[{}]}}")
        };

        [Test]
        public void AllCasesResolveToDistinctNonmusicalPairsOrMicSilence()
        {
            var pairs = new HashSet<(string,string)>();
            var clips = new HashSet<AudioClip>();
            foreach (string id in Scenarios)
            {
                var pair = CaseSoundscape.Layers(id);
                if (id == "H6-02.light-ritual")
                {
                    Assert.IsNull(pair.bed);
                    Assert.IsNull(pair.detail);
                    Assert.False(CaseSoundscape.Allowed(Frame(id),3));
                    continue;
                }
                Assert.True(CaseSoundscape.Allowed(Frame(id),1),id);
                Assert.True(pairs.Add(pair),id);
                Assert.False(pairs.Contains((pair.detail,pair.bed)),id);
                AudioClip bed = Resources.Load<AudioClip>("CaseAudio/" + pair.bed);
                AudioClip detail = Resources.Load<AudioClip>("CaseAudio/" + pair.detail);
                Assert.NotNull(bed,id);
                Assert.NotNull(detail,id);
                Assert.AreNotEqual(Mathf.RoundToInt(bed.length),Mathf.RoundToInt(detail.length),id);
                clips.Add(bed);
                clips.Add(detail);
            }
            Assert.AreEqual(33,pairs.Count);
            Assert.AreEqual(12,clips.Count);
            foreach (var clip in clips)
            {
                Assert.AreEqual(1,clip.channels);
                Assert.That(clip.length,Is.InRange(10.9f,19.1f));
            }
            Assert.AreEqual(CaseSoundscape.Layers("H3-03.the-moult"),
                CaseSoundscape.Layers("H3-03.the-moult.solo-no-traitor"));
        }

        [Test]
        public void CasesObeyPhasePauseBudgetAndOldHosts()
        {
            var v = Frame("minotaur");
            Assert.False(CaseSoundscape.Allowed(null,3));
            Assert.False(CaseSoundscape.Allowed(Frame("unknown"),3));
            Assert.False(CaseSoundscape.Allowed(v,0));
            v.hostPaused = true;
            Assert.False(CaseSoundscape.Allowed(v,3));
            v.hostPaused = false;
            v.stopped = true;
            Assert.False(CaseSoundscape.Allowed(v,3));
            v.stopped = false;
            v.downed = true;
            Assert.False(CaseSoundscape.Allowed(v,3));
            v.downed = false;
            foreach (string phase in new[]{"LOBBY","PREP","BREATHER_1","BREATHER_2","FAILED","COMPLETE"})
            {
                v.phase = phase;
                Assert.False(CaseSoundscape.Allowed(v,3));
            }
            v.phase = "R3";
            Assert.True(CaseSoundscape.Allowed(v,3));
            v.raw["caseDirector"]["beats"] = new JArray();
            Assert.False(CaseSoundscape.Allowed(v,3));
            v.raw = null;
            Assert.False(CaseSoundscape.Allowed(v,3));
        }

        [Test]
        public void SceneryAudioDropsImmediatelyButRecoversSlowly()
        {
            var host = new GameObject("Case audio checks");
            bool paused = AudioListener.pause;
            float volume = AudioListener.volume;
            var scene = new CaseSoundscape();
            try
            {
                AudioListener.pause = false;
                AudioListener.volume = 1;
                var mixer = host.AddComponent<AmbientLaneMixer>();
                var view = Frame("H5-01.demon-banish");
                scene.Prepare(Frame("H10-01.talos"));
                scene.Prepare(Frame("H6-02.light-ritual"));
                scene.Prepare(view);
                scene.Tick(view,mixer,3,true,.1f);
                scene.Tick(view,mixer,3,true,.1f);
                Assert.NotNull(host.transform.Find("Case air"));
                Assert.NotNull(host.transform.Find("Case detail"));
                var sources = host.GetComponentsInChildren<AudioSource>();
                foreach (var source in sources)
                    if (source.name.StartsWith("Case ")) source.volume = .1f;
                scene.DuckPrivate();
                foreach (var source in sources)
                    if (source.name.StartsWith("Case ")) Assert.Zero(source.volume);
                Assert.That(CaseSoundscape.Gain(0,mixer,false,.1f),Is.InRange(.04f,.05f));
                Assert.Zero(CaseSoundscape.Gain(1,mixer,true,.1f));
                mixer.SetSilence(true);
                Assert.Zero(CaseSoundscape.Gain(1,mixer,false,.1f));
                mixer.BreakSilence();
                mixer.KidMode = true;
                Assert.Zero(CaseSoundscape.Gain(1,mixer,false,.1f));
                mixer.KidMode = false;
                AudioListener.pause = true;
                Assert.Zero(CaseSoundscape.Gain(1,mixer,false,.1f));
                scene.Dispose();
                Assert.IsNull(host.transform.Find("Case air"));
                Assert.IsNull(host.transform.Find("Case detail"));
            }
            finally
            {
                scene.Dispose();
                AudioListener.pause = paused;
                AudioListener.volume = volume;
                Object.DestroyImmediate(host);
            }
        }
    }
}
