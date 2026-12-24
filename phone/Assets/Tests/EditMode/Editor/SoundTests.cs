using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using ARPartyHorror.Haunt;
using Newtonsoft.Json.Linq;
using NUnit.Framework;
using UnityEngine;

public sealed class SoundTests
{
    private static BagState Bag(string bag) => BagState.Read(JObject.Parse(@"{""bagVersion"":1,""you"":{""bag"":" + bag + "}}"));

    [Test]
    public void EverySoundTheGameAsksForIsInTheBuild()
    {
        var names = new HashSet<string>(Resources.LoadAll<AudioClip>("Audio").Select(c => Regex.Replace(c.name, @"-\d+$", "")));
        int asked = 0;
        foreach (string file in Directory.GetFiles("Assets/Scripts", "*.cs", SearchOption.AllDirectories))
        {
            string code = File.ReadAllText(file);
            if (!code.Contains("HauntSounds")) continue;
            foreach (Match call in Regex.Matches(code, @"\b(?:Play|One|All)\([^;]*?\)"))
                foreach (Match name in Regex.Matches(call.Value, "(?<!== )\"([a-z-]+)\"")) { asked++; Assert.That(names, Does.Contain(name.Groups[1].Value), file); }
        }
        Assert.That(asked, Is.GreaterThan(25));
        foreach (string name in new[] { "swing", "eat", "bless", "curse", "pick-up", "drop", "clasp", "whisper", "reveal", "page", "creak", "knock", "drip", "scrape", "glass-tick" }) Assert.That(names, Does.Contain(name));
        foreach (string key in MonsterBody.Keys)
        {
            string voice = HauntSoundLogic.VoiceOf(key);
            if (key.StartsWith("s-")) Assert.That(voice, Is.Null, key); else Assert.That(names, Does.Contain(voice), key);
        }
    }

    [Test]
    public void FearFollowsTheWorseOfHealthAndSanity()
    {
        Assert.That(HauntSoundLogic.Fear(100, 100, null), Is.Zero, "an old host has no Sanity");
        Assert.That(HauntSoundLogic.Fear(80, 100, Bag(@"{""sanity"":30,""sanityMax"":100}")), Is.EqualTo(0.7f).Within(0.001f));
        Assert.That(HauntSoundLogic.Fear(10, 100, Bag(@"{""sanity"":100}")), Is.EqualTo(0.9f).Within(0.001f));
        Assert.That(HauntSoundLogic.Fear(-5, 0, null), Is.EqualTo(1f));
    }

    [Test]
    public void AnAttackIsAnnouncedOnceAndOnlyToItsTarget()
    {
        var known = new HashSet<string>();
        JObject Snap(string attacks) => JObject.Parse(@"{""haunt"":{""attacks"":" + attacks + "}}");
        JObject mine = Snap(@"[{""id"":""a1"",""targetId"":""p1""},{""id"":""a2"",""targetId"":""p2""}]");
        Assert.That(HauntSoundLogic.NewAttackOnMe(mine, "p1", known), Is.True);
        Assert.That(HauntSoundLogic.NewAttackOnMe(mine, "p1", known), Is.False);
        Assert.That(HauntSoundLogic.NewAttackOnMe(Snap(@"[{""id"":""a3"",""targetId"":""p2""}]"), "p1", known), Is.False);
        Assert.That(HauntSoundLogic.NewAttackOnMe(Snap(@"[{""id"":""a4"",""targetId"":""p1""}]"), "p1", known), Is.True);
        Assert.That(HauntSoundLogic.NewAttackOnMe(Snap(@"[7,{""targetId"":null}]"), "p1", known), Is.False);
        Assert.That(HauntSoundLogic.NewAttackOnMe(null, null, known), Is.False);
    }

    [Test]
    public void OnlyACreatureInTheSnapshotIsHeard()
    {
        var seen = new List<MonsterSighting>();
        string Voice(string raw) => HauntSoundLogic.Unplaced(new MinotaurView { phase = "R3", raw = JObject.Parse(raw) }, seen);
        Assert.That(HauntSoundLogic.Unplaced(null, seen), Is.Null);
        Assert.That(Voice(@"{""scenarioId"":""H10-01.talos"",""haunt"":{""boss"":{""hp"":50}}}"), Is.Null, "a boss without a place was not shown to this player");
        Assert.That(Voice(@"{""scenarioId"":""H10-01.talos"",""haunt"":{""boss"":{""nodeId"":""hall""}}}"), Is.EqualTo("mon-metal"));
        Assert.That(Voice(@"{""scenarioId"":""H1-01.minotaur"",""haunt"":{},""creature"":{""nodeId"":""hall""}}"), Is.EqualTo("mon-growl"));
        Assert.That(Voice(@"{""scenarioId"":""H1-01.minotaur"",""haunt"":{},""creature"":null}"), Is.Null);
    }

    [Test]
    public void TheBagSoundsLikeWhatHappened()
    {
        string One(int uses, string more = "", string target = "none") => @"{""heldId"":""a"",""items"":[{""instanceId"":""a"",""typeId"":""D31"",""uses"":" + uses + @",""target"":""" + target + @""",""effect"":""You get 10 Health.""}" + more + "]}";
        Assert.That(HauntSoundLogic.OfBag(Bag(One(2)), Bag(One(2))), Is.Null);
        Assert.That(HauntSoundLogic.OfBag(Bag(One(2)), Bag(One(1))), Is.EqualTo("eat"));
        Assert.That(HauntSoundLogic.OfBag(Bag(One(2, "", "monster")), Bag(One(1, "", "monster"))), Is.EqualTo("swing"));
        Assert.That(HauntSoundLogic.OfBag(Bag(One(1)), Bag("{}")), Is.EqualTo("eat"), "the last use");
        Assert.That(HauntSoundLogic.OfBag(Bag(One(1)), Bag(@"{""here"":[{""id"":""f"",""typeId"":""D31""}]}")), Is.EqualTo("drop"));
        Assert.That(HauntSoundLogic.OfBag(Bag(One(2)), Bag(One(2, @",{""instanceId"":""b"",""typeId"":""D94""}"))), Is.EqualTo("pick-up"));
        Assert.That(HauntSoundLogic.OfBag(Bag("{}"), Bag(@"{""effects"":[{""id"":""curse"",""label"":""Cursed"",""good"":false}]}")), Is.EqualTo("curse"));
        Assert.That(HauntSoundLogic.OfBag(Bag("{}"), Bag(@"{""notes"":[{""id"":1,""text"":""psst"",""kind"":""whisper""}]}")), Is.EqualTo("whisper"));
    }

    [Test]
    public void TheVolumeKeysAreOnlyTakenInARound()
    {
        bool Takes(string phase, bool joined = true, bool stopped = false) => HauntCapture.TakesKeys(new MinotaurView { phase = phase }, joined, stopped);
        foreach (string phase in new[] { "LOBBY", "PREP", "BREATHER_1", "VICTORY", null }) Assert.That(Takes(phase), Is.False, phase);
        Assert.That(Takes("R2"), Is.True);
        Assert.That(Takes("R2", joined: false), Is.False);
        Assert.That(Takes("R2", stopped: true), Is.False);
        Assert.That(HauntCapture.TakesKeys(null, true, false), Is.False);
    }

    [Test]
    public void OldPhotosMakeRoom()
    {
        string folder = Path.Combine(Path.GetTempPath(), "haunt-photos-" + System.Guid.NewGuid());
        Directory.CreateDirectory(folder);
        try
        {
            for (int i = 1; i <= 5; i++) File.WriteAllText(folder + "/haunt-2026010" + i + ".png", "");
            File.WriteAllText(folder + "/other.png", "");
            HauntCapture.Thin(folder, 2);
            Assert.That(Directory.GetFiles(folder).Select(Path.GetFileName).OrderBy(n => n), Is.EqualTo(new[] { "haunt-20260104.png", "haunt-20260105.png", "other.png" }));
        }
        finally { Directory.Delete(folder, true); }
    }

    [Test]
    public void AndroidStartsTheActivityThatLendsTheKeys()
    {
        string manifest = File.ReadAllText("Assets/Plugins/Android/AndroidManifest.xml"), java = File.ReadAllText("Assets/Plugins/Android/HauntActivity.java");
        Assert.That(manifest, Does.Contain("com.horror.party.HauntActivity"));
        Assert.That(manifest, Does.Contain("android.permission.VIBRATE"));
        Assert.That(java, Does.Contain("package com.horror.party;"));
        Assert.That(java, Does.Contain("\"" + nameof(SpatialArHandsFreeController) + "\", \"" + nameof(SpatialArHandsFreeController.OnAndroidVolumeKey) + "\""), "UnitySendMessage finds it by name");
    }
}
